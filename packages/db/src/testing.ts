/**
 * In-process Postgres (PGlite + PostGIS/citext/pg_trgm/btree_gist) for tests — no Docker needed.
 * PGlite is single-connection: it proves constraints, triggers and CAS logic; true multi-connection
 * concurrency tests run against Supabase/real Postgres in CI (docs/progress.md rulings).
 *
 * Speed and stability (2026-11-03): migrating a fresh database in every test file re-ran all migrations and,
 * on a loaded machine, timed out. `buildTestDbTemplate()` (Vitest global setup) migrates once per run and dumps
 * the data directory to a temp file named after a hash of the migrations; `createTestDb()` loads a copy of it.
 * Without the template (e.g. a single file run directly) it falls back to migrating from scratch.
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { citext } from '@electric-sql/pglite/contrib/citext';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { postgis } from '@electric-sql/pglite-postgis';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { loadKeyring } from './crypto';
import { configureNumberIndex } from './repo/optout-key';
import * as schema from './schema';

export const migrationsFolder = fileURLToPath(new URL('../drizzle', import.meta.url));
export const TEMPLATE_ENV = 'MECHDOST_PGLITE_TEMPLATE';

const b64 = (c: string) => Buffer.alloc(32, c).toString('base64');
/** A fixed keyring for tests only (never a real key). */
export const TEST_KEYRING = loadKeyring({
  DATA_ENCRYPTION_KEYS: `test:${b64('a')}`,
  DATA_ENCRYPTION_KEY_ID: 'test',
  DATA_INDEX_KEY: b64('b'),
});

const extensions = { postgis, citext, pg_trgm, btree_gist };

/** Mirror Supabase, where extension types (geography, citext) resolve through the `extensions` schema. */
const SEARCH_PATH = 'CREATE SCHEMA IF NOT EXISTS extensions; SET search_path TO public, extensions;';

/**
 * postgres-js (production) throws `ERR_INVALID_ARG_TYPE` on a raw JS `Date` inside a `sql` template, PGlite accepts it
 * (T169, and again 2026-11-27: the Ustaad report clock failed every minute in production). Mirror production: any Date
 * parameter fails the query here too. Write `${d.toISOString()}::timestamptz`; typed columns convert Dates themselves.
 */
function hasDate(v: unknown): boolean {
  return v instanceof Date || (Array.isArray(v) && v.some(hasDate));
}

function rejectDateParams(client: PGlite): PGlite {
  const query = client.query.bind(client);
  client.query = ((text: string, params?: unknown[], options?: unknown) => {
    if (params?.some(hasDate))
      throw new TypeError(
        `Raw Date parameter in SQL (postgres-js rejects it in production): use \${d.toISOString()}::timestamptz
${text}`,
      );
    return query(text, params, options as never);
  }) as PGlite['query'];
  return client;
}

function wrap(client: PGlite) {
  rejectDateParams(client);
  return { client, db: drizzle(client, { schema, casing: 'snake_case' }) };
}

async function migratedFromScratch() {
  const client = await PGlite.create({ extensions });
  await client.exec(SEARCH_PATH);
  const handle = wrap(client);
  await migrate(handle.db, { migrationsFolder });
  return handle;
}

/**
 * Hash of every migration file, the journal and the PGlite versions: any change produces a new template (a data
 * directory dumped by one PGlite version may not load in another: "PGlite failed to initialize" after 0.5 → 0.6).
 */
function migrationsHash(): string {
  const hash = createHash('sha256');
  const pkg = JSON.parse(
    readFileSync(fileURLToPath(new URL('../package.json', import.meta.url)), 'utf8'),
  ) as {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };
  const deps = { ...pkg.dependencies, ...pkg.devDependencies };
  hash.update(
    `pglite ${deps['@electric-sql/pglite'] ?? ''} postgis ${deps['@electric-sql/pglite-postgis'] ?? ''}`,
  );
  const files = readdirSync(migrationsFolder)
    .filter((f) => f.endsWith('.sql'))
    .sort();
  for (const f of [...files, join('meta', '_journal.json')]) {
    hash.update(f);
    hash.update(readFileSync(join(migrationsFolder, f)));
  }
  return hash.digest('hex').slice(0, 16);
}

/** Migrates once and stores the data directory; returns its path (reused while migrations are unchanged). */
export async function buildTestDbTemplate(): Promise<string> {
  const file = join(tmpdir(), `mechdost-pglite-${migrationsHash()}.tar.gz`);
  if (existsSync(file)) return file;
  const { client } = await migratedFromScratch();
  const dump = await client.dumpDataDir('gzip');
  await client.close();
  // Write then rename, so a parallel run never loads a half-written file.
  const partial = `${file}.${String(process.pid)}.partial`;
  writeFileSync(partial, Buffer.from(await dump.arrayBuffer()));
  renameSync(partial, file);
  return file;
}

/**
 * Cash on delivery for everyone was the behaviour every older suite was written against; since the founder ruling of
 * 2026-11-26 the product default is "approved customers and verified Ustaad members only". Test databases keep the
 * old behaviour through one global setting row unless `codDefaults: true` asks for the real defaults (the COD
 * eligibility suites do).
 */
export async function createTestDb(opts: { codDefaults?: boolean; stockDefaults?: boolean } = {}) {
  // The opt-out index key (WhatsApp STOP NOTIFICATIONS) is set for every test database; a test of the missing-key behaviour
  // clears it with `configureNumberIndex(null)`.
  configureNumberIndex(TEST_KEYRING);
  const template = process.env[TEMPLATE_ENV];
  let handle: ReturnType<typeof wrap>;
  if (template && existsSync(template)) {
    const client = await PGlite.create({ extensions, loadDataDir: new Blob([readFileSync(template)]) });
    await client.exec(SEARCH_PATH);
    handle = wrap(client);
  } else handle = await migratedFromScratch();
  if (!opts.codDefaults)
    await handle.client.exec(
      `insert into settings (city_id, key, value) values (null, 'checkout.cod_everyone', 'true'::jsonb)`,
    );
  // Stock tracking: the product default is off (founder 2026-12-09), but the integrity suites assert reserve / commit /
  // decrement, so test databases track stock unless `stockDefaults: true` asks for the real default.
  if (!opts.stockDefaults)
    await handle.client.exec(
      `insert into settings (city_id, key, value) values (null, 'inventory.track_stock', 'true'::jsonb)`,
    );
  return handle;
}

export type TestDb = Awaited<ReturnType<typeof createTestDb>>['db'];

/** Query helper for the API's tests, which do not depend on drizzle-orm themselves. */
export { and, eq, sql } from 'drizzle-orm';

let eligibleSeq = 0;
/**
 * Tests only: make an account eligible for the Mechanic Network (founder 2026-11-30: workshops and approved mechanics
 * only) the way production does it, with an approved mechanic application filed by that account. Callers that test
 * the refusal simply do not call it.
 */
export async function grantUstaadEligibilityForTest(
  db: { insert: TestDb['insert'] },
  userId: string,
  pincode = '492001',
): Promise<void> {
  eligibleSeq += 1;
  await db.insert(schema.partnerApplications).values({
    code: `PA-TST-2026-${String(eligibleSeq).padStart(6, '0')}`,
    kind: 'mechanic',
    name: 'Test Mechanic',
    details: 'Test mechanic, approved for the network in tests.',
    phone: `+9190${String(eligibleSeq).padStart(8, '0')}`,
    pincode,
    status: 'approved',
    applicantUserId: userId,
    applicantClaimedAt: new Date(),
    consentAt: new Date(),
  });
}

const UUID = /[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}/g;
/**
 * For leak tests: the text of an answer as somebody could read it, with its paging cursor decoded and the random ids left out. An id
 * holds any four digits now and then, so a search for the end of a number in the raw text fails without a reason about once in a
 * thousand runs. `long` = every run of seven digits or more that is left: a phone number, whoever's it is.
 */
export function readableAnswer(body: unknown): { text: string; long: string[] } {
  const cursor =
    typeof body === 'object' && body !== null && 'nextCursor' in body && typeof body.nextCursor === 'string'
      ? Buffer.from(body.nextCursor, 'base64url').toString('utf8')
      : null;
  const text = JSON.stringify(cursor === null ? body : { ...(body as object), nextCursor: cursor }).replace(
    UUID,
    'id',
  );
  return { text, long: text.match(/\d{7,}/g) ?? [] };
}
