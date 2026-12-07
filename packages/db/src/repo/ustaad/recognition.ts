/**
 * Area leaderboard and Ustaad of the Month (founder 2026-12-08; spec 23 § 9.7, § 9.8).
 *
 * Board: one indexed read per city (the monthly roll-up `ustaad_hunar_monthly`, kept by a ledger trigger, or the
 * all-time `ustaad_member_counters.izzat`), only verified, active, unrestricted, non-official members whose latest
 * `ustaad_directory` consent is a grant; ranked by `rankBoard` (points, then member id). The API caches the ranked list
 * per city/period/month/PIN for a minute and pages it by position; cards are read once per page.
 *
 * Ustaad of the Month: a shortlist from the same board plus month facts from the ledger, an audited pick in one
 * transaction (unique (city, month) = one winner; Coins through `grantStaffCoins` with key `uotm:<city>:<month>`; the
 * badge; an appreciation post authored by an official MechDost member; the outbox notice). The winner's name and photo
 * are public only after the `ustaad_public_recognition` consent; until then initials and no photo.
 */
import { and, asc, desc, eq, inArray, lt, or, sql } from 'drizzle-orm';
import type {
  AdminMonthAward,
  BoardQuery,
  MonthWinner,
  MyMonthAward,
  Shortlist,
  ShortlistRow,
} from '@mechdost/shared/ustaad/dto/recognition';
import {
  BOARD_PERIODS,
  isClosedIstMonth,
  istMonthEndUtc,
  istMonthOf,
  istMonthStartUtc,
  monthDate,
  monthsBetween,
  rankBoard,
  recognitionInitials,
  shortlistExclusion,
  type BoardPeriod,
  type BoardUnlistedReason,
  type MonthPublicConsent,
  type RankedRow,
} from '@mechdost/shared/ustaad/recognition';
import { monthName, monthPostBody } from '@mechdost/shared/ustaad/recognition-copy';
import { USTAAD_CONSENT_NOTICE_VERSION, type UstaadLevel } from '@mechdost/shared/ustaad/codes';
import {
  auditLog,
  cities,
  consents,
  ustaadBadgeAwards,
  ustaadMembers,
  ustaadMonthAwards,
  ustaadPostCounters,
  ustaadPosts,
} from '../../schema';
import { grantStaffCoins } from '../coins';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../errors';
import type { Tx } from '../orders';
import type { CityScope } from '../routing';
import { rowsOf } from '../sql-rows';
import { recordUstaadEvent } from './events';
import { notifyUstaad } from './notify';
import { readUstaadSettingValues } from './settings';

export interface CityRef {
  id: string;
  code: string;
  name: string;
  nameHi: string | null;
}
const ref = (c: CityRef) => ({ code: c.code, name: c.name, nameHi: c.nameHi });

const inScope = (scope: CityScope, cityId: string) => scope.all || scope.cityIds.includes(cityId);

/** The city by its code; 404 when unknown (or outside the staff scope when one is given). */
export async function ustaadCityByCode(tx: Tx, code: string, scope?: CityScope): Promise<CityRef> {
  const [c] = await tx
    .select({ id: cities.id, code: cities.code, name: cities.name, nameHi: cities.nameHi })
    .from(cities)
    .where(eq(cities.code, code))
    .limit(1);
  if (!c || (scope && !inScope(scope, c.id))) throw new NotFoundError('City not found');
  return c;
}

async function cityById(tx: Tx, id: string): Promise<CityRef> {
  const [c] = await tx
    .select({ id: cities.id, code: cities.code, name: cities.name, nameHi: cities.nameHi })
    .from(cities)
    .where(eq(cities.id, id))
    .limit(1);
  if (!c) throw new NotFoundError('City not found');
  return c;
}

// ── Board ────────────────────────────────────────────────────────────────────────────────────────────────────

export interface BoardSettings {
  enabled: boolean;
  minHunar: number;
  size: number;
}

export async function ustaadBoardSettings(tx: Tx): Promise<BoardSettings> {
  const s = await readUstaadSettingValues(tx, [
    'ustaad.leaderboard.enabled',
    'ustaad.leaderboard.min_hunar',
    'ustaad.leaderboard.size',
  ]);
  return {
    enabled: s['ustaad.leaderboard.enabled'] === true,
    minHunar: Number(s['ustaad.leaderboard.min_hunar']),
    size: Number(s['ustaad.leaderboard.size']),
  };
}

/** Cities that have network members (from data, never a hard-coded list), by name. */
export async function ustaadBoardCities(tx: Tx): Promise<CityRef[]> {
  return tx
    .selectDistinct({ id: cities.id, code: cities.code, name: cities.name, nameHi: cities.nameHi })
    .from(cities)
    .innerJoin(ustaadMembers, and(eq(ustaadMembers.cityId, cities.id), eq(ustaadMembers.status, 'active')))
    .orderBy(asc(cities.name), asc(cities.id));
}

/** SQL: the member's latest `ustaad_directory` choice is a grant (append-only consents, newest row wins). */
const directoryConsentSql = sql`coalesce((select c.granted from consents c
  where c.user_id = m.user_id and c.purpose = 'ustaad_directory'
  order by c.created_at desc, c.id desc limit 1), false)`;

/** SQL: who may be listed on a board at all (§ 9.7). */
const listableSql = sql`m.status = 'active' and m.restricted_mode = 'none' and m.verification_state = 'verified'
  and m.official = false and ${directoryConsentSql}`;

export interface BoardKey {
  cityId: string;
  period: BoardPeriod;
  /** `YYYY-MM` (IST) for the monthly board. */
  month: string;
  pincode: string | null;
}

/** Every listable member of the board with at least `minHunar`, ranked (the API caches and pages this). */
export async function ustaadBoardRanked(tx: Tx, key: BoardKey, minHunar: number): Promise<RankedRow[]> {
  const pin = key.pincode === null ? sql`true` : sql`m.pincode = ${key.pincode}`;
  const res =
    key.period === 'month'
      ? await tx.execute(sql`select m.id as member_id, h.points as points
          from ustaad_hunar_monthly h join ustaad_members m on m.id = h.member_id
          where h.month = ${monthDate(key.month)}::date and h.city_id = ${key.cityId}::uuid
            and m.city_id = ${key.cityId}::uuid and ${pin}
            and h.points >= ${minHunar} and h.points > 0 and ${listableSql}`)
      : await tx.execute(sql`select m.id as member_id, k.izzat as points
          from ustaad_members m join ustaad_member_counters k on k.member_id = m.id
          where m.city_id = ${key.cityId}::uuid and ${pin}
            and k.izzat >= ${minHunar} and k.izzat > 0 and ${listableSql}`);
  return rankBoard(
    rowsOf<{ member_id: string; points: unknown }>(res).map((r) => ({
      memberId: r.member_id,
      points: Number(r.points),
    })),
  );
}

/** The area label of a PIN in the city (the most common one members gave), null when nobody there. */
export async function ustaadAreaOfPin(
  tx: Tx,
  cityId: string,
  pincode: string,
): Promise<{ label: string; labelHi: string | null } | null> {
  const res = await tx.execute(sql`select area_label, area_label_hi from ustaad_members
    where city_id = ${cityId}::uuid and pincode = ${pincode} and status = 'active'
    group by area_label, area_label_hi order by count(*) desc, area_label limit 1`);
  const r = rowsOf<{ area_label: string; area_label_hi: string | null }>(res)[0];
  return r ? { label: r.area_label, labelHi: r.area_label_hi } : null;
}

/** Why the viewer is not on a board, and their own points there (one read). */
export async function ustaadBoardViewerPlace(
  tx: Tx,
  memberId: string,
  key: BoardKey,
  minHunar: number,
): Promise<{ hunar: number; reason: BoardUnlistedReason }> {
  const res = await tx.execute(sql`select m.city_id, m.official, m.status, m.restricted_mode,
      m.verification_state, ${directoryConsentSql} as consent, k.izzat,
      coalesce((select h.points from ustaad_hunar_monthly h where h.member_id = m.id
        and h.month = ${monthDate(key.month)}::date and h.city_id = ${key.cityId}::uuid), 0) as month_points
    from ustaad_members m left join ustaad_member_counters k on k.member_id = m.id where m.id = ${memberId}::uuid`);
  const r = rowsOf<{
    city_id: string;
    official: boolean;
    status: string;
    restricted_mode: string;
    verification_state: string;
    consent: boolean;
    izzat: unknown;
    month_points: unknown;
  }>(res)[0];
  if (!r) throw new NotFoundError('Member not found');
  const hunar = Number(key.period === 'month' ? r.month_points : (r.izzat ?? 0));
  const reason: BoardUnlistedReason = r.official
    ? 'official'
    : r.verification_state !== 'verified'
      ? 'not_verified'
      : r.status !== 'active' || r.restricted_mode !== 'none'
        ? 'restricted'
        : !r.consent
          ? 'no_directory_consent'
          : r.city_id !== key.cityId
            ? 'other_city'
            : 'below_min';
  return {
    hunar: Math.max(0, hunar),
    reason: reason === 'below_min' && hunar >= minHunar ? 'other_city' : reason,
  };
}

export const isBoardPeriod = (p: string): p is BoardPeriod =>
  (BOARD_PERIODS as readonly string[]).includes(p);
export type { BoardQuery };

// ── Ustaad of the Month: settings and shortlist ─────────────────────────────────────────────────────────────

export interface MonthSettings {
  enabled: boolean;
  coins: number;
  shortlistSize: number;
  noRepeatMonths: number;
  minActiveDays: number;
  runnerUpMentions: boolean;
  allowCurrent: boolean;
}

export async function ustaadMonthSettings(tx: Tx): Promise<MonthSettings> {
  const s = await readUstaadSettingValues(tx, [
    'ustaad.month.enabled',
    'ustaad.month.coins',
    'ustaad.month.shortlist_size',
    'ustaad.month.no_repeat_months',
    'ustaad.month.min_active_days',
    'ustaad.month.runner_up_mentions',
    'ustaad.month.allow_current',
  ]);
  return {
    enabled: s['ustaad.month.enabled'] === true,
    coins: Number(s['ustaad.month.coins']),
    shortlistSize: Number(s['ustaad.month.shortlist_size']),
    noRepeatMonths: Number(s['ustaad.month.no_repeat_months']),
    minActiveDays: Number(s['ustaad.month.min_active_days']),
    runnerUpMentions: s['ustaad.month.runner_up_mentions'] === true,
    allowCurrent: s['ustaad.month.allow_current'] === true,
  };
}

type AwardRow = typeof ustaadMonthAwards.$inferSelect;
const toMonth = (d: string) => d.slice(0, 7);

async function adminAwardOf(tx: Tx, a: AwardRow, city?: CityRef): Promise<AdminMonthAward> {
  const [m] = await tx
    .select({ handle: ustaadMembers.handle, displayName: ustaadMembers.displayName })
    .from(ustaadMembers)
    .where(eq(ustaadMembers.id, a.memberId));
  return {
    id: a.id,
    month: toMonth(a.month),
    city: ref(city ?? (await cityById(tx, a.cityId))),
    memberId: a.memberId,
    handle: m?.handle ?? '',
    displayName: m?.displayName ?? '',
    coins: a.coins,
    consent: a.publicConsent as MonthPublicConsent,
    postId: a.postId,
    pickedAt: a.createdAt.toISOString(),
    version: a.version,
  };
}

/**
 * The ranked shortlist of a city and month (§ 9.8): the month's board (top `shortlistSize` eligible, plus those
 * excluded among them with the reason), with best answers, helpful %, active days and strikes from the month.
 */
async function shortlistRows(
  tx: Tx,
  city: CityRef,
  month: string,
  s: MonthSettings,
  minHunar: number,
): Promise<ShortlistRow[]> {
  const ranked = await ustaadBoardRanked(
    tx,
    { cityId: city.id, period: 'month', month, pincode: null },
    minHunar,
  );
  // Look a little further than the list so exclusions do not leave it short.
  const head = ranked.slice(0, s.shortlistSize * 2);
  if (head.length === 0) return [];
  const ids = head.map((r) => r.memberId);
  const from = istMonthStartUtc(month).toISOString();
  const to = istMonthEndUtc(month).toISOString();
  const idList = sql.join(
    ids.map((i) => sql`${i}::uuid`),
    sql`, `,
  );
  const facts = rowsOf<{
    member_id: string;
    handle: string;
    display_name: string;
    display_name_hi: string | null;
    level: string;
    best: unknown;
    answers: unknown;
    helped: unknown;
    days: unknown;
    strikes: unknown;
    sanctions: unknown;
    last_win: string | null;
  }>(
    await tx.execute(sql`select m.id as member_id, m.handle, m.display_name, m.display_name_hi, m.level,
      (select count(*) from ustaad_izzat_ledger l where l.member_id = m.id and l.reason_code = 'best_answer'
        and l.created_at >= ${from}::timestamptz and l.created_at < ${to}::timestamptz) as best,
      (select count(*) from ustaad_izzat_ledger l where l.member_id = m.id and l.reason_code = 'answer_posted'
        and l.created_at >= ${from}::timestamptz and l.created_at < ${to}::timestamptz) as answers,
      (select count(distinct l.source_id) from ustaad_izzat_ledger l where l.member_id = m.id
        and l.reason_code = 'helpful_received'
        and l.created_at >= ${from}::timestamptz and l.created_at < ${to}::timestamptz) as helped,
      (select count(distinct (l.created_at at time zone 'Asia/Kolkata')::date) from ustaad_izzat_ledger l
        where l.member_id = m.id and l.delta > 0 and l.reason_code not in ('reversal', 'correction')
        and l.created_at >= ${from}::timestamptz and l.created_at < ${to}::timestamptz) as days,
      (select count(*) from ustaad_strikes st where st.member_id = m.id and st.status = 'active') as strikes,
      (select count(*) from ustaad_moderation_actions a where a.target_type = 'member' and a.target_id = m.id
        and a.action in ('warn','restrict','ban','strike')
        and a.created_at >= ${from}::timestamptz and a.created_at < ${to}::timestamptz)
       + (select count(*) from ustaad_strikes st where st.member_id = m.id
        and st.created_at >= ${from}::timestamptz and st.created_at < ${to}::timestamptz) as sanctions,
      (select to_char(max(w.month), 'YYYY-MM') from ustaad_month_awards w
        where w.member_id = m.id and w.month <= ${monthDate(month)}::date
          and not (w.month = ${monthDate(month)}::date and w.city_id = ${city.id}::uuid)) as last_win
      from ustaad_members m where m.id in (${idList})`),
  );
  const byId = new Map(facts.map((f) => [f.member_id, f]));
  const out: ShortlistRow[] = [];
  let eligible = 0;
  for (const r of head) {
    const f = byId.get(r.memberId);
    if (!f) continue;
    const answers = Number(f.answers);
    const excluded = shortlistExclusion({
      activeStrikes: Number(f.strikes),
      sanctionedThisMonth: Number(f.sanctions) > 0,
      monthsSinceLastWin: f.last_win ? monthsBetween(f.last_win, month) : null,
      activeDays: Number(f.days),
      noRepeatMonths: s.noRepeatMonths,
      minActiveDays: s.minActiveDays,
    });
    if (!excluded) {
      if (eligible >= s.shortlistSize) continue;
      eligible += 1;
    }
    out.push({
      rank: r.rank,
      memberId: r.memberId,
      handle: f.handle,
      displayName: f.display_name,
      displayNameHi: f.display_name_hi,
      level: f.level as UstaadLevel,
      hunar: r.points,
      bestAnswers: Number(f.best),
      helpfulPct: answers > 0 ? Math.min(100, Math.round((Number(f.helped) / answers) * 100)) : null,
      activeDays: Number(f.days),
      strikes: Number(f.strikes),
      excluded,
    });
  }
  return out;
}

async function awardOfCityMonth(tx: Tx, cityId: string, month: string): Promise<AwardRow | null> {
  const [a] = await tx
    .select()
    .from(ustaadMonthAwards)
    .where(and(eq(ustaadMonthAwards.cityId, cityId), eq(ustaadMonthAwards.month, monthDate(month))))
    .limit(1);
  return a ?? null;
}

/** `GET /admin/ustaad/month/shortlist` (`ustaad:read`, city-scoped: another city is 404). */
export async function ustaadMonthShortlist(
  tx: Tx,
  staff: { scope: CityScope; canPick: boolean },
  q: { city: string; month: string },
  now = new Date(),
): Promise<Shortlist> {
  const city = await ustaadCityByCode(tx, q.city, staff.scope);
  const s = await ustaadMonthSettings(tx);
  const board = await ustaadBoardSettings(tx);
  const award = await awardOfCityMonth(tx, city.id, q.month);
  return {
    city: ref(city),
    month: q.month,
    closed: isClosedIstMonth(q.month, now),
    enabled: s.enabled,
    coins: s.coins,
    canPick: staff.canPick && s.enabled && award === null,
    noRepeatMonths: s.noRepeatMonths,
    minActiveDays: s.minActiveDays,
    award: award ? await adminAwardOf(tx, award, city) : null,
    items: await shortlistRows(tx, city, q.month, s, board.minHunar),
  };
}

/** Past awards for the admin list (newest first, the caller's cities). */
export async function ustaadMonthAwardsForStaff(
  tx: Tx,
  scope: CityScope,
  q: { city?: string | undefined },
): Promise<AdminMonthAward[]> {
  const city = q.city ? await ustaadCityByCode(tx, q.city, scope) : null;
  const rows = await tx
    .select()
    .from(ustaadMonthAwards)
    .where(
      city
        ? eq(ustaadMonthAwards.cityId, city.id)
        : scope.all
          ? sql`true`
          : scope.cityIds.length
            ? inArray(ustaadMonthAwards.cityId, scope.cityIds)
            : sql`false`,
    )
    .orderBy(desc(ustaadMonthAwards.month), asc(ustaadMonthAwards.cityId))
    .limit(48);
  const out: AdminMonthAward[] = [];
  for (const a of rows) out.push(await adminAwardOf(tx, a, city ?? undefined));
  return out;
}

// ── Pick ─────────────────────────────────────────────────────────────────────────────────────────────────────

/** The names the public may see for a member (initials until they agree). */
function shownNames(
  m: { displayName: string; displayNameHi: string | null },
  consent: MonthPublicConsent,
): { en: string; hi: string | null; initialsOnly: boolean } {
  if (consent === 'granted') return { en: m.displayName, hi: m.displayNameHi, initialsOnly: false };
  return {
    en: recognitionInitials(m.displayName),
    hi: m.displayNameHi ? recognitionInitials(m.displayNameHi) : null,
    initialsOnly: true,
  };
}

/** The member's current answer to the public-recognition question (newest consent row; none = asked). */
async function publicConsentOf(tx: Tx, userId: string): Promise<MonthPublicConsent> {
  const [row] = await tx
    .select({ granted: consents.granted })
    .from(consents)
    .where(and(eq(consents.userId, userId), eq(consents.purpose, 'ustaad_public_recognition')))
    .orderBy(desc(consents.createdAt), desc(consents.id))
    .limit(1);
  return row === undefined ? 'asked' : row.granted ? 'granted' : 'declined';
}

/** Runner-up member ids kept in the award snapshot (security review 2026-12-08: names are re-rendered on consent). */
function runnerUpIdsOf(a: AwardRow): string[] {
  const raw = (a.snapshot as { runnersUp?: unknown }).runnersUp;
  return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : [];
}

/**
 * The post body as of now: the winner's and each runner-up's name only while that person's latest answer to the
 * public-recognition question is yes, initials otherwise (re-rendered whenever anyone named changes their answer).
 */
async function postBodyFor(tx: Tx, a: AwardRow): Promise<string> {
  const [m] = await tx.select().from(ustaadMembers).where(eq(ustaadMembers.id, a.memberId));
  if (!m) throw new NotFoundError('Member not found');
  const runnersUp: string[] = [];
  for (const id of runnerUpIdsOf(a)) {
    const [r] = await tx.select().from(ustaadMembers).where(eq(ustaadMembers.id, id));
    if (r) runnersUp.push(shownNames(r, await publicConsentOf(tx, r.userId)).en);
  }
  const city = await cityById(tx, a.cityId);
  const n = shownNames(m, a.publicConsent as MonthPublicConsent);
  const month = toMonth(a.month);
  return monthPostBody({
    en: { name: n.en, month, city: city.name },
    hi: { name: n.hi ?? n.en, month, city: city.nameHi ?? city.name },
    runnersUp,
  });
}

/**
 * The appreciation post, MechDost-authored (earns no Hunar: `content_type` is not `ugc`), by an active official
 * member (the picking staff member's own official account first, else the earliest). Idempotent per award; returns
 * false when the network has no official account yet (the admin creates one, then retries).
 */
async function writeAppreciationPost(tx: Tx, a: AwardRow, staffUserId: string): Promise<boolean> {
  if (a.postId) return true;
  const [author] = await tx
    .select({ id: ustaadMembers.id })
    .from(ustaadMembers)
    .where(and(eq(ustaadMembers.official, true), eq(ustaadMembers.status, 'active')))
    .orderBy(sql`(${ustaadMembers.userId} = ${staffUserId}::uuid) desc`, asc(ustaadMembers.createdAt))
    .limit(1);
  if (!author) return false;
  const body = await postBodyFor(tx, a);
  const [post] = await tx
    .insert(ustaadPosts)
    .values({
      authorId: author.id,
      cityId: a.cityId,
      kind: 'text',
      contentType: 'mechdost_authored',
      body,
      status: 'visible',
      idemKey: `uotm:${a.id}`,
    })
    .onConflictDoNothing()
    .returning({ id: ustaadPosts.id });
  if (!post) return false;
  await tx.insert(ustaadPostCounters).values({ postId: post.id }).onConflictDoNothing();
  await tx
    .update(ustaadMonthAwards)
    .set({ postId: post.id })
    .where(and(eq(ustaadMonthAwards.id, a.id), eq(ustaadMonthAwards.version, a.version)));
  return true;
}

export interface MonthStaff {
  userId: string;
  /** City scope of `ustaad:recognition`. */
  scope: CityScope;
}

/**
 * `POST /admin/ustaad/month/awards`: pick the winner. One transaction; the unique (city, month) index makes a second
 * pick (two admins at once) a 409, and the coin grant's key makes a retry a no-op.
 */
export async function pickUstaadOfMonth(
  db: Tx,
  staff: MonthStaff,
  body: { city: string; month: string; memberId: string; note?: string | undefined },
  now = new Date(),
): Promise<{ award: AdminMonthAward; posted: boolean }> {
  return db.transaction(async (tx) => {
    const city = await ustaadCityByCode(tx, body.city, staff.scope);
    const s = await ustaadMonthSettings(tx);
    if (!s.enabled) throw new ValidationError('Ustaad of the Month is switched off', 'USTAAD_MONTH_OFF');
    if (!isClosedIstMonth(body.month, now) && !(s.allowCurrent && body.month === istMonthOf(now)))
      throw new ValidationError('This month is not over yet', 'USTAAD_MONTH_OPEN');
    if (body.month > istMonthOf(now)) throw new ValidationError('A future month', 'USTAAD_MONTH_OPEN');
    // One pick per city and month at a time: the second waits here, then sees the award.
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${`uotm:${city.id}:${body.month}`}, 0))`,
    );
    if (await awardOfCityMonth(tx, city.id, body.month))
      throw new ConflictError('A winner was already picked for this city and month', 'USTAAD_MONTH_TAKEN');
    const board = await ustaadBoardSettings(tx);
    const list = await shortlistRows(tx, city, body.month, s, board.minHunar);
    const pick = list.find((r) => r.memberId === body.memberId);
    if (!pick || pick.excluded)
      throw new ValidationError('This member is not on the shortlist', 'USTAAD_MONTH_NOT_ELIGIBLE');
    const [winner] = await tx.select().from(ustaadMembers).where(eq(ustaadMembers.id, body.memberId));
    if (!winner) throw new NotFoundError('Member not found');
    if (winner.userId === staff.userId)
      throw new ForbiddenError('Staff cannot pick themselves', 'USTAAD_SELF');
    const consent = await publicConsentOf(tx, winner.userId);
    const [award] = await tx
      .insert(ustaadMonthAwards)
      .values({
        cityId: city.id,
        month: monthDate(body.month),
        memberId: winner.id,
        coins: s.coins,
        publicConsent: consent,
        consentAt: consent === 'asked' ? null : new Date(),
        snapshot: {
          schema_version: 1,
          rank: pick.rank,
          hunar: pick.hunar,
          bestAnswers: pick.bestAnswers,
          helpfulPct: pick.helpfulPct,
          activeDays: pick.activeDays,
          shortlist: list.filter((r) => !r.excluded).length,
          // Thanked in the post (setting `month.runner_up_mentions`): the next two eligible, no Coins or badge.
          runnersUp: s.runnerUpMentions
            ? list
                .filter((r) => !r.excluded && r.memberId !== winner.id)
                .slice(0, 2)
                .map((r) => r.memberId)
            : [],
        },
        pickedBy: staff.userId,
        note: body.note?.trim() ? body.note.trim() : null,
      })
      .onConflictDoNothing()
      .returning();
    if (!award)
      throw new ConflictError('A winner was already picked for this city and month', 'USTAAD_MONTH_TAKEN');
    let current = award;
    if (s.coins > 0) {
      const entry = await grantStaffCoins(tx, {
        userId: winner.userId,
        coins: s.coins,
        reasonCode: 'ustaad_of_month',
        reason: `Ustaad of the Month ${body.month}`,
        idemKey: `uotm:${city.id}:${body.month}`,
        staffUserId: staff.userId,
      });
      const [next] = await tx
        .update(ustaadMonthAwards)
        .set({ coinEntryId: entry.id })
        .where(and(eq(ustaadMonthAwards.id, award.id), eq(ustaadMonthAwards.version, award.version)))
        .returning();
      if (!next) throw new ConflictError('The award changed meanwhile', 'STALE_AWARD');
      current = next;
    }
    await tx
      .insert(ustaadBadgeAwards)
      .values({ memberId: winner.id, badgeCode: 'ustaad_of_month' })
      .onConflictDoNothing();
    const posted = await writeAppreciationPost(tx, current, staff.userId);
    await notifyUstaad(tx, 'ustaad.month_winner', {
      userId: winner.userId,
      entityId: award.id,
      version: 'picked',
      params: { month: `${body.month.slice(5)}/${body.month.slice(0, 4)}`, coins: String(s.coins) },
    });
    await tx.insert(auditLog).values({
      actorUserId: staff.userId,
      actorRole: 'staff',
      action: 'ustaad.month_award.picked',
      entity: 'ustaad_month_awards',
      entityId: award.id,
      after: { cityId: city.id, month: body.month, memberId: winner.id, coins: s.coins, rank: pick.rank },
      reason: current.note,
    });
    await recordUstaadEvent(
      tx,
      {
        entityType: 'member',
        entityId: winner.id,
        kind: 'month_award',
        actorId: staff.userId,
        actorRole: 'staff',
        cityId: city.id,
        props: { awardId: award.id, month: body.month, coins: s.coins },
      },
      {
        name: 'ustaad_month_winner_picked',
        memberId: winner.id,
        userId: staff.userId,
        props: {
          awardId: award.id,
          memberId: winner.id,
          cityId: city.id,
          month: body.month,
          coins: s.coins,
          shortlistRank: pick.rank,
        },
      },
    );
    const [fresh] = await tx.select().from(ustaadMonthAwards).where(eq(ustaadMonthAwards.id, award.id));
    return { award: await adminAwardOf(tx, fresh ?? current, city), posted };
  });
}

/** `POST /admin/ustaad/month/awards/{id}/post`: create the appreciation post later (no official account at pick). */
export async function retryUstaadMonthPost(
  db: Tx,
  staff: MonthStaff,
  awardId: string,
): Promise<{ award: AdminMonthAward; posted: boolean }> {
  return db.transaction(async (tx) => {
    const [a] = await tx
      .select()
      .from(ustaadMonthAwards)
      .where(eq(ustaadMonthAwards.id, awardId))
      .for('update');
    if (!a || !inScope(staff.scope, a.cityId)) throw new NotFoundError('Award not found');
    const posted = await writeAppreciationPost(tx, a, staff.userId);
    if (posted && !a.postId)
      await tx.insert(auditLog).values({
        actorUserId: staff.userId,
        actorRole: 'staff',
        action: 'ustaad.month_award.posted',
        entity: 'ustaad_month_awards',
        entityId: a.id,
      });
    const [fresh] = await tx.select().from(ustaadMonthAwards).where(eq(ustaadMonthAwards.id, awardId));
    return { award: await adminAwardOf(tx, fresh ?? a), posted };
  });
}

// ── Winner consent ───────────────────────────────────────────────────────────────────────────────────────────

/** `GET /ustaad/me/month-award`: the member's latest award (the home card asks while the answer is `asked`). */
export async function myUstaadMonthAward(tx: Tx, memberId: string): Promise<MyMonthAward> {
  const [a] = await tx
    .select()
    .from(ustaadMonthAwards)
    .where(eq(ustaadMonthAwards.memberId, memberId))
    .orderBy(desc(ustaadMonthAwards.month))
    .limit(1);
  if (!a) return { award: null };
  return {
    award: {
      id: a.id,
      month: toMonth(a.month),
      city: ref(await cityById(tx, a.cityId)),
      coins: a.coins,
      consent: a.publicConsent as MonthPublicConsent,
      version: a.version,
    },
  };
}

/**
 * `PUT /ustaad/me/month-award/{id}/consent`: the winner's yes or no (also a later change of mind). Appends a
 * `consents` row (DPDP: grants and withdrawals are both kept), moves every award of the member to the answer
 * (conditional on the version the screen showed) and rewrites their appreciation posts with the name or initials.
 */
export async function answerUstaadMonthConsent(
  db: Tx,
  actor: { userId: string; memberId: string },
  awardId: string,
  body: { granted: boolean; expectedVersion: number },
): Promise<MyMonthAward> {
  return db.transaction(async (tx) => {
    const [a] = await tx.select().from(ustaadMonthAwards).where(eq(ustaadMonthAwards.id, awardId));
    // Someone else's award reads as missing (actor-scoped, 404).
    if (a?.memberId !== actor.memberId) throw new NotFoundError('Award not found');
    const next: MonthPublicConsent = body.granted ? 'granted' : 'declined';
    const [moved] = await tx
      .update(ustaadMonthAwards)
      .set({ publicConsent: next, consentAt: new Date() })
      .where(and(eq(ustaadMonthAwards.id, a.id), eq(ustaadMonthAwards.version, body.expectedVersion)))
      .returning();
    if (!moved) throw new ConflictError('Your award changed meanwhile; reload and try again', 'STALE_AWARD');
    await tx.insert(consents).values({
      userId: actor.userId,
      purpose: 'ustaad_public_recognition',
      granted: body.granted,
      noticeVersion: USTAAD_CONSENT_NOTICE_VERSION,
      source: 'ustaad_month',
    });
    // The member's other awards follow the same answer (one purpose per person).
    const others = await tx
      .update(ustaadMonthAwards)
      .set({ publicConsent: next, consentAt: new Date() })
      .where(
        and(
          eq(ustaadMonthAwards.memberId, actor.memberId),
          sql`${ustaadMonthAwards.id} <> ${a.id}::uuid`,
          sql`${ustaadMonthAwards.publicConsent} <> ${next}`,
        ),
      )
      .returning();
    // Every appreciation post that names this member, as winner or runner-up, follows the new answer.
    const naming = await tx
      .select()
      .from(ustaadMonthAwards)
      .where(sql`${ustaadMonthAwards.snapshot} -> 'runnersUp' ? ${actor.memberId}`);
    const seen = new Set<string>();
    for (const w of [moved, ...others, ...naming])
      if (w.postId && !seen.has(w.id)) {
        seen.add(w.id);
        await tx
          .update(ustaadPosts)
          .set({ body: await postBodyFor(tx, w) })
          .where(and(eq(ustaadPosts.id, w.postId), eq(ustaadPosts.contentType, 'mechdost_authored')));
      }
    await recordUstaadEvent(
      tx,
      {
        entityType: 'member',
        entityId: actor.memberId,
        kind: 'month_consent',
        toStatus: next,
        actorId: actor.userId,
        actorRole: 'member',
        cityId: a.cityId,
        props: { awardId: a.id },
      },
      {
        name: 'ustaad_month_consent_answered',
        memberId: actor.memberId,
        userId: actor.userId,
        props: { awardId: a.id, granted: body.granted },
      },
    );
    return myUstaadMonthAward(tx, actor.memberId);
  });
}

// ── Public history and share ─────────────────────────────────────────────────────────────────────────────────

const histCursor = (month: string, id: string) => `${month.replace('-', '')}_${id.replaceAll('-', '')}`;
function decodeHist(cursor: string | undefined): { month: string; id: string } | null {
  const hit = cursor ? /^(\d{6})_([0-9a-f]{32})$/.exec(cursor) : null;
  if (!hit?.[1] || !hit[2]) return null;
  const h = hit[2];
  return {
    month: `${hit[1].slice(0, 4)}-${hit[1].slice(4)}-01`,
    id: `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`,
  };
}

/** `GET /ustaad/month/winners`: past winners, newest month first; names and photos per the winner's answer. */
export async function ustaadMonthWinners(
  tx: Tx,
  q: {
    cityId?: string | null;
    memberId?: string | null;
    /** Only awards whose winner said yes (a member filter by someone else: never confirms an initials-only win). */
    publicOnly?: boolean;
    cursor?: string | undefined;
  },
  limit = 20,
): Promise<{ items: MonthWinner[]; nextCursor: string | null }> {
  const c = decodeHist(q.cursor);
  const rows = await tx
    .select({ a: ustaadMonthAwards, m: ustaadMembers, city: cities })
    .from(ustaadMonthAwards)
    .innerJoin(ustaadMembers, eq(ustaadMembers.id, ustaadMonthAwards.memberId))
    .innerJoin(cities, eq(cities.id, ustaadMonthAwards.cityId))
    .where(
      and(
        q.cityId ? eq(ustaadMonthAwards.cityId, q.cityId) : sql`true`,
        q.memberId ? eq(ustaadMonthAwards.memberId, q.memberId) : sql`true`,
        q.publicOnly ? eq(ustaadMonthAwards.publicConsent, 'granted') : sql`true`,
        // A winner who has since left or been banned is not shown.
        inArray(ustaadMembers.status, ['active', 'restricted']),
        c
          ? or(
              lt(ustaadMonthAwards.month, c.month),
              and(eq(ustaadMonthAwards.month, c.month), sql`${ustaadMonthAwards.id} > ${c.id}::uuid`),
            )
          : sql`true`,
      ),
    )
    .orderBy(desc(ustaadMonthAwards.month), asc(ustaadMonthAwards.id))
    .limit(limit + 1);
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  return {
    items: page.map(({ a, m, city }) => {
      const consent = a.publicConsent as MonthPublicConsent;
      const n = shownNames(m, consent);
      return {
        awardId: a.id,
        month: toMonth(a.month),
        city: { code: city.code, name: city.name, nameHi: city.nameHi },
        shownName: n.en,
        shownNameHi: n.hi,
        initialsOnly: n.initialsOnly,
        memberId: n.initialsOnly ? null : m.id,
        photoMediaId: n.initialsOnly ? null : m.photoMediaId,
        // Initials-only rows carry nothing that narrows down who it is (security review 2026-12-08).
        level: n.initialsOnly ? null : (m.level as UstaadLevel),
      };
    }),
    nextCursor: rows.length > limit && last ? histCursor(last.a.month.slice(0, 7), last.a.id) : null,
  };
}

/** What the Instagram image and caption need (`ustaad:read`, city-scoped). The API signs the photo URL. */
export async function ustaadMonthShare(
  tx: Tx,
  scope: CityScope,
  awardId: string,
): Promise<{
  award: AdminMonthAward;
  city: CityRef;
  month: string;
  monthNameEn: string;
  monthNameHi: string;
  shownName: string;
  shownNameHi: string | null;
  initialsOnly: boolean;
  photoMediaId: string | null;
}> {
  const [a] = await tx.select().from(ustaadMonthAwards).where(eq(ustaadMonthAwards.id, awardId));
  if (!a || !inScope(scope, a.cityId)) throw new NotFoundError('Award not found');
  const [m] = await tx.select().from(ustaadMembers).where(eq(ustaadMembers.id, a.memberId));
  if (!m) throw new NotFoundError('Award not found');
  const city = await cityById(tx, a.cityId);
  const n = shownNames(m, a.publicConsent as MonthPublicConsent);
  const month = toMonth(a.month);
  return {
    award: await adminAwardOf(tx, a, city),
    city,
    month,
    monthNameEn: monthName('en', month),
    monthNameHi: monthName('hi', month),
    shownName: n.en,
    shownNameHi: n.hi,
    initialsOnly: n.initialsOnly,
    photoMediaId: n.initialsOnly ? null : m.photoMediaId,
  };
}

/** Storage key of a winner's profile photo for the share image (verified media only; the 1080 variant first). */
export async function ustaadSharePhotoKey(
  tx: Tx,
  mediaId: string,
): Promise<{ bucket: 'media'; key: string } | null> {
  const res = await tx.execute(sql`select m.bucket, coalesce(v.object_key, m.object_key) as key
    from ustaad_media m left join ustaad_media_variants v on v.media_id = m.id and v.variant = 'img_1080'
    where m.id = ${mediaId}::uuid and m.kind = 'image' and m.status = 'verified' and m.bucket = 'media'`);
  const r = rowsOf<{ bucket: string; key: string }>(res)[0];
  return r ? { bucket: 'media', key: r.key } : null;
}

/** Member ids the viewer blocked or who blocked the viewer (removed from the cached board per viewer). */
export async function ustaadBlockedIdsOf(tx: Tx, memberId: string): Promise<Set<string>> {
  const res =
    await tx.execute(sql`select target_id as id from ustaad_blocks where member_id = ${memberId}::uuid
    union select member_id from ustaad_blocks where target_id = ${memberId}::uuid`);
  return new Set(rowsOf<{ id: string }>(res).map((r) => r.id));
}

/** The member's own PIN (the "my area" board). */
export async function ustaadMemberPin(tx: Tx, memberId: string): Promise<string | null> {
  const [m] = await tx
    .select({ pincode: ustaadMembers.pincode })
    .from(ustaadMembers)
    .where(eq(ustaadMembers.id, memberId))
    .limit(1);
  return m?.pincode ?? null;
}

/**
 * Which of these members may still be listed right now (security review 2026-12-08): the ranked list is cached a
 * minute, so the page's ≤ 20 ids are re-checked (consent withdrawn, banned, restricted, unverified) before cards go out.
 */
export async function ustaadBoardStillListed(tx: Tx, ids: readonly string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const list = sql.join(
    ids.map((i) => sql`${i}::uuid`),
    sql`, `,
  );
  const res = await tx.execute(
    sql`select m.id from ustaad_members m where m.id in (${list}) and ${listableSql}`,
  );
  return new Set(rowsOf<{ id: string }>(res).map((r) => r.id));
}
