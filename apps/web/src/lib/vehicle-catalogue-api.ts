import type { VehicleFuel } from '@mechdost/shared/account';
import type { CatalogueMake, CatalogueModel } from '@mechdost/shared/vehicle-catalogue';
import type { VehicleType } from '@mechdost/shared/vehicles';

/**
 * The vehicle picker's lists from the public API (`GET /v1/vehicles/makes|models`, founder 2026-12-01). No Zod in the
 * browser (spec 16 JS budget): small hand-written guards check the shape, and a row that fails is dropped. One fetch
 * per list per page view (module cache); the API and the CDN cache the answers for minutes.
 */
const API = (process.env.NEXT_PUBLIC_API_URL ?? '').replace(/\/$/, '');
const FUELS: readonly string[] = ['petrol', 'diesel', 'cng_lpg', 'hybrid', 'electric'];

/** False in the browser demo (no API): the picker then offers two text fields without an error note. */
export const VEHICLE_LIST_ONLINE = API.length > 0;

export type ListResult<T> = { ok: true; items: T[] } | { ok: false };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const strings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];

function toMake(v: unknown): CatalogueMake | null {
  if (!isRecord(v) || typeof v.id !== 'string' || typeof v.name !== 'string') return null;
  return {
    id: v.id,
    name: v.name,
    nameHi: typeof v.nameHi === 'string' ? v.nameHi : null,
    aliases: strings(v.aliases),
    popular: v.popular === true,
  };
}

function toModel(v: unknown): CatalogueModel | null {
  if (!isRecord(v) || typeof v.id !== 'string' || typeof v.name !== 'string') return null;
  if (typeof v.yearFrom !== 'number' || typeof v.body !== 'string') return null;
  return {
    id: v.id,
    name: v.name,
    nameHi: typeof v.nameHi === 'string' ? v.nameHi : null,
    aliases: strings(v.aliases),
    body: v.body as CatalogueModel['body'],
    fuels: strings(v.fuels).filter((f): f is VehicleFuel => FUELS.includes(f)),
    yearFrom: v.yearFrom,
    yearTo: typeof v.yearTo === 'number' ? v.yearTo : null,
    yearsApprox: v.yearsApprox === true,
    popular: v.popular === true,
  };
}

const cache = new Map<string, Promise<ListResult<unknown>>>();

function load<T>(path: string, map: (v: unknown) => T | null): Promise<ListResult<T>> {
  const hit = cache.get(path);
  if (hit) return hit as Promise<ListResult<T>>;
  const p: Promise<ListResult<T>> = (async () => {
    if (!API) return { ok: false };
    try {
      const res = await fetch(`${API}/v1${path}`);
      if (!res.ok) return { ok: false };
      const body: unknown = await res.json();
      if (!isRecord(body) || !Array.isArray(body.items)) return { ok: false };
      return { ok: true, items: body.items.map(map).filter((x): x is T => x !== null) };
    } catch {
      return { ok: false };
    }
  })();
  // A failed load is forgotten, so the next open tries again.
  void p.then((r) => {
    if (!r.ok) cache.delete(path);
  });
  cache.set(path, p);
  return p;
}

export function fetchVehicleMakes(type: VehicleType): Promise<ListResult<CatalogueMake>> {
  return load(`/vehicles/makes?type=${type}`, toMake);
}

export function fetchVehicleModels(makeId: string, type: VehicleType): Promise<ListResult<CatalogueModel>> {
  return load(`/vehicles/models?type=${type}&makeId=${encodeURIComponent(makeId)}`, toModel);
}
