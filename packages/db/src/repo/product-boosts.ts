import { and, eq, sql, type SQL } from 'drizzle-orm';
import {
  BOOST_PINS_PER_CATEGORY,
  BOOST_RANK_POINTS,
  BOOST_WEIGHT_MAX,
  type BoostEventKind,
  type ProductBoost,
  type ProductBoostInput,
} from '@mechdost/shared/product-boosts';
import { auditLog, productBoostEvents, productBoosts } from '../schema';
import { ConflictError, NotFoundError, pgCode, ValidationError } from './errors';
import { recordServerEvent } from './events';
import type { Tx } from './orders';
import { rowsOf } from './sql-rows';
import type { CityScope } from './routing';

/**
 * Product ranking boosts (founder 2026-12-18, spec 02 "Boosts and Sponsored"). Staff lift or pin a product for a period;
 * a PAID placement is `sponsored` and the customer sees a tag on it. Every write is one transaction: the row (conditional
 * on `version`), its append-only event, the `audit_log` row and the server analytics event.
 *
 * Pin limit (`BOOST_PINS_PER_CATEGORY`, overlapping in time, per category and city): a count-then-insert would race, and
 * no unique index can say "at most 3", so a pin write first takes a transaction-scoped advisory lock keyed on the
 * category; two pins of one category are therefore written one after the other, and the second one sees the first.
 */

interface BoostRow {
  id: string;
  version: number;
  product_id: string;
  product_slug: string;
  product_name: string;
  product_name_hi: string | null;
  category_id: string;
  category_name: string;
  category_name_hi: string | null;
  city_id: string | null;
  city_code: string | null;
  city_name: string | null;
  kind: string;
  weight: number;
  sponsored: boolean;
  sponsor_note: string | null;
  starts_at: Date | string;
  ends_at: Date | string;
  reason_code: string;
  note: string | null;
  status: string;
  created_at: Date | string;
}

const iso = (v: Date | string) => new Date(v).toISOString();

function toBoost(r: BoostRow): ProductBoost {
  return {
    id: r.id,
    version: r.version,
    product: { id: r.product_id, slug: r.product_slug, name: r.product_name, nameHi: r.product_name_hi },
    category: { id: r.category_id, name: r.category_name, nameHi: r.category_name_hi },
    city:
      r.city_id && r.city_code && r.city_name
        ? { id: r.city_id, code: r.city_code, name: r.city_name }
        : null,
    kind: r.kind === 'pin' ? 'pin' : 'boost',
    weight: r.weight,
    sponsored: r.sponsored,
    sponsorNote: r.sponsor_note,
    startsAt: iso(r.starts_at),
    endsAt: iso(r.ends_at),
    reasonCode: r.reason_code as ProductBoost['reasonCode'],
    note: r.note,
    status: r.status === 'active' ? 'active' : r.status === 'upcoming' ? 'upcoming' : 'ended',
    createdAt: iso(r.created_at),
  };
}

/** Rows a staff scope may see: an all-cities scope sees all; a city scope sees only boosts of its own cities. */
function scopeSql(scope: CityScope): SQL {
  if (scope.all) return sql`true`;
  if (scope.cityIds.length === 0) return sql`false`;
  return sql`b.city_id in (${sql.join(
    scope.cityIds.map((c) => sql`${c}::uuid`),
    sql`, `,
  )})`;
}

const SELECT = sql`
  select b.id, b.version, b.product_id, p.slug as product_slug, p.name as product_name, p.name_hi as product_name_hi,
    c.id as category_id, c.name as category_name, c.name_hi as category_name_hi,
    b.city_id, ci.code as city_code, ci.name as city_name,
    b.kind, b.weight, b.sponsored, b.sponsor_note, b.starts_at, b.ends_at, b.reason_code, b.note, b.created_at,
    case when now() < b.starts_at then 'upcoming' when now() >= b.ends_at then 'ended' else 'active' end as status
  from product_boosts b
  join products p on p.id = b.product_id
  join categories c on c.id = p.category_id
  left join cities ci on ci.id = b.city_id`;

/** Every boost not removed (active, upcoming and ended), newest first; at most 300. */
export async function listBoosts(db: Tx, scope: CityScope): Promise<ProductBoost[]> {
  const res = await db.execute(sql`${SELECT}
    where b.deleted_at is null and ${scopeSql(scope)}
    order by b.created_at desc, b.id desc limit 300`);
  return rowsOf<BoostRow>(res).map(toBoost);
}

async function boostById(db: Tx, id: string, scope: CityScope): Promise<ProductBoost> {
  const res = await db.execute(
    sql`${SELECT} where b.id = ${id}::uuid and b.deleted_at is null and ${scopeSql(scope)}`,
  );
  const row = rowsOf<BoostRow>(res)[0];
  if (!row) throw new NotFoundError();
  return toBoost(row);
}

/** A city the actor cannot manage is "not found" (never a hint that it exists); a null city needs an all-cities scope. */
function assertCityInScope(scope: CityScope, cityId: string | null): void {
  if (scope.all) return;
  if (cityId === null || !scope.cityIds.includes(cityId)) throw new NotFoundError();
}

function mapError(err: unknown): never {
  const code = pgCode(err);
  if (code === '23503') throw new ValidationError('That product or city does not exist', 'UNKNOWN_PRODUCT');
  if (code === '23514') throw new ValidationError('The boost is not valid', 'BOOST_INVALID');
  throw err;
}

/**
 * Takes the category's pin lock and refuses a pin that would make more than `BOOST_PINS_PER_CATEGORY` overlap
 * (same category, an overlapping time window, and the same city or either side "all cities").
 */
async function assertPinRoom(
  tx: Tx,
  input: { productId: string; cityId: string | null; startsAt: Date; endsAt: Date; exceptId: string | null },
): Promise<void> {
  const cat = rowsOf<{ category_id: string }>(
    await tx.execute(sql`select category_id from products where id = ${input.productId}::uuid`),
  )[0];
  if (!cat) throw new ValidationError('That product does not exist', 'UNKNOWN_PRODUCT');
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`product_boost_pin:${cat.category_id}`}, 0))`,
  );
  const n = rowsOf<{ n: number | string }>(
    await tx.execute(sql`
      select count(*) as n from product_boosts b join products p on p.id = b.product_id
      where b.kind = 'pin' and b.deleted_at is null and p.category_id = ${cat.category_id}::uuid
        and b.starts_at < ${input.endsAt.toISOString()}::timestamptz
        and b.ends_at > ${input.startsAt.toISOString()}::timestamptz
        and (b.city_id is null or ${input.cityId}::uuid is null or b.city_id = ${input.cityId}::uuid)
        and (${input.exceptId}::uuid is null or b.id <> ${input.exceptId}::uuid)`),
  )[0];
  if (Number(n?.n ?? 0) >= BOOST_PINS_PER_CATEGORY)
    throw new ConflictError(
      `A category can have at most ${String(BOOST_PINS_PER_CATEGORY)} pinned products at one time`,
      'PIN_LIMIT',
    );
}

const columns = (i: ProductBoostInput) => ({
  productId: i.productId,
  cityId: i.cityId,
  kind: i.kind,
  weight: i.kind === 'pin' ? BOOST_WEIGHT_MAX : i.weight,
  sponsored: i.sponsored,
  sponsorNote: i.sponsored ? i.sponsorNote : null,
  startsAt: new Date(i.startsAt),
  endsAt: new Date(i.endsAt),
  reasonCode: i.reasonCode,
  note: i.note,
});

/** Event row, audit row and analytics event of one change (same transaction as the change). */
async function record(
  tx: Tx,
  input: {
    action: BoostEventKind;
    boostId: string;
    productId: string;
    staffUserId: string;
    kind: 'boost' | 'pin';
    sponsored: boolean;
    before?: unknown;
    after?: unknown;
  },
): Promise<void> {
  await tx.insert(productBoostEvents).values({
    boostId: input.boostId,
    productId: input.productId,
    actorUserId: input.staffUserId,
    kind: input.action,
    props: { kind: input.kind, sponsored: input.sponsored },
  });
  await tx.insert(auditLog).values({
    actorUserId: input.staffUserId,
    actorRole: 'staff',
    action: `product_boost.${input.action}`,
    entity: 'product_boost',
    entityId: input.boostId,
    before: input.before ?? null,
    after: input.after ?? null,
  });
  await recordServerEvent(tx, 'admin_product_boost_saved', {
    userId: input.staffUserId,
    props: {
      boostId: input.boostId,
      productId: input.productId,
      action: input.action,
      kind: input.kind,
      sponsored: input.sponsored,
    },
  });
}

/** What the audit row keeps of a boost (codes and ids; the sponsor's name stays in the row). */
const auditShape = (b: ProductBoost) => ({
  productId: b.product.id,
  cityId: b.city?.id ?? null,
  kind: b.kind,
  weight: b.weight,
  sponsored: b.sponsored,
  startsAt: b.startsAt,
  endsAt: b.endsAt,
  reasonCode: b.reasonCode,
});

export async function createBoost(
  db: Tx,
  input: { staffUserId: string; scope: CityScope; input: ProductBoostInput },
): Promise<ProductBoost> {
  const i = input.input;
  assertCityInScope(input.scope, i.cityId);
  const id = await db
    .transaction(async (tx) => {
      const cols = columns(i);
      if (i.kind === 'pin')
        await assertPinRoom(tx, {
          productId: i.productId,
          cityId: i.cityId,
          startsAt: cols.startsAt,
          endsAt: cols.endsAt,
          exceptId: null,
        });
      const [row] = await tx
        .insert(productBoosts)
        .values({ ...cols, createdBy: input.staffUserId })
        .returning({ id: productBoosts.id });
      if (!row) throw new Error('boost insert returned no row');
      await record(tx, {
        action: 'created',
        boostId: row.id,
        productId: i.productId,
        staffUserId: input.staffUserId,
        kind: i.kind,
        sponsored: i.sponsored,
        after: { ...i, sponsorNote: undefined },
      });
      return row.id;
    })
    .catch(mapError);
  return boostById(db, id, input.scope);
}

export async function updateBoost(
  db: Tx,
  input: {
    boostId: string;
    expectedVersion: number;
    staffUserId: string;
    scope: CityScope;
    input: ProductBoostInput;
  },
): Promise<ProductBoost> {
  const i = input.input;
  assertCityInScope(input.scope, i.cityId);
  await db
    .transaction(async (tx) => {
      const before = await boostById(tx, input.boostId, input.scope);
      const cols = columns(i);
      if (i.kind === 'pin')
        await assertPinRoom(tx, {
          productId: i.productId,
          cityId: i.cityId,
          startsAt: cols.startsAt,
          endsAt: cols.endsAt,
          exceptId: input.boostId,
        });
      const [row] = await tx
        .update(productBoosts)
        .set(cols)
        .where(
          and(
            eq(productBoosts.id, input.boostId),
            eq(productBoosts.version, input.expectedVersion),
            sql`${productBoosts.deletedAt} is null`,
          ),
        )
        .returning({ id: productBoosts.id });
      if (!row) throw new ConflictError('The boost changed meanwhile; reload it', 'STALE_BOOST');
      await record(tx, {
        action: 'updated',
        boostId: row.id,
        productId: i.productId,
        staffUserId: input.staffUserId,
        kind: i.kind,
        sponsored: i.sponsored,
        before: auditShape(before),
        after: { ...i, sponsorNote: undefined },
      });
    })
    .catch(mapError);
  return boostById(db, input.boostId, input.scope);
}

/** Ends a boost now (soft removal: the row and its history stay, the ranking stops using it). */
export async function endBoost(
  db: Tx,
  input: { boostId: string; expectedVersion: number; staffUserId: string; scope: CityScope },
): Promise<void> {
  await db.transaction(async (tx) => {
    const before = await boostById(tx, input.boostId, input.scope);
    const [row] = await tx
      .update(productBoosts)
      .set({ deletedAt: new Date() })
      .where(
        and(
          eq(productBoosts.id, input.boostId),
          eq(productBoosts.version, input.expectedVersion),
          sql`${productBoosts.deletedAt} is null`,
        ),
      )
      .returning({ id: productBoosts.id });
    if (!row) throw new ConflictError('The boost changed meanwhile; reload it', 'STALE_BOOST');
    await record(tx, {
      action: 'ended',
      boostId: row.id,
      productId: before.product.id,
      staffUserId: input.staffUserId,
      kind: before.kind,
      sponsored: before.sponsored,
      before: auditShape(before),
    });
  });
}

// ── Ranking and the tag ──────────────────────────────────────────────────────────────────────────────────────

/** A boost is in force now, in this city (or in all), for the product alias `pa` (alias `bx`). */
const inForce = (pa: string, cityIdSql: SQL): SQL =>
  sql`bx.product_id = ${sql.raw(pa)}.id and bx.deleted_at is null and now() >= bx.starts_at and now() < bx.ends_at
    and (bx.city_id is null or bx.city_id = ${cityIdSql})`;

/**
 * The rank term of the boosts in force (added to a search rank, `float8`). A boost adds `weight/100` of
 * `BOOST_RANK_POINTS`; in a text search a pin counts as a full-strength boost (review 2026-12-18: a pin must not top an unrelated query such as "Castrol 10W-40"); it goes first only in its category listing (`pinnedSql`, mixed order). Several boosts of a product
 * count once (the strongest). Rules, so a paid or staff lift never beats what the customer asked for:
 *  - only a product that can be bought now is lifted (`hasOffer`);
 *  - `fits` (the vehicle condition of the search, when the customer named a vehicle type) must hold: a boosted product
 *    that does not fit the customer's vehicle gets no lift, so it can never outrank one that fits. Without a vehicle
 *    in the request every product is in the same fit state and the lift applies to all.
 * The boost sits in its own term, so the text and attribute rank stays readable and testable on its own.
 */
export function activeBoostRankSql(
  cityIdSql: SQL,
  opts: { productAlias?: string; hasOffer: SQL; fits?: SQL | null },
): SQL {
  const pa = opts.productAlias ?? 'p';
  return sql`(case when ${opts.hasOffer} and ${opts.fits ?? sql`true`} then coalesce((
      select max(case when bx.kind = 'pin' then ${BOOST_RANK_POINTS}::float8
        else bx.weight::float8 / 100.0 * ${BOOST_RANK_POINTS}::float8 end)
      from product_boosts bx where ${inForce(pa, cityIdSql)}), 0::float8) else 0::float8 end)`;
}

/** True for a product with a pin in force in this city (boolean SQL). */
export function pinnedSql(cityIdSql: SQL, productAlias = 'p'): SQL {
  return sql`exists (select 1 from product_boosts bx where bx.kind = 'pin' and ${inForce(productAlias, cityIdSql)})`;
}

/** Which of these products carry a PAID placement in force in this city right now (the "Sponsored" tag). */
export async function sponsoredProductIds(
  db: Tx,
  cityId: string,
  productIds: readonly string[],
): Promise<Set<string>> {
  if (productIds.length === 0) return new Set();
  const res = await db.execute(sql`
    select distinct bx.product_id from product_boosts bx
    where bx.product_id in (${sql.join(
      productIds.map((x) => sql`${x}::uuid`),
      sql`, `,
    )})
      and bx.sponsored and bx.deleted_at is null and now() >= bx.starts_at and now() < bx.ends_at
      and (bx.city_id is null or bx.city_id = ${cityId}::uuid)`);
  return new Set(rowsOf<{ product_id: string }>(res).map((r) => r.product_id));
}

/** The cities a boost form may offer: all live-or-not cities of an all-cities scope, else the scope's own. */
export async function listBoostCities(
  db: Tx,
  scope: CityScope,
): Promise<{ id: string; code: string; name: string }[]> {
  const where = scope.all
    ? sql`true`
    : scope.cityIds.length === 0
      ? sql`false`
      : sql`id in (${sql.join(
          scope.cityIds.map((c) => sql`${c}::uuid`),
          sql`, `,
        )})`;
  return rowsOf<{ id: string; code: string; name: string }>(
    await db.execute(sql`select id, code, name from cities where ${where} order by name`),
  );
}
