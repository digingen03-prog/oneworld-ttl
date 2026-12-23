import type { ConnectionOptions } from 'bullmq';
import Redis, { type Cluster, type ClusterOptions, type RedisOptions } from 'ioredis';
import {
  SecretsManagerClient,
  GetSecretValueCommand,
} from '@aws-sdk/client-secrets-manager';
import { getSharedSecretsManagerClient } from '../config/production-secrets';
import * as net from 'net';
import { Logger } from '@nestjs/common';

export const QUEUE_NAMES = {
  PENDING_BOOKING_RECONCILIATION: 'pending-booking-reconciliation',
  EXPIRED_RESERVATION_CLEANUP: 'expired-reservation-cleanup',
  PENDING_CANCELLATION_RECONCILIATION: 'pending-cancellation-reconciliation',
  PENDING_REFUND_RECONCILIATION: 'pending-refund-reconciliation',
  PENDING_FLIGHT_CHANGE_RECONCILIATION: 'pending-flight-change-reconciliation',
  AIRLINE_SCHEDULE_CHANGE_SYNC: 'airline-schedule-change-sync',
  FAILED_NOTIFICATION_RETRY: 'failed-notification-retry',
  TEST: 'test-queue',
} as const;

const redisLogger = new Logger('BullMQRedis');
let startupRedisProbePromise: Promise<boolean> | null = null;
let offlineNoticeLogged = false;
let sharedClusterClient: Cluster | null = null;
let resolvedValkeySecret: { username?: string; password?: string } | null = null;
let valkeySecretLoadPromise: Promise<boolean> | null = null;

export function isBullMqWorkersEnabled(): boolean {
  if (process.env.NODE_ENV === 'test' || process.env.JEST_WORKER_ID) {
    return false;
  }
  return process.env.BULLMQ_ENABLED !== 'false';
}

export function isRedisClusterModeEnabled(): boolean {
  const raw = (process.env.REDIS_CLUSTER_MODE || '').trim().toLowerCase();
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  const host = (process.env.REDIS_HOST || '').trim().toLowerCase();
  return host.includes('.serverless.') && host.endsWith('.amazonaws.com');
}

export function isRedisTlsEnabled(): boolean {
  const raw = (process.env.REDIS_TLS || '').trim().toLowerCase();
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  const host = (process.env.REDIS_HOST || '').trim().toLowerCase();
  return host.includes('.serverless.') && host.endsWith('.amazonaws.com');
}

/**
 * Build a BullMQ-compatible hash-tagged prefix per queue so all multi-key Lua script
 * operations for a queue hash to the same Redis/Valkey Cluster slot while distributing
 * different queues across slots.
 */
export function getBullMqQueuePrefix(queueName: string): string {
  const base = (process.env.BULLMQ_KEY_PREFIX || 'bull')
    .trim()
    .replace(/[{}]/g, '') || 'bull';
  const safeTag = queueName.trim().replace(/[{}]/g, '');
  return `${base}:{${safeTag}}`;
}

export function formatRedisError(err: any): string {
  if (!err) return 'Unknown Redis error';
  if (typeof err === 'string') return err;
  if (err.message && String(err.message).trim()) return String(err.message).trim();
  if (Array.isArray(err.errors) && err.errors.length > 0) {
    return err.errors
      .map((e: any) => e?.message || e?.code || String(e))
      .filter(Boolean)
      .join('; ');
  }
  if (err.code) return String(err.code);
  return String(err);
}

/**
 * Create a throttled error logger so transient Redis outages never flood terminal logs.
 */
export function createThrottledRedisWarn(
  logger: Logger,
  prefix: string,
  intervalMs = 30000,
): (err: any) => void {
  let lastLoggedAt = 0;
  return (err: any) => {
    const now = Date.now();
    if (now - lastLoggedAt < intervalMs) {
      return;
    }
    lastLoggedAt = now;
    logger.warn(`${prefix}: ${formatRedisError(err)}`);
  };
}

/**
 * Retrieve Valkey credentials from AWS Secrets Manager (e.g. oneworld/production/valkey)
 * at startup using the EC2 IAM role, keeping secrets strictly in memory.
 */
export async function resolveValkeyCredentialsFromSecretsManager(
  clientOverride?: SecretsManagerClient,
): Promise<boolean> {
  const secretId = (process.env.REDIS_SECRET_ID || '').trim();
  if (!secretId || process.env.REDIS_PASSWORD?.trim()) {
    return true;
  }

  if (resolvedValkeySecret?.password) {
    return true;
  }

  if (!valkeySecretLoadPromise || clientOverride) {
    valkeySecretLoadPromise = (async () => {
      const region = (process.env.AWS_REGION || 'ap-southeast-2').trim();
      const client = clientOverride || getSharedSecretsManagerClient(region);
      const timeoutMs = parseInt(process.env.SECRETS_MANAGER_TIMEOUT_MS || '5000', 10);
      try {
        const res = await client.send(
          new GetSecretValueCommand({ SecretId: secretId }),
          { abortSignal: AbortSignal.timeout(timeoutMs) },
        );
        const raw = res.SecretString?.trim();
        if (!raw) {
          redisLogger.warn(`AWS Secrets Manager secret "${secretId}" returned an empty SecretString.`);
          return false;
        }

        let username: string | undefined;
        let password: string | undefined;

        if (raw.startsWith('{')) {
          const parsed = JSON.parse(raw) as Record<string, unknown>;
          const rawUser = parsed.username ?? parsed.REDIS_USERNAME ?? parsed.user;
          const rawPass =
            parsed.password ?? parsed.REDIS_PASSWORD ?? parsed.authToken ?? parsed.token;
          if (typeof rawUser === 'string' && rawUser.trim()) {
            username = rawUser.trim();
          }
          if (typeof rawPass === 'string' && rawPass.trim()) {
            password = rawPass.trim();
          }
        } else {
          password = raw;
        }

        if (!password) {
          redisLogger.warn(`AWS Secrets Manager secret "${secretId}" did not contain a Valkey password.`);
          return false;
        }

        resolvedValkeySecret = { username, password };
        redisLogger.log(`Loaded Valkey credentials in memory from AWS Secrets Manager (${secretId}).`);
        return true;
      } catch (err: any) {
        redisLogger.warn(
          `Failed to load Valkey credentials from AWS Secrets Manager (${secretId}): ${formatRedisError(err)}`,
        );
        return false;
      } finally {
        if (!resolvedValkeySecret?.password) {
          valkeySecretLoadPromise = null;
        }
      }
    })();
  }

  return valkeySecretLoadPromise;
}

export function resetValkeyCredentialsCacheForTesting(): void {
  resolvedValkeySecret = null;
  valkeySecretLoadPromise = null;
}

/**
 * Fast, shared TCP check at startup so local dev doesn't spawn 14 infinitely-spamming
 * Redis reconnect loops when Redis isn't running locally.
 * In production, resolves Secrets Manager credentials (if configured) and returns true
 * so BullMQ stays resilient to transient Redis blips.
 */
export async function shouldAttachBullMqWorkers(timeoutMs = 800): Promise<boolean> {
  if (!isBullMqWorkersEnabled()) {
    return false;
  }
  if (process.env.NODE_ENV === 'production') {
    return resolveValkeyCredentialsFromSecretsManager();
  }

  if (!startupRedisProbePromise) {
    const host = process.env.REDIS_HOST || 'localhost';
    const port = parseInt(process.env.REDIS_PORT || '6379', 10);

    startupRedisProbePromise = new Promise<boolean>((resolve) => {
      const socket = net.createConnection({ host, port });
      let settled = false;

      const finish = (reachable: boolean) => {
        if (settled) return;
        settled = true;
        socket.destroy();
        resolve(reachable);
      };

      socket.setTimeout(timeoutMs);
      socket.once('connect', () => finish(true));
      socket.once('timeout', () => finish(false));
      socket.once('error', () => finish(false));
    });
  }

  const reachable = await startupRedisProbePromise;
  if (!reachable && !offlineNoticeLogged) {
    offlineNoticeLogged = true;
    const host = process.env.REDIS_HOST || 'localhost';
    const port = parseInt(process.env.REDIS_PORT || '6379', 10);
    redisLogger.warn(
      `Redis is not running at ${host}:${port} — BullMQ background workers are paused in development (manual admin sweep endpoints still work). Start Redis or set BULLMQ_ENABLED=false in apps/api/.env.`,
    );
  }

  return reachable;
}

export interface BuiltBullMqConnectionConfig {
  mode: 'standalone' | 'cluster';
  host: string;
  port: number;
  tlsEnabled: boolean;
  standaloneOptions: RedisOptions;
  clusterNodes: Array<{ host: string; port: number }>;
  clusterOptions: ClusterOptions;
}

export function buildBullMqConnectionConfig(): BuiltBullMqConnectionConfig {
  const host = (process.env.REDIS_HOST || 'localhost').trim();
  const port = parseInt(process.env.REDIS_PORT || '6379', 10);
  const username =
    process.env.REDIS_USERNAME?.trim() || resolvedValkeySecret?.username || undefined;
  const password =
    process.env.REDIS_PASSWORD?.trim() || resolvedValkeySecret?.password || undefined;
  const tlsEnabled = isRedisTlsEnabled();
  const clusterMode = isRedisClusterModeEnabled();
  const retryStrategy = (times: number) => Math.min(times * 2000, 30000);

  const tlsConfig = tlsEnabled ? { servername: host } : undefined;

  const standaloneOptions: RedisOptions = {
    host,
    port,
    username,
    password,
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
    retryStrategy,
    ...(tlsConfig ? { tls: tlsConfig } : {}),
  };

  const clusterOptions: ClusterOptions = {
    // Required by AWS ElastiCache Serverless Valkey with TLS so SNI matches the hostname
    dnsLookup: (address, callback) => callback(null, address),
    slotsRefreshTimeout: 2000,
    enableReadyCheck: false,
    clusterRetryStrategy: retryStrategy,
    redisOptions: {
      username,
      password,
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
      ...(tlsConfig ? { tls: tlsConfig } : {}),
    },
  };

  return {
    mode: clusterMode ? 'cluster' : 'standalone',
    host,
    port,
    tlsEnabled,
    standaloneOptions,
    clusterNodes: [{ host, port }],
    clusterOptions,
  };
}

export function getBullMqConnectionOptions(): ConnectionOptions {
  const config = buildBullMqConnectionConfig();
  if (config.mode === 'standalone') {
    return config.standaloneOptions;
  }

  if (!sharedClusterClient) {
    sharedClusterClient = new Redis.Cluster(config.clusterNodes, config.clusterOptions);
    sharedClusterClient.on(
      'error',
      createThrottledRedisWarn(redisLogger, 'Redis Cluster connection notice'),
    );
  }

  return sharedClusterClient as unknown as ConnectionOptions;
}

export async function closeSharedBullMqConnection(): Promise<void> {
  if (!sharedClusterClient) {
    return;
  }
  const client = sharedClusterClient;
  sharedClusterClient = null;
  try {
    await client.quit();
  } catch {
    client.disconnect();
  }
}
