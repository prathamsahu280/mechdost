/**
 * `pnpm db:import:skf --dir <SKF list CSV, or a folder holding exactly that one CSV> [--dry-run | --plan-only]
 * [--hold <part numbers>] [--prices on|off|overwrite] [--staff-phone +91…] [--city RPR] [--staff-user <uuid>]`
 * and `pnpm db:import:skf --withdraw [--apply --yes --staff-user <uuid>]` (rollback: archives the SKF import's products)` (founder 2026-12-17; runbook `docs/runbooks/catalogue-import.md`
 * "SKF import"). One product per part number with its MRP, English and Hindi texts and the printed vehicle list; no photo
 * (SKF forbids reuse without written permission), so the shop placeholder shows. "Selling Price" becomes an admin city
 * price only with `--prices on` (default off), through the same rules and audit as `pnpm db:prices:import`. SKF products
 * that are not in the list are never archived.
 */
import {
  loadVehicleCatalogue,
  planSkf,
  readSkfFile,
  skfArchivedCsv,
  skfFounderSummary,
  skfHindiLeftovers,
  skfStatusCsv,
  skfStatusMarkdown,
  type SkfPlan,
} from '@mechdost/db/skf-import';
import { applySkfImport, diffSkfImport, importSkfPrices, withdrawSkfImport } from '@mechdost/db/repo';
import { createDb } from '@mechdost/db';
import { runBatteryImport } from './battery-import';

/** `--withdraw`: lists (dry run) or, with `--apply --yes --staff-user`, archives the products this importer made. */
async function withdraw(argv: string[]): Promise<void> {
  const at = (flag: string) => argv.indexOf(flag);
  const apply = at('--apply') >= 0 && at('--yes') >= 0;
  const staffUserId = argv[at('--staff-user') + 1] ?? process.env.IMPORT_STAFF_USER_ID ?? '';
  if (apply && (at('--staff-user') < 0 || staffUserId === ''))
    throw new Error('--staff-user <uuid> is required with --apply --yes');
  const url = process.env.DATABASE_URL;
  if (!url || url.includes('<')) throw new Error('DATABASE_URL is missing or still a placeholder');
  const { db, sql } = createDb(url, { max: 2 });
  try {
    const out = await withdrawSkfImport(db, { write: apply, staffUserId });
    process.stdout.write(
      `${apply ? 'ARCHIVED' : 'WOULD ARCHIVE'} ${String(out.withdrawn.length)} SKF products:\n${out.withdrawn.map((w) => `  ${w.slug} (${w.status})`).join('\n')}\n${apply ? '' : 'Run again with --apply --yes --staff-user <uuid> to archive them. Prices stay (an archived product is not orderable).\n'}`,
    );
  } finally {
    await sql.end();
  }
}

const main = process.argv.includes('--withdraw')
  ? withdraw(process.argv.slice(2))
  : runBatteryImport<SkfPlan>({
      name: 'SKF',
      folder: 'skf_list',
      stem: 'skf',
      hindiFile: 'packages/db/src/skf-import/hindi.ts',
      planDir: (path, opts) =>
        planSkf({ file: readSkfFile(path), vehicles: loadVehicleCatalogue(), hold: opts?.hold }),
      acceptsHold: true,
      hindiLeftovers: skfHindiLeftovers,
      diff: diffSkfImport,
      apply: applySkfImport,
      readPicture: () => {
        throw new Error('SKF has no pictures');
      },
      skipPhotosAlways: true,
      statusCsv: skfStatusCsv,
      statusMarkdown: skfStatusMarkdown,
      archivedCsv: skfArchivedCsv,
      founderSummary: skfFounderSummary,
      importPrices: importSkfPrices,
      priceRows: (plan) =>
        plan.priceRows.map((p, i) => ({
          sheet: plan.file,
          row: i + 1,
          sku: p.sku,
          pricePaise: p.sellingPaise,
        })),
      summaryExtras: (plan) => ({
        problems: plan.problems.length,
        conflicts: plan.conflicts.length,
        unmappedTypes: plan.unmappedTypes.length,
        held: plan.held.map((h) => h.partNo),
        holdNotFound: plan.holdNotFound,
        unmatchedModels: plan.unmatchedModels.length,
        priceIssues: plan.priceIssues.length,
        missingHindiWords: plan.missingWords,
      }),
    });

main.catch((err: unknown) => {
  process.stderr.write(`import failed: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
