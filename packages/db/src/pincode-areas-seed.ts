import { sql } from 'drizzle-orm';
import { isPincode } from '@mechdost/shared/geo';
import type { Tx } from './repo/orders';
import { num, rowsOf } from './repo/sql-rows';

/**
 * PIN boundary polygons from a GeoJSON file (spec 15 "PIN boundaries"; data and caveats: docs/research/raipur-pincode-map).
 * Loaded with `pnpm db:seed:pincode-areas`, safe to re-run on the launch database:
 * - only PINs that already exist in a LIVE city get a polygon; other PINs in the file are counted and ignored;
 * - several features of one PIN (the Department of Posts file lists some twice) are merged into one MultiPolygon;
 * - a missing row is added; an existing `dop_2025` row is refreshed only with `update` and only when the shape differs;
 * - a row staff replaced (`admin_edited`) is never touched; nothing is ever deleted.
 */
export const DOP_ATTRIBUTION = 'Department of Posts, Government of India, PIN boundaries 2025 (GODL-India)';

export interface PincodeAreaFeature {
  type: 'Feature';
  properties: { pincode?: unknown };
  geometry: { type: string; coordinates: unknown };
}

export interface PincodeAreaFile {
  type: 'FeatureCollection';
  features: PincodeAreaFeature[];
}

export interface PincodeAreaSeedResult {
  inserted: number;
  refreshed: number;
  unchanged: number;
  keptAdmin: number;
  /** PINs in the file that are not in a live city: ignored. */
  notInLiveCity: string[];
  /** Active live-city PINs the file has no polygon for (a person collects these; research README). */
  withoutPolygon: string[];
}

const LOCK = sql`select pg_advisory_xact_lock(hashtextextended('seed:pincode-areas', 0))`;

/** Every problem in the file, by feature; an empty list means it can be loaded. */
export function pincodeAreaFileProblems(f: PincodeAreaFile): string[] {
  const problems: string[] = [];
  if (f.type !== 'FeatureCollection' || !Array.isArray(f.features)) return ['not a FeatureCollection'];
  f.features.forEach((feature, i) => {
    const at = `feature ${String(i + 1)}`;
    const pin = feature.properties.pincode;
    if (typeof pin !== 'string' || !isPincode(pin)) problems.push(`${at}: PIN code property`);
    const type = feature.geometry.type;
    if (type !== 'Polygon' && type !== 'MultiPolygon')
      problems.push(`${at}: geometry must be a (Multi)Polygon`);
  });
  return problems;
}

function groupByPin(f: PincodeAreaFile): Map<string, { type: string; coordinates: unknown }[]> {
  const byPin = new Map<string, { type: string; coordinates: unknown }[]>();
  for (const feature of f.features) {
    const pin = String(feature.properties.pincode);
    byPin.set(pin, [...(byPin.get(pin) ?? []), feature.geometry]);
  }
  return byPin;
}

export async function upsertPincodeAreas(
  db: Tx,
  f: PincodeAreaFile,
  options: { update: boolean },
): Promise<PincodeAreaSeedResult> {
  const problems = pincodeAreaFileProblems(f);
  if (problems.length > 0) throw new Error(`PIN area file refused: ${problems.join('; ')}`);
  return db.transaction(async (tx) => {
    await tx.execute(LOCK);
    const result: PincodeAreaSeedResult = {
      inserted: 0,
      refreshed: 0,
      unchanged: 0,
      keptAdmin: 0,
      notInLiveCity: [],
      withoutPolygon: [],
    };
    for (const [pincode, geometries] of groupByPin(f)) {
      const [pin] = rowsOf<{ city_id: string }>(
        await tx.execute(sql`
          select p.city_id from pincodes p join cities c on c.id = p.city_id and c.status = 'live'
          where p.pincode = ${pincode}`),
      );
      if (!pin) {
        result.notInLiveCity.push(pincode);
        continue;
      }
      const collection = JSON.stringify({ type: 'GeometryCollection', geometries });
      const shape = sql`ST_SetSRID(ST_Multi(ST_CollectionExtract(ST_MakeValid(ST_UnaryUnion(ST_GeomFromGeoJSON(${collection}::text))), 3)), 4326)`;
      const [existing] = rowsOf<{ source: string; admin_edited: boolean; same: boolean }>(
        await tx.execute(sql`
          select source, admin_edited, ST_Equals(geom, ${shape}) as same from pincode_areas where pincode = ${pincode}`),
      );
      if (!existing) {
        await tx.execute(sql`
          insert into pincode_areas (pincode, city_id, geom, source, attribution)
          values (${pincode}, ${pin.city_id}, ${shape}, 'dop_2025', ${DOP_ATTRIBUTION})`);
        result.inserted++;
      } else if (existing.admin_edited) {
        result.keptAdmin++;
      } else if (existing.same || !options.update) {
        result.unchanged++;
      } else {
        const rows = rowsOf<{ version: unknown }>(
          await tx.execute(sql`
            update pincode_areas set geom = ${shape}, attribution = ${DOP_ATTRIBUTION}, active = true
            where pincode = ${pincode} and not admin_edited returning version`),
        );
        result.refreshed += rows.length > 0 ? 1 : 0;
        if (rows.length === 0) result.keptAdmin++;
      }
    }
    const missing = rowsOf<{ pincode: string }>(
      await tx.execute(sql`
        select p.pincode from pincodes p join cities c on c.id = p.city_id and c.status = 'live'
        where p.active and not exists (select 1 from pincode_areas a where a.pincode = p.pincode)
        order by p.pincode`),
    );
    result.withoutPolygon = missing.map((r) => r.pincode);
    return result;
  });
}

/** How many polygons are stored (a quick check for the seed's report and tests). */
export async function countPincodeAreas(db: Tx): Promise<number> {
  const [row] = rowsOf<{ n: unknown }>(await db.execute(sql`select count(*) as n from pincode_areas`));
  return row ? num(row.n) : 0;
}
