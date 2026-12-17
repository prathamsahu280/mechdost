import type { PlannedProduct } from '../battery-import/types';
import {
  applyBatteryImport,
  diffBatteryImport,
  type BatteryImportConfig,
  type BatteryRunResult,
} from './battery-import';
import { importListPrices, withdrawBrandImport, type ListPriceOutcome } from './brand-import-tools';
import type { Tx } from './orders';

/**
 * The SKF parts import (founder 2026-12-17, runbook `catalogue-import.md` "SKF import"): the shared brand writer with
 * SKF's brand, source tag and event. Unlike the other brands it NEVER archives an SKF product that is not in the list
 * (`archiveOthers: false`): the list arrives in parts, and the demo SKF bearing is not ours to remove.
 */
export const SKF_IMPORT: BatteryImportConfig = {
  brand: { slug: 'skf', name: 'SKF' },
  specSource: 'skf',
  auditSource: 'skf_import',
  event: 'admin_skf_imported',
  archiveOthers: false,
};

/** Read-only: what `applySkfImport` would do (the dry run). Never writes. */
export function diffSkfImport(db: Tx, plan: readonly PlannedProduct[]): Promise<BatteryRunResult> {
  return diffBatteryImport(db, SKF_IMPORT, plan);
}

/** The real import: one transaction. A failure leaves the catalogue untouched. */
export function applySkfImport(
  db: Tx,
  plan: readonly PlannedProduct[],
  opts: { staffUserId: string },
): Promise<BatteryRunResult> {
  return applyBatteryImport(db, SKF_IMPORT, plan, opts);
}

/**
 * Rollback of the SKF import: archives every live SKF product made by this importer (`spec.source` = `skf`); the demo SKF
 * bearing and other SKF products are never touched. See {@link withdrawBrandImport}.
 */
export const withdrawSkfImport = (
  db: Tx,
  opts: { write: boolean; staffUserId: string },
): Promise<{ withdrawn: { slug: string; name: string; status: string }[] }> =>
  withdrawBrandImport(db, SKF_IMPORT, opts);

export type SkfPriceOutcome = ListPriceOutcome;

/** The SKF selling prices as admin city prices (`--prices on`); see {@link importListPrices}. */
export const importSkfPrices = importListPrices;
