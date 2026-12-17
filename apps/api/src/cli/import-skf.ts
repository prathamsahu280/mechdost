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
import { runBatteryImport } from './battery-import';
import { withdrawImport } from './withdraw-import';

const main = process.argv.includes('--withdraw')
  ? withdrawImport(process.argv.slice(2), 'SKF', withdrawSkfImport)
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
