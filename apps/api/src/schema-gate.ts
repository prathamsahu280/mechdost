import { missingMigrations, type Tx } from '@mechdost/db/repo';
import { log, safeError } from './logger';

/**
 * No start without the migrations the code needs (review 2026-12-25). They are applied by hand before a deploy; forgotten, the new version
 * would break orders while every health check is green. The process stops instead, so the new version never becomes healthy and the old one
 * stays in service (`docs/runbooks/deploy.md`). A database that does not answer is no such proof: that is the health check's business.
 */
export async function schemaGate(
  db: Tx,
  opts: { exit: (code: number) => void; tries?: number; waitMs?: number },
): Promise<void> {
  const { tries = 3, waitMs = 2_000 } = opts;
  for (let i = 1; i <= tries; i += 1) {
    try {
      const missing = await missingMigrations(db);
      if (missing.length === 0) return;
      log('error', 'migration_missing', { migrations: missing, note: 'apply it by hand, then deploy again' });
      opts.exit(1);
      return;
    } catch (err) {
      log('warn', 'migration_check_failed', { attempt: i, ...safeError(err) });
      if (i < tries) await new Promise((done) => setTimeout(done, waitMs));
    }
  }
}
