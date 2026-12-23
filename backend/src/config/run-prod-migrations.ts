import { runProductionMigrations } from './production-secrets';

runProductionMigrations().catch((err) => {
  console.error(err?.message || 'Production migration execution failed.');
  process.exit(1);
});
