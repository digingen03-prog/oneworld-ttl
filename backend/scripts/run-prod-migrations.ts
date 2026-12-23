import { runProductionMigrations } from '../src/config/production-secrets';

/**
 * Run `prisma migrate deploy` in production using AWS Secrets Manager
 * (`oneworld/production/database-app`) without writing plaintext credentials to disk.
 */
runProductionMigrations().catch((err) => {
  console.error(err?.message || 'Migration execution failed.');
  process.exit(1);
});
