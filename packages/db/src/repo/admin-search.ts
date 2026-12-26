import { and, sql, type SQL } from 'drizzle-orm';
import {
  ADMIN_SEARCH_PER_KIND,
  type AdminSearchItem,
  type AdminSearchKind,
} from '@mechdost/shared/admin-search-api';
import { searchKind } from '@mechdost/shared/contact-mask';
import { productFullName } from '@mechdost/shared/product-name';
import { supportTickets } from '../schema';
import { adminProductIds } from './admin-product-match';
import { searchCustomers } from './customer-search';
import { pgCode } from './errors';
import type { Tx } from './orders';
import { IS_ADMIN_ORDER, inOrderScope, type CityScope } from './routing';
import { inServiceScope } from './service-routing';
import { rowsOf } from './sql-rows';
import { scopeFilter } from './support';

/**
 * The records the search of the admin finds (spec 08 "Admin usability, stage 3"). The caller passes a scope for each
 * kind this person may open and leaves the others out, so nothing is read for them. One statement per kind, run side by
 * side; a kind that fails is named and the others still answer. The typed text is a phone number at times: it is never
 * logged or recorded here, and the report of a failure carries the database's error code only.
 */
export interface AdminSearchScopes {
  orders?: CityScope;
  requests?: CityScope;
  tickets?: CityScope;
  /** Accounts have no city: allowed or not (an all-cities grant, decided by the caller). */
  customers?: boolean;
  products?: boolean;
  shops?: CityScope;
  workshops?: CityScope;
}

export interface AdminSearchGroup {
  kind: AdminSearchKind;
  failed: boolean;
  items: AdminSearchItem[];
}

/** Codes are `XX-CCC-YYYY-6`; the end of one is read as the whole six characters of its random part. */
const WHOLE_CODE = /^(MD|SR|REQ)-[A-Z]{3}-\d{4}-[0-9A-HJKMNP-TV-Z]{6}(-\d{1,2})?$/;
const CODE_TAIL = /^[0-9A-HJKMNP-TV-Z]{6}$/;
/** The first year a code can carry. */
const FIRST_CODE_YEAR = 2026;
/** A checkout's code finds its orders: parts `-1` to `-9`. */
const ORDER_PARTS = 9;

export interface AdminCodeQuery {
  full: string | null;
  tail: string | null;
}

export function adminCodeQuery(q: string): AdminCodeQuery | null {
  const upper = q.trim().toUpperCase();
  if (WHOLE_CODE.test(upper)) return { full: upper, tail: null };
  return CODE_TAIL.test(upper) ? { full: null, tail: upper } : null;
}

/** Every whole code the text can mean for one prefix, as an SQL array, so the unique index on `code` answers. */
function candidates(prefix: 'MD' | 'SR' | 'REQ', code: AdminCodeQuery): SQL | null {
  const parts = prefix === 'MD' ? [...Array(ORDER_PARTS).keys()].map((i) => `-${String(i + 1)}`) : [];
  if (code.full !== null) {
    if (!code.full.startsWith(`${prefix}-`)) return null;
    const own =
      code.full.split('-').length > 4
        ? [code.full]
        : [code.full, ...parts.map((p) => `${code.full ?? ''}${p}`)];
    return sql`array[${sql.join(
      own.map((c) => sql`${c}`),
      sql`, `,
    )}]::text[]`;
  }
  const suffixes = sql.join(
    ['', ...parts].map((p) => sql`(${p}::text)`),
    sql`, `,
  );
  return sql`array(select ${`${prefix}-`}::text || c.code || '-' || y.y::text || ${`-${code.tail ?? ''}`}::text || s.s
    from cities c
    cross join generate_series(${sql.raw(String(FIRST_CODE_YEAR))},
      extract(year from now() at time zone 'Asia/Kolkata')::int) as y(y)
    cross join (values ${suffixes}) as s(s))`;
}

const cityIds = (scope: CityScope): SQL => {
  if (scope.all) return sql`array(select id from cities)`;
  if (scope.cityIds.length === 0) return sql`'{}'::uuid[]`;
  return sql`array[${sql.join(
    scope.cityIds.map((id) => sql`${id}::uuid`),
    sql`, `,
  )}]`;
};

const like = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
const LIMIT = sql.raw(String(ADMIN_SEARCH_PER_KIND));

export function adminOrderSearchQuery(scope: CityScope, code: AdminCodeQuery): SQL {
  return sql`select o.code, o.status from orders o
    where o.code = any(${candidates('MD', code) ?? sql`'{}'::text[]`}) and ${inOrderScope(scope)} and ${IS_ADMIN_ORDER}
    order by o.placed_at desc, o.id limit ${LIMIT}`;
}

export function adminProductSearchQuery(q: string): SQL | null {
  const ids = adminProductIds(q);
  if (!ids) return null;
  const starts = `${q
    .trim()
    .toLowerCase()
    .replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  return sql`select p.slug, p.name, p.name_hi, p.status, b.name as brand,
      (select v.sku from product_variants v where v.product_id = p.id and v.status = 'active' order by v.sku limit 1) as sku
    from products p join brands b on b.id = p.brand_id
    where p.id in ${ids}
    order by (lower(p.name) like ${starts} or lower(b.name || ' ' || p.name) like ${starts}) desc, p.slug
    limit ${LIMIT}`;
}

function partnerQuery(table: 'shops' | 'workshops', scope: CityScope, q: string): SQL {
  return sql`select t.id::text as id, t.name, t.name_hi, t.status, t.pincode from ${sql.raw(table)} t
    where t.city_id = any(${cityIds(scope)}) and (t.name ilike ${like(q)} or t.name_hi ilike ${like(q)})
    order by t.name, t.id limit ${LIMIT}`;
}
export const adminShopSearchQuery = (scope: CityScope, q: string) => partnerQuery('shops', scope, q);
export const adminWorkshopSearchQuery = (scope: CityScope, q: string) => partnerQuery('workshops', scope, q);

const item = (v: Partial<AdminSearchItem> & { ref: string }): AdminSearchItem => ({
  title: null,
  titleHi: null,
  status: null,
  detail: null,
  phoneMasked: null,
  emailMasked: null,
  ...v,
});

const codeItems = (rows: { code: string; status: string }[]) =>
  rows.map((r) => item({ ref: r.code, title: r.code, status: r.status }));

async function orderItems(db: Tx, scope: CityScope, code: AdminCodeQuery | null) {
  if (!code || !candidates('MD', code)) return [];
  return codeItems(rowsOf(await db.execute(adminOrderSearchQuery(scope, code))));
}

async function requestItems(db: Tx, scope: CityScope, code: AdminCodeQuery | null) {
  const wanted = code && candidates('SR', code);
  if (!wanted) return [];
  const rows = await db.execute(sql`select r.code, r.status from service_requests r
    where r.code = any(${wanted}) and ${inServiceScope(scope)}
    order by r.created_at desc, r.id limit ${LIMIT}`);
  return codeItems(rowsOf(rows));
}

async function ticketItems(db: Tx, scope: CityScope, code: AdminCodeQuery | null) {
  const wanted = code && candidates('REQ', code);
  if (!wanted) return [];
  const rows = await db
    .select({ code: supportTickets.code, status: supportTickets.status })
    .from(supportTickets)
    .where(and(sql`${supportTickets.code} = any(${wanted})`, scopeFilter(scope)))
    .limit(ADMIN_SEARCH_PER_KIND);
  return codeItems(rows);
}

/**
 * Accounts through the existing customer search, by phone, email or name only: its lookup by code would tell somebody
 * who may not open orders that one exists. A part of a number asks nothing.
 */
async function customerItems(db: Tx, q: string) {
  // "98765.43210" is a number too.
  const typed = /^[\d\s+().-]+$/u.test(q) ? q.replace(/\./gu, '') : q;
  const kind = searchKind(typed)?.kind;
  if (kind === undefined || kind === 'code' || adminCodeQuery(q)?.full) return [];
  const found = await searchCustomers(db, { q: typed });
  return found.results.slice(0, ADMIN_SEARCH_PER_KIND).map((r) =>
    item({
      ref: r.id,
      title: r.name,
      status: r.status,
      phoneMasked: r.phoneMasked,
      emailMasked: r.emailMasked,
    }),
  );
}

async function productItems(db: Tx, q: string) {
  const query = adminProductSearchQuery(q);
  if (!query) return [];
  const rows = rowsOf<{
    slug: string;
    name: string;
    name_hi: string | null;
    status: string;
    brand: string;
    sku: string | null;
  }>(await db.execute(query));
  return rows.map((r) =>
    item({
      ref: r.slug,
      title: productFullName(r.brand, r.name),
      titleHi: r.name_hi === null ? null : productFullName(r.brand, r.name_hi),
      status: r.status,
      detail: r.sku,
    }),
  );
}

async function partnerItems(db: Tx, query: SQL) {
  const rows = rowsOf<{
    id: string;
    name: string;
    name_hi: string | null;
    status: string;
    pincode: string | null;
  }>(await db.execute(query));
  return rows.map((r) =>
    item({ ref: r.id, title: r.name, titleHi: r.name_hi, status: r.status, detail: r.pincode }),
  );
}

export async function searchAdminRecords(
  db: Tx,
  input: {
    q: string;
    scopes: AdminSearchScopes;
    onError?: (kind: AdminSearchKind, code: string | undefined) => void;
  },
): Promise<AdminSearchGroup[]> {
  const q = input.q.trim();
  const s = input.scopes;
  const code = adminCodeQuery(q);
  // A whole code names one record: nothing else is searched for it.
  const words = code?.full ? null : q;
  const { orders, requests, tickets, shops, workshops } = s;
  const asked: [AdminSearchKind, (() => Promise<AdminSearchItem[]>) | null][] = [
    ['orders', orders ? () => orderItems(db, orders, code) : null],
    ['requests', requests ? () => requestItems(db, requests, code) : null],
    ['tickets', tickets ? () => ticketItems(db, tickets, code) : null],
    ['customers', s.customers ? () => customerItems(db, q) : null],
    ['products', s.products ? async () => (words === null ? [] : productItems(db, words)) : null],
    [
      'shops',
      shops ? async () => (words === null ? [] : partnerItems(db, adminShopSearchQuery(shops, words))) : null,
    ],
    [
      'workshops',
      workshops
        ? async () => (words === null ? [] : partnerItems(db, adminWorkshopSearchQuery(workshops, words)))
        : null,
    ],
  ];
  return Promise.all(
    asked.flatMap(([kind, run]) =>
      run === null
        ? []
        : [
            run().then(
              (items): AdminSearchGroup => ({ kind, failed: false, items }),
              (err: unknown): AdminSearchGroup => {
                input.onError?.(kind, pgCode(err));
                return { kind, failed: true, items: [] };
              },
            ),
          ],
    ),
  );
}
