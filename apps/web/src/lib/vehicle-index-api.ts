import type { VehicleFuel } from '@mechdost/shared/account';
import { VEHICLE_BODIES, type VehicleBody } from '@mechdost/shared/vehicle-catalogue';
import type { VehicleIndexItem } from '@mechdost/shared/vehicle-index';
import type { VehicleType } from '@mechdost/shared/vehicles';

/**
 * The one-search vehicle index for "Add vehicle" (`GET /v1/vehicles/index`, founder 2026-12-08). Fetched once per page
 * view (module cache; the API, the CDN and the browser cache it for minutes) and searched in the browser. The browser
 * demo has no API: it loads a built-in list of the popular and photographed models (`content/vehicle-index-demo.json`,
 * generated from the seed catalogue) through a dynamic import, so it never weighs on a real build's first load.
 * No Zod in the browser (spec 16 JS budget): a row that fails the hand-written guard is dropped.
 */
const API = (process.env.NEXT_PUBLIC_API_URL ?? '').replace(/\/$/, '');
const FUELS: readonly string[] = ['petrol', 'diesel', 'cng_lpg', 'hybrid', 'electric'];
const TYPES: readonly string[] = ['2W', '3W', '4W'];
const BODIES: readonly string[] = VEHICLE_BODIES;

export type IndexResult = { ok: true; items: VehicleIndexItem[] } | { ok: false };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const strings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
const strOrNull = (v: unknown) => (typeof v === 'string' ? v : null);

export function toIndexItem(v: unknown): VehicleIndexItem | null {
  if (!isRecord(v)) return null;
  const { id, slug, makeId, make, name, type, body, yearFrom } = v;
  if (
    typeof id !== 'string' ||
    typeof slug !== 'string' ||
    typeof makeId !== 'string' ||
    typeof make !== 'string' ||
    typeof name !== 'string' ||
    typeof type !== 'string' ||
    !TYPES.includes(type) ||
    typeof body !== 'string' ||
    !BODIES.includes(body) ||
    typeof yearFrom !== 'number'
  )
    return null;
  return {
    id,
    slug,
    makeId,
    make,
    makeHi: strOrNull(v.makeHi),
    makeAliases: strings(v.makeAliases),
    name,
    nameHi: strOrNull(v.nameHi),
    aliases: strings(v.aliases),
    type: type as VehicleType,
    body: body as VehicleBody,
    fuels: strings(v.fuels).filter((f): f is VehicleFuel => FUELS.includes(f)),
    yearFrom,
    yearTo: typeof v.yearTo === 'number' ? v.yearTo : null,
    yearsApprox: v.yearsApprox === true,
    discontinued: v.discontinued === true,
    popular: v.popular === true,
    sort: typeof v.sort === 'number' ? v.sort : 1000,
  };
}

function itemsOf(body: unknown): VehicleIndexItem[] | null {
  if (!isRecord(body) || !Array.isArray(body.items)) return null;
  return body.items.map(toIndexItem).filter((x): x is VehicleIndexItem => x !== null);
}

let cached: Promise<IndexResult> | null = null;

/** The whole index, once per page view; a failed load is forgotten so the next open tries again. */
export function fetchVehicleIndex(): Promise<IndexResult> {
  if (cached) return cached;
  const p: Promise<IndexResult> = (async () => {
    try {
      if (!API) {
        const demo: unknown = (await import('@/content/vehicle-index-demo.json')).default;
        const items = itemsOf(demo);
        return items ? { ok: true, items } : { ok: false };
      }
      const res = await fetch(`${API}/v1/vehicles/index`);
      if (!res.ok) return { ok: false };
      const items = itemsOf(await res.json());
      return items ? { ok: true, items } : { ok: false };
    } catch {
      return { ok: false };
    }
  })();
  void p.then((r) => {
    if (!r.ok) cached = null;
  });
  cached = p;
  return p;
}

/** Warm the index on the "Add vehicle" button's pointer-down (design § 1.6). */
export function prefetchVehicleIndex(): void {
  void fetchVehicleIndex();
}
