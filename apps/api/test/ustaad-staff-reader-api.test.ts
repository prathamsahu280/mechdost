/**
 * Read-only staff view of the Mechanic Network (founder 2026-12-03, Q-U-STAFF1 = yes; spec 23 § 21-SV). The role-leak
 * matrix for every member route: staff holding `ustaad:read` or `ustaad:moderate` (city scoped) and no membership read
 * the allow-listed GET routes exactly as a member would, plus held items in their own cities (marked by `status`), and
 * get 403 `USTAAD_STAFF_READ_ONLY` on every other member route; staff without those permissions, customers and members
 * of other kinds keep their old answers (404 / 401 / 403 `USTAAD_BANNED`). Fails closed: a member route that is not on
 * the shared allowlist must answer a staff reader 403.
 */
import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { ensureUser, grantRole } from '@mechdost/db/repo';
import * as s from '@mechdost/db/schema';
import { eq, grantUstaadEligibilityForTest } from '@mechdost/db/testing';
import { isUstaadStaffReadCall, USTAAD_STAFF_READ_PATHS } from '@mechdost/shared/ustaad/staff-read';
import { bearer, buildApp, FakeTurnstile, type ErrorJson } from './helpers';
import { MemoryHost } from './ustaad-memory-host';
import { MemoryRateLimiter } from '../src/rate-limit/limiter';
import { USTAAD_RATE_RULES } from '../src/rate-limit/ustaad-rules';

let ctx: Awaited<ReturnType<typeof buildApp>>;
const limiter = new MemoryRateLimiter();
interface Person {
  id: string;
  headers: Record<string, string>;
}
let n = 0;
let raipurId = '';
let bilaspurId = '';

async function person(
  role?: string,
  cityId: string | null = null,
  eligible = false,
  staff2fa = true,
): Promise<Person> {
  n += 1;
  const id = String(n).padStart(4, '0');
  const identity = {
    firebaseUid: `ustaad-staff-read-${id}`,
    phone: `+9194200${id.padStart(5, '0')}`,
    email: `ustaad-staff-read-${id}@example.com`,
    emailVerified: true,
  };
  const token = ctx.verifier.add(`token-ustaad-staff-read-0000${id}`, { ...identity, staff2fa });
  const user = await ensureUser(ctx.db, identity);
  if (eligible) await grantUstaadEligibilityForTest(ctx.db, user.id);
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
    body: (text && (res.headers.get('content-type') ?? '').includes('json')
      ? JSON.parse(text)
      : null) as Record<string, unknown> & ErrorJson,
  };
};
const key = () => randomUUID();
const JOIN = (displayName: string, track = 'ustaad') => ({
  track,
  specialities: ['two_wheeler'],
  displayName,
  showGarage: false,
  pincode: '492001',
  areaLabel: 'Pandri',
  yearsClaimed: 6,
  workPlace: 'shop',
  verifyMethods: [],
  consents: { ustaad_profile: true, ustaad_directory: false, ustaad_training: false, ustaad_offers: false },
  turnstileToken: 'human-token-123',
});

let superAdmin: Person;
let cmRaipur: Person;
let cmBilaspur: Person;
let opsManager: Person;
let support: Person;
let cityManager: Person;
let finance: Person;
let marketing: Person;
let customer: Person;
let author: Person;
let reader: Person;
let banned: Person;
let staffMember: Person;
let authorMemberId = '';
let authorHandle = '';
let postId = '';
let heldPostId = '';
let questionCode = '';
let mediaId = '';
let pdfId = '';
let bilaspurMemberId = '';
let bilaspurJobCode = '';
let jobCode = '';

async function member(name: string): Promise<Person & { memberId: string }> {
  const p = await person(undefined, null, true);
  const r = await call(p, 'POST', '/ustaad/join', JOIN(name));
  expect(r.status).toBe(201);
  return { ...p, memberId: r.body.id as string };
}

beforeAll(async () => {
  const host = new MemoryHost();
  ctx = await buildApp({
    mediaHost: host,
    rateLimiter: limiter,
    turnstile: new FakeTurnstile(['human-token-123']),
    env: { USTAAD_SHARE_SECRET: 'x'.repeat(40) },
  });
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
  await ctx.db
    .insert(s.ustaadTags)
    .values({ slug: 'battery', nameEn: 'Battery', nameHi: 'बैटरी', group: 'part', aliases: ['battri'] });
  superAdmin = await person('super_admin');
  const list = await call(superAdmin, 'GET', '/admin/ustaad/settings');
  const row = (list.body.settings as { key: string; version: number | null }[]).find(
    (r) => r.key === 'ustaad.access',
  );
  expect(
    (
      await call(superAdmin, 'PUT', '/admin/ustaad/settings/ustaad.access', {
        value: 'open',
        version: row?.version ?? null,
      })
    ).status,
  ).toBe(200);
  cmRaipur = await person('community_manager', raipurId);
  cmBilaspur = await person('community_manager', bilaspurId);
  opsManager = await person('ops_manager');
  support = await person('support_agent');
  cityManager = await person('city_manager', raipurId);
  finance = await person('finance');
  marketing = await person('marketing');
  customer = await person();
  const a = await member('Ramesh Sahu');
  author = a;
  authorMemberId = a.memberId;
  const [m] = await ctx.db.select().from(s.ustaadMembers).where(eq(s.ustaadMembers.id, authorMemberId));
  authorHandle = m?.handle ?? '';
  reader = await member('Suresh Verma');
  const b = await member('Mohan Das');
  banned = b;
  // A staff member who also joined: stays "as a member" (spec 23 § 21-RB), never the read-only view.
  staffMember = await member('Kiran Patel');
  await grantRole(ctx.db, { userId: staffMember.id, role: 'support_agent', cityId: null, grantedBy: null });

  const p = await call(author, 'POST', '/ustaad/posts', {
    kind: 'text',
    body: 'Splendor clutch cable badla, ab smooth hai',
    idemKey: key(),
  });
  expect(p.status).toBe(201);
  postId = p.body.id as string;
  const cm = await call(reader, 'POST', `/ustaad/posts/${postId}/comments`, {
    body: 'Badhiya kaam',
    idemKey: key(),
  });
  expect(cm.status).toBe(201);
  const [held] = await ctx.db
    .insert(s.ustaadPosts)
    .values({
      authorId: authorMemberId,
      cityId: raipurId,
      kind: 'text',
      body: 'Held for review',
      status: 'held',
    })
    .returning();
  heldPostId = held?.id ?? '';
  // A photo on the Raipur post: the media route signs it for staff of Raipur only (security review).
  const objectKey = `m/${authorMemberId}/${randomUUID()}.webp`;
  host.objects.set(`media:${objectKey}`, { bytes: new Uint8Array([1, 2, 3]), mime: 'image/webp' });
  const [media] = await ctx.db
    .insert(s.ustaadMedia)
    .values({
      ownerMemberId: authorMemberId,
      host: 'supabase',
      bucket: 'media',
      kind: 'image',
      status: 'verified',
      declaredBytes: 3,
      declaredMime: 'image/webp',
      sha256: 'e'.repeat(64),
      objectKey,
      uploadExpiresAt: new Date(Date.now() + 3_600_000),
    })
    .returning();
  mediaId = media?.id ?? '';
  await ctx.db.insert(s.ustaadPostMedia).values({ postId, mediaId, position: 0 });
  const docKey = `d/${authorMemberId}/${randomUUID()}.pdf`;
  host.objects.set(`docs:${docKey}`, { bytes: new Uint8Array([37, 80, 68, 70]), mime: 'application/pdf' });
  const [doc] = await ctx.db
    .insert(s.ustaadMedia)
    .values({
      ownerMemberId: authorMemberId,
      host: 'supabase',
      bucket: 'docs',
      kind: 'document',
      status: 'verified',
      declaredBytes: 4,
      declaredMime: 'application/pdf',
      sha256: 'f'.repeat(64),
      objectKey: docKey,
      uploadExpiresAt: new Date(Date.now() + 3_600_000),
    })
    .returning();
  pdfId = doc?.id ?? '';
  await ctx.db.insert(s.ustaadPostMedia).values({ postId, mediaId: pdfId, position: 1 });
  jobCode = 'UJ-RPR-2026-STAFF2';
  const [trade] = await ctx.db
    .insert(s.tradeAccounts)
    .values({ userId: author.id, status: 'verified', businessName: 'Sahu Auto', businessType: 'garage' })
    .returning();
  await ctx.db.insert(s.ustaadJobs).values({
    code: jobCode,
    employerMemberId: authorMemberId,
    tradeAccountId: trade?.id ?? null,
    cityId: raipurId,
    areaLabel: 'Pandri',
    roleCode: 'mechanic_2w',
    title: 'Two-wheeler mechanic',
    description: 'Splendor and Activa work',
    payMinPaiseMonth: 1_200_000,
    payMaxPaiseMonth: 1_800_000,
    timing: 'full_time',
    adultAttestedAt: new Date(),
    status: 'open',
    expiresAt: new Date(Date.now() + 30 * 86_400_000),
  });
  const q = await call(author, 'POST', '/ustaad/questions', {
    title: 'Activa 6G pickup kam hai',
    segmentCode: 'two_wheeler',
    workCode: 'engine',
    idemKey: key(),
  });
  expect(q.status).toBe(201);
  questionCode = q.body.code as string;
  await ctx.db.update(s.ustaadMembers).set({ status: 'banned' }).where(eq(s.ustaadMembers.id, b.memberId));
});

const readRoutes = () => [
  '/ustaad/feed',
  '/ustaad/feed?tab=following',
  '/ustaad/feed/fresh?since=2026-11-27T00:00:00.000Z',
  `/ustaad/posts/${postId}`,
  `/ustaad/posts/${postId}/comments`,
  '/ustaad/stories',
  '/ustaad/tags?q=batt',
  '/ustaad/tags/battery',
  '/ustaad/discover',
  '/ustaad/discover/suggest?q=ram',
  '/ustaad/discover/tags',
  '/ustaad/discover/trending-tags',
  '/ustaad/discover/top-posts',
  '/ustaad/questions',
  `/ustaad/questions/${questionCode}`,
  '/ustaad/jobs',
  `/ustaad/jobs/${jobCode}`,
  `/ustaad/media/${mediaId}/url`,
  `/ustaad/profiles/${authorHandle}`,
  `/ustaad/members/${authorMemberId}/posts`,
  `/ustaad/members/${authorMemberId}/best-answers`,
];

/** Member routes a staff reader may never call (writes and the viewer's own lists). */
const writeRoutes = (): [string, string, unknown?][] => [
  ['POST', '/ustaad/posts', { kind: 'text', body: 'staff post', idemKey: key() }],
  ['POST', `/ustaad/posts/${postId}/like`],
  ['POST', `/ustaad/posts/${postId}/useful`],
  ['POST', `/ustaad/posts/${postId}/save`],
  ['POST', `/ustaad/posts/${postId}/share`, { channel: 'copy' }],
  ['POST', `/ustaad/posts/${postId}/comments`, { body: 'staff comment', idemKey: key() }],
  ['DELETE', `/ustaad/posts/${postId}`],
  ['POST', '/ustaad/stories', {}],
  ['POST', `/ustaad/stories/${randomUUID()}/view`],
  ['PUT', '/ustaad/tags/battery/follow'],
  ['POST', '/ustaad/questions', { title: 'Staff question', idemKey: key() }],
  ['POST', `/ustaad/questions/${questionCode}/answers`, { body: 'Staff answer', idemKey: key() }],
  ['PUT', `/ustaad/follows/${authorMemberId}`],
  ['POST', '/ustaad/connections', { memberId: authorMemberId }],
  ['PUT', `/ustaad/blocks/${authorMemberId}`],
  ['POST', '/ustaad/threads', { memberId: authorMemberId }],
  ['GET', '/ustaad/threads'],
  ['POST', '/ustaad/jobs', {}],
  ['POST', '/ustaad/jobs/UJ-RPR-2026-AAAAAA/apply', {}],
  ['PUT', `/ustaad/saves/post/${postId}`],
  ['GET', '/ustaad/saves'],
  ['GET', '/ustaad/me/posts'],
  ['GET', '/ustaad/feed/limits'],
  ['GET', '/ustaad/follows'],
  ['POST', '/ustaad/reports', { targetType: 'post', targetId: postId, reasonCode: 'spam' }],
  ['POST', '/ustaad/media', {}],
  ['POST', '/ustaad/vouches', {}],
  ['PATCH', '/ustaad/me', {}],
  ['GET', '/ustaad/promotions'],
  ['GET', '/ustaad/me/standing'],
];

describe('staff readers (ustaad:read or ustaad:moderate, no membership)', () => {
  it('read every allow-listed route as a member would (super admin, community manager, ops, support, city manager)', async () => {
    for (const p of [superAdmin, cmRaipur, opsManager, support, cityManager])
      for (const path of readRoutes()) {
        const r = await call(p, 'GET', path);
        expect(r.status, path).toBe(200);
      }
  });

  it('see the post in the feed, a following tab that is empty, and no "mine", like or save marks', async () => {
    const f = await call(cmRaipur, 'GET', '/ustaad/feed');
    const items = f.body.items as { id: string; mine: boolean; likedByMe: boolean; savedByMe: boolean }[];
    const mine = items.find((i) => i.id === postId);
    expect(mine).toMatchObject({ mine: false, likedByMe: false, savedByMe: false });
    // The held post never appears in a list; staff open it by id.
    expect(items.map((i) => i.id)).not.toContain(heldPostId);
    const following = await call(cmRaipur, 'GET', '/ustaad/feed?tab=following');
    expect(following.body.items).toEqual([]);
  });

  it('open a held post by id, marked by its status; a member who is not the author gets 404', async () => {
    const r = await call(cmRaipur, 'GET', `/ustaad/posts/${heldPostId}`);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ id: heldPostId, status: 'held', mine: false });
    expect((await call(reader, 'GET', `/ustaad/posts/${heldPostId}`)).status).toBe(404);
  });

  it('a city B community manager gets 404 on city A content and an empty city A feed', async () => {
    expect((await call(cmBilaspur, 'GET', `/ustaad/posts/${postId}`)).status).toBe(404);
    expect((await call(cmBilaspur, 'GET', `/ustaad/posts/${heldPostId}`)).status).toBe(404);
    expect((await call(cmBilaspur, 'GET', `/ustaad/questions/${questionCode}`)).status).toBe(404);
    const f = await call(cmBilaspur, 'GET', '/ustaad/feed');
    expect(f.status).toBe(200);
    expect((f.body.items as { id: string }[]).map((i) => i.id)).not.toContain(postId);
  });

  it('city scope on every route: a city B manager gets 404 on each city A item and sees none of them in lists; all-cities staff see them', async () => {
    for (const path of [
      `/ustaad/posts/${postId}`,
      `/ustaad/posts/${postId}/comments`,
      `/ustaad/questions/${questionCode}`,
      `/ustaad/jobs/${jobCode}`,
      `/ustaad/media/${mediaId}/url`,
      `/ustaad/media/${pdfId}/pdf`,
      `/ustaad/profiles/${authorHandle}`,
      `/ustaad/members/${authorMemberId}/posts`,
      `/ustaad/members/${authorMemberId}/best-answers`,
    ]) {
      expect((await call(cmBilaspur, 'GET', path)).status, `city B ${path}`).toBe(404);
      expect((await call(superAdmin, 'GET', path)).status, `all cities ${path}`).toBe(200);
      expect((await call(cmRaipur, 'GET', path)).status, `city A ${path}`).toBe(200);
    }
    const lists: [string, (b: Record<string, unknown>) => string[]][] = [
      ['/ustaad/feed', (b) => (b.items as { id: string }[]).map((i) => i.id)],
      ['/ustaad/feed?tab=following', (b) => (b.items as { id: string }[]).map((i) => i.id)],
      ['/ustaad/tags/battery', (b) => (b.items as { id: string }[]).map((i) => i.id)],
      ['/ustaad/questions', (b) => (b.items as { code: string }[]).map((i) => i.code)],
      ['/ustaad/jobs', (b) => (b.items as { code: string }[]).map((i) => i.code)],
      ['/ustaad/discover/top-posts', (b) => (b.items as { id: string }[]).map((i) => i.id)],
      ['/ustaad/discover', (b) => (b.items as { id: string }[]).map((i) => i.id)],
      ['/ustaad/discover/suggest?q=ram', (b) => (b.members as { id: string }[]).map((i) => i.id)],
    ];
    for (const [path, ids] of lists) {
      const r = await call(cmBilaspur, 'GET', path);
      expect(r.status, path).toBe(200);
      const seen = ids(r.body);
      for (const id of [postId, questionCode, jobCode, authorMemberId])
        expect(seen, `city B ${path}`).not.toContain(id);
    }
    const all = await call(superAdmin, 'GET', '/ustaad/questions');
    expect((all.body.items as { code: string }[]).map((i) => i.code)).toContain(questionCode);
    const jobs = await call(cmRaipur, 'GET', '/ustaad/jobs');
    expect((jobs.body.items as { code: string }[]).map((i) => i.code)).toContain(jobCode);
  });

  it('staff reads move no member counter and write no member event (Discover cap, suggest cap, discover_served)', async () => {
    const before = await ctx.db.select().from(s.ustaadDailyCounters);
    const events = async () =>
      (await ctx.db.select().from(s.ustaadEvents)).filter((e) => e.kind === 'discover_served').length;
    const served = await events();
    for (const p of [superAdmin, cmRaipur])
      for (const path of [
        '/ustaad/discover',
        '/ustaad/discover/suggest?q=ram',
        '/ustaad/discover/suggest?q=ra',
      ])
        expect((await call(p, 'GET', path)).status, path).toBe(200);
    expect(await ctx.db.select().from(s.ustaadDailyCounters)).toHaveLength(before.length);
    expect(await events()).toBe(served);
  });

  it('a staff grant without the two-step staff session reads nothing (generic 404)', async () => {
    const withheld = await person('community_manager', raipurId, false, false);
    for (const path of readRoutes()) expect((await call(withheld, 'GET', path)).status, path).toBe(404);
    expect((await call(withheld, 'POST', `/ustaad/posts/${postId}/like`)).status).toBe(404);
  });

  it('never write as a member: 403 USTAAD_STAFF_READ_ONLY on every write and every own-list route', async () => {
    for (const p of [superAdmin, cmRaipur, cityManager])
      for (const [method, path, payload] of writeRoutes()) {
        const r = await call(p, method, path, payload);
        expect(r.status, `${method} ${path}`).toBe(403);
        expect(r.body.error.code, `${method} ${path}`).toBe('USTAAD_STAFF_READ_ONLY');
      }
    const [c] = await ctx.db
      .select()
      .from(s.ustaadPostCounters)
      .where(eq(s.ustaadPostCounters.postId, postId));
    expect(c).toMatchObject({ likes: 0, saves: 0, comments: 1 });
  });

  it('fails closed: every member route in the API description that is not on the allowlist answers 403', async () => {
    const doc = (await (await ctx.app.request('/openapi.json')).json()) as {
      paths: Record<string, Record<string, unknown>>;
    };
    // Not behind the member guard by design: the gate's own answers, the join itself, the public owner page.
    const outside = new Set([
      'GET /ustaad/me',
      'POST /ustaad/join',
      'GET /ustaad-access',
      'GET /ustaad-attest/{token}',
      'POST /ustaad-attest/{token}',
      'GET /ustaad/s/{token}',
    ]);
    let checked = 0;
    for (const [path, ops] of Object.entries(doc.paths)) {
      if (!path.startsWith('/v1/ustaad')) continue;
      const bare = path.replace(/^\/v1/, '');
      for (const method of Object.keys(ops)) {
        const M = method.toUpperCase();
        if (outside.has(`${M} ${bare}`)) continue;
        if (M === 'GET' && (USTAAD_STAFF_READ_PATHS as readonly string[]).includes(bare)) continue;
        const concrete = bare.replace(/\{[^}]+\}/g, (m) =>
          m === '{handle}' || m === '{slug}' || m === '{kind}' || m === '{action}' ? 'post' : randomUUID(),
        );
        expect(isUstaadStaffReadCall(M, concrete), `${M} ${bare}`).toBe(false);
        const r = await call(cmRaipur, M, concrete, M === 'GET' || M === 'DELETE' ? undefined : {});
        expect(r.status, `${M} ${bare}`).toBe(403);
        expect(r.body.error.code, `${M} ${bare}`).toBe('USTAAD_STAFF_READ_ONLY');
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThan(60);
  });

  it('GET /ustaad/me tells the web this viewer reads only', async () => {
    const r = await call(cmRaipur, 'GET', '/ustaad/me');
    expect(r.body).toMatchObject({ member: null, staffPreview: true, staffReadOnly: true });
    const f = await call(finance, 'GET', '/ustaad/me');
    expect(f.body).toMatchObject({ member: null, staffReadOnly: false });
  });
});

describe('everyone else keeps their answers', () => {
  it('finance, marketing and a customer: 404 on every read and write route', async () => {
    for (const p of [finance, marketing, customer]) {
      for (const path of readRoutes()) expect((await call(p, 'GET', path)).status, path).toBe(404);
      for (const [method, path, payload] of writeRoutes())
        expect((await call(p, method, path, payload)).status, `${method} ${path}`).toBe(404);
    }
  });

  it('signed out: 401 on every read and write route', async () => {
    for (const path of readRoutes()) expect((await call(null, 'GET', path)).status, path).toBe(401);
    for (const [method, path, payload] of writeRoutes())
      expect((await call(null, method, path, payload)).status, `${method} ${path}`).toBe(401);
  });

  it('a banned member: 403 USTAAD_BANNED on reads, never the staff view', async () => {
    for (const path of readRoutes()) {
      const r = await call(banned, 'GET', path);
      expect(r.status, path).toBe(403);
      expect(r.body.error.code).toBe('USTAAD_BANNED');
    }
  });

  it('a member reads as before and a staff member who joined still writes as a member', async () => {
    for (const path of readRoutes()) expect((await call(reader, 'GET', path)).status, path).toBe(200);
    const like = await call(staffMember, 'POST', `/ustaad/posts/${postId}/like`);
    expect(like.status).toBe(200);
    expect((await call(staffMember, 'GET', '/ustaad/me')).body).toMatchObject({ staffReadOnly: false });
    expect(bilaspurId).not.toBe(raipurId);
  });
});

/** Independent security review (2026-12-03): M1 (what a read-only role sees by id), M2 (trace), L3 (cap), city picker. */
describe('security review fixes', () => {
  const audits = async (entityId: string) =>
    (await ctx.db.select().from(s.auditLog).where(eq(s.auditLog.entityId, entityId))).filter(
      (a) => a.action === 'ustaad.staff_read',
    );
  const post = async (status: string, body: string) => {
    const [row] = await ctx.db
      .insert(s.ustaadPosts)
      .values({ authorId: authorMemberId, cityId: raipurId, kind: 'text', body, status })
      .returning();
    return row?.id ?? '';
  };

  it('M1: ustaad:read alone sees only what members see; held/removed by id need ustaad:moderate', async () => {
    // A Raipur city manager holds ustaad:read only.
    expect((await call(cityManager, 'GET', `/ustaad/posts/${heldPostId}`)).status).toBe(404);
    expect((await call(cmRaipur, 'GET', `/ustaad/posts/${heldPostId}`)).status).toBe(200);
  });

  it('M1: posts the author deleted and posts under legal or child-safety hold stay console-only', async () => {
    const deleted = await post('hidden_author', 'Deleted by the author');
    const held = await post('removed', 'Removed and on legal hold');
    await ctx.db.insert(s.ustaadRemovedArchive).values({
      targetType: 'post',
      targetId: held,
      snapshot: { schema_version: 1, body: 'x' },
      retainUntil: new Date(Date.now() + 86_400_000),
      legalHold: 'child_safety',
    });
    const removed = await post('removed', 'Removed for spam');
    for (const id of [deleted, held])
      expect((await call(superAdmin, 'GET', `/ustaad/posts/${id}`)).status, id).toBe(404);
    const r = await call(superAdmin, 'GET', `/ustaad/posts/${removed}`);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ status: 'removed' });
  });

  it('M1: held comments show to moderators only', async () => {
    const [c] = await ctx.db
      .insert(s.ustaadComments)
      .values({ postId, authorId: authorMemberId, body: 'Held comment', status: 'held' })
      .returning();
    const ids = async (p: Person) =>
      ((await call(p, 'GET', `/ustaad/posts/${postId}/comments`)).body.items as { id: string }[]).map(
        (i) => i.id,
      );
    expect(await ids(cityManager)).not.toContain(c?.id);
    expect(await ids(cmRaipur)).toContain(c?.id);
    expect(await audits(c?.id ?? '')).toHaveLength(1);
  });

  it('M2: opening an item members cannot see writes one audit row (no content); member-visible reads write none', async () => {
    const removed = await post('removed', 'Removed text that must not be copied into the audit log');
    expect((await call(cmRaipur, 'GET', `/ustaad/posts/${removed}`)).status).toBe(200);
    const rows = await audits(removed);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ actorUserId: cmRaipur.id, entity: 'ustaad_post', reason: 'staff_view' });
    expect(JSON.stringify(rows[0])).not.toContain('Removed text');
    expect((await call(cmRaipur, 'GET', `/ustaad/posts/${postId}`)).status).toBe(200);
    expect(await audits(postId)).toHaveLength(0);
  });

  it('L3: a staff reader may see at most a daily number of member cards in Discover (fail closed, 429)', async () => {
    const rule = USTAAD_RATE_RULES.staffMemberCards;
    await limiter.hit(rule, opsManager.id, rule.limit);
    const r = await call(opsManager, 'GET', '/ustaad/discover');
    expect(r.status).toBe(429);
    expect(r.body.error.code).toBe('USTAAD_DAILY_CAP');
    expect((await call(opsManager, 'GET', '/ustaad/discover/suggest?q=ram')).status).toBe(429);
  });

  it('city picker: ?city= within the scope on Jobs, Top posts and Discover tags; outside it 404', async () => {
    const m = await member('Bilaspur Wala');
    bilaspurMemberId = m.memberId;
    await ctx.db
      .update(s.ustaadMembers)
      .set({ cityId: bilaspurId })
      .where(eq(s.ustaadMembers.id, bilaspurMemberId));
    const [trade] = await ctx.db
      .insert(s.tradeAccounts)
      .values({ userId: m.id, status: 'verified', businessName: 'Bilaspur Auto', businessType: 'garage' })
      .returning();
    bilaspurJobCode = 'UJ-BLP-2026-STAFF3';
    await ctx.db.insert(s.ustaadJobs).values({
      code: bilaspurJobCode,
      employerMemberId: bilaspurMemberId,
      tradeAccountId: trade?.id ?? null,
      cityId: bilaspurId,
      areaLabel: 'Sarkanda',
      roleCode: 'mechanic_2w',
      title: 'Two-wheeler mechanic',
      description: 'Splendor and Activa work',
      payMinPaiseMonth: 1_200_000,
      payMaxPaiseMonth: 1_800_000,
      timing: 'full_time',
      adultAttestedAt: new Date(),
      status: 'open',
      expiresAt: new Date(Date.now() + 30 * 86_400_000),
    });
    const codes = async (p: Person, q: string) =>
      ((await call(p, 'GET', `/ustaad/jobs${q}`)).body.items as { code: string }[]).map((j) => j.code);
    expect(await codes(superAdmin, '?city=BLP')).toContain(bilaspurJobCode);
    expect(await codes(superAdmin, '?city=RPR')).not.toContain(bilaspurJobCode);
    expect((await call(cmRaipur, 'GET', '/ustaad/jobs?city=BLP')).status).toBe(404);
    for (const path of ['/ustaad/discover/top-posts?city=BLP', '/ustaad/discover/tags?city=BLP'])
      expect((await call(superAdmin, 'GET', path)).status, path).toBe(200);
    expect((await call(cmRaipur, 'GET', '/ustaad/discover/top-posts?city=BLP')).status).toBe(404);
    expect((await call(cmRaipur, 'GET', '/ustaad/discover/tags?city=BLP')).status).toBe(404);
  });
});
