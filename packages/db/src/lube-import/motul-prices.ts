import { roundHalfUpDiv } from '@mechdost/shared/money';
import type { PriceSheetRow } from '../price-sheet';
import type { MotulPlan } from './motul';

/**
 * Customer prices of the Motul import (founder 2026-12-17: "the founder has not chosen a discount yet"). Off unless the run
 * says `--prices on --discount <percent off MRP>`. The price of a pack is its MRP less the discount, rounded to the nearest
 * whole rupee (half up, the shared money rounding) and never above the MRP; a pack with no MRP gets none. The prices are
 * set through the same admin price rules, staff check and audit as `pnpm db:prices:import`, and never over a price an
 * admin changed since (`importListPrices`). Pure: no I/O.
 */
export const MOTUL_DISCOUNT_MAX_PERCENT = 90;

/** "10" / "7.5" / "12.25%" -> basis points (1000, 750, 1225); anything else, 0 and more than 90 % throw. */
export function parseDiscountPercent(text: string): number {
  const t = text.trim().replace(/%$/, '').trim();
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(t))
    throw new Error(`--discount needs a percent off the MRP such as 10 or 7.5, not "${text}"`);
  const bp = Math.round(Number(t) * 100);
  if (bp <= 0 || bp > MOTUL_DISCOUNT_MAX_PERCENT * 100)
    throw new Error(`--discount must be above 0 and at most ${String(MOTUL_DISCOUNT_MAX_PERCENT)} percent`);
  return bp;
}

/** The customer price of one pack: MRP less `discountBp`, to the nearest whole rupee (half up), never above the MRP. */
export function discountedPaise(mrpPaise: number, discountBp: number): number {
  const rupees = roundHalfUpDiv(mrpPaise * (10_000 - discountBp), 1_000_000);
  return Math.min(mrpPaise, Math.max(rupees, 1) * 100);
}

export interface MotulPriceRow extends PriceSheetRow {
  mrpPaise: number;
  slug: string;
}

/** The admin city prices of the live products' packs that have an MRP (a draft is not for sale, so it gets none). */
export function motulPriceRows(plan: MotulPlan, discountBp: number): MotulPriceRow[] {
  const rows: MotulPriceRow[] = [];
  for (const p of plan.products) {
    if (p.status !== 'live') continue;
    for (const v of p.variants) {
      if (v.mrpPaise === null) continue;
      rows.push({
        sheet: 'motul',
        row: rows.length + 1,
        sku: v.sku,
        pricePaise: discountedPaise(v.mrpPaise, discountBp),
        mrpPaise: v.mrpPaise,
        slug: p.slug,
      });
    }
  }
  return rows;
}
