import { Injectable, Logger } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';

export interface TboLogEntry {
  environment: string;
  agencyCode: string;
  apiUsername: string;
  method: string;
  timestamp: string;
  traceId?: string | null;
  requestId: string;
  status: 'SUCCESS' | 'FAILED';
  httpStatus: number;
  durationMs: number;
  request: Record<string, unknown>;
  response: Record<string, unknown>;
  error?: {
    errorCode?: number | string;
    errorMessage?: string;
  } | null;
}

@Injectable()
export class TboLoggerService {
  private readonly logger = new Logger(TboLoggerService.name);
  private readonly baseArtifactsDir: string;

  constructor() {
    this.baseArtifactsDir = path.resolve(process.cwd(), '../../artifacts/tbo');
    this.ensureDirectories();
  }

  private ensureDirectories() {
    const dirs = [
      this.baseArtifactsDir,
      path.join(this.baseArtifactsDir, 'sample-verification'),
      path.join(this.baseArtifactsDir, 'certification'),
      path.join(this.baseArtifactsDir, 'errors'),
      path.join(this.baseArtifactsDir, 'redacted-logs'),
      path.join(this.baseArtifactsDir, 'reports'),
    ];

    for (const dir of dirs) {
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
    }
  }

  /**
   * Deep sanitize object to redact passwords, tokens, and sensitive passport numbers
   */
  sanitize<T>(data: T): T {
    if (!data || typeof data !== 'object') {
      return data;
    }

    if (Array.isArray(data)) {
      return data.map((item) => this.sanitize(item)) as unknown as T;
    }

    const sanitized: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
      const lowerKey = key.toLowerCase();
      if (
        lowerKey.includes('password') ||
        lowerKey.includes('secret') ||
        lowerKey === 'tokenid' ||
        lowerKey.includes('creditcard') ||
        lowerKey.includes('cvv')
      ) {
        sanitized[key] = '[REDACTED_SECRET]';
      } else if (lowerKey.includes('passportno') && typeof value === 'string' && value.length > 3) {
        sanitized[key] = `${value.slice(0, 2)}***${value.slice(-2)}`;
      } else if (typeof value === 'object' && value !== null) {
        sanitized[key] = this.sanitize(value);
      } else {
        sanitized[key] = value;
      }
    }

    return sanitized as T;
  }

  /**
   * Log a TBO API interaction and persist JSON evidence file
   */
  logTransaction(
    category: 'sample-verification' | 'certification' | 'redacted-logs' | 'errors',
    entry: TboLogEntry,
  ): string {
    this.ensureDirectories();

    const sanitizedEntry: TboLogEntry = {
      ...entry,
      request: this.sanitize(entry.request),
      response: this.sanitize(entry.response),
    };

    const fileName = `${entry.timestamp.replace(/[:.]/g, '-')}_${entry.method}_${entry.requestId.slice(0, 8)}.json`;
    const targetDir = path.join(this.baseArtifactsDir, category);
    const filePath = path.join(targetDir, fileName);

    const payload = JSON.stringify(sanitizedEntry, null, 2);
    void fs.promises.writeFile(filePath, payload, 'utf-8').catch((err) => {
      this.logger.warn(`Failed to write TBO log artifact ${filePath}: ${err.message}`);
    });

    // Also write a copy to general redacted-logs
    if (category !== 'redacted-logs') {
      const redactedPath = path.join(this.baseArtifactsDir, 'redacted-logs', fileName);
      void fs.promises.writeFile(redactedPath, payload, 'utf-8').catch((err) => {
        this.logger.warn(`Failed to write TBO redacted log ${redactedPath}: ${err.message}`);
      });
    }

    this.logger.log(`TBO [${entry.method}] ${entry.status} (${entry.durationMs}ms) logged to ${category}/${fileName}`);
    return filePath;
  }
}
