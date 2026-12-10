import { eq, inArray, sql } from 'drizzle-orm';
import { DEVANAGARI_RE, inIndia, isPincode, PINCODE_AREA_MAX, PINCODE_AREA_MIN } from '@mechdost/shared/geo';
import type { Tx } from './repo/orders';
import * as s from './schema';

/**
 * Every Chhattisgarh PIN code, so the whole state can order (decision 2026-12-09 "Open Chhattisgarh"). Source:
 * India Post's All India Pincode Directory on data.gov.in (GODL-India), see `seed/cg-pincodes.json` and
 * docs/research/cg-pincodes.md. Loaded with `pnpm db:seed:cg-pincodes`, safe to re-run on the launch database:
 * - ADD-ONLY: a PIN already in the database (any city, any source) is never touched, so Raipur's local PIN codes and
 *   every admin edit stay exactly as they are;
 * - a new PIN is added `remote`: active, `city_id` NULL (no city serves it), `fulfilment_city_id` = the fulfilment city
 *   (Raipur for now), area name = its district in English and Hindi, centroid = the median of its post offices;
 * - nothing is ever deleted or switched off; one transaction under an advisory lock.
 * A future city claims PIN codes by setting `city_id` and `served_mode = 'local'` (spec 15).
 */
export interface CgPincodeFile {
  source: { name: string; publisher: string; url: string; licence: string; rows: string };
  /** Republished copies and snapshots that corroborate the PIN list (provenance only, never read by the seed). */
  alsoFrom?: { name: string; url: string; licence: string; checked: string }[];
  state: { code: string; name: string; nameHi: string; gstStateCode: string };
  fulfilmentCityCode: string;
  districts: { key: string; en: string; hi: string }[];
  pincodes: {
    pincode: string;
    district: string;
    lat: number;
    lng: number;
    centroid: 'offices' | 'district';
  }[];
}

export interface CgSeedResult {
  inserted: number;
  existing: number;
}

const LOCK = sql`select pg_advisory_xact_lock(hashtextextended('seed:cg-pincodes', 0))`;

/** Every problem in the file; an empty list means it can be loaded. */
export function cgFileProblems(f: CgPincodeFile): string[] {
  const problems: string[] = [];
  const districts = new Map(f.districts.map((d) => [d.key, d]));
  const areaOk = (v: string) =>
    v.trim() === v && v.length >= PINCODE_AREA_MIN && v.length <= PINCODE_AREA_MAX;
  for (const d of f.districts) {
    if (!areaOk(d.en)) problems.push(`district ${d.key}: English name`);
    if (!areaOk(d.hi) || !DEVANAGARI_RE.test(d.hi)) problems.push(`district ${d.key}: Hindi name`);
  }
  const seen = new Set<string>();
  f.pincodes.forEach((p, i) => {
    const at = `row ${String(i + 1)} (${p.pincode})`;
    if (!isPincode(p.pincode)) problems.push(`${at}: PIN format`);
    if (seen.has(p.pincode)) problems.push(`${at}: duplicate PIN`);
    seen.add(p.pincode);
    if (!districts.has(p.district)) problems.push(`${at}: unknown district ${p.district}`);
    if (!inIndia(p.lat, p.lng)) problems.push(`${at}: coordinates outside India`);
  });
  return problems;
}

export async function upsertCgPincodes(db: Tx, f: CgPincodeFile): Promise<CgSeedResult> {
  const problems = cgFileProblems(f);
  if (problems.length > 0) throw new Error(`CG PIN code file refused: ${problems.join('; ')}`);
  return db.transaction(async (tx) => {
    await tx.execute(LOCK);
    const [state] = await tx
      .select({ id: s.states.id })
      .from(s.states)
      .where(eq(s.states.code, f.state.code));
    if (!state)
      throw new Error(`CG PIN seed: state ${f.state.code} missing (run pnpm db:seed:pincodes first)`);
    const [city] = await tx
      .select({ id: s.cities.id })
      .from(s.cities)
      .where(eq(s.cities.code, f.fulfilmentCityCode));
    if (!city) throw new Error(`CG PIN seed: fulfilment city ${f.fulfilmentCityCode} missing`);
    const have = new Set(
      (
        await tx
          .select({ pincode: s.pincodes.pincode })
          .from(s.pincodes)
          .where(
            inArray(
              s.pincodes.pincode,
              f.pincodes.map((p) => p.pincode),
            ),
          )
      ).map((r) => r.pincode),
    );
    const districts = new Map(f.districts.map((d) => [d.key, d]));
    const fresh = f.pincodes.filter((p) => !have.has(p.pincode));
    for (const p of fresh) {
      const d = districts.get(p.district);
      if (!d) continue;
      await tx.insert(s.pincodes).values({
        pincode: p.pincode,
        stateId: state.id,
        cityId: null,
        fulfilmentCityId: city.id,
        servedMode: 'remote',
        district: d.en,
        locality: d.en,
        localityHi: d.hi,
        centroid: { lng: p.lng, lat: p.lat },
        active: true,
        source: 'seed',
      });
      await tx.insert(s.auditLog).values({
        actorUserId: null,
        actorRole: 'system',
        action: 'pincode.seeded_remote',
        entity: 'pincode',
        entityId: p.pincode,
        before: null,
        after: { district: d.en, lat: p.lat, lng: p.lng, fulfilmentCity: f.fulfilmentCityCode },
      });
    }
    return { inserted: fresh.length, existing: f.pincodes.length - fresh.length };
  });
}
