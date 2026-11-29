import { eq, sql } from 'drizzle-orm';
import {
  isPincode,
  PINCODE_AREA_MAX_PARTS,
  PINCODE_BORDER_M,
  type PincodeAreaSource,
} from '@mechdost/shared/geo';
import { auditLog, cities } from '../schema';
import { ConflictError, NotFoundError, ValidationError } from './errors';
import type { Tx } from './orders';
import { findNearestPincodes } from './pincode-near';
import { num, numOrNull, rowsOf } from './sql-rows';

/**
 * PIN boundary polygons (spec 15 "PIN boundaries", founder 2026-11-29). `locatePincodeAreas` answers "which PIN is
 * this point in?" with `ST_Contains`; because the Department of Posts polygons are simplified (coarse edges), a point
 * within `PINCODE_BORDER_M` of an edge is never auto-filled: the polygon's PIN comes back first among the choices.
 * Staff can replace one PIN's polygon with an uploaded GeoJSON (validated in PostGIS, city-scoped, audited,
 * compare-and-set on `version`). Rows are never deleted. Coordinates are never stored.
 */
export interface AreaHit {
  pincode: string;
  area: string | null;
  /** 0 inside the polygon, else the metres to its edge. */
  distanceM: number;
}

export interface AreaLookup {
  /** Set only when the point is inside exactly one polygon and well clear of every edge. */
  exact: AreaHit | null;
  /** Inside the polygon first, then neighbours within the border distance; empty away from every edge. */
  candidates: AreaHit[];
}

interface HitRow {
  pincode: string;
  inside: boolean;
  dist_m: number;
  edge_m: number;
  area: string | null;
}

/** Pure decision on the rows near a point (exported for unit tests). */
export function classifyAreaHits(rows: HitRow[], borderM: number = PINCODE_BORDER_M): AreaLookup {
  const hit = (r: HitRow): AreaHit => ({
    pincode: r.pincode,
    area: r.area,
    distanceM: r.inside ? 0 : Math.round(r.dist_m),
  });
  const inside = rows.filter((r) => r.inside);
  const [only] = inside;
  if (only && inside.length === 1 && only.edge_m > borderM) return { exact: hit(only), candidates: [] };
  const near = rows
    .filter((r) => !r.inside && r.dist_m <= borderM)
    .sort((a, b) => a.dist_m - b.dist_m || a.pincode.localeCompare(b.pincode));
  const first = inside.sort((a, b) => b.edge_m - a.edge_m || a.pincode.localeCompare(b.pincode));
  return { exact: null, candidates: [...first, ...near].map(hit) };
}

/** Boundary lookup for a point in the page language (Hindi falls back to English). Read-only; public reference data. */
export async function locatePincodeAreas(
  db: Tx,
  input: { lat: number; lng: number; locale: 'en' | 'hi' },
): Promise<AreaLookup> {
  const pt = sql`ST_SetSRID(ST_MakePoint(${input.lng}, ${input.lat}), 4326)`;
  const rows = rowsOf<{
    pincode: string;
    locality: string | null;
    locality_hi: string | null;
    inside: boolean;
    dist_m: unknown;
    edge_m: unknown;
  }>(
    await db.execute(sql`
      select a.pincode, p.locality, p.locality_hi, ST_Contains(a.geom, ${pt}) as inside,
        ST_Distance(a.geom::geography, ${pt}::geography) as dist_m,
        ST_Distance(ST_Boundary(a.geom)::geography, ${pt}::geography) as edge_m
      from pincode_areas a
      join pincodes p on p.pincode = a.pincode and p.active
      join cities c on c.id = a.city_id and c.status = 'live'
      where a.active and a.geom && ST_Expand(${pt}, 0.005)`),
  );
  return classifyAreaHits(
    rows.map((r) => ({
      pincode: r.pincode,
      inside: r.inside,
      dist_m: num(r.dist_m),
      edge_m: num(r.edge_m),
      area: input.locale === 'hi' ? (r.locality_hi ?? r.locality) : r.locality,
    })),
  );
}

export interface CityPincodeArea {
  pincode: string;
  areaEn: string | null;
  areaHi: string | null;
  hasPolygon: boolean;
  source: PincodeAreaSource | null;
  attribution: string | null;
  adminEdited: boolean;
  active: boolean;
  /** Square kilometres, for a sanity check against the neighbours. */
  areaKm2: number | null;
  /** The row's `version` for the next replacement; null while the PIN has no polygon. */
  version: number | null;
  updatedAt: Date | null;
}

/** Every PIN of a city with or without a polygon, by PIN. A city has tens of PINs, so no paging. */
export async function listCityPincodeAreas(
  db: Tx,
  cityId: string,
): Promise<{ city: { code: string; name: string; nameHi: string | null }; areas: CityPincodeArea[] }> {
  const [city] = await db
    .select({ code: cities.code, name: cities.name, nameHi: cities.nameHi })
    .from(cities)
    .where(eq(cities.id, cityId))
    .limit(1);
  if (!city) throw new NotFoundError('City not found');
  const rows = rowsOf<{
    pincode: string;
    locality: string | null;
    locality_hi: string | null;
    source: PincodeAreaSource | null;
    attribution: string | null;
    admin_edited: boolean | null;
    area_active: boolean | null;
    km2: unknown;
    version: unknown;
    updated_at: Date | string | null;
  }>(
    await db.execute(sql`
      select p.pincode, p.locality, p.locality_hi, a.source, a.attribution, a.admin_edited, a.active as area_active,
        case when a.pincode is null then null else ST_Area(a.geom::geography) / 1000000 end as km2,
        a.version, a.updated_at
      from pincodes p
      left join pincode_areas a on a.pincode = p.pincode
      where p.city_id = ${cityId}
      order by p.pincode`),
  );
  return {
    city,
    areas: rows.map((r) => ({
      pincode: r.pincode,
      areaEn: r.locality,
      areaHi: r.locality_hi,
      hasPolygon: r.source !== null,
      source: r.source,
      attribution: r.attribution,
      adminEdited: r.admin_edited ?? false,
      active: r.area_active ?? false,
      areaKm2: numOrNull(r.km2) === null ? null : Math.round(num(r.km2) * 100) / 100,
      version: numOrNull(r.version),
      updatedAt: r.updated_at === null ? null : new Date(r.updated_at),
    })),
  };
}

/** Largest believable PIN area (square kilometres): catches a state outline pasted by mistake. */
export const PINCODE_AREA_MAX_KM2 = 2000;
export const PINCODE_AREA_MIN_M2 = 10_000;
const UPLOAD_ATTRIBUTION = 'Uploaded by MechDost staff';

/**
 * Replace (or add) one PIN's polygon with a GeoJSON geometry, Feature or single-feature FeatureCollection. The
 * geometry is repaired with `ST_MakeValid`, cut to polygons, then must be valid, of a believable size, with at most
 * `PINCODE_AREA_MAX_PARTS` parts, and lie inside the city's service radius (`cities.radius_km` around its centre).
 * `expectedVersion` is the row's version, or null to add the first polygon of a PIN (409 when one appeared meanwhile).
 */
export async function replacePincodeArea(
  db: Tx,
  input: {
    cityId: string;
    pincode: string;
    geojson: string;
    expectedVersion: number | null;
    staffUserId: string;
  },
): Promise<{ pincode: string; version: number; areaKm2: number }> {
  if (!isPincode(input.pincode)) throw new NotFoundError('PIN code not found');
  const geojson = geometryText(input.geojson);
  return db.transaction(async (tx) => {
    const [own] = rowsOf<{ pincode: string }>(
      await tx.execute(
        sql`select pincode from pincodes where pincode = ${input.pincode} and city_id = ${input.cityId} for update`,
      ),
    );
    if (!own) throw new NotFoundError('PIN code not found');
    const shape = await shapeOf(tx, geojson, input.cityId);
    const [before] = rowsOf<{ version: unknown; source: string }>(
      await tx.execute(
        sql`select version, source from pincode_areas where pincode = ${input.pincode} for update`,
      ),
    );
    if (!before && input.expectedVersion !== null) throw stale();
    if (before && num(before.version) !== input.expectedVersion) throw stale();
    const km2 = checkShape(shape);
    const g = sql`ST_SetSRID(ST_Multi(ST_CollectionExtract(ST_MakeValid(ST_GeomFromGeoJSON(${geojson}::text)), 3)), 4326)`;
    const rows = rowsOf<{ version: unknown }>(
      before
        ? await tx.execute(sql`
            update pincode_areas set geom = ${g}, source = 'admin', admin_edited = true, attribution = ${UPLOAD_ATTRIBUTION},
              active = true, created_by = ${input.staffUserId}
            where pincode = ${input.pincode} and city_id = ${input.cityId} and version = ${input.expectedVersion ?? 0}
            returning version`)
        : await tx.execute(sql`
            insert into pincode_areas (pincode, city_id, geom, source, admin_edited, attribution, created_by)
            values (${input.pincode}, ${input.cityId}, ${g}, 'admin', true, ${UPLOAD_ATTRIBUTION}, ${input.staffUserId})
            returning version`),
    );
    const [row] = rows;
    if (!row) throw stale();
    const version = num(row.version);
    await tx.insert(auditLog).values({
      actorUserId: input.staffUserId,
      actorRole: 'staff',
      action: 'pincode_area.replaced',
      entity: 'pincode_area',
      entityId: input.pincode,
      before: before ? { version: num(before.version), source: before.source } : null,
      after: { source: 'admin', areaKm2: km2, parts: shape?.parts ?? 0, version },
    });
    return { pincode: input.pincode, version, areaKm2: km2 };
  });
}

const stale = () =>
  new ConflictError('Someone else changed this PIN area; reload and try again', 'STALE_PINCODE_AREA');
const bad = (message: string, code: string) => new ValidationError(message, code);

/** GeoJSON in, the bare geometry as JSON text out (Feature and one-feature collections accepted). */
function geometryText(raw: string): string {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw bad('This is not valid GeoJSON', 'PINCODE_AREA_GEOJSON');
  }
  const pick = (v: unknown): unknown => {
    if (typeof v !== 'object' || v === null) return null;
    const o = v as { type?: unknown; geometry?: unknown; features?: unknown };
    if (o.type === 'Feature') return o.geometry;
    if (o.type === 'FeatureCollection' && Array.isArray(o.features) && o.features.length === 1)
      return pick(o.features[0]);
    return v;
  };
  const geometry = pick(value) as { type?: unknown; coordinates?: unknown } | null;
  if (
    !geometry ||
    (geometry.type !== 'Polygon' && geometry.type !== 'MultiPolygon') ||
    !Array.isArray(geometry.coordinates)
  )
    throw bad('Upload one Polygon or MultiPolygon (a Feature is fine)', 'PINCODE_AREA_GEOJSON');
  return JSON.stringify({ type: geometry.type, coordinates: geometry.coordinates });
}

interface Shape {
  parsed: boolean;
  parts: number;
  valid: boolean;
  m2: number;
  inCity: boolean;
}

/** Parse and measure the geometry inside a savepoint: a PostGIS parse error must not abort the outer transaction. */
async function shapeOf(tx: Tx, geojson: string, cityId: string): Promise<Shape | undefined> {
  try {
    return await tx.transaction(async (sp) => {
      const [r] = rowsOf<{ parts: unknown; valid: boolean; m2: unknown; in_city: boolean | null }>(
        await sp.execute(sql`
        with g as (
          select ST_SetSRID(ST_Multi(ST_CollectionExtract(ST_MakeValid(ST_GeomFromGeoJSON(${geojson}::text)), 3)), 4326) as geom
        )
        select ST_NumGeometries(g.geom) as parts, ST_IsValid(g.geom) and not ST_IsEmpty(g.geom) as valid,
          ST_Area(g.geom::geography) as m2,
          (select ST_Covers(ST_Buffer(c.centroid, c.radius_km * 1000.0)::geometry, g.geom)
             from cities c where c.id = ${cityId}) as in_city
        from g`),
      );
      if (!r) return undefined;
      return { parsed: true, parts: num(r.parts), valid: r.valid, m2: num(r.m2), inCity: r.in_city ?? false };
    });
  } catch {
    return undefined;
  }
}

function checkShape(shape: Shape | undefined): number {
  if (!shape?.parsed) throw bad('This is not valid GeoJSON', 'PINCODE_AREA_GEOJSON');
  if (!shape.valid || shape.parts < 1)
    throw bad('The outline is not a valid area (it crosses itself)', 'PINCODE_AREA_INVALID');
  if (shape.parts > PINCODE_AREA_MAX_PARTS) throw bad('Too many separate parts', 'PINCODE_AREA_PARTS');
  if (shape.m2 < PINCODE_AREA_MIN_M2 || shape.m2 > PINCODE_AREA_MAX_KM2 * 1_000_000)
    throw bad('The area is too small or too large for a PIN code', 'PINCODE_AREA_SIZE');
  if (!shape.inCity) throw bad('The outline is outside this city', 'PINCODE_AREA_OUTSIDE_CITY');
  return Math.round((shape.m2 / 1_000_000) * 100) / 100;
}

export interface PincodeAt {
  /** False when the point is outside every live city's PINs (the caller falls back to its geocoder). */
  served: boolean;
  /** The PIN to fill in: the point is inside exactly one polygon, clear of its edges. */
  exact: { pincode: string; area: string | null } | null;
  /** When not exact: the choices, the polygon's PIN first, then the nearest centroids (no repeats). */
  nearest: AreaHit[];
}

/**
 * "Use my location" (spec 06): the polygon answer when it is certain, else the choice list with the polygon
 * candidate(s) first and the nearest PIN centroids after them. Falls back to the centroid shortlist alone for a PIN
 * with no polygon yet (the 2025 file lacks a few) or a point outside every polygon.
 */
export async function resolvePincodeAt(
  db: Tx,
  input: { lat: number; lng: number; locale: 'en' | 'hi'; limit: number; maxM: number },
): Promise<PincodeAt> {
  const hit = await locatePincodeAreas(db, input);
  if (hit.exact)
    return { served: true, exact: { pincode: hit.exact.pincode, area: hit.exact.area }, nearest: [] };
  const centroids = await findNearestPincodes(db, input);
  const seen = new Set(hit.candidates.map((c) => c.pincode));
  const nearest = [...hit.candidates, ...centroids.filter((c) => !seen.has(c.pincode))].slice(0, input.limit);
  return { served: nearest.length > 0, exact: null, nearest };
}

/** The PINs of a city that have no polygon yet (for the console summary and the seed report). */
export async function pincodesWithoutArea(db: Tx, cityId: string): Promise<string[]> {
  const rows = rowsOf<{ pincode: string }>(
    await db.execute(sql`
      select p.pincode from pincodes p
      where p.city_id = ${cityId} and p.active
        and not exists (select 1 from pincode_areas a where a.pincode = p.pincode and a.active)
      order by p.pincode`),
  );
  return rows.map((r) => r.pincode);
}
