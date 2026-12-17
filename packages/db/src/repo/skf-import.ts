import { and, eq, isNull, ne, sql } from 'drizzle-orm';
import type { PriceSheetRow } from '../price-sheet';
import { adminPrices, auditLog, brands, productVariants, products } from '../schema';
import { importCityPrices, type PriceImportOutcome } from './price-sheet-import';
import { ConflictError } from './errors';
import { cityIdByCode } from './settings-admin';
import type { PlannedProduct } from '../battery-import/types';
import {
  applyBatteryImport,
  diffBatteryImport,
  type BatteryImportConfig,
  type BatteryRunResult,
} from './battery-import';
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
 * Rollback of the SKF import: every live SKF product made by this importer (`spec.source` = `skf`) and its packs are
 * ARCHIVED (never deleted: orders and carts may point at them), one conditional update on `version` each, audited. The
 * admin prices stay (harmless: an archived product is not visible, so not orderable); importing again brings the parts
 * back. Other SKF products (the demo bearing) are never touched. `write: false` only lists.
 */
export async function withdrawSkfImport(
  db: Tx,
  opts: { write: boolean; staffUserId: string },
): Promise<{ withdrawn: { slug: string; name: string; status: string }[] }> {
  const run = async (tx: Tx) => {
    const [brand] = await tx
      .select({ id: brands.id })
      .from(brands)
      .where(eq(brands.slug, SKF_IMPORT.brand.slug));
    if (!brand) return { withdrawn: [] };
    const rows = await tx
      .select()
      .from(products)
      .where(
        and(
          eq(products.brandId, brand.id),
          ne(products.status, 'archived'),
          sql`${products.spec} ->> 'source' = ${SKF_IMPORT.specSource}`,
        ),
      );
    const withdrawn = rows.map((r) => ({ slug: r.slug, name: r.name, status: r.status }));
    if (!opts.write) return { withdrawn };
    for (const r of rows) {
      const [done] = await tx
        .update(products)
        .set({ status: 'archived' })
        .where(and(eq(products.id, r.id), eq(products.version, r.version), eq(products.status, r.status)))
        .returning({ id: products.id });
      if (!done)
        throw new ConflictError(`Someone else changed ${r.slug}; run the withdrawal again`, 'STALE_PRODUCT');
      await tx
        .update(productVariants)
        .set({ status: 'archived' })
        .where(and(eq(productVariants.productId, r.id), eq(productVariants.status, 'active')));
      await tx.insert(auditLog).values({
        actorUserId: opts.staffUserId,
        actorRole: 'staff',
        action: 'product.status_changed',
        entity: 'product',
        entityId: r.id,
        before: { status: r.status },
        after: { status: 'archived', slug: r.slug, source: 'skf_withdraw' },
      });
    }
    return { withdrawn };
  };
  return opts.write ? db.transaction((tx) => run(tx)) : run(db);
}

export interface SkfPriceOutcome extends Omit<PriceImportOutcome, 'status'> {
  status: PriceImportOutcome['status'] | 'skipped';
}

/**
 * The SKF selling prices as admin city prices (`--prices on`): the same rules and audit as `pnpm db:prices:import`
 * (`importCityPrices`), with one more: a city price that exists and differs from the list (an admin changed it since) is
 * NOT overwritten but skipped and reported (old, new), unless `overwrite` is true (`--prices overwrite`).
 */
export async function importSkfPrices(
  db: Tx,
  input: { rows: readonly PriceSheetRow[]; cityCode: string; staffUserId: string; overwrite: boolean },
): Promise<SkfPriceOutcome[]> {
  const cityId = await cityIdByCode(db, input.cityCode);
  const skipped = new Map<string, SkfPriceOutcome>();
  const go: PriceSheetRow[] = [];
  for (const row of input.rows) {
    const [current] = await db
      .select({ price: adminPrices.sellingPaise })
      .from(adminPrices)
      .innerJoin(productVariants, eq(productVariants.id, adminPrices.variantId))
      .where(
        and(eq(productVariants.sku, row.sku), eq(adminPrices.cityId, cityId), isNull(adminPrices.pincode)),
      )
      .limit(1);
    if (!input.overwrite && current && current.price !== row.pricePaise)
      skipped.set(row.sku, {
        ...row,
        status: 'skipped',
        previousPaise: current.price,
        code: 'CHANGED_SINCE',
        message: 'An admin changed this price since the import; kept (use --prices overwrite to replace it)',
      });
    else go.push(row);
  }
  const done = await importCityPrices(db, {
    rows: go,
    cityCode: input.cityCode,
    staffUserId: input.staffUserId,
  });
  const byRow = new Map<string, SkfPriceOutcome>([...skipped, ...done.map((o) => [o.sku, o] as const)]);
  return input.rows.flatMap((r) => byRow.get(r.sku) ?? []);
}
