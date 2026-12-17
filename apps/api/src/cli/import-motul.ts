/**
 * `pnpm db:import:motul --dir <motul_lubricants folder> [--dry-run | --plan-only] [--skip-photos]
 * [--skip-photos-for <names | @list.txt>] [--concurrency N] [--staff-user <uuid>]
 * [--prices on|overwrite --discount <percent off MRP> --staff-phone +91… [--city RPR]]` and
 * `pnpm db:import:motul --withdraw [--apply --yes --staff-user <uuid>]` (founder 2026-12-17; runbook
 * `docs/runbooks/catalogue-import.md` "Motul import"). One product per real Motul product with its packs, the MRP from the
 * price list, English and Hindi texts and the checked photos; pages that are the same product are merged, products with no
 * usable pack or photo are drafts, and every page, pack and photo left out is listed with its reason. Customer prices are
 * set only with `--prices on --discount <percent>` (default off), through the admin price rules, the staff check and the
 * audit of `pnpm db:prices:import`, never over a price an admin changed since. Motul products that are not in the folder
 * are never archived. The dealer price list in the folder is never opened.
 */
import {
  lubeArchivedCsv,
  lubeSkippedCsv,
  lubeStatusCsv,
  motulFounderSummary,
  motulPriceRows,
  motulStatusMarkdown,
  planMotulDir,
  type MotulPlan,
} from '@mechdost/db/lube-import';
import { applyMotulImport, diffMotulImport, importListPrices, withdrawMotulImport } from '@mechdost/db/repo';
import { planHindiLeftovers, readPicture } from '@mechdost/db/battery-import';
import { runBatteryImport } from './battery-import';
import { normalisedPictures } from './normalised-pictures';
import { withdrawImport } from './withdraw-import';

const tally = (values: readonly string[]): Record<string, number> =>
  values.reduce<Record<string, number>>((acc, v) => {
    acc[v] = (acc[v] ?? 0) + 1;
    return acc;
  }, {});

const pictures = normalisedPictures('mechdost-motul-', readPicture);

const main = process.argv.includes('--withdraw')
  ? withdrawImport(process.argv.slice(2), 'Motul', withdrawMotulImport)
  : runBatteryImport<MotulPlan>({
      name: 'Motul',
      folder: 'motul_lubricants',
      stem: 'motul',
      hindiFile: 'packages/db/src/lube-import/ (motul-texts.ts, motul-hindi.ts, hindi.ts, hindi-allowed.ts)',
      planDir: planMotulDir,
      hindiLeftovers: planHindiLeftovers,
      diff: diffMotulImport,
      apply: applyMotulImport,
      readPicture: (dir, file) => pictures.read(dir, file),
      statusCsv: lubeStatusCsv,
      statusMarkdown: motulStatusMarkdown,
      archivedCsv: lubeArchivedCsv,
      extraFiles: (plan) => [{ name: 'motul-import-skipped.csv', content: lubeSkippedCsv(plan) }],
      founderSummary: motulFounderSummary,
      acceptsDiscount: true,
      importPrices: importListPrices,
      priceRows: (plan, opts) =>
        opts.discountBp === undefined
          ? []
          : motulPriceRows(plan, opts.discountBp).map(({ sheet, row, sku, pricePaise }) => ({
              sheet,
              row,
              sku,
              pricePaise,
            })),
      summaryExtras: (plan) => ({
        skipped: plan.skipped.length,
        merged: plan.merged.length,
        packsLeftOut: plan.droppedPacks.length,
        draftsByReason: tally(plan.drafts.map((d) => d.reason)),
        checks: plan.checks.length,
      }),
    });

main
  .then(() => {
    const done = pictures.report();
    if (done) process.stderr.write(done);
  })
  .catch((err: unknown) => {
    process.stderr.write(`import failed: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(1);
  });
