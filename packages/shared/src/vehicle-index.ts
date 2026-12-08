/**
 * One-search vehicle index for "Add vehicle" (founder 2026-12-08, design
 * docs/superpowers/specs/2026-12-08-my-vehicles-add-and-photos-design.md § 1.6). `GET /v1/vehicles/index` answers every
 * active model with its make in one compact list; the add sheet searches it in the browser, so "Activa 6G", "Thar",
 * "honda shine" or "maruti swift dzire" find the model without choosing the make first. Zod-free (the add sheet is a
 * browser island; spec 16 JS budget); the answer schema lives in `vehicle-catalogue-api.ts`.
 */
import type { VehicleFuel } from './account';
import {
  normaliseVehicleText,
  prepareVehicleQuery,
  prepareVehicleText,
  scorePreparedText,
  type PreparedVehicleQuery,
  type PreparedVehicleText,
  type VehicleBody,
  VEHICLE_NAME_MAX,
} from './vehicle-catalogue';
import type { VehicleType } from './vehicles';

/** One model of the index (make fields copied in, so one row is one search hit). */
export interface VehicleIndexItem {
  id: string;
  /** `{make}-{model}-{type}` (the seed key; also the key of the reviewed bay photos). */
  slug: string;
  makeId: string;
  make: string;
  makeHi: string | null;
  makeAliases: string[];
  name: string;
  nameHi: string | null;
  aliases: string[];
  type: VehicleType;
  body: VehicleBody;
  fuels: VehicleFuel[];
  yearFrom: number;
  yearTo: number | null;
  yearsApprox: boolean;
  discontinued: boolean;
  popular: boolean;
  /** Admin pin order of the make (lower first); ties break on the model name. */
  sort: number;
}

/** The optional scope chips on FIND: a filter only, never a preset of the vehicle (Q-GAR-ADDPRESET). */
export const VEHICLE_SCOPES = ['all', '2W', '3W', '4W'] as const;
export type VehicleScope = (typeof VEHICLE_SCOPES)[number];

/** How many popular tiles of each type the "All" scope shows (Raipur owners are mostly on two wheels). */
export const POPULAR_MIX: Readonly<Record<VehicleType, number>> = { '2W': 5, '3W': 1, '4W': 3 };
export const POPULAR_PER_SCOPE = 9;

/** Rows shown before "Show more" (Baymard: 4–8 on phones, about 10 on desktop; no inner scroll area). */
export const RESULT_ROWS = { phone: 8, desktop: 10 } as const;

const inScope = (item: VehicleIndexItem, scope: VehicleScope) => scope === 'all' || item.type === scope;

interface PreparedItem {
  model: PreparedVehicleText[];
  make: PreparedVehicleText[];
}
/** Prepared texts per row, computed once per index (the list is searched on every keystroke). */
const prepared = new WeakMap<VehicleIndexItem, PreparedItem>();
function prep(item: VehicleIndexItem): PreparedItem {
  let p = prepared.get(item);
  if (!p) {
    p = {
      model: [item.name, item.nameHi ?? '', ...item.aliases].map(prepareVehicleText),
      make: [item.make, item.makeHi ?? '', ...item.makeAliases].map(prepareVehicleText),
    };
    prepared.set(item, p);
  }
  return p;
}
const best = (texts: readonly PreparedVehicleText[], pq: PreparedVehicleQuery) => {
  let b = 0;
  for (const t of texts) {
    b = Math.max(b, scorePreparedText(t, pq));
    if (b >= 100) break;
  }
  return b;
};

/** One query's parts, prepared once for the whole list; make scores are kept per make (77 makes, ~1,000 models). */
interface QueryPlan {
  whole: PreparedVehicleQuery;
  splits: { make: PreparedVehicleQuery; model: PreparedVehicleQuery; key: string }[];
  makeScores: Map<string, number>;
}
function plan(query: string): QueryPlan {
  const whole = prepareVehicleQuery(query);
  const words = whole.q.split(' ');
  const splits: QueryPlan['splits'] = [];
  for (let cut = 1; cut < words.length; cut += 1) {
    const head = words.slice(0, cut).join(' ');
    const tail = words.slice(cut).join(' ');
    // "honda activa" (make first) and "activa honda" (model first).
    splits.push({
      make: prepareVehicleQuery(head),
      model: prepareVehicleQuery(tail),
      key: `h${String(cut)}`,
    });
    splits.push({
      make: prepareVehicleQuery(tail),
      model: prepareVehicleQuery(head),
      key: `t${String(cut)}`,
    });
  }
  return { whole, splits, makeScores: new Map() };
}

function scoreWithPlan(item: VehicleIndexItem, pl: QueryPlan): number {
  if (pl.whole.q.length === 0) return 1;
  const p = prep(item);
  let score = best(p.model, pl.whole);
  if (score >= 100) return score;
  const makeScore = (key: string, pq: PreparedVehicleQuery) => {
    const k = `${item.makeId}|${key}`;
    let v = pl.makeScores.get(k);
    if (v === undefined) {
      v = best(p.make, pq);
      pl.makeScores.set(k, v);
    }
    return v;
  };
  for (const sp of pl.splits) {
    const sMake = makeScore(sp.key, sp.make);
    if (sMake < 50) continue;
    const sModel = best(p.model, sp.model);
    if (sModel === 0) continue;
    score = Math.max(score, Math.min(sMake, sModel) + 2);
  }
  if (score === 0) score = Math.floor(makeScore('whole', pl.whole) / 2);
  return score;
}

/**
 * How well a model matches the query (0 = no match). A model-only hit ("activa 6g", "thar") scores its own text; the
 * make and the model together ("honda activa", "maruti swift dzire", in either order) score the weaker of the two
 * parts plus a small bonus; a make-only hit ("honda") scores half, so models named in the query always rank above
 * models that only share the make.
 */
export function scoreIndexItem(item: VehicleIndexItem, query: string): number {
  return scoreWithPlan(item, plan(query));
}

/**
 * The FIND list for a typed query: matches of the scope, best first; ties put current models before discontinued
 * ones, then popular, then the admin's make order and the name. Empty query = no rows (the popular tiles show).
 */
export function searchVehicleIndex(
  items: readonly VehicleIndexItem[],
  query: string,
  scope: VehicleScope = 'all',
  limit = 50,
): VehicleIndexItem[] {
  const pl = plan(query);
  if (pl.whole.q.length === 0) return [];
  return items
    .filter((i) => inScope(i, scope))
    .map((item) => ({ item, score: scoreWithPlan(item, pl) }))
    .filter((r) => r.score > 0)
    .sort(
      (a, b) =>
        b.score - a.score ||
        Number(a.item.discontinued) - Number(b.item.discontinued) ||
        Number(b.item.popular) - Number(a.item.popular) ||
        a.item.sort - b.item.sort ||
        a.item.name.localeCompare(b.item.name),
    )
    .slice(0, limit)
    .map((r) => r.item);
}

/**
 * The popular tiles of a scope: popular current models, the admin's order; "All" mixes the types (`POPULAR_MIX`).
 * `prefer` (the web passes "has a reviewed photo") puts those first, so the tiles show real vehicles where we can.
 */
export function popularVehicles(
  items: readonly VehicleIndexItem[],
  scope: VehicleScope,
  mix: Readonly<Record<VehicleType, number>> = POPULAR_MIX,
  prefer: (i: VehicleIndexItem) => boolean = () => false,
): VehicleIndexItem[] {
  const ordered = items
    .filter((i) => i.popular && !i.discontinued)
    .slice()
    .sort((a, b) => Number(prefer(b)) - Number(prefer(a)) || a.sort - b.sort || a.name.localeCompare(b.name));
  if (scope !== 'all') return ordered.filter((i) => i.type === scope).slice(0, POPULAR_PER_SCOPE);
  const out: VehicleIndexItem[] = [];
  for (const type of ['2W', '3W', '4W'] as const) {
    // One model per make first (variety), then the rest in order.
    const ofType = ordered.filter((i) => i.type === type);
    const seen = new Set<string>();
    const firsts = ofType.filter((i) => (seen.has(i.makeId) ? false : (seen.add(i.makeId), true)));
    const rest = ofType.filter((i) => !firsts.includes(i));
    out.push(...[...firsts, ...rest].slice(0, mix[type]));
  }
  return out;
}

/** Year chips of a model: every year when the span is 8 or fewer, else the last 6 (newest first) and "Other year". */
export function yearChoices(
  m: Pick<VehicleIndexItem, 'yearFrom' | 'yearTo'> | null,
  thisYear: number,
): { years: number[]; other: boolean; min: number; max: number } {
  const max = Math.min(m?.yearTo ?? thisYear, thisYear);
  const min = m ? Math.min(m.yearFrom, max) : 1990;
  const span = max - min + 1;
  const count = m !== null && span <= 8 ? span : 6;
  const years = Array.from({ length: count }, (_, k) => max - k).filter((y) => y >= min);
  return { years, other: m === null || span > 8, min: m ? min : 1990, max: m ? max : thisYear + 1 };
}

/**
 * "Can't find it? Add “honda shine 100” yourself": the make is filled in when the query starts (or ends) with a known
 * make or alias of the type, the rest becomes the model text.
 */
export function customFromQuery(
  query: string,
  makes: readonly Pick<VehicleIndexItem, 'makeId' | 'make' | 'makeHi' | 'makeAliases' | 'type'>[],
): { makeId: string | null; make: string; model: string; type: VehicleType | null } {
  const q = normaliseVehicleText(query);
  const words = q.split(' ').filter(Boolean);
  for (let n = Math.min(3, words.length); n >= 1; n -= 1) {
    const head = words.slice(0, n).join(' ');
    const hit = makes.find((m) =>
      [m.make, m.makeHi ?? '', ...m.makeAliases].some((a) => a !== '' && normaliseVehicleText(a) === head),
    );
    if (hit)
      return {
        makeId: hit.makeId,
        make: hit.make,
        model: query.trim().split(/\s+/).slice(n).join(' ').slice(0, VEHICLE_NAME_MAX.model),
        type: hit.type,
      };
  }
  return { makeId: null, make: '', model: query.trim().slice(0, VEHICLE_NAME_MAX.model), type: null };
}

/** An Indian number plate written with or without spaces ("CG 04 AB 1234", "cg04ab1234", "MH12 1234"). */
const PLATE = /[a-z]{2}\d{1,2}[a-z]{1,3}\d{4}/;

/**
 * True when a typed query may carry personal data (security review 2026-12-08): 5 or more digits in total (a phone
 * number split by spaces, "9876 543 210") or an Indian number plate pattern ("CG 04 AB 1234"). Vehicle names never
 * have that many digits.
 */
export function looksPersonal(query: string): boolean {
  const q = normaliseVehicleText(query);
  if ((q.match(/\p{N}/gu) ?? []).length >= 5) return true;
  return PLATE.test(q.replace(/ /g, ''));
}

/**
 * The no-result query as analytics may carry it: letters and digits only, at most 40 characters; the whole query is
 * dropped (empty) when it looks personal (`looksPersonal`: a phone number or a number plate).
 */
export function analyticsQuery(query: string): string {
  if (looksPersonal(query)) return '';
  return normaliseVehicleText(query)
    .replace(/[^\p{L}\p{N} ]/gu, '')
    .slice(0, 40)
    .trim();
}
