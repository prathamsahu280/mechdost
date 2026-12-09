import { and, eq, isNull } from 'drizzle-orm';
import { can } from '@mechdost/shared/rbac';
import type { PriceSheetRow } from '../price-sheet';
import { adminPrices, productVariants } from '../schema';
import { setAdminPrice } from './admin-prices';
import { ConflictError, NotFoundError, ValidationError } from './errors';
import type { Tx } from './orders';
import { cityIdByCode } from './settings-admin';
import { findPasswordAccount } from './users';

/**
 * Price sheet import (founder 2026-12-06, docs/runbooks/price-sheet-import.md): each row sets the city price of one
 * pack through `setAdminPrice`, so the MRP and shop-price rules, the compare-and-set on `version` and the
 * `price.set` audit row are the admin screen's own. A price equal to the current one is not written (re-running a
 * file changes nothing). Rule failures come back per row; any other error aborts the caller's transaction.
 */
export type PriceImportStatus = 'set' | 'unchanged' | 'rejected';

export interface PriceImportOutcome extends PriceSheetRow {
  status: PriceImportStatus;
  /** The city price before this row (null = none yet). */
  previousPaise: number | null;
  /** Saved with no shop to price against: the pack is orderable at this price and admin finds a shop (2026-12-09). */
  sellOnOrder?: boolean;
  code?: string;
  message?: string;
}

/** The staff account named by phone; it must hold `prices:write` covering the city. Never echoes the phone. */
export async function priceSheetStaff(db: Tx, input: { phone: string; cityCode: string }): Promise<string> {
  const cityId = await cityIdByCode(db, input.cityCode);
  const account = await findPasswordAccount(db, { kind: 'phone', value: input.phone });
  if (account?.status !== 'active')
    throw new ValidationError('No active account uses that phone', 'NO_ACCOUNT');
  if (!can(account.grants, 'prices:write', { cityId }))
    throw new ValidationError(
      `That account cannot set prices in ${input.cityCode} (needs prices:write)`,
      'NO_PRICE_PERMISSION',
    );
  return account.userId;
}

export async function importCityPrices(
  db: Tx,
  input: { rows: readonly PriceSheetRow[]; cityCode: string; staffUserId: string },
): Promise<PriceImportOutcome[]> {
  const cityId = await cityIdByCode(db, input.cityCode);
  const out: PriceImportOutcome[] = [];
  for (const row of input.rows) {
    const [variant] = await db
      .select({ id: productVariants.id })
      .from(productVariants)
      .where(eq(productVariants.sku, row.sku))
      .limit(1);
    if (!variant) {
      out.push({
        ...row,
        status: 'rejected',
        previousPaise: null,
        code: 'UNKNOWN_SKU',
        message: 'No pack has this SKU',
      });
      continue;
    }
    const [current] = await db
      .select({ price: adminPrices.sellingPaise, version: adminPrices.version })
      .from(adminPrices)
      .where(
        and(
          eq(adminPrices.variantId, variant.id),
          eq(adminPrices.cityId, cityId),
          isNull(adminPrices.pincode),
        ),
      )
      .limit(1);
    const previousPaise = current?.price ?? null;
    if (previousPaise === row.pricePaise) {
      out.push({ ...row, status: 'unchanged', previousPaise });
      continue;
    }
    try {
      const saved = await setAdminPrice(db, {
        sku: row.sku,
        cityCode: input.cityCode,
        pincode: null,
        pricePaise: row.pricePaise,
        expectedVersion: current?.version ?? null,
        staffUserId: input.staffUserId,
      });
      out.push({ ...row, status: 'set', previousPaise, sellOnOrder: saved.sellOnOrder });
    } catch (err) {
      if (!(err instanceof ValidationError || err instanceof NotFoundError || err instanceof ConflictError))
        throw err;
      out.push({ ...row, status: 'rejected', previousPaise, code: err.code, message: err.message });
    }
  }
  return out;
}
