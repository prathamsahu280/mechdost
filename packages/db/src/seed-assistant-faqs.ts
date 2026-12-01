/**
 * Adds the assistant's free FAQ answers (seed/assistant-faqs.json, founder 2026-12-01) to the database the root `.env`
 * points at. Add-only: existing rows are never changed (add `--update` to refresh seed rows no admin has edited);
 * admin-edited, admin-added and learned rows are never touched; nothing is deleted.
 * Usage: pnpm db:seed:assistant-faqs [--dry-run] [--update]
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { FaqSeedFile } from '@mechdost/shared/assistant';
import { createDb } from './client';
import { seedFaqs, type FaqSeedEntry } from './repo/assistant';

/** Parse and check the seed file (also used by the unit test). */
export function loadAssistantFaqSeed(
  path = fileURLToPath(new URL('../seed/assistant-faqs.json', import.meta.url)),
): FaqSeedEntry[] {
  const parsed = FaqSeedFile.parse(JSON.parse(readFileSync(path, 'utf8')));
  const keys = new Set<string>();
  for (const e of parsed) {
    if (keys.has(e.key)) throw new Error(`Duplicate key ${e.key}`);
    keys.add(e.key);
  }
  return parsed.map(({ liveData: _live, ...e }) => e);
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const rootEnv = fileURLToPath(new URL('../../../.env', import.meta.url));
  try {
    process.loadEnvFile(rootEnv);
  } catch {
    // CI provides env vars directly.
  }
  const entries = loadAssistantFaqSeed();
  process.stdout.write(`FAQ file: ${String(entries.length)} entries\n`);
  const dryRun = process.argv.includes('--dry-run');
  const url = process.env.DATABASE_URL;
  if (!url || url.includes('<')) {
    console.error('DATABASE_URL is missing or still a placeholder in .env');
    process.exit(dryRun ? 0 : 1);
  }
  const { db, sql } = createDb(url, { max: 1 });
  try {
    const r = await db.transaction((tx) =>
      seedFaqs(tx, entries, { update: process.argv.includes('--update'), dryRun }),
    );
    process.stdout.write(
      `${dryRun ? 'Would add' : 'Added'} ${String(r.added)}, ${dryRun ? 'would refresh' : 'refreshed'} ${String(r.updated)}; ` +
        `${String(r.keptAdminEdits)} admin-edited or admin-added rows left as they were; ${String(r.unchanged)} unchanged.\n`,
    );
  } finally {
    await sql.end();
  }
}
