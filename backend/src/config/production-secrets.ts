import {
  SecretsManagerClient,
  GetSecretValueCommand,
} from '@aws-sdk/client-secrets-manager';
import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import { Logger } from '@nestjs/common';

const logger = new Logger('ProductionSecrets');
const DEFAULT_AWS_REGION = 'ap-southeast-2';
const DEFAULT_TIMEOUT_MS = 5000;

let sharedSecretsClient: SecretsManagerClient | null = null;
let loadedSecretsOnce = false;

export function getSharedSecretsManagerClient(regionOverride?: string): SecretsManagerClient {
  const region = (regionOverride || process.env.AWS_REGION || DEFAULT_AWS_REGION).trim();
  if (!sharedSecretsClient) {
    sharedSecretsClient = new SecretsManagerClient({ region });
  }
  return sharedSecretsClient;
}

export function resetProductionSecretsCacheForTesting(): void {
  sharedSecretsClient = null;
  loadedSecretsOnce = false;
}

export interface PostgresUrlParams {
  username: string;
  password: string;
  host: string;
  port?: string | number;
  database: string;
  sslMode?: string;
  connectionLimit?: string | number;
}

/**
 * Construct a PostgreSQL connection string with RFC-3986 percent-encoded credentials
 * so special characters in RDS passwords never corrupt URL parsing.
 */
export function buildPostgresDatabaseUrl(params: PostgresUrlParams): string {
  const username = params.username?.trim();
  const password = params.password;
  const host = params.host?.trim();
  const database = params.database?.trim();

  if (!username || !password || !host || !database) {
    throw new Error(
      'Cannot construct DATABASE_URL: username, password, host, and database are required.',
    );
  }

  const port = String(params.port || '5432').trim();
  const sslMode = (params.sslMode || 'require').trim();
  const connectionLimit = String(params.connectionLimit || '20').trim();

  const encodedUser = encodeURIComponent(username);
  const encodedPass = encodeURIComponent(password);
  const encodedDb = encodeURIComponent(database);

  return `postgresql://${encodedUser}:${encodedPass}@${host}:${port}/${encodedDb}?sslmode=${encodeURIComponent(sslMode)}&connection_limit=${encodeURIComponent(connectionLimit)}`;
}

export function isStrongSecret(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (trimmed.length < 32) return false;
  const lower = trimmed.toLowerCase();
  if (
    lower.includes('development') ||
    lower.includes('placeholder') ||
    lower.includes('change_me') ||
    lower.endsWith('_dev') ||
    lower.includes('_dev_')
  ) {
    return false;
  }
  return true;
}

async function fetchSecretJson(
  client: SecretsManagerClient,
  secretId: string,
  timeoutMs: number,
): Promise<Record<string, unknown>> {
  let raw: string | undefined;
  try {
    const response = await client.send(
      new GetSecretValueCommand({ SecretId: secretId }),
      { abortSignal: AbortSignal.timeout(timeoutMs) },
    );
    raw = response.SecretString?.trim();
  } catch (err: any) {
    const code = err?.name || err?.Code || 'SecretsManagerError';
    throw new Error(`Failed to retrieve AWS secret "${secretId}" (${code}).`);
  }

  if (!raw) {
    throw new Error(`AWS secret "${secretId}" returned an empty SecretString.`);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(`AWS secret "${secretId}" does not contain valid JSON.`);
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`AWS secret "${secretId}" JSON payload must be an object.`);
  }

  return parsed as Record<string, unknown>;
}

/**
 * Retrieve database and API runtime secrets from AWS Secrets Manager BEFORE AppModule
 * or PrismaClient initialization so Prisma and JwtModule receive valid credentials.
 *
 * Local development without AWS access is preserved when NODE_ENV !== 'production'
 * and DB_SECRET_ID / API_RUNTIME_SECRET_ID are not set.
 */
export async function loadProductionRuntimeSecrets(
  clientOverride?: SecretsManagerClient,
): Promise<void> {
  if (loadedSecretsOnce && !clientOverride) {
    return;
  }

  const isProd = process.env.NODE_ENV === 'production';
  const dbSecretId = (process.env.DB_SECRET_ID || '').trim();
  const apiRuntimeSecretId = (process.env.API_RUNTIME_SECRET_ID || '').trim();

  if (!isProd && !dbSecretId && !apiRuntimeSecretId) {
    return;
  }

  const timeoutMs = parseInt(
    process.env.SECRETS_MANAGER_TIMEOUT_MS || String(DEFAULT_TIMEOUT_MS),
    10,
  );
  const client = clientOverride || getSharedSecretsManagerClient();

  // 1. Database credentials (oneworld/production/database-app)
  await loadDatabaseUrlFromSecrets(clientOverride);

  // 2. API runtime secrets (oneworld/production/api-runtime)
  const needsRuntimeSecrets =
    !isStrongSecret(process.env.JWT_ACCESS_SECRET) ||
    !isStrongSecret(process.env.JWT_REFRESH_SECRET) ||
    !isStrongSecret(process.env.DOCUMENT_ENCRYPTION_KEY);

  if (needsRuntimeSecrets) {
    if (!apiRuntimeSecretId) {
      if (isProd) {
        throw new Error(
          'FATAL: API_RUNTIME_SECRET_ID (or strong JWT/encryption env vars) is required in production.',
        );
      }
    } else {
      const runtimeSecret = await fetchSecretJson(client, apiRuntimeSecretId, timeoutMs);

      const accessSecret = runtimeSecret.JWT_ACCESS_SECRET;
      const refreshSecret = runtimeSecret.JWT_REFRESH_SECRET;
      const docKey = runtimeSecret.DOCUMENT_ENCRYPTION_KEY;

      if (!isStrongSecret(accessSecret)) {
        throw new Error(
          `AWS secret "${apiRuntimeSecretId}" is missing a valid >=32 char JWT_ACCESS_SECRET.`,
        );
      }
      if (!isStrongSecret(refreshSecret)) {
        throw new Error(
          `AWS secret "${apiRuntimeSecretId}" is missing a valid >=32 char JWT_REFRESH_SECRET.`,
        );
      }
      if (!isStrongSecret(docKey)) {
        throw new Error(
          `AWS secret "${apiRuntimeSecretId}" is missing a valid >=32 char DOCUMENT_ENCRYPTION_KEY.`,
        );
      }

      process.env.JWT_ACCESS_SECRET = accessSecret.trim();
      process.env.JWT_REFRESH_SECRET = refreshSecret.trim();
      process.env.DOCUMENT_ENCRYPTION_KEY = docKey.trim();
      logger.log(`Loaded API runtime secrets in memory from AWS secret "${apiRuntimeSecretId}".`);
    }
  }

  if (!clientOverride) {
    loadedSecretsOnce = true;
  }
}

export async function loadDatabaseUrlFromSecrets(
  clientOverride?: SecretsManagerClient,
): Promise<void> {
  if (process.env.DATABASE_URL?.trim()) {
    return;
  }

  const isProd = process.env.NODE_ENV === 'production';
  const dbSecretId = (process.env.DB_SECRET_ID || '').trim();

  if (!dbSecretId) {
    if (isProd) {
      throw new Error('FATAL: Either DATABASE_URL or DB_SECRET_ID is required in production.');
    }
    return;
  }

  const dbHost = (process.env.DB_HOST || '').trim();
  const dbName = (process.env.DB_NAME || 'oneworld_prod').trim();
  const dbPort = (process.env.DB_PORT || '5432').trim();
  const dbSslMode = (process.env.DB_SSL_MODE || 'require').trim();
  const dbConnectionLimit = (process.env.DB_CONNECTION_LIMIT || '20').trim();

  if (!dbHost) {
    throw new Error(
      'FATAL: DB_HOST is required when constructing DATABASE_URL from DB_SECRET_ID.',
    );
  }

  const timeoutMs = parseInt(
    process.env.SECRETS_MANAGER_TIMEOUT_MS || String(DEFAULT_TIMEOUT_MS),
    10,
  );
  const client = clientOverride || getSharedSecretsManagerClient();
  const dbSecret = await fetchSecretJson(client, dbSecretId, timeoutMs);
  const username = typeof dbSecret.username === 'string' ? dbSecret.username.trim() : '';
  const password = typeof dbSecret.password === 'string' ? dbSecret.password : '';

  if (!username || !password) {
    throw new Error(
      `AWS secret "${dbSecretId}" must contain non-empty "username" and "password" keys.`,
    );
  }

  process.env.DATABASE_URL = buildPostgresDatabaseUrl({
    username,
    password,
    host: dbHost,
    port: dbPort,
    database: dbName,
    sslMode: dbSslMode,
    connectionLimit: dbConnectionLimit,
  });
  logger.log(`Constructed DATABASE_URL in memory from AWS secret "${dbSecretId}".`);
}

export function resolvePrismaBinaryPath(cwd = process.cwd()): string {
  const candidates = [
    path.resolve(cwd, 'apps', 'api', 'node_modules', '.bin', 'prisma'),
    path.resolve(cwd, 'node_modules', '.bin', 'prisma'),
  ];
  return candidates.find((p) => fs.existsSync(p)) || candidates[0];
}

export async function runProductionMigrations(options?: {
  secretsClient?: SecretsManagerClient;
  execFn?: typeof execFileSync;
  cwd?: string;
}): Promise<void> {
  await loadDatabaseUrlFromSecrets(options?.secretsClient);
  if (!process.env.DATABASE_URL?.trim()) {
    throw new Error('DATABASE_URL was not resolved; aborting prisma migrate deploy.');
  }

  const exec = options?.execFn || execFileSync;
  const prismaBin = resolvePrismaBinaryPath(options?.cwd);
  exec(prismaBin, ['migrate', 'deploy', '--schema=./prisma/schema.prisma'], {
    stdio: 'inherit',
    env: process.env,
  });
}
