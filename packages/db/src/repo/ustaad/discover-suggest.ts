/**
 * Discover autocomplete (spec 23 § 9.4, founder 2026-12-01 "the discover section search for mechanics should have
 * autocomplete too"). Up to 6 members of the caller's city whose NAME matches what is being typed, best match first:
 *   0 the name (either script) or the handle starts with it, 1 a later word starts with it, 2 it appears inside,
 *   3 the same name in the other script / spelling (consonant key, as the full search), 4 a typo (trigram word
 *   similarity). Ties go by helpful answers, then id. Only the name is searched (never area or work), so a member who
 *   turned "suggest me" off is still found by name and nothing else (§ 9.4). Restricted, banned and left members, the
 *   caller and anyone blocked either way never appear. The row carries the public area label and the top speciality;
 *   no distance, phone or location. Also up to 3 work words and 3 tags that start with the typing.
 *
 * Cost: the caller's city (`ustaad_members_city_id_level_index`) narrows to the members of one city, then the
 * trigram-indexed `ILIKE` (`ustaad_members_name_trgm`, `_name_hi_trgm`) and the key/typo tests run on that set; limit 6;
 * then the cards and specialities of those 6 ids. The typing is a bound parameter with `% _ \` escaped.
 */
import { sql } from 'drizzle-orm';
import {
  NAME_KEY_FROM,
  NAME_KEY_TO,
  ustaadNameKey,
  ustaadWorkCodesStartingWith,
} from '@mechdost/shared/ustaad/search';
import type { DiscoverSuggest, DiscoverSuggestQuery } from '@mechdost/shared/ustaad/dto/discover';
import type { UstaadSpecialityCode } from '@mechdost/shared/ustaad/codes';
import { ustaadMembers } from '../../schema';
import type { Tx } from '../orders';
import { rowsOf } from '../sql-rows';
import { bumpUstaadDailyCounter, ustaadMemberCards, ustaadNotBlockedSql } from './graph-common';
import { readUstaadSettingValues } from './settings';
import { resolveUstaadViewer, type UstaadViewer } from './viewer';

const LIMIT = 6;
/** Trigram word similarity from which a near-spelling counts as a typo of the name. */
const TYPO_SIMILARITY = 0.55;

const esc = (q: string) => q.replace(/[\\%_]/g, (c) => `\\${c}`);

export async function suggestUstaadDiscover(
  db: Tx,
  viewer: UstaadViewer,
  input: DiscoverSuggestQuery,
): Promise<DiscoverSuggest> {
  const me = await resolveUstaadViewer(db, viewer);
  const typed = input.q.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();
  if (!typed) return { members: [], capped: false, works: [], tags: [] };
  const starts = `${esc(typed)}%`;
  const wordStarts = `% ${esc(typed)}%`;
  const inside = `%${esc(typed)}%`;
  const key = ustaadNameKey(typed);
  const keyUsable = key.replace(/[^a-z]/g, '').length >= 2;
  const keyStarts = `% ${esc(key)}%`;
  const en = sql`lower(${ustaadMembers.displayName})`;
  const hi = sql`lower(coalesce(${ustaadMembers.displayNameHi}, ''))`;
  const keyOf = (col: ReturnType<typeof sql>) =>
    sql`(' ' || translate(${col}, ${NAME_KEY_FROM}, ${NAME_KEY_TO}))`;
  const keyMatch = keyUsable
    ? sql`(${keyOf(en)} like ${keyStarts} or ${keyOf(hi)} like ${keyStarts})`
    : sql`false`;
  const typo =
    typed.length >= 3
      ? sql`(word_similarity(${typed}, ${en}) >= ${TYPO_SIMILARITY} or word_similarity(${typed}, ${hi}) >= ${TYPO_SIMILARITY})`
      : sql`false`;
  const rank = sql`case
      when ${en} like ${starts} or ${hi} like ${starts} or ${ustaadMembers.handle}::text like ${starts} then 0
      when ${en} like ${wordStarts} or ${hi} like ${wordStarts} then 1
      when ${en} like ${inside} or ${hi} like ${inside} then 2
      when ${keyMatch} then 3
      else 4 end`;
  const res = await db.execute(sql`
    select m.id from (
      select ${ustaadMembers.id} as id, ${rank} as rank
      from ${ustaadMembers}
      where ${ustaadMembers.cityId} = ${me.cityId}
        and ${ustaadMembers.status} = 'active'
        and ${ustaadMembers.restrictedMode} = 'none'
        and ${ustaadMembers.id} <> ${me.id}
        and ${ustaadNotBlockedSql(me.id, sql`${ustaadMembers.id}`)}
        and (${en} like ${inside} or ${hi} like ${inside} or ${ustaadMembers.handle}::text like ${starts}
          or ${keyMatch} or ${typo})
    ) m
    left join ustaad_member_counters c on c.member_id = m.id
    order by m.rank, coalesce(c.helpful_answers, 0) desc, m.id
    limit ${LIMIT}`);
  let ids = rowsOf<{ id: string }>(res).map((r) => r.id);
  // A daily allowance of members shown (SR-37 reasoning): typing two-letter prefixes must not list the directory.
  // One conditional upsert, so parallel calls cannot pass the cap. Past it: no members, the words and tags stay.
  let capped = false;
  // A staff reader has no member counter (Q-U-STAFF1); the API rate limit still applies.
  if (ids.length > 0 && !me.staff) {
    const s = await readUstaadSettingValues(db, ['ustaad.discover.suggest_profiles_per_day']);
    const cap = Number(s['ustaad.discover.suggest_profiles_per_day']);
    if (!(await bumpUstaadDailyCounter(db, me.id, 'suggest_served', ids.length, cap))) {
      capped = true;
      ids = [];
    }
  }
  const cards = await suggestionRows(db, ids);
  const tagRes = await db.execute(sql`
    select t.slug, t.name_en, t.name_hi from ustaad_tags t
    where t.active and t.merged_into_id is null
      and (lower(t.name_en) like ${starts} or lower(t.name_en) like ${wordStarts} or t.name_hi like ${starts}
        or t.slug like ${starts})
    order by t.slug limit 3`);
  return {
    capped,
    members: ids.flatMap((id) => {
      const c = cards.get(id);
      return c ? [c] : [];
    }),
    works: ustaadWorkCodesStartingWith(typed) as UstaadSpecialityCode[],
    tags: rowsOf<{ slug: string; name_en: string; name_hi: string }>(tagRes).map((r) => ({
      slug: r.slug,
      nameEn: r.name_en,
      nameHi: r.name_hi,
    })),
  };
}

/** The suggestion rows for these ids with each member's top speciality (earliest earned, then code). */
async function suggestionRows(db: Tx, ids: readonly string[]) {
  const cards = await ustaadMemberCards(db, ids);
  const top = new Map<string, UstaadSpecialityCode>();
  if (ids.length > 0) {
    const res = await db.execute(sql`
      select distinct on (member_id) member_id, code from ustaad_member_specialities
      where member_id in (${sql.join(
        ids.map((id) => sql`${id}::uuid`),
        sql`, `,
      )})
      order by member_id, earned_at asc nulls last, code`);
    for (const r of rowsOf<{ member_id: string; code: string }>(res))
      top.set(r.member_id, r.code as UstaadSpecialityCode);
  }
  const out = new Map<string, DiscoverSuggest['members'][number]>();
  for (const [id, c] of cards)
    out.set(id, {
      id: c.id,
      handle: c.handle,
      displayName: c.displayName,
      displayNameHi: c.displayNameHi,
      level: c.level,
      verified: c.verified,
      areaLabel: c.areaLabel,
      areaLabelHi: c.areaLabelHi,
      photoMediaId: c.photoMediaId,
      topSpeciality: top.get(id) ?? null,
    });
  return out;
}
