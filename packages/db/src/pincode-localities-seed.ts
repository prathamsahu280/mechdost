import { and, eq, sql } from 'drizzle-orm';
import { DEVANAGARI_RE, isPincode } from '@mechdost/shared/geo';
import {
  LOCALITY_HI_SOURCES,
  LOCALITY_KINDS,
  LOCALITY_NAME_MAX,
  LOCALITY_SOURCES,
  LOCALITY_VIA,
  localityStoredKeys,
} from '@mechdost/shared/locality';
import type { Tx } from './repo/orders';
import * as s from './schema';

/**
 * Area names for PIN codes (spec 15 "Area names", founder 2026-12-13). Data and licences: `seed/pincode-localities.json`
 * (built by `scripts/build-pincode-localities.py` from the India Post 2026 directory, GODL-India, our Raipur seed and
 * curated aliases). Loaded with `pnpm db:seed:pincode-localities`, safe to re-run on the launch database:
 * - ADD-ONLY: a row (same PIN and folded name) already there is left alone unless `update`, which refreshes only rows
 *   no admin edited; nothing is ever deleted;
 * - a PIN that is not in the `pincodes` table is reported and skipped (the foreign key would refuse it);
 * - one transaction under an advisory lock.
 */
export interface LocalityRow {
  pincode: string;
  nameEn: string;
  nameHi?: string;
  nameHiSource?: string;
  kind: string;
  officeType?: string;
  rank: number;
  source: string;
  lat?: number;
  lng?: number;
  via?: string;
}

export interface LocalityFile {
  localities: LocalityRow[];
}

export interface LocalitySeedResult {
  inserted: number;
  refreshed: number;
  unchanged: number;
  /** PINs in the file that are not in the pincodes table. */
  unknownPincodes: string[];
}

const LOCK = sql`select pg_advisory_xact_lock(hashtextextended('seed:pincode-localities', 0))`;
const CHUNK = 500;

/** Every problem in the file, by row; an empty list means it can be loaded. */
export function localityFileProblems(f: LocalityFile, knownPincodes?: ReadonlySet<string>): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  f.localities.forEach((r, i) => {
    const at = `row ${String(i + 1)} (${r.pincode} ${r.nameEn})`;
    if (!isPincode(r.pincode)) problems.push(`${at}: PIN format`);
    if (knownPincodes && !knownPincodes.has(r.pincode)) problems.push(`${at}: PIN not in the pincodes table`);
    if (r.nameEn.trim() !== r.nameEn || r.nameEn.length < 2 || r.nameEn.length > LOCALITY_NAME_MAX)
      problems.push(`${at}: English name`);
    if (r.nameHi !== undefined && !DEVANAGARI_RE.test(r.nameHi))
      problems.push(`${at}: Hindi name has no Devanagari`);
    if ((r.nameHi === undefined) !== (r.nameHiSource === undefined))
      problems.push(`${at}: Hindi name and source go together`);
    if (r.nameHiSource !== undefined && !(LOCALITY_HI_SOURCES as readonly string[]).includes(r.nameHiSource))
      problems.push(`${at}: Hindi source`);
    if (!(LOCALITY_KINDS as readonly string[]).includes(r.kind)) problems.push(`${at}: kind`);
    if (!(LOCALITY_SOURCES as readonly string[]).includes(r.source)) problems.push(`${at}: source`);
    if (r.via !== undefined && !(LOCALITY_VIA as readonly string[]).includes(r.via))
      problems.push(`${at}: via`);
    if ((r.kind === 'post_office') !== (r.officeType !== undefined)) problems.push(`${at}: office type`);
    if ((r.lat === undefined) !== (r.lng === undefined)) problems.push(`${at}: lat and lng go together`);
    const key = `${r.pincode}|${localityStoredKeys(r.nameEn, null).keyEn}`;
    if (seen.has(key)) problems.push(`${at}: duplicate name for this PIN`);
    seen.add(key);
  });
  return problems;
}

export async function upsertLocalities(
  db: Tx,
  f: LocalityFile,
  opts: { update: boolean },
): Promise<LocalitySeedResult> {
  const known = new Set(
    (await db.select({ pincode: s.pincodes.pincode }).from(s.pincodes)).map((r) => r.pincode),
  );
  const unknown = [...new Set(f.localities.map((r) => r.pincode).filter((p) => !known.has(p)))].sort();
  const rows = f.localities.filter((r) => known.has(r.pincode));
  const result: LocalitySeedResult = { inserted: 0, refreshed: 0, unchanged: 0, unknownPincodes: unknown };
  await db.execute(LOCK);
  for (let at = 0; at < rows.length; at += CHUNK) {
    const batch = rows.slice(at, at + CHUNK).map((r) => {
      const k = localityStoredKeys(r.nameEn, r.nameHi ?? null);
      return {
        pincode: r.pincode,
        nameEn: r.nameEn,
        nameHi: r.nameHi ?? null,
        nameHiSource: r.nameHiSource ?? null,
        kind: r.kind,
        officeType: r.officeType ?? null,
        rank: r.rank,
        source: r.source,
        lat: r.lat ?? null,
        lng: r.lng ?? null,
        via: r.via ?? null,
        keyEn: k.keyEn,
        wordsEn: k.wordsEn,
        keyHi: k.keyHi,
        wordsHi: k.wordsHi,
      };
    });
    const fresh = await db
      .insert(s.pincodeLocalities)
      .values(batch)
      .onConflictDoNothing({ target: [s.pincodeLocalities.pincode, s.pincodeLocalities.keyEn] })
      .returning({ id: s.pincodeLocalities.id });
    result.inserted += fresh.length;
    const existing = batch.length - fresh.length;
    if (!opts.update) {
      result.unchanged += existing;
      continue;
    }
    let refreshed = 0;
    for (const b of batch) {
      const changed = await db
        .update(s.pincodeLocalities)
        .set({ ...b })
        .where(
          and(
            eq(s.pincodeLocalities.pincode, b.pincode),
            eq(s.pincodeLocalities.keyEn, b.keyEn),
            eq(s.pincodeLocalities.adminEdited, false),
            sql`(${s.pincodeLocalities.nameEn}, ${s.pincodeLocalities.nameHi}, ${s.pincodeLocalities.rank}, ${s.pincodeLocalities.kind}) is distinct from (${b.nameEn}, ${b.nameHi}, ${b.rank}, ${b.kind})`,
          ),
        )
        .returning({ id: s.pincodeLocalities.id });
      refreshed += changed.length;
    }
    result.refreshed += refreshed;
    result.unchanged += existing - refreshed;
  }
  return result;
}
