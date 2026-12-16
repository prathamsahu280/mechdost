import { stockTracked } from './stock-mode';
import { and, eq } from 'drizzle-orm';
import { can } from '@mechdost/shared/rbac';
import type { PriceSheetRow } from '../price-sheet';
import { productVariants, shopInventory, shops } from '../schema';
import { ConflictError, NotFoundError, ValidationError } from './errors';
import type { Tx } from './orders';
import { priceRecording } from './savings';
import { saveShopOffer } from './shop-inventory';
import { findPasswordAccount } from './users';

/**
 * Bulk listing of a shop's offers from the price sheet (founder 2026-12-09, docs/runbooks/shop-bulk-list.md): every
 * priced SKU becomes (or stays) an active offer of the shop at the sheet's price with a fixed stock figure ("we won't
 * maintain stock yet": 9999 is the practical infinity; reserved is never touched). Each row goes through
 * `saveShopOffer` as staff, so the MRP rule, the live-product rule, compare-and-set on `version` and the
 * `inventory.listed` / `inventory.updated` audit rows are the admin screen's own. A row already at that price, stock
 * and on/off writes nothing (re-running is a no-op). Rule failures come back per row; other errors abort the caller's
 * transaction. The shop's pending → approved check is NOT run here unless `goLive` is set.
 */
export type BulkListStatus = 'listed' | 'updated' | 'unchanged' | 'rejected';

export interface BulkListOutcome extends PriceSheetRow {
  status: BulkListStatus;
  code?: string;
  message?: string;
}

export interface BulkListShop {
  id: string;
  cityId: string;
  status: string;
}

/** The shop by id or GSTIN (exactly one match). */
export async function findBulkListShop(
  db: Tx,
  by: { shopId: string } | { gstin: string },
): Promise<BulkListShop> {
  const rows = await db
    .select({ id: shops.id, cityId: shops.cityId, status: shops.status })
    .from(shops)
    .where('shopId' in by ? eq(shops.id, by.shopId) : eq(shops.gstin, by.gstin))
    .limit(2);
  const [shop] = rows;
  if (!shop) throw new NotFoundError('No shop matches');
  if (rows.length > 1) throw new ValidationError('More than one shop matches', 'AMBIGUOUS_SHOP');
  return shop;
}

/** The staff account named by phone; it needs `partners:write` covering the shop's city. Never echoes the phone. */
export async function bulkListStaff(db: Tx, input: { phone: string; cityId: string }): Promise<string> {
  const account = await findPasswordAccount(db, { kind: 'phone', value: input.phone });
  if (account?.status !== 'active')
    throw new ValidationError('No active account uses that phone', 'NO_ACCOUNT');
  if (!can(account.grants, 'partners:write', { cityId: input.cityId }))
    throw new ValidationError(
      'That account cannot edit this shop (needs partners:write in its city)',
      'NO_PARTNER_PERMISSION',
    );
  return account.userId;
}

export async function bulkListShopOffers(
  db: Tx,
  input: {
    shopId: string;
    rows: readonly PriceSheetRow[];
    onHand: number;
    staffUserId: string;
    goLive?: boolean;
  },
): Promise<BulkListOutcome[]> {
  const out: BulkListOutcome[] = [];
  // Today's lowest price is recorded once at the end for every pack that changed, sorted (review 2026-12-16, F3).
  const touched = new Set<string>();
  const recording = priceRecording();
  // Stock tracking off (2026-12-10): the count is ignored; a new listing gets the never-runs-out figure by itself.
  const onHand = (await stockTracked(db)) ? input.onHand : undefined;
  for (const row of input.rows) {
    const [found] = await db
      .select({ id: productVariants.id })
      .from(productVariants)
      .where(eq(productVariants.sku, row.sku))
      .limit(1);
    if (!found) {
      out.push({ ...row, status: 'rejected', code: 'UNKNOWN_SKU', message: 'No pack has this SKU' });
      continue;
    }
    const [current] = await db
      .select({
        selling: shopInventory.sellingPaise,
        onHand: shopInventory.onHand,
        active: shopInventory.active,
        version: shopInventory.version,
      })
      .from(shopInventory)
      .where(and(eq(shopInventory.shopId, input.shopId), eq(shopInventory.variantId, found.id)))
      .limit(1);
    const base = {
      shopId: input.shopId,
      sku: row.sku,
      actorUserId: input.staffUserId,
      actorRole: 'staff' as const,
      goLive: input.goLive ?? false,
    };
    try {
      if (!current) {
        const saved = await saveShopOffer(db, {
          ...base,
          recordPrices: false,
          expectedVersion: null,
          changes: {
            sellingPaise: row.pricePaise,
            ...(onHand === undefined ? {} : { onHand }),
            active: true,
          },
        });
        touched.add(saved.variantId);
        out.push({ ...row, status: 'listed' });
        continue;
      }
      const changes = {
        ...(current.selling === row.pricePaise ? {} : { sellingPaise: row.pricePaise }),
        ...(onHand === undefined || current.onHand === onHand ? {} : { onHand }),
        ...(current.active ? {} : { active: true }),
      };
      if (Object.keys(changes).length === 0) {
        out.push({ ...row, status: 'unchanged' });
        continue;
      }
      const saved = await saveShopOffer(db, {
        ...base,
        recordPrices: false,
        expectedVersion: current.version,
        changes,
      });
      if (saved.priceRelevant) touched.add(saved.variantId);
      out.push({ ...row, status: 'updated' });
    } catch (err) {
      if (!(err instanceof ValidationError || err instanceof NotFoundError || err instanceof ConflictError))
        throw err;
      out.push({ ...row, status: 'rejected', code: err.code, message: err.message });
    }
  }
  await recording.record(db, [...touched]);
  await recording.retryAfterCommit(db);
  return out;
}
