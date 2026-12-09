import { inArray } from 'drizzle-orm';
import { can } from '@mechdost/shared/rbac';
import { productVariants } from '../schema';
import { updateVariant } from './catalogue-variants';
import { ValidationError } from './errors';
import type { Tx } from './orders';
import { findPasswordAccount } from './users';

/**
 * MRP-exempt bulk packs, one-off marking (founder 2026-12-09; docs/runbooks/mrp-exempt-bulk.md). Legal Metrology
 * (Packaged Commodities) Rules 2011, rule 26: packs over 25 kg / 25 L need no MRP. Add-only: this never clears the flag
 * (staff do that in Admin, catalogue, sizes), and it goes through `updateVariant`, so the size rule (25 L / 25 kg or
 * more), the version check and the `variant.mrp_exempt_set` audit row are the same as the admin edit.
 */
export type MrpExemptOutcome =
  | { sku: string; status: 'marked' | 'already' }
  | { sku: string; status: 'rejected'; code: string; message: string };

/** The staff account named by phone; it needs `products:publish` (the permission of the admin edit). Never echoes the phone. */
export async function mrpExemptStaff(db: Tx, input: { phone: string }): Promise<string> {
  const account = await findPasswordAccount(db, { kind: 'phone', value: input.phone });
  if (account?.status !== 'active')
    throw new ValidationError('No active account uses that phone', 'NO_ACCOUNT');
  if (!can(account.grants, 'products:publish'))
    throw new ValidationError(
      'That account cannot mark packs MRP-exempt (needs products:publish)',
      'NO_PERMISSION',
    );
  return account.userId;
}

/** Mark each SKU MRP-exempt (reason `BULK_INSTITUTIONAL`); an unknown SKU or a pack under 25 L / 25 kg is rejected, never forced. */
export async function markMrpExemptBulk(
  db: Tx,
  input: { skus: readonly string[]; staffUserId: string },
): Promise<MrpExemptOutcome[]> {
  const skus = [...new Set(input.skus)];
  const rows =
    skus.length > 0
      ? await db
          .select({
            sku: productVariants.sku,
            version: productVariants.version,
            exempt: productVariants.mrpExemptBulk,
          })
          .from(productVariants)
          .where(inArray(productVariants.sku, skus))
      : [];
  const bySku = new Map(rows.map((r) => [r.sku, r]));
  const out: MrpExemptOutcome[] = [];
  for (const sku of skus) {
    const row = bySku.get(sku);
    if (!row) {
      out.push({ sku, status: 'rejected', code: 'UNKNOWN_SKU', message: 'No pack has this SKU' });
      continue;
    }
    if (row.exempt) {
      out.push({ sku, status: 'already' });
      continue;
    }
    try {
      // A savepoint per pack: a refused pack must not abort the transaction of the others.
      await db.transaction(async (tx) => {
        await updateVariant(tx, {
          sku,
          expectedVersion: row.version,
          changes: { mrpExemptBulk: true, mrpExemptReason: 'BULK_INSTITUTIONAL' },
          staffUserId: input.staffUserId,
        });
      });
      out.push({ sku, status: 'marked' });
    } catch (e) {
      if (!(e instanceof Error)) throw e;
      const code = 'code' in e && typeof e.code === 'string' ? e.code : 'ERROR';
      out.push({ sku, status: 'rejected', code, message: e.message });
    }
  }
  return out;
}
