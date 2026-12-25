import { sql, type SQL } from 'drizzle-orm';
import { compactAlnum } from '@mechdost/shared/search';
import { products } from '../schema';

/**
 * Which products a typed text means for staff (usability stage 3): the admin products list (`q`) and the search of the
 * admin use this one rule. Every word has to be found: in the product's English or Hindi text (as a whole word or its
 * beginning), inside its name, its brand's name or a pack's SKU, or as a pack's part number. The whole text also counts
 * as one part number. Each branch reads one index; an OR across the three tables would read the products as a whole.
 */
const MAX_WORDS = 6;
/** A trigram index needs three characters. */
const TRIGRAM_MIN = 3;

const likeEscape = (v: string) => v.replace(/[\\%_]/g, (c) => `\\${c}`);

function byPartNumber(text: string): SQL | null {
  const compact = compactAlnum(text);
  if (compact.length < TRIGRAM_MIN || !/\d/u.test(compact)) return null;
  return sql`select v.product_id from part_numbers pn join product_variants v on v.id = pn.variant_id
    where pn.normalised = ${compact}`;
}

function wordBranches(word: string): SQL[] {
  const branches: SQL[] = [];
  const lexemes = word.split(/[^\p{L}\p{M}\p{N}]+/u).filter((l) => l !== '');
  if (lexemes.length > 0) {
    const query = lexemes.map((l) => `'${l}':*`).join(' & ');
    branches.push(sql`select id from products
      where search_vector @@ (to_tsquery('english', ${query}) || to_tsquery('simple', ${query}))`);
  }
  if (Array.from(word).length >= TRIGRAM_MIN) {
    const like = `%${likeEscape(word)}%`;
    branches.push(
      sql`select id from products where name ilike ${like}`,
      sql`select p2.id from brands b2 join products p2 on p2.brand_id = b2.id where b2.name ilike ${like}`,
      sql`select product_id from product_variants where sku ilike ${like}`,
    );
  }
  const part = byPartNumber(word);
  if (part) branches.push(part);
  return branches;
}

/** The ids of the matching products as a subquery, or null when the text holds nothing to search for. */
export function adminProductIds(q: string): SQL | null {
  const words = q.trim().toLowerCase().split(/\s+/u).slice(0, MAX_WORDS);
  const perWord = words.map(wordBranches).filter((branches) => branches.length > 0);
  if (perWord.length === 0) return null;
  const every = sql.join(
    perWord.map((branches) => sql`(${sql.join(branches, sql` union `)})`),
    sql` intersect `,
  );
  const whole = words.length > 1 ? byPartNumber(q) : null;
  return whole ? sql`((${every}) union ${whole})` : sql`(${every})`;
}

/** The condition on `products` for the admin list. A text with nothing to search for finds nothing. */
export function productTextCondition(q: string): SQL {
  const ids = adminProductIds(q);
  return ids ? sql`${products.id} in ${ids}` : sql`false`;
}
