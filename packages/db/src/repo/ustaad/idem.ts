import { pgCode } from '../errors';

/** The constraint name Postgres reports for a violation (postgres-js `constraint_name`, PGlite `constraint`), through Drizzle's wrapper. */
function pgConstraint(err: unknown): string | undefined {
  let e: unknown = err;
  for (let i = 0; i < 4 && e && typeof e === 'object'; i++) {
    const o = e as { constraint?: unknown; constraint_name?: unknown; cause?: unknown };
    const name = o.constraint ?? o.constraint_name;
    if (typeof name === 'string') return name;
    e = o.cause;
  }
  return undefined;
}

/** A unique violation on a per-author idempotency index (`ustaad_*_idem_uq`): the same key was written by a concurrent call. */
export function isIdemViolation(err: unknown): boolean {
  return pgCode(err) === '23505' && (pgConstraint(err)?.endsWith('_idem_uq') ?? false);
}

/**
 * Run a create that is idempotent on a key. When two calls with the same key race, the loser's insert hits the unique idem
 * index and its transaction is gone; running it once more finds the winner's row at the idem lookup and returns it as
 * the original success (audit 2026-12-09), never 409 UNIQUE_VIOLATION.
 */
export async function withIdemReplay<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (err) {
    if (isIdemViolation(err)) return run();
    throw err;
  }
}
