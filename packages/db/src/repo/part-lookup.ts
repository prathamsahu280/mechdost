import { sql } from 'drizzle-orm';
import type { Tx } from './orders';
import { productVisible } from './visibility';
import { rowsOf } from './sql-rows';

/**
 * Catalogue products carrying a part number (WhatsApp photo lookup, founder 2026-12-14; spec 18 "Photo lookup"). `numbers`
 * are normalised (upper-case letters and digits only, `compactAlnum`); a product matches when one of its variants has the
 * number as a part number (`part_numbers.normalised`, indexed) or as its SKU (`product_variants.sku`, unique index; the
 * caller also passes the SKU spellings it wants tried). Only live, visible products count (`productVisible`). Read-only,
 * bounded: at most 20 rows, ordered by the number asked first, then the product id for a stable order.
 */
export interface PartNumberHit {
  productId: string;
  /** The normalised number that matched (one of the asked numbers). */
  matched: string;
  kind: 'oe' | 'mfr' | 'xref' | 'sku';
}

export async function findProductsByPartNumbers(
  db: Tx,
  input: { numbers: readonly string[]; skus?: readonly string[] },
): Promise<PartNumberHit[]> {
  const numbers = [...new Set(input.numbers.filter((n) => /^[A-Z0-9]{3,40}$/u.test(n)))].slice(0, 6);
  const skus = [...new Set((input.skus ?? []).filter((n) => /^[A-Za-z0-9._/-]{3,60}$/u.test(n)))].slice(0, 6);
  if (numbers.length === 0 && skus.length === 0) return [];
  const list = (xs: readonly string[]) =>
    sql.join(
      xs.map((x) => sql`${x}`),
      sql`, `,
    );
  const byNumber =
    numbers.length === 0
      ? sql`select null::uuid as product_id, null::text as matched, null::text as kind where false`
      : sql`select v.product_id, pn.normalised as matched, pn.kind
          from part_numbers pn join product_variants v on v.id = pn.variant_id
          where pn.normalised in (${list(numbers)})`;
  const bySku =
    skus.length === 0
      ? sql`select null::uuid as product_id, null::text as matched, null::text as kind where false`
      : sql`select v.product_id, upper(regexp_replace(v.sku, '[^A-Za-z0-9]', '', 'g')) as matched, 'sku'::text as kind
          from product_variants v where v.sku in (${list(skus)})`;
  const rows = rowsOf<{ product_id: string; matched: string; kind: PartNumberHit['kind'] }>(
    await db.execute(sql`
      select distinct m.product_id, m.matched, m.kind
      from (${byNumber} union all ${bySku}) m
      join products p on p.id = m.product_id
      where ${productVisible('p')}
      order by m.matched, m.product_id
      limit 20`),
  );
  return rows.map((r) => ({ productId: r.product_id, matched: r.matched, kind: r.kind }));
}
