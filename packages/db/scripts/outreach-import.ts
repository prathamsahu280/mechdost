/**
 * Puts a list of numbers people gave us on a WhatsApp campaign (founder 2026-12-25; docs/runbooks/whatsapp-campaigns.md). Dry run by
 * default. Prints counts only, never a number or the connection string; the file is read here and stored nowhere.
 *
 *   pnpm db:outreach:import --campaign <name> --file <list.csv> --phone-column "Mobile Number" --staff-phone +91…
 *     [--keep-lookalikes] [--apply --yes]
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDb } from '../src/client';
import { loadKeyring } from '../src/crypto';
import { insideRepository, outreachArgs, runOutreachImport } from '../src/outreach-import';
import { configureNumberIndex } from '../src/repo';

const stop = (message: string): never => {
  console.error(message);
  process.exit(1);
};
try {
  process.loadEnvFile(fileURLToPath(new URL('../../../.env', import.meta.url)));
} catch {
  // env from the shell
}
const parsed = outreachArgs(process.argv.slice(2));
const args = typeof parsed === 'string' ? stop(parsed) : parsed;
const url = process.env.DATABASE_URL;
if (!url || url.includes('<')) stop('DATABASE_URL is missing');
try {
  configureNumberIndex(loadKeyring(process.env));
} catch {
  stop(
    'DATA_ENCRYPTION_KEYS, DATA_ENCRYPTION_KEY_ID and DATA_INDEX_KEY are needed (the same as on the server): without them nobody can say who wrote STOP.',
  );
}
// `pnpm --filter` runs in packages/db; relative paths are the caller's.
const file = resolve(process.env.INIT_CWD ?? process.cwd(), args.file);

if (!existsSync(file)) stop('There is no such file.');
if (insideRepository(file))
  stop(
    'This file lies inside a Git folder. A list of numbers must never get into Git: move it out, for example to C:/mechdost-lists, and pass that path.',
  );

const { db, sql } = createDb(url ?? '', { max: 1 });
try {
  const { ok, lines } = await runOutreachImport(db, args, readFileSync(file, 'utf8'));
  for (const l of lines) console.log(l);
  if (!ok) process.exitCode = 1;
} catch (error) {
  // Our own refusals have a code and a text without data; anything else could quote a number, so only its class is shown.
  const known = error instanceof Error && 'code' in error && 'status' in error;
  console.error(known ? error.message : `Failed: ${error instanceof Error ? error.name : 'unknown error'}`);
  process.exitCode = 1;
} finally {
  await sql.end();
}
