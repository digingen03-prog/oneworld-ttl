import 'dotenv/config';
import * as fs from 'fs/promises';
import * as path from 'path';
import { createHash } from 'crypto';
import { PrismaClient } from '@prisma/client';
import {
  S3Client,
  PutObjectCommand,
  HeadObjectCommand,
} from '@aws-sdk/client-s3';

/**
 * Non-destructive local-to-S3 storage migration utility.
 * Copies local files to private S3, verifies SHA-256 checksums, updates FileRecord.s3Bucket/s3Key,
 * and NEVER deletes local files so rollback remains instant.
 *
 * Usage:
 *   Dry run:  pnpm --filter @oneworld/api exec tsx scripts/migrate-local-storage-to-s3.ts
 *   Execute:  pnpm --filter @oneworld/api exec tsx scripts/migrate-local-storage-to-s3.ts --execute
 */
async function main() {
  const execute = process.argv.includes('--execute');
  const region = (process.env.AWS_REGION || 'ap-south-1').trim();
  const bucketName = (process.env.S3_BUCKET_NAME || process.env.AWS_S3_BUCKET_NAME || '').trim();
  const prefix = (process.env.S3_PREFIX || '').trim().replace(/^\/+|\/+$/g, '');

  if (!bucketName) {
    throw new Error('S3_BUCKET_NAME environment variable is required.');
  }

  const prisma = new PrismaClient();
  const s3 = new S3Client({ region });
  const storageRoot = path.resolve(process.cwd(), 'storage', 'company-logos');

  const records = await prisma.fileRecord.findMany({
    where: { s3Bucket: 'local-secure-storage' },
    orderBy: { createdAt: 'asc' },
  });

  const report = {
    mode: execute ? 'EXECUTE' : 'DRY_RUN',
    targetBucket: bucketName,
    region,
    prefix: prefix || '(none)',
    totalLocalRecords: records.length,
    migrated: 0,
    missingLocalFile: 0,
    failed: 0,
    items: [] as Array<Record<string, unknown>>,
  };

  for (const record of records) {
    const relPath = record.s3Key.replace(/^.*?company-logos\//, '');
    const localPath = path.resolve(storageRoot, relPath);
    const targetKey = prefix
      ? `${prefix}/company-logos/${relPath}`
      : `company-logos/${relPath}`;

    try {
      const buffer = await fs.readFile(localPath);
      const sha256Base64 = createHash('sha256').update(buffer).digest('base64');
      const sha256Hex = createHash('sha256').update(buffer).digest('hex');

      if (!execute) {
        report.items.push({
          fileId: record.id,
          localPath,
          targetKey,
          bytes: buffer.length,
          sha256Hex,
          status: 'DRY_RUN_READY',
        });
        continue;
      }

      await s3.send(
        new PutObjectCommand({
          Bucket: bucketName,
          Key: targetKey,
          Body: buffer,
          ContentType: record.mimeType,
          ServerSideEncryption: 'AES256',
          ChecksumSHA256: sha256Base64,
        }),
      );

      const head = await s3.send(
        new HeadObjectCommand({
          Bucket: bucketName,
          Key: targetKey,
        }),
      );

      if (Number(head.ContentLength) !== buffer.length) {
        throw new Error(
          `Size mismatch after upload: local=${buffer.length} remote=${head.ContentLength}`,
        );
      }

      await prisma.fileRecord.update({
        where: { id: record.id },
        data: {
          s3Bucket: bucketName,
          s3Key: targetKey,
        },
      });

      report.migrated += 1;
      report.items.push({
        fileId: record.id,
        targetKey,
        bytes: buffer.length,
        sha256Hex,
        status: 'MIGRATED_AND_VERIFIED',
      });
    } catch (err: any) {
      if (err?.code === 'ENOENT') {
        report.missingLocalFile += 1;
        report.items.push({
          fileId: record.id,
          localPath,
          status: 'MISSING_LOCAL_FILE',
        });
      } else {
        report.failed += 1;
        report.items.push({
          fileId: record.id,
          targetKey,
          status: 'FAILED',
          error: err?.message || String(err),
        });
      }
    }
  }

  console.log(JSON.stringify(report, null, 2));
  await prisma.$disconnect();

  if (report.failed > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
