import { and, eq, isNull, ne, sql } from 'drizzle-orm';
import type { PriceSheetRow } from '../price-sheet';
import { adminPrices, auditLog, brands, productVariants, products } from '../schema';
import { importCityPrices, type PriceImportOutcome } from './price-sheet-import';
import { ConflictError } from './errors';
import { cityIdByCode } from './settings-admin';
import type { BatteryImportConfig } from './battery-import';
import type { Tx } from './orders';

/**
 * Tools of the importers whose list arrives in parts or whose prices come from the founder (SKF 2026-12-17, Motul
 * 2026-12-17): the rollback (`withdrawBrandImport`) and the list prices that never overwrite an admin change
 * (`importListPrices`). Both are generic over the brand's writer config.
 */

/**
 * Rollback of a brand import: every non-archived product of the brand made by this importer (`spec.source` = the
 * config's tag) and its packs are ARCHIVED (never deleted: orders and carts may point at them), one conditional update on
 * `version` each, audited. The admin prices stay (harmless: an archived product is not visible, so not orderable);
 * importing again brings the products back. Other products of the brand are never touched. `write: false` only lists.
 */
export async function withdrawBrandImport(
  db: Tx,
  cfg: BatteryImportConfig,
  opts: { write: boolean; staffUserId: string },
): Promise<{ withdrawn: { slug: string; name: string; status: string }[] }> {
  const run = async (tx: Tx) => {
    const [brand] = await tx.select({ id: brands.id }).from(brands).where(eq(brands.slug, cfg.brand.slug));
    if (!brand) return { withdrawn: [] };
    const rows = await tx
      .select()
      .from(products)
      .where(
        and(
          eq(products.brandId, brand.id),
          ne(products.status, 'archived'),
          sql`${products.spec} ->> 'source' = ${cfg.specSource}`,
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
        after: { status: 'archived', slug: r.slug, source: `${cfg.specSource}_withdraw` },
      });
    }
    return { withdrawn };
  };
  return opts.write ? db.transaction((tx) => run(tx)) : run(db);
}

export interface ListPriceOutcome extends Omit<PriceImportOutcome, 'status'> {
  status: PriceImportOutcome['status'] | 'skipped';
}

/**
 * A list's prices as admin city prices (`--prices on`): the same rules and audit as `pnpm db:prices:import`
 * (`importCityPrices`), with one more: a city price that exists and differs from the list (an admin changed it since) is
 * NOT overwritten but skipped and reported (old, new), unless `overwrite` is true (`--prices overwrite`).
 */
export async function importListPrices(
  db: Tx,
  input: { rows: readonly PriceSheetRow[]; cityCode: string; staffUserId: string; overwrite: boolean },
): Promise<ListPriceOutcome[]> {
  const cityId = await cityIdByCode(db, input.cityCode);
  const skipped = new Map<string, ListPriceOutcome>();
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
  const byRow = new Map<string, ListPriceOutcome>([...skipped, ...done.map((o) => [o.sku, o] as const)]);
  return input.rows.flatMap((r) => byRow.get(r.sku) ?? []);
}
