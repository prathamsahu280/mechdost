/**
 * Area leaderboard and Ustaad of the Month over HTTP (founder 2026-12-08; spec 23 § 9.7, § 9.8): the role-leak
 * matrix (signed out 401; non-members 404 on member routes; finance/marketing 403 on admin routes; a community manager
 * reads the shortlist but cannot pick; a city-B manager 404 on city A; super admin picks), one winner per city and
 * month (second pick 409), the member's own consent answer (someone else's award 404), the share answer without a
 * photo or name until consent, strict bodies (no mass assignment), the board switch.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { ensureUser, grantRole } from '@mechdost/db/repo';
import * as s from '@mechdost/db/schema';
import { eq, grantUstaadEligibilityForTest } from '@mechdost/db/testing';
import { istMonthOf, istMonthStartUtc, previousIstMonth } from '@mechdost/shared/ustaad/recognition';
import { bearer, buildApp, FakeTurnstile, type ErrorJson } from './helpers';
import { MemoryHost } from './ustaad-memory-host';

let ctx: Awaited<ReturnType<typeof buildApp>>;
interface Person {
  id: string;
  headers: Record<string, string>;
}
let n = 0;
let raipurId = '';
let bilaspurId = '';
const LAST = previousIstMonth(istMonthOf(new Date()));
const MID_LAST = new Date(istMonthStartUtc(LAST).getTime() + 10 * 86_400_000);

async function person(role?: string, cityId: string | null = null): Promise<Person> {
  n += 1;
  const id = String(n).padStart(4, '0');
  const identity = {
    firebaseUid: `ustaad-recog-api-${id}`,
    phone: `+9194200${id.padStart(5, '0')}`,
    email: `ustaad-recog-api-${id}@example.com`,
    emailVerified: true,
  };
  const token = ctx.verifier.add(`token-ustaad-recog-api-0000${id}`, { ...identity, staff2fa: true });
  const user = await ensureUser(ctx.db, identity);
  await grantUstaadEligibilityForTest(ctx.db, user.id);
  if (role) await grantRole(ctx.db, { userId: user.id, role, cityId, grantedBy: null });
  return { id: user.id, headers: { ...bearer(token), 'content-type': 'application/json' } };
}

const call = async (p: Person | null, method: string, path: string, payload?: unknown) => {
  const res = await ctx.app.request(`/v1${path}`, {
    method,
    headers: p?.headers ?? { 'content-type': 'application/json' },
    ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
  });
  const text = await res.text();
  return {
    status: res.status,
    body: (text ? JSON.parse(text) : null) as Record<string, unknown> & ErrorJson,
  };
};
const JOIN = (displayName: string) => ({
  track: 'ustaad',
  specialities: ['two_wheeler'],
  displayName,
  showGarage: false,
  pincode: '492001',
  areaLabel: 'Pandri',
  yearsClaimed: 6,
  workPlace: 'shop',
  verifyMethods: [],
  consents: { ustaad_profile: true, ustaad_directory: true, ustaad_training: false, ustaad_offers: false },
  turnstileToken: 'human-token-123',
});

let superAdmin: Person;
let cmRaipur: Person;
let cmBilaspur: Person;
let finance: Person;
let marketing: Person;
let outsider: Person;
let winner: Person;
let winnerMemberId = '';
let other: Person;
let otherMemberId = '';
let k = 0;

async function member(name: string): Promise<[Person, string]> {
  const p = await person();
  const j = await call(p, 'POST', '/ustaad/join', JOIN(name));
  expect(j.status).toBe(201);
  const id = j.body.id as string;
  await ctx.db
    .update(s.ustaadMembers)
    .set({ verificationState: 'verified', level: 'naya' })
    .where(eq(s.ustaadMembers.id, id));
  return [p, id];
}
async function earn(memberId: string, delta: number, at: Date) {
  k += 1;
  await ctx.db.insert(s.ustaadIzzatLedger).values({
    memberId,
    delta,
    reasonCode: 'best_answer',
    sourceType: 'answer',
    idemKey: `api-recog-${String(k)}`,
    createdAt: at,
  });
}

beforeAll(async () => {
  ctx = await buildApp({ turnstile: new FakeTurnstile(['human-token-123']), mediaHost: new MemoryHost() });
  const [state] = await ctx.db
    .insert(s.states)
    .values({ code: 'CG', name: 'Chhattisgarh', gstStateCode: '22' })
    .returning();
  if (!state) throw new Error('state');
  const [raipur] = await ctx.db
    .insert(s.cities)
    .values({ stateId: state.id, code: 'RPR', slug: 'raipur', name: 'Raipur', status: 'live' })
    .returning();
  const [bilaspur] = await ctx.db
    .insert(s.cities)
    .values({ stateId: state.id, code: 'BLP', slug: 'bilaspur', name: 'Bilaspur', status: 'live' })
    .returning();
  raipurId = raipur?.id ?? '';
  bilaspurId = bilaspur?.id ?? '';
  await ctx.db.insert(s.pincodes).values({ pincode: '492001', stateId: state.id, cityId: raipurId });
  await ctx.db.insert(s.ustaadReachCities).values({ cityId: raipurId });
  superAdmin = await person('super_admin');
  const list = await call(superAdmin, 'GET', '/admin/ustaad/settings');
  const row = (list.body.settings as { key: string; version: number | null }[]).find(
    (r) => r.key === 'ustaad.access',
  );
  await call(superAdmin, 'PUT', '/admin/ustaad/settings/ustaad.access', {
    value: 'open',
    version: row?.version ?? null,
  });
  cmRaipur = await person('community_manager', raipurId);
  cmBilaspur = await person('community_manager', bilaspurId);
  finance = await person('finance');
  marketing = await person('marketing');
  outsider = await person();
  [winner, winnerMemberId] = await member('Ramesh Kumar Sahu');
  [other, otherMemberId] = await member('Suresh Verma');
  await earn(winnerMemberId, 40, MID_LAST);
  await earn(otherMemberId, 20, MID_LAST);
  await earn(otherMemberId, 9, new Date());
});

describe('member routes', () => {
  it('signed out 401, a signed-in non-member 404', async () => {
    expect((await call(null, 'GET', '/ustaad/leaderboard')).status).toBe(401);
    expect((await call(outsider, 'GET', '/ustaad/leaderboard')).status).toBe(404);
    expect((await call(outsider, 'GET', '/ustaad/month/winners')).status).toBe(404);
  });
  it('shows this month’s board with the viewer’s own place', async () => {
    const r = await call(other, 'GET', '/ustaad/leaderboard?period=month');
    expect(r.status).toBe(200);
    const items = r.body.items as { rank: number; hunar: number; member: { id: string } }[];
    expect(items[0]).toMatchObject({ rank: 1, hunar: 9, member: { id: otherMemberId } });
    expect(r.body.me).toMatchObject({ rank: 1, hunar: 9, reason: null });
    const mine = await call(winner, 'GET', '/ustaad/leaderboard?period=month');
    expect(mine.body.me).toMatchObject({ rank: null, reason: 'below_min' });
  });
  it('all time and the city list come from data', async () => {
    const r = await call(winner, 'GET', '/ustaad/leaderboard?period=all');
    expect(r.status).toBe(200);
    const c = await call(winner, 'GET', '/ustaad/leaderboard/cities');
    expect(c.body).toMatchObject({ mine: 'RPR' });
    expect((c.body.items as { code: string }[]).map((x) => x.code)).toContain('RPR');
  });
  it('refuses unknown query fields (strict)', async () => {
    expect((await call(winner, 'GET', '/ustaad/leaderboard?admin=1')).status).toBe(400);
  });
});

describe('admin routes: role leak', () => {
  const shortlist = `/admin/ustaad/month/shortlist?city=RPR&month=${LAST}`;
  it('signed out 401; finance and marketing 403', async () => {
    expect((await call(null, 'GET', shortlist)).status).toBe(401);
    expect((await call(finance, 'GET', shortlist)).status).toBe(403);
    expect((await call(marketing, 'GET', shortlist)).status).toBe(403);
    expect(
      (
        await call(marketing, 'POST', '/admin/ustaad/month/awards', {
          city: 'RPR',
          month: LAST,
          memberId: winnerMemberId,
        })
      ).status,
    ).toBe(403);
  });
  it('a community manager reads the shortlist of their city but cannot pick; another city is 404', async () => {
    const r = await call(cmRaipur, 'GET', shortlist);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ closed: true, canPick: false, coins: 500 });
    expect((await call(cmBilaspur, 'GET', shortlist)).status).toBe(404);
    const pick = await call(cmRaipur, 'POST', '/admin/ustaad/month/awards', {
      city: 'RPR',
      month: LAST,
      memberId: winnerMemberId,
    });
    expect(pick.status).toBe(403);
  });
  it('refuses extra fields in the pick (no mass assignment)', async () => {
    const r = await call(superAdmin, 'POST', '/admin/ustaad/month/awards', {
      city: 'RPR',
      month: LAST,
      memberId: winnerMemberId,
      coins: 99999,
    });
    expect(r.status).toBe(400);
  });
});

describe('pick, consent and share', () => {
  let awardId = '';
  it('super admin picks once; the second pick is 409', async () => {
    const r = await call(superAdmin, 'POST', '/admin/ustaad/month/awards', {
      city: 'RPR',
      month: LAST,
      memberId: winnerMemberId,
    });
    expect(r.status).toBe(200);
    awardId = (r.body.award as { id: string }).id;
    const again = await call(superAdmin, 'POST', '/admin/ustaad/month/awards', {
      city: 'RPR',
      month: LAST,
      memberId: otherMemberId,
    });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('USTAAD_MONTH_TAKEN');
  });
  it('the share answer has initials and no photo before consent; another city’s manager gets 404', async () => {
    const r = await call(cmRaipur, 'GET', `/admin/ustaad/month/awards/${awardId}/share`);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ shownName: 'R. K. S.', initialsOnly: true, photoUrl: null });
    expect(String(r.body.captionEn)).toContain('R. K. S.');
    expect((await call(cmBilaspur, 'GET', `/admin/ustaad/month/awards/${awardId}/share`)).status).toBe(404);
  });
  it('only the winner answers the consent question', async () => {
    const mine = await call(winner, 'GET', '/ustaad/me/month-award');
    const award = mine.body.award as { id: string; version: number; consent: string };
    expect(award.consent).toBe('asked');
    const foreign = await call(other, 'PUT', `/ustaad/me/month-award/${awardId}/consent`, {
      granted: true,
      expectedVersion: award.version,
    });
    expect(foreign.status).toBe(404);
    const ok = await call(winner, 'PUT', `/ustaad/me/month-award/${awardId}/consent`, {
      granted: true,
      expectedVersion: award.version,
    });
    expect(ok.status).toBe(200);
    const share = await call(superAdmin, 'GET', `/admin/ustaad/month/awards/${awardId}/share`);
    expect(share.body).toMatchObject({ shownName: 'Ramesh Kumar Sahu', initialsOnly: false });
  });
  it('the winners page and the badge months', async () => {
    const w = await call(other, 'GET', '/ustaad/month/winners');
    expect((w.body.items as { shownName: string }[])[0]?.shownName).toBe('Ramesh Kumar Sahu');
    const b = await call(other, 'GET', `/ustaad/members/${winnerMemberId}/month-awards`);
    expect(b.status).toBe(200);
    expect((b.body.items as { month: string }[])[0]?.month).toBe(LAST);
  });
  it('a withdrawn consent hides the win from someone else’s member filter', async () => {
    const mine = await call(winner, 'GET', '/ustaad/me/month-award');
    const award = mine.body.award as { version: number };
    await call(winner, 'PUT', `/ustaad/me/month-award/${awardId}/consent`, {
      granted: false,
      expectedVersion: award.version,
    });
    const b = await call(other, 'GET', `/ustaad/members/${winnerMemberId}/month-awards`);
    expect(b.body.items).toEqual([]);
    const own = await call(winner, 'GET', `/ustaad/members/${winnerMemberId}/month-awards`);
    expect((own.body.items as unknown[]).length).toBe(1);
  });
});

describe('second security review (2026-12-08)', () => {
  it('an initials-only winner row carries no level and no member id', async () => {
    const w = await call(other, 'GET', '/ustaad/month/winners');
    const row = (
      w.body.items as { initialsOnly: boolean; level: string | null; memberId: string | null }[]
    )[0];
    expect(row).toMatchObject({ initialsOnly: true, level: null, memberId: null });
  });
  it('the cached board drops a member at once when they withdraw the directory consent', async () => {
    const before = await call(winner, 'GET', '/ustaad/leaderboard?period=month');
    expect((before.body.items as { member: { id: string } }[]).map((r) => r.member.id)).toContain(
      otherMemberId,
    );
    await ctx.db.insert(s.consents).values({
      userId: other.id,
      purpose: 'ustaad_directory',
      granted: false,
      noticeVersion: 'test',
      source: 'test',
    });
    const after = await call(winner, 'GET', '/ustaad/leaderboard?period=month');
    expect((after.body.items as { member: { id: string } }[]).map((r) => r.member.id)).not.toContain(
      otherMemberId,
    );
    const own = await call(other, 'GET', '/ustaad/leaderboard?period=month');
    expect(own.body.me).toMatchObject({ rank: null, reason: 'no_directory_consent' });
  });
  it('the badge months follow the Ustaad of the Month switch', async () => {
    await ctx.db.insert(s.settings).values({ cityId: null, key: 'ustaad.month.enabled', value: false });
    const r = await call(winner, 'GET', `/ustaad/members/${winnerMemberId}/month-awards`);
    expect(r.status).toBe(404);
    expect(r.body.error.code).toBe('USTAAD_MONTH_OFF');
    await ctx.db.delete(s.settings).where(eq(s.settings.key, 'ustaad.month.enabled'));
  });
});

describe('switches', () => {
  it('board off answers 404 USTAAD_BOARD_OFF', async () => {
    await ctx.db.insert(s.settings).values({ cityId: null, key: 'ustaad.leaderboard.enabled', value: false });
    const r = await call(winner, 'GET', '/ustaad/leaderboard');
    expect(r.status).toBe(404);
    expect(r.body.error.code).toBe('USTAAD_BOARD_OFF');
  });
});
