import { createDb } from '@mechdost/db';
import type { Tx } from '@mechdost/db/repo';

/**
 * `--withdraw [--apply --yes --staff-user <uuid>]` of the importers that never archive on their own (SKF, Motul): lists
 * (dry run) or, with `--apply --yes --staff-user`, archives the live and draft products the importer made, through the
 * brand's own rollback function. Prices stay (an archived product is not visible, so not orderable).
 */
export async function withdrawImport(
  argv: string[],
  brand: string,
  run: (
    db: Tx,
    opts: { write: boolean; staffUserId: string },
  ) => Promise<{ withdrawn: { slug: string; status: string }[] }>,
): Promise<void> {
  const at = (flag: string) => argv.indexOf(flag);
  const apply = at('--apply') >= 0 && at('--yes') >= 0;
  const staffUserId = argv[at('--staff-user') + 1] ?? process.env.IMPORT_STAFF_USER_ID ?? '';
  if (apply && (at('--staff-user') < 0 || staffUserId === ''))
    throw new Error('--staff-user <uuid> is required with --apply --yes');
  const url = process.env.DATABASE_URL;
  if (!url || url.includes('<')) throw new Error('DATABASE_URL is missing or still a placeholder');
  const { db, sql } = createDb(url, { max: 2 });
  try {
    const out = await run(db as unknown as Tx, { write: apply, staffUserId });
    process.stdout.write(
      `${apply ? 'ARCHIVED' : 'WOULD ARCHIVE'} ${String(out.withdrawn.length)} ${brand} products:\n${out.withdrawn.map((w) => `  ${w.slug} (${w.status})`).join('\n')}\n${apply ? '' : 'Run again with --apply --yes --staff-user <uuid> to archive them. Prices stay (an archived product is not orderable).\n'}`,
    );
  } finally {
    await sql.end();
  }
}
