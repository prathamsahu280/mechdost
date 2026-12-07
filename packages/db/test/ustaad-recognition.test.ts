/**
 * Area leaderboard and Ustaad of the Month (founder 2026-12-08; spec 23 § 9.7, § 9.8): the monthly roll-up trigger
 * (IST month boundaries, reversals), who is listed, ties, the viewer's place, the shortlist exclusions, one winner per
 * city and month, the coin grant once, the badge, the appreciation post with initials until consent, the notice and
 * the winner's consent (actor-scoped, versioned).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, sql } from 'drizzle-orm';
import {
  answerUstaadMonthConsent,
  coinBalance,
  ensureUser,
  joinUstaad,
  myUstaadMonthAward,
  overturnUstaadStrikes,
  pickUstaadOfMonth,
  retryUstaadMonthPost,
  syncRbacCatalogue,
  ustaadBoardCities,
  ustaadBoardRanked,
  ustaadBoardStillListed,
  ustaadBoardViewerPlace,
  ustaadMonthShare,
  ustaadMonthShortlist,
  ustaadMonthWinners,
  type Tx,
} from '../src/repo';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';
import { istMonthOf, istMonthStartUtc, previousIstMonth } from '@mechdost/shared/ustaad/recognition';
import { seedServiceFixture, type Fixture } from './service-fixture';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
let f: Fixture;
const t = () => db as unknown as Tx;
const ALL = { all: true } as const;
// The month the tests pick for: November 2026 IST, closed by "now" below.
const NOV = '2026-11';
const NOW = new Date('2026-12-08T06:00:00Z');

interface M {
  userId: string;
  memberId: string;
}
let n = 0;

async function member(
  name: string,
  opts: { pin?: string; verified?: boolean; directory?: boolean; official?: boolean } = {},
): Promise<M> {
  n += 1;
  const id = String(n).padStart(4, '0');
  const user = await ensureUser(db, {
    firebaseUid: `ustaad-recog-${id}`,
    phone: `+9195700${id.padStart(5, '0')}`,
    email: `ustaad-recog-${id}@example.com`,
    emailVerified: true,
  });
  const m = await joinUstaad(
    t(),
    { userId: user.id },
    {
      track: 'ustaad',
      specialities: ['two_wheeler'] as never,
      displayName: name,
      showGarage: false,
      pincode: opts.pin ?? '492001',
      areaLabel: opts.pin === '492004' ? 'Telibandha' : 'Pandri',
      yearsClaimed: 5,
      workPlace: 'shop',
      verifyMethods: [],
      consents: {
        ustaad_profile: true,
        ustaad_directory: opts.directory ?? true,
        ustaad_training: false,
        ustaad_offers: false,
      },
      turnstileToken: 'human-token-123',
    },
    { via: 'ustaad' },
  );
  await db
    .update(s.ustaadMembers)
    .set({
      verificationState: opts.verified === false ? 'unverified' : 'verified',
      level: opts.verified === false ? 'ustaad_pending' : 'naya',
      official: opts.official ?? false,
    })
    .where(eq(s.ustaadMembers.id, m.id));
  return { userId: user.id, memberId: m.id };
}

let k = 0;
/** One ledger row at an exact instant (the trigger keeps the monthly roll-up). */
async function earn(memberId: string, delta: number, at: string, reason = 'best_answer') {
  k += 1;
  await db.insert(s.ustaadIzzatLedger).values({
    memberId,
    delta,
    reasonCode: reason,
    sourceType: 'answer',
    sourceId: null,
    idemKey: `test-recog-${String(k)}`,
    createdAt: new Date(at),
  });
  // The all-time counter moves with recordIzzat in the app; mirror it here.
  await db
    .update(s.ustaadMemberCounters)
    .set({ izzat: sql`${s.ustaadMemberCounters.izzat} + ${delta}` })
    .where(eq(s.ustaadMemberCounters.memberId, memberId));
}

/** The member's points in a month across cities (null = no row at all). */
const monthPoints = async (memberId: string, month: string, cityId?: string) => {
  const rows = await db
    .select({ p: s.ustaadHunarMonthly.points })
    .from(s.ustaadHunarMonthly)
    .where(
      and(
        eq(s.ustaadHunarMonthly.memberId, memberId),
        eq(s.ustaadHunarMonthly.month, `${month}-01`),
        cityId ? eq(s.ustaadHunarMonthly.cityId, cityId) : sql`true`,
      ),
    );
  return rows.length ? rows.reduce((a, r) => a + r.p, 0) : null;
};

let staff: string;
let ramesh: M;
let suresh: M;
let anil: M;
let unverified: M;
let hidden: M;
let official: M;
let bhilaiMember: M;
let telibandha: M;
let struck: M;

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  await syncRbacCatalogue(t());
  f = await seedServiceFixture(db);
  await db.insert(s.ustaadReachCities).values([{ cityId: f.raipur }, { cityId: f.bhilai }]);
  staff = f.staff;
  ramesh = await member('Ramesh Kumar Sahu');
  suresh = await member('Suresh Verma');
  anil = await member('Anil Yadav');
  unverified = await member('Not Verified', { verified: false });
  hidden = await member('No Directory', { directory: false });
  official = await member('Seva Team', { official: true });
  bhilaiMember = await member('Bhilai Bhai', { pin: '490001' });
  telibandha = await member('Telibandha Wale', { pin: '492004' });
  struck = await member('Strike Wala');
  // November 2026 (IST): Ramesh 30, Suresh 30 (tie), Anil 12, others 50 but not listable.
  for (const m of [ramesh, suresh]) await earn(m.memberId, 30, '2026-11-10T06:00:00Z');
  await earn(anil.memberId, 12, '2026-11-11T06:00:00Z');
  for (const m of [unverified, hidden, official, bhilaiMember, telibandha, struck])
    await earn(m.memberId, 50, '2026-11-12T06:00:00Z');
  await db
    .insert(s.ustaadStrikes)
    .values({ memberId: struck.memberId, reasonCode: 'spam', status: 'active' });
});
afterAll(async () => {
  await client.close();
});

describe('monthly roll-up (trigger)', () => {
  it('puts 23:59 IST on the last day and 00:01 IST the next day in different months', async () => {
    const m = await member('Boundary Wala');
    await earn(m.memberId, 7, '2026-11-30T18:29:00Z');
    await earn(m.memberId, 5, '2026-11-30T18:31:00Z');
    expect(await monthPoints(m.memberId, '2026-11')).toBe(7);
    expect(await monthPoints(m.memberId, '2026-12')).toBe(5);
  });
  it('subtracts a reversal in the month it is written', async () => {
    const m = await member('Reversal Wala');
    await earn(m.memberId, 10, '2026-10-05T06:00:00Z');
    await earn(m.memberId, -10, '2026-11-05T06:00:00Z', 'reversal');
    expect(await monthPoints(m.memberId, '2026-10')).toBe(10);
    expect(await monthPoints(m.memberId, '2026-11')).toBe(-10);
  });
});

describe('board', () => {
  const key = (pincode: string | null = null) => ({
    cityId: f.raipur,
    period: 'month' as const,
    month: NOV,
    pincode,
  });

  it('lists only verified, active, consenting, non-official members of the city, ties by member id', async () => {
    const ranked = await ustaadBoardRanked(t(), key(), 1);
    const ids = ranked.map((r) => r.memberId);
    expect(ids).not.toContain(unverified.memberId);
    expect(ids).not.toContain(hidden.memberId);
    expect(ids).not.toContain(official.memberId);
    expect(ids).not.toContain(bhilaiMember.memberId);
    const [first, second] = ranked.filter((r) => r.points === 30);
    expect([first?.memberId, second?.memberId]).toEqual([ramesh.memberId, suresh.memberId].sort());
    expect(ranked.map((r) => r.rank)).toEqual(ranked.map((_, i) => i + 1));
  });
  it('drops members below the minimum and a negative month', async () => {
    const ranked = await ustaadBoardRanked(t(), key(), 13);
    expect(ranked.map((r) => r.memberId)).not.toContain(anil.memberId);
    expect(ranked.every((r) => r.points >= 13)).toBe(true);
  });
  it('filters by area (PIN)', async () => {
    const ranked = await ustaadBoardRanked(t(), key('492004'), 1);
    expect(ranked.map((r) => r.memberId)).toEqual([telibandha.memberId]);
  });
  it('all time reads the counters', async () => {
    const ranked = await ustaadBoardRanked(t(), { ...key(), period: 'all' }, 1);
    expect(ranked.find((r) => r.memberId === ramesh.memberId)?.points).toBe(30);
  });
  it('says why the viewer is not listed', async () => {
    const place = async (m: M, min = 1) => (await ustaadBoardViewerPlace(t(), m.memberId, key(), min)).reason;
    expect(await place(unverified)).toBe('not_verified');
    expect(await place(hidden)).toBe('no_directory_consent');
    expect(await place(official)).toBe('official');
    expect(await place(bhilaiMember)).toBe('other_city');
    expect(await place(anil, 100)).toBe('below_min');
  });
  it('lists cities from data', async () => {
    const codes = (await ustaadBoardCities(t())).map((c) => c.code);
    expect(codes).toEqual(expect.arrayContaining(['RPR', 'BHI']));
  });
});

describe('Ustaad of the Month', () => {
  it('shortlists the board with exclusions', async () => {
    const list = await ustaadMonthShortlist(
      t(),
      { scope: ALL, canPick: true },
      { city: 'RPR', month: NOV },
      NOW,
    );
    expect(list.closed).toBe(true);
    expect(list.coins).toBe(500);
    expect(list.items.find((r) => r.memberId === struck.memberId)?.excluded).toBe('strike');
    expect(list.items.find((r) => r.memberId === ramesh.memberId)?.excluded).toBeNull();
    expect(list.items.find((r) => r.memberId === ramesh.memberId)?.bestAnswers).toBe(1);
  });
  it('hides another city from a city-scoped reader (404)', async () => {
    await expect(
      ustaadMonthShortlist(
        t(),
        { scope: { all: false, cityIds: [f.bhilai] }, canPick: false },
        { city: 'RPR', month: NOV },
        NOW,
      ),
    ).rejects.toThrow(/not found/i);
  });
  it('refuses an open month, an excluded member and a member off the list', async () => {
    const staffer = { userId: staff, scope: ALL };
    await expect(
      pickUstaadOfMonth(t(), staffer, { city: 'RPR', month: '2026-12', memberId: ramesh.memberId }, NOW),
    ).rejects.toMatchObject({ code: 'USTAAD_MONTH_OPEN' });
    await expect(
      pickUstaadOfMonth(t(), staffer, { city: 'RPR', month: NOV, memberId: struck.memberId }, NOW),
    ).rejects.toMatchObject({ code: 'USTAAD_MONTH_NOT_ELIGIBLE' });
    await expect(
      pickUstaadOfMonth(t(), staffer, { city: 'RPR', month: NOV, memberId: hidden.memberId }, NOW),
    ).rejects.toMatchObject({ code: 'USTAAD_MONTH_NOT_ELIGIBLE' });
  });

  let awardId = '';
  it('picks once: coins, badge, notice, audit; the post waits for an official account', async () => {
    // No official account is active for posting yet: make the seeded one inactive for this step.
    await db
      .update(s.ustaadMembers)
      .set({ official: false })
      .where(eq(s.ustaadMembers.id, official.memberId));
    const before = await coinBalance(t(), ramesh.userId);
    const out = await pickUstaadOfMonth(
      t(),
      { userId: staff, scope: ALL },
      { city: 'RPR', month: NOV, memberId: ramesh.memberId, note: 'Most helpful answers' },
      NOW,
    );
    awardId = out.award.id;
    expect(out.posted).toBe(false);
    expect(out.award.coins).toBe(500);
    expect(out.award.consent).toBe('asked');
    expect((await coinBalance(t(), ramesh.userId)) - before).toBe(500);
    const [badge] = await db
      .select()
      .from(s.ustaadBadgeAwards)
      .where(
        and(
          eq(s.ustaadBadgeAwards.memberId, ramesh.memberId),
          eq(s.ustaadBadgeAwards.badgeCode, 'ustaad_of_month'),
        ),
      );
    expect(badge).toBeDefined();
    const [ledger] = await db
      .select()
      .from(s.coinLedger)
      .where(eq(s.coinLedger.idemKey, `uotm:${f.raipur}:${NOV}`));
    expect(ledger).toMatchObject({
      kind: 'adjust',
      reasonCode: 'ustaad_of_month',
      delta: 500,
      createdBy: staff,
    });
    const audit = await db.select().from(s.auditLog).where(eq(s.auditLog.entityId, awardId));
    expect(audit.map((a) => a.action)).toContain('ustaad.month_award.picked');
    const notices = await db.select().from(s.notifications).where(eq(s.notifications.userId, ramesh.userId));
    expect(notices.some((o) => o.kind === 'ustaad.month_winner')).toBe(true);
  });
  it('a second pick for the same city and month is refused and grants nothing', async () => {
    const before = await coinBalance(t(), suresh.userId);
    await expect(
      pickUstaadOfMonth(
        t(),
        { userId: staff, scope: ALL },
        { city: 'RPR', month: NOV, memberId: suresh.memberId },
        NOW,
      ),
    ).rejects.toMatchObject({ code: 'USTAAD_MONTH_TAKEN' });
    expect(await coinBalance(t(), suresh.userId)).toBe(before);
    const [{ c } = { c: 0 }] = await db
      .select({ c: sql<number>`count(*)::int` })
      .from(s.ustaadMonthAwards)
      .where(eq(s.ustaadMonthAwards.cityId, f.raipur));
    expect(c).toBe(1);
  });
  it('the database itself keeps one winner per city and month', async () => {
    await expect(
      db.insert(s.ustaadMonthAwards).values({
        cityId: f.raipur,
        month: `${NOV}-01`,
        memberId: suresh.memberId,
        coins: 0,
        snapshot: { schema_version: 1 },
        pickedBy: staff,
      }),
    ).rejects.toThrow();
  });
  it('creates the appreciation post later with initials, never earning Hunar', async () => {
    await db.update(s.ustaadMembers).set({ official: true }).where(eq(s.ustaadMembers.id, official.memberId));
    const out = await retryUstaadMonthPost(t(), { userId: staff, scope: ALL }, awardId);
    expect(out.posted).toBe(true);
    const [post] = await db
      .select()
      .from(s.ustaadPosts)
      .where(eq(s.ustaadPosts.id, out.award.postId ?? ''));
    expect(post?.contentType).toBe('mechdost_authored');
    expect(post?.body).toContain('R. K. S.');
    expect(post?.body).not.toContain('Ramesh');
    const share = await ustaadMonthShare(t(), ALL, awardId);
    expect(share.initialsOnly).toBe(true);
    expect(share.photoMediaId).toBeNull();
  });
  it('the winner answers; someone else gets 404; a stale version 409; the post shows the name', async () => {
    const mine = await myUstaadMonthAward(t(), ramesh.memberId);
    expect(mine.award?.consent).toBe('asked');
    await expect(
      answerUstaadMonthConsent(t(), suresh, awardId, {
        granted: true,
        expectedVersion: mine.award?.version ?? 0,
      }),
    ).rejects.toThrow(/not found/i);
    await expect(
      answerUstaadMonthConsent(t(), ramesh, awardId, { granted: true, expectedVersion: 999 }),
    ).rejects.toMatchObject({ code: 'STALE_AWARD' });
    const after = await answerUstaadMonthConsent(t(), ramesh, awardId, {
      granted: true,
      expectedVersion: mine.award?.version ?? 0,
    });
    expect(after.award?.consent).toBe('granted');
    const [consent] = await db
      .select()
      .from(s.consents)
      .where(and(eq(s.consents.userId, ramesh.userId), eq(s.consents.purpose, 'ustaad_public_recognition')));
    expect(consent?.granted).toBe(true);
    const winners = await ustaadMonthWinners(t(), { cityId: f.raipur });
    expect(winners.items[0]).toMatchObject({
      shownName: 'Ramesh Kumar Sahu',
      initialsOnly: false,
      month: NOV,
    });
    const share = await ustaadMonthShare(t(), ALL, awardId);
    const [post] = await db
      .select()
      .from(s.ustaadPosts)
      .where(eq(s.ustaadPosts.id, share.award.postId ?? ''));
    expect(post?.body).toContain('Ramesh Kumar Sahu');
  });
  it('a later "no" goes back to initials', async () => {
    const mine = await myUstaadMonthAward(t(), ramesh.memberId);
    await answerUstaadMonthConsent(t(), ramesh, awardId, {
      granted: false,
      expectedVersion: mine.award?.version ?? 0,
    });
    const winners = await ustaadMonthWinners(t(), { cityId: f.raipur });
    expect(winners.items[0]).toMatchObject({ shownName: 'R. K. S.', initialsOnly: true, memberId: null });
  });
  it('excludes the last winner from the next month while no-repeat is on', async () => {
    await earn(ramesh.memberId, 40, '2026-12-03T06:00:00Z');
    const list = await ustaadMonthShortlist(
      t(),
      { scope: ALL, canPick: true },
      { city: 'RPR', month: '2026-12' },
      new Date('2027-01-02T06:00:00Z'),
    );
    expect(list.items.find((r) => r.memberId === ramesh.memberId)?.excluded).toBe('recent_winner');
  });
});

describe('consent is honoured everywhere (security review 2026-12-08)', () => {
  it('a member filter by someone else never confirms an initials-only win', async () => {
    const pub = await ustaadMonthWinners(t(), { memberId: ramesh.memberId, publicOnly: true });
    expect(pub.items).toEqual([]);
    const own = await ustaadMonthWinners(t(), { memberId: ramesh.memberId });
    expect(own.items[0]).toMatchObject({ initialsOnly: true, memberId: null });
  });

  it('runners-up are named only with their consent and go back to initials when they withdraw', async () => {
    await db.insert(s.settings).values([
      { cityId: null, key: 'ustaad.month.runner_up_mentions', value: true },
      { cityId: null, key: 'ustaad.month.no_repeat_months', value: 0 },
    ]);
    const staffer = { userId: staff, scope: ALL };
    // September: Anil wins and says yes.
    await earn(anil.memberId, 20, '2026-09-10T06:00:00Z');
    const sep = await pickUstaadOfMonth(
      t(),
      staffer,
      { city: 'RPR', month: '2026-09', memberId: anil.memberId },
      NOW,
    );
    const first = await myUstaadMonthAward(t(), anil.memberId);
    await answerUstaadMonthConsent(t(), anil, sep.award.id, {
      granted: true,
      expectedVersion: first.award?.version ?? 0,
    });
    // October: Suresh wins, Anil is thanked as a runner-up by name.
    await earn(suresh.memberId, 40, '2026-10-10T06:00:00Z');
    await earn(anil.memberId, 30, '2026-10-11T06:00:00Z');
    const oct = await pickUstaadOfMonth(
      t(),
      staffer,
      { city: 'RPR', month: '2026-10', memberId: suresh.memberId },
      NOW,
    );
    const postOf = async (id: string | null) =>
      (
        await db
          .select()
          .from(s.ustaadPosts)
          .where(eq(s.ustaadPosts.id, id ?? ''))
      )[0]?.body ?? '';
    expect(await postOf(oct.award.postId)).toContain('Anil Yadav');
    expect(await postOf(oct.award.postId)).toContain('S. V.');
    // Anil withdraws on his own award: the October post (where he is a runner-up) goes back to initials.
    const second = await myUstaadMonthAward(t(), anil.memberId);
    await answerUstaadMonthConsent(t(), anil, sep.award.id, {
      granted: false,
      expectedVersion: second.award?.version ?? 0,
    });
    const body = await postOf(oct.award.postId);
    expect(body).not.toContain('Anil Yadav');
    expect(body).toContain('A. Y.');
  });
});

describe('second security review (2026-12-08)', () => {
  it('an overturned strike gives the points back in the strike’s month, never in the month of the appeal', async () => {
    const m = await member('Appeal Wala');
    const now = istMonthOf(new Date());
    const old = previousIstMonth(previousIstMonth(now));
    const at = new Date(istMonthStartUtc(old).getTime() + 5 * 86_400_000);
    await earn(m.memberId, 30, at.toISOString());
    const [action] = await db
      .insert(s.ustaadModerationActions)
      .values({
        targetType: 'member',
        targetId: m.memberId,
        action: 'strike',
        reasonCode: 'spam',
        actorId: staff,
      })
      .returning({ id: s.ustaadModerationActions.id });
    const [strike] = await db
      .insert(s.ustaadStrikes)
      .values({ memberId: m.memberId, reasonCode: 'spam', izzatDelta: -50, actionId: action?.id ?? null })
      .returning({ id: s.ustaadStrikes.id });
    await db.insert(s.ustaadIzzatLedger).values({
      memberId: m.memberId,
      delta: -50,
      reasonCode: 'strike',
      sourceType: 'strike',
      sourceId: strike?.id ?? null,
      idemKey: `strike:${strike?.id ?? ''}`,
      createdAt: at,
    });
    expect(await monthPoints(m.memberId, old)).toBe(-20);
    await overturnUstaadStrikes(t(), {
      actionIds: [action?.id ?? ''],
      staffUserId: staff,
      appealTicketId: null,
    });
    expect(await monthPoints(m.memberId, old)).toBe(30);
    expect(await monthPoints(m.memberId, now)).toBeNull();
  });

  it('a positive reversal or correction without a link never lands in the current month', async () => {
    const m = await member('Unlinked Wala');
    const now = istMonthOf(new Date());
    await earn(m.memberId, 40, new Date().toISOString(), 'reversal');
    await earn(m.memberId, 25, new Date().toISOString(), 'correction');
    expect(await monthPoints(m.memberId, now)).toBeNull();
  });

  it('points belong to the city they were earned in; a member who moved is on neither old nor new board twice', async () => {
    const m = await member('Mover Wala');
    await earn(m.memberId, 70, '2026-11-15T06:00:00Z');
    expect(await monthPoints(m.memberId, NOV, f.raipur)).toBe(70);
    // Moves to Bhilai and earns there in the same month.
    await db
      .update(s.ustaadMembers)
      .set({ cityId: f.bhilai, pincode: '490001' })
      .where(eq(s.ustaadMembers.id, m.memberId));
    await earn(m.memberId, 15, '2026-11-20T06:00:00Z');
    expect(await monthPoints(m.memberId, NOV, f.bhilai)).toBe(15);
    expect(await monthPoints(m.memberId, NOV, f.raipur)).toBe(70);
    const raipur = await ustaadBoardRanked(
      t(),
      { cityId: f.raipur, period: 'month', month: NOV, pincode: null },
      1,
    );
    expect(raipur.map((r) => r.memberId)).not.toContain(m.memberId);
    const bhilai = await ustaadBoardRanked(
      t(),
      { cityId: f.bhilai, period: 'month', month: NOV, pincode: null },
      1,
    );
    expect(bhilai.find((r) => r.memberId === m.memberId)?.points).toBe(15);
  });

  it('one member never wins two cities in one month', async () => {
    // Ramesh won Raipur for November; he moves to Bhilai and earns there in November.
    await db
      .update(s.ustaadMembers)
      .set({ cityId: f.bhilai, pincode: '490001' })
      .where(eq(s.ustaadMembers.id, ramesh.memberId));
    await earn(ramesh.memberId, 90, '2026-11-25T06:00:00Z');
    const list = await ustaadMonthShortlist(
      t(),
      { scope: ALL, canPick: true },
      { city: 'BHI', month: NOV },
      NOW,
    );
    expect(list.items.find((r) => r.memberId === ramesh.memberId)?.excluded).toBe('recent_winner');
    await expect(
      pickUstaadOfMonth(
        t(),
        { userId: staff, scope: ALL },
        { city: 'BHI', month: NOV, memberId: ramesh.memberId },
        NOW,
      ),
    ).rejects.toMatchObject({ code: 'USTAAD_MONTH_NOT_ELIGIBLE' });
    await expect(
      db.insert(s.ustaadMonthAwards).values({
        cityId: f.bhilai,
        month: `${NOV}-01`,
        memberId: ramesh.memberId,
        coins: 0,
        snapshot: { schema_version: 1 },
        pickedBy: staff,
      }),
    ).rejects.toThrow();
    await db
      .update(s.ustaadMembers)
      .set({ cityId: f.raipur, pincode: '492001' })
      .where(eq(s.ustaadMembers.id, ramesh.memberId));
  });

  it('the cached board is re-checked for the page: a withdrawn consent drops the member at once', async () => {
    const m = await member('Withdraw Wala');
    await earn(m.memberId, 33, '2026-11-12T06:00:00Z');
    expect([...(await ustaadBoardStillListed(t(), [m.memberId]))]).toEqual([m.memberId]);
    await db.insert(s.consents).values({
      userId: m.userId,
      purpose: 'ustaad_directory',
      granted: false,
      noticeVersion: 'x',
      source: 'test',
    });
    expect([...(await ustaadBoardStillListed(t(), [m.memberId]))]).toEqual([]);
  });
});
