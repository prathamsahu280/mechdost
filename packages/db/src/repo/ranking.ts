import { and, inArray, isNull, sql, type SQL } from 'drizzle-orm';
import { OPERATIONAL_SETTINGS } from '@mechdost/shared/settings';
import type { VehicleType } from '@mechdost/shared/vehicles';
import { settings } from '../schema';
import { cachedLookup, forgetLookups } from './lookup-cache';
import { rowsOf } from './sql-rows';
import type { Tx } from './orders';

/**
 * Ranking v2 (founder 2026-12-18, spec 02 "Ranking v2"): ONE score for the search results, the shop and category
 * listings, the home rows and the chat assistant (all read `listCatalogue`). The factors, each 0..1:
 *
 *   match      the text relevance of `search-sql.ts` (unbounded; only with a query)
 *   fit        1 = the product is tagged for the known vehicle type, 0.5 = universal (no type recorded), 0 = another type
 *   delivery   0 = no buyable offer for the place; sell-on-order 0.3; a shop offer 1 / (1 + 0.25 * (lead days - 1))
 *   popularity `product_popularity.score` of the city; no history = the neutral prior `POPULARITY_PRIOR`
 *   quality    0.4 approved photo + 0.3 description/highlights + 0.3 average review stars / 5
 *
 *   listing (no query)  score = (wDelivery * delivery + wPopularity * popularity + wQuality * quality) / 100 + fitBonus + boost
 *   query               score = match * wMatch / 100 + QUERY_TERM_SCALE * (the same sum) + fitBonus + boost
 *
 * `fitBonus` is a tier, not a weight: any `wFit` above 0 turns it on and its size is always above the largest value the
 * other terms can reach, so popularity can never lift a product over a fitting one. Margin and dealer price are never
 * inputs. `boostSql` is the hook for admin pins and Sponsored products (a separate change); it is 0 until then.
 */
export const POPULARITY_PRIOR = 0.3;
/** A query's text relevance runs 1..5; the other terms stay a tie-breaker among equally good matches. */
export const QUERY_TERM_SCALE = 0.5;
/** Added on top of the largest other term, so a fitting product always ranks above a non-fitting one. */
const FIT_MARGIN = 0.5;

export interface RankingWeights {
  match: number;
  fit: number;
  delivery: number;
  popularity: number;
  quality: number;
}

const KEYS = {
  match: 'catalogue.rank_weight_match',
  fit: 'catalogue.rank_weight_fit',
  delivery: 'catalogue.rank_weight_delivery',
  popularity: 'catalogue.rank_weight_popularity',
  quality: 'catalogue.rank_weight_quality',
} as const satisfies Record<keyof RankingWeights, keyof typeof OPERATIONAL_SETTINGS>;

const CACHE = 'ranking-weights';

/** Drop the cached weights after an admin edit made in this process (other processes follow within 30 s). */
export function forgetRankingWeights(): void {
  forgetLookups(CACHE);
}

export const affectsRanking = (key: string): boolean => key.startsWith('catalogue.rank_weight_');

const pct = (v: unknown, fallback: number): number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && v <= 100 ? v : fallback;

/** The admin weights (global value, else the registry default); read through a 30 s process cache. */
export function rankingWeights(db: Tx): Promise<RankingWeights> {
  return cachedLookup(db, CACHE, 'global', { ttlMs: 30_000, maxEntries: 1 }, async () => {
    const rows = await db
      .select({ key: settings.key, value: settings.value })
      .from(settings)
      .where(and(inArray(settings.key, Object.values(KEYS)), isNull(settings.cityId)));
    const get = (name: keyof RankingWeights): number =>
      pct(rows.find((r) => r.key === KEYS[name])?.value, OPERATIONAL_SETTINGS[KEYS[name]].default);
    return {
      match: get('match'),
      fit: get('fit'),
      delivery: get('delivery'),
      popularity: get('popularity'),
      quality: get('quality'),
    };
  });
}

/** The hook for admin pins and Sponsored products (`product_boosts`, a separate change): 0 until it is built. */
export function boostSql(): SQL {
  return sql`0::float8`;
}

/** The popularity row of the listing's city (a primary-key join); alias `pp`. */
export const popularityJoin = (cityId: string): SQL =>
  sql`left join product_popularity pp on pp.product_id = p.id and pp.city_id = ${cityId}::uuid`;

const deliverySql = (offer: string): SQL => {
  const o = sql.raw(offer);
  return sql`(case when ${o}.price is null then 0::float8 when ${o}.kind = 'on_order' then 0.3::float8
    else 1.0::float8 / (1.0 + 0.25 * (greatest(coalesce(${o}.lead_days, 2), 1) - 1)) end)`;
};

const qualitySql: SQL = sql`(0.4::float8 * (case when exists (select 1 from product_photos qp where qp.product_id = p.id
      and qp.status = 'approved' and qp.deleted_at is null) then 1 else 0 end)
    + 0.3::float8 * (case when coalesce(cardinality(p.highlights), 0) > 0 or coalesce(p.spec_summary, '') <> '' then 1 else 0 end)
    + 0.3::float8 * coalesce(pp.rating_avg / 5.0, 0))`;

const popularitySql: SQL = sql`coalesce(pp.score, ${POPULARITY_PRIOR}::float8)`;

const fitSql = (
  type: VehicleType,
): SQL => sql`(case when p.vehicle_types @> array[${type}]::text[] then 1.0::float8
    when coalesce(cardinality(p.vehicle_types), 0) = 0 then 0.5::float8 else 0::float8 end)`;

/**
 * The ranking terms of one listing (aliases `p` product, `o` offer lateral, `pp` popularity join). With `matchRank`
 * (a search query) the text relevance leads and the factors break ties; without, the factors are the whole score.
 * `fitType`: the vehicle type the customer is known to drive (a typed filter, the garage vehicle or the query's own).
 */
export function rankingScore(
  w: RankingWeights,
  opts: { matchRank?: SQL | null; fitType?: VehicleType | null },
): SQL {
  const scale = opts.matchRank ? QUERY_TERM_SCALE : 1;
  const others = (w.delivery + w.popularity + w.quality) / 100;
  const parts: SQL[] = [
    sql`${(w.delivery / 100) * scale}::float8 * ${deliverySql('o')}`,
    sql`${(w.popularity / 100) * scale}::float8 * ${popularitySql}`,
    sql`${(w.quality / 100) * scale}::float8 * ${qualitySql}`,
    boostSql(),
  ];
  if (opts.fitType && w.fit > 0)
    parts.push(sql`${others * scale + FIT_MARGIN}::float8 * ${fitSql(opts.fitType)}`);
  if (opts.matchRank) parts.unshift(sql`${w.match / 100}::float8 * ${opts.matchRank}`);
  return sql`(${sql.join(parts, sql` + `)})::float8`;
}

// ---- the hourly popularity refresh --------------------------------------------------------------------------------

/** Weight of one order line / cart add / view in the popularity sum, and the half-life of the decay (days). */
export const POPULARITY_WEIGHTS = { order: 5, cart: 2, view: 1 } as const;
export const POPULARITY_HALF_LIFE_DAYS = 10;
export const POPULARITY_WINDOW_DAYS = 30;

/**
 * Recompute `product_popularity` for every city in one transaction (set-based; an advisory lock keeps two workers
 * from overlapping). Activity of the last 30 days, each event worth `weight * 0.5^(age / half-life)`:
 * orders (not cancelled, rejected or returned; the order's city), cart adds (the customer's default shipping city;
 * a cart of someone with no address counts nowhere) and views (`recently_viewed.city_code`).
 * `score = ln(1 + sum) / max(ln(1 + sum))` inside the city, so 0..1. Approved-review averages per city are stored for
 * the quality term. Rows that were not touched by this run (no activity or reviews any more) are removed.
 */
export async function refreshProductPopularity(
  db: Tx,
  now: Date = new Date(),
): Promise<{ ran: boolean; rows: number }> {
  const at = now.toISOString();
  const decay = (col: SQL): SQL =>
    sql`exp(-ln(2.0) * greatest(extract(epoch from (${at}::timestamptz - ${col})), 0) / 86400.0 / ${POPULARITY_HALF_LIFE_DAYS})`;
  const since = sql`${at}::timestamptz - make_interval(days => ${POPULARITY_WINDOW_DAYS})`;
  return db.transaction(async (tx) => {
    const lock = rowsOf<{ ok: boolean }>(
      await tx.execute(sql`select pg_try_advisory_xact_lock(hashtext('product_popularity_refresh')) as ok`),
    )[0];
    if (!lock?.ok) return { ran: false, rows: 0 };
    const res = rowsOf<{ n: string | number }>(
      await tx.execute(sql`
        with events as (
          select v.product_id, o.city_id, 1 as kind, ${POPULARITY_WEIGHTS.order}::float8 * ${decay(sql`o.placed_at`)} as w
          from orders o
          join order_items oi on oi.order_id = o.id
          join product_variants v on v.id = oi.variant_id
          where o.placed_at >= ${since} and o.placed_at <= ${at}::timestamptz
            and o.status not in ('cancelled', 'rejected', 'returned')
          union all
          select v.product_id, ad.city_id, 2, ${POPULARITY_WEIGHTS.cart}::float8 * ${decay(sql`ci.created_at`)}
          from cart_items ci
          join carts ca on ca.id = ci.cart_id
          join product_variants v on v.id = ci.variant_id
          join addresses ad on ad.user_id = ca.user_id and ad.is_default_shipping and ad.deleted_at is null
          where ci.created_at >= ${since} and ci.created_at <= ${at}::timestamptz and ad.city_id is not null
          union all
          select rv.product_id, ct.id, 3, ${POPULARITY_WEIGHTS.view}::float8 * ${decay(sql`rv.viewed_at`)}
          from recently_viewed rv
          join cities ct on ct.code = rv.city_code
          where rv.viewed_at >= ${since} and rv.viewed_at <= ${at}::timestamptz
        ), activity as (
          select product_id, city_id, sum(w) as total,
            count(*) filter (where kind = 1)::int as orders_30d,
            count(*) filter (where kind = 2)::int as carts_30d,
            count(*) filter (where kind = 3)::int as views_30d
          from events group by product_id, city_id
        ), rated as (
          select r.target_id as product_id, r.city_id, avg(r.rating)::float8 as rating_avg, count(*)::int as rating_count
          from reviews r where r.target_type = 'product' and r.status = 'approved' group by r.target_id, r.city_id
        ), joined as (
          select coalesce(a.product_id, d.product_id) as product_id, coalesce(a.city_id, d.city_id) as city_id,
            ln(1 + a.total) as lnw, coalesce(a.orders_30d, 0) as orders_30d, coalesce(a.carts_30d, 0) as carts_30d,
            coalesce(a.views_30d, 0) as views_30d, d.rating_avg, coalesce(d.rating_count, 0) as rating_count
          from activity a full join rated d on d.product_id = a.product_id and d.city_id = a.city_id
        ), scored as (
          select j.*, max(j.lnw) over (partition by j.city_id) as top from joined j
          join products p on p.id = j.product_id
        ), up as (
          insert into product_popularity (product_id, city_id, score, orders_30d, carts_30d, views_30d, rating_avg,
            rating_count, computed_at)
          select s.product_id, s.city_id, case when s.lnw is null then null when s.top > 0 then s.lnw / s.top else 0 end,
            s.orders_30d, s.carts_30d, s.views_30d, s.rating_avg, s.rating_count, ${at}::timestamptz
          from scored s
          on conflict (product_id, city_id) do update set score = excluded.score, orders_30d = excluded.orders_30d,
            carts_30d = excluded.carts_30d, views_30d = excluded.views_30d, rating_avg = excluded.rating_avg,
            rating_count = excluded.rating_count, computed_at = excluded.computed_at
          returning 1
        )
        select count(*) as n from up`),
    );
    await tx.execute(sql`delete from product_popularity where computed_at < ${at}::timestamptz`);
    return { ran: true, rows: Number(res[0]?.n ?? 0) };
  });
}
