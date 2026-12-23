import { sql, type SQL } from 'drizzle-orm';
import { TEST_NAME_RE } from './purge-test-transactions';
import { QA_PHONE_RE } from './ustaad/launch-cleanup';

/**
 * Who and what counts as test data in anything shown to, or sent to, real customers (honest counts, review requests). The same rule as
 * the pre-launch purge (`testUserSelect`): the QA test-phone range and everyone who is or was on the Mechanic Network tester list; a
 * shop whose name carries the word qa, test or demo. Expressions over a query alias, so each caller keeps one statement.
 */
export const isTestUserSql = (alias: string): SQL => {
  const u = sql.raw(alias);
  return sql`(coalesce(${u}.phone ~ ${QA_PHONE_RE}, false)
    or exists (select 1 from ustaad_preview_testers tp where tp.user_id = ${u}.id))`;
};

/** `name` is a column expression; a missing name (no shop) is not a test name. */
export const isTestNameSql = (name: SQL): SQL => sql`coalesce(${name} ~* ${TEST_NAME_RE}, false)`;
