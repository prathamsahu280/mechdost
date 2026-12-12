import { sql } from 'drizzle-orm';
import {
  LOCALITY_LIMIT_DEFAULT,
  LOCALITY_LIMIT_MAX,
  localityQueryKeys,
  type LocalityKind,
} from '@mechdost/shared/locality';
import type { Tx } from './orders';
import { rowsOf } from './sql-rows';

/**
 * Area-name search (spec 15 "Area names", founder 2026-12-13): "mowa", "shankr nagar" or "मोवा" leads to the PIN codes
 * that area belongs to. Read-only, public (through the API). Match tiers, best first: 0 exact, 1 starts with, 2 a word
 * starts with, 3 contains, 4 fuzzy (trigram, so a typo still finds it); inside a tier the closer spelling, then the
 * more specific kind (alias, neighbourhood, head office, sub office, branch office). Compared on folded keys
 * (`@mechdost/shared/locality`), so "Mova" finds "Mowa". The text is only ever a bound parameter.
 */
export interface LocalityHit {
  id: string;
  pincode: string;
  /** The area name in the requested language (English when no Hindi name is stored). */
  name: string;
  nameEn: string;
  kind: LocalityKind;
  /** What the PIN is called itself (its main post office or Raipur seed name): "Mowa · 492014 (Saddu)". */
  place: string | null;
  district: string | null;
  /** 0 exact … 4 fuzzy. */
  tier: number;
}

export async function searchLocalities(
  db: Tx,
  input: { q: string; locale: 'en' | 'hi'; limit?: number },
): Promise<LocalityHit[]> {
  const keys = localityQueryKeys(input.q);
  if (!keys) return [];
  const limit = Math.min(Math.max(input.limit ?? LOCALITY_LIMIT_DEFAULT, 1), LOCALITY_LIMIT_MAX);
  const hi = keys.script === 'devanagari';
  const key = sql.raw(hi ? 'l.key_hi' : 'l.key_en');
  const words = sql.raw(hi ? 'l.words_hi' : 'l.words_en');
  const rows = rowsOf<{
    id: string;
    pincode: string;
    name_en: string;
    name_hi: string | null;
    kind: LocalityKind;
    place_en: string | null;
    place_hi: string | null;
    district: string | null;
    tier: number;
  }>(
    await db.execute(sql`
      select l.id, l.pincode, l.name_en, l.name_hi, l.kind, pc.district,
             -- A courier (remote) PIN's own name is only its district: its main post office says more.
             case when pc.served_mode = 'remote' then coalesce(po.name_en, pc.locality) else coalesce(pc.locality, po.name_en) end as place_en,
             case when pc.served_mode = 'remote' then coalesce(po.name_hi, pc.locality_hi) else coalesce(pc.locality_hi, po.name_hi) end as place_hi,
             case
               when ${key} = ${keys.key} then 0
               when ${key} like ${`${likeEscape(keys.key)}%`} then 1
               when ${words} like ${`% ${likeEscape(keys.words)}%`} then 2
               when char_length(${keys.key}) >= 3 and ${key} like ${`%${likeEscape(keys.key)}%`} then 3
               else 4
             end as tier
      from pincode_localities l
      join pincodes pc on pc.pincode = l.pincode
      left join lateral (
        select p.name_en, p.name_hi from pincode_localities p
        where p.pincode = l.pincode and p.kind <> 'alias'
        order by p.rank, p.name_en limit 1
      ) po on true
      where ${key} like ${`${likeEscape(keys.key)}%`}
         or ${words} like ${`% ${likeEscape(keys.words)}%`}
         or (char_length(${keys.key}) >= 3 and ${key} like ${`%${likeEscape(keys.key)}%`})
         or ${key} % ${keys.key}
      order by tier, similarity(${key}, ${keys.key}) desc, l.rank, l.name_en, l.pincode
      limit ${limit}`),
  );
  return rows.map((r) => ({
    id: r.id,
    pincode: r.pincode,
    name: input.locale === 'hi' ? (r.name_hi ?? r.name_en) : r.name_en,
    nameEn: r.name_en,
    kind: r.kind,
    place: input.locale === 'hi' ? (r.place_hi ?? r.place_en) : r.place_en,
    district: r.district,
    tier: r.tier,
  }));
}

/** `%` and `_` are LIKE wildcards: the typed text never carries them (the folded keys hold letters and digits only). */
function likeEscape(v: string): string {
  return v.replace(/[\\%_]/g, (c) => `\\${c}`);
}
