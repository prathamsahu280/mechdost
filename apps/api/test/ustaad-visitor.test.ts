/**
 * Approval to membership over HTTP, and the visitor view (founder 2026-12-26; spec 23 § 4a-quater, § 4a-quinquies):
 * every member route a visitor may call is GET and on the allowlist; everything else answers USTAAD_JOIN_NEEDED; the
 * view is off by default, ends with a suspension, and a visitor who joins is a member at once.
 */
import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { eq } from '@mechdost/db/testing';
import {
  approveMechanicApplication,
  ensureUser,
  grantRole,
  mechanicNudgeFor,
  recordMechanicNudgeShown,
  submitMechanicApplication,
} from '@mechdost/db/repo';
import * as s from '@mechdost/db/schema';
import {
  isUstaadVisitorReadCall,
  USTAAD_JOIN_NEEDED,
  USTAAD_VISITOR_READ_PATHS,
} from '@mechdost/shared/ustaad/visitor';
import { bearer, buildApp, FakeTurnstile, type ErrorJson } from './helpers';
import { MemoryHost } from './ustaad-memory-host';

let ctx: Awaited<ReturnType<typeof buildApp>>;
let n = 0;
let staffId = '';

interface Person {
  id: string;
  headers: Record<string, string>;
}

async function person(role?: string): Promise<Person> {
  n += 1;
  const id = String(n).padStart(4, '0');
  const identity = {
    firebaseUid: `visitor-${id}`,
    phone: `+9197111${id.padStart(5, '0')}`,
    email: `visitor-${id}@example.com`,
    emailVerified: true,
  };
  const token = ctx.verifier.add(`token-ustaad-visitor-00${id}`, { ...identity, staff2fa: true });
  const user = await ensureUser(ctx.db, identity);
  if (role) await grantRole(ctx.db, { userId: user.id, role, cityId: null, grantedBy: null });
  return { id: user.id, headers: { ...bearer(token), 'content-type': 'application/json' } };
}

/** An approved mechanic. `consent` as ticked in the form; without it approval creates no membership. */
async function approved(consent: boolean): Promise<Person> {
  const p = await person();
  const r = await submitMechanicApplication(ctx.db, {
    userId: p.id,
    name: 'Test Mechanic',
    pincode: '492001',
    specialities: ['two_wheeler', 'engine'],
    yearsClaimed: 5,
    serviceRadiusKm: 5,
    track: 'ustaad',
    workPlace: 'shop',
    ...(consent ? { profileConsent: true as const } : {}),
  });
  await approveMechanicApplication(ctx.db, {
    scope: { all: true },
    code: r.code,
    expectedVersion: 1,
    staffUserId: staffId,
  });
  return p;
}

async function call(p: Person | null, method: string, path: string, payload?: unknown) {
  const res = await ctx.app.request(`/v1${path}`, {
    method,
    headers: p?.headers ?? { 'content-type': 'application/json' },
    ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
  });
  const text = await res.text();
  const body = (text.startsWith('{') ? JSON.parse(text) : {}) as Record<string, unknown> & ErrorJson;
  return { status: res.status, body, code: (body as Partial<ErrorJson>).error?.code };
}

async function setting(key: string, value: unknown) {
  await ctx.db.delete(s.settings).where(eq(s.settings.key, key));
  await ctx.db.insert(s.settings).values({ key, value });
}

beforeAll(async () => {
  ctx = await buildApp({ mediaHost: new MemoryHost(), turnstile: new FakeTurnstile(['human-token-123']) });
  const [state] = await ctx.db
    .insert(s.states)
    .values({ code: 'CG', name: 'Chhattisgarh', gstStateCode: '22' })
    .returning();
  const [city] = await ctx.db
    .insert(s.cities)
    .values({ stateId: state!.id, code: 'RPR', slug: 'raipur', name: 'Raipur', status: 'live' })
    .returning();
  await ctx.db.insert(s.pincodes).values({
    pincode: '492001',
    stateId: state!.id,
    cityId: city!.id,
    centroid: { lng: 81.64, lat: 21.227 },
  });
  await ctx.db.insert(s.ustaadReachCities).values({ cityId: city!.id, enabled: true });
  await setting('ustaad.access', 'open');
  staffId = (await person('super_admin')).id;
});

/** Every `/ustaad` route the app registers that a member guard covers, with ids filled in. */
function memberRoutes(): { method: string; path: string; template: string }[] {
  const doc = ctx.app.getOpenAPIDocument({ openapi: '3.0.0', info: { title: 't', version: '1' } });
  const id = '01900000-0000-7000-8000-000000000000';
  const out: { method: string; path: string; template: string }[] = [];
  for (const [template, item] of Object.entries(doc.paths)) {
    const at = template.indexOf('/ustaad/');
    if (at < 0 || template.includes('/admin/')) continue;
    const bare = template.slice(at);
    for (const method of Object.keys(item))
      out.push({
        method: method.toUpperCase(),
        template: bare,
        path: bare.replace(/\{[^}]+\}/g, id),
      });
  }
  return out;
}

/** Routes outside the member guard: joining, asking who I am, the standing page and public share links. */
const NOT_MEMBER_GUARDED = ['/ustaad/me', '/ustaad/join', '/ustaad/me/standing', '/ustaad/me/appeals'];

describe('approval over HTTP', () => {
  it('with the form consent the applicant is a member at once', async () => {
    const p = await approved(true);
    const me = await call(p, 'GET', '/ustaad/me');
    expect(me.status).toBe(200);
    expect(me.body.member).not.toBeNull();
    expect(me.body.visitor).toBeUndefined();
  });
});

describe('the visitor view', () => {
  it('is off by default: an approved non-member sees what they saw before', async () => {
    const p = await approved(false);
    expect((await call(p, 'GET', '/ustaad/me')).code).toBe('USTAAD_NOT_MEMBER');
    expect((await call(p, 'GET', '/ustaad/feed')).status).toBe(404);
  });

  describe('switched on', () => {
    beforeAll(async () => {
      await setting('ustaad.general.visitor_read', true);
    });

    it('answers who they are and serves the allowlisted reads', async () => {
      const p = await approved(false);
      const me = await call(p, 'GET', '/ustaad/me');
      expect(me.body).toMatchObject({ member: null, visitor: true, staffPreview: false });
      for (const path of [
        '/ustaad/feed',
        '/ustaad/feed/fresh?since=2026-01-01T00:00:00.000Z',
        '/ustaad/stories',
        '/ustaad/tags',
        '/ustaad/questions',
      ]) {
        const r = await call(p, 'GET', path);
        expect([path, r.status === 200 || r.status === 400]).toEqual([path, true]);
      }
    });

    it('shows what a member would: not held posts, and a block made before leaving still holds', async () => {
      const post = async (who: Person, body: string) => {
        const r = await call(who, 'POST', '/ustaad/posts', { kind: 'text', body, idemKey: randomUUID() });
        expect(r.status).toBe(201);
        return r.body.id as string;
      };
      const memberIdOf = async (p: Person) =>
        (await ctx.db.select().from(s.ustaadMembers).where(eq(s.ustaadMembers.userId, p.id)))[0]!.id;
      const author = await approved(true);
      const blockedAuthor = await approved(true);
      const visible = await post(author, 'Clutch cable badla, ab smooth hai');
      const fromBlocked = await post(blockedAuthor, 'Chain kit badli');
      const authorId = await memberIdOf(author);
      const [cityRow] = await ctx.db.select().from(s.cities);
      const [held] = await ctx.db
        .insert(s.ustaadPosts)
        .values({ authorId, cityId: cityRow!.id, kind: 'text', body: 'Held for review', status: 'held' })
        .returning();
      // A file that hangs on no post (a message's, a job application's).
      const [loose] = await ctx.db
        .insert(s.ustaadMedia)
        .values({
          ownerMemberId: authorId,
          host: 'supabase',
          bucket: 'media',
          kind: 'image',
          status: 'verified',
          declaredBytes: 3,
          declaredMime: 'image/webp',
          sha256: 'e'.repeat(64),
          objectKey: `m/${authorId}/${randomUUID()}.webp`,
          uploadExpiresAt: new Date(Date.now() + 3_600_000),
        })
        .returning();

      const left = await approved(true);
      const leftId = await memberIdOf(left);
      await ctx.db
        .insert(s.ustaadBlocks)
        .values({ memberId: leftId, targetId: await memberIdOf(blockedAuthor) });
      await ctx.db
        .update(s.ustaadMembers)
        .set({ status: 'left', leftAt: new Date() })
        .where(eq(s.ustaadMembers.id, leftId));
      expect((await call(left, 'GET', '/ustaad/me')).body).toMatchObject({ visitor: true });

      const feed = await call(left, 'GET', '/ustaad/feed');
      expect(feed.status).toBe(200);
      const seen = JSON.stringify(feed.body);
      expect([seen.includes(visible), seen.includes(fromBlocked), seen.includes(held!.id)]).toEqual([
        true,
        false,
        false,
      ]);
      expect((await call(left, 'GET', `/ustaad/posts/${visible}`)).status).toBe(200);
      expect((await call(left, 'GET', `/ustaad/posts/${fromBlocked}`)).status).toBe(404);
      expect((await call(left, 'GET', `/ustaad/posts/${held!.id}`)).status).toBe(404);
      expect((await call(left, 'GET', `/ustaad/media/${loose!.id}/url`)).status).toBe(404);
    });

    it('refuses every other member route and every write, route by route', async () => {
      const p = await approved(false);
      const routes = memberRoutes().filter((r) => !NOT_MEMBER_GUARDED.includes(r.template));
      expect(routes.length).toBeGreaterThan(50);
      // What the rule lets through must be literally listed: a static sibling of a `{id}` path never slips in.
      const listed: readonly string[] = USTAAD_VISITOR_READ_PATHS;
      expect(
        routes.filter((r) => isUstaadVisitorReadCall(r.method, r.path) && !listed.includes(r.template)),
      ).toEqual([]);
      const wrong: string[] = [];
      for (const r of routes) {
        if (isUstaadVisitorReadCall(r.method, r.path)) continue;
        if (r.template.startsWith('/ustaad/s/') || r.template.startsWith('/ustaad/me/appeals')) continue;
        const res = await call(p, r.method, r.path, r.method === 'GET' ? undefined : {});
        // Refused as "join first", or not found at all. A rate limit would hide the rest, so it fails here.
        if (res.status < 300 || (res.code !== USTAAD_JOIN_NEEDED && res.status !== 404))
          wrong.push(`${r.method} ${r.template} ${String(res.status)} ${String(res.code)}`);
      }
      expect(wrong).toEqual([]);
    });

    it('the pop-up by time: 3 days apart, 3 times at most, never counted twice by two tabs', async () => {
      const p = await approved(false);
      const me = { userId: p.id };
      expect((await call(p, 'GET', '/me/mechanic-nudge')).body).toEqual({ prompt: 'visitor_join' });
      const day = 86_400_000;
      const start = Date.now();
      const at = (days: number) => new Date(start + days * day);
      const both = await Promise.all([
        recordMechanicNudgeShown(ctx.db, me, 'visitor_join', at(0)),
        recordMechanicNudgeShown(ctx.db, me, 'visitor_join', at(0)),
      ]);
      expect(both.sort()).toEqual([false, true]);
      expect((await call(p, 'GET', '/me/mechanic-nudge')).body).toEqual({ prompt: null });
      expect(await mechanicNudgeFor(ctx.db, me, at(2.9))).toBeNull();
      expect(await mechanicNudgeFor(ctx.db, me, at(3.1))).toBe('visitor_join');
      expect(await recordMechanicNudgeShown(ctx.db, me, 'visitor_join', at(3.1))).toBe(true);
      expect(await recordMechanicNudgeShown(ctx.db, me, 'visitor_join', at(6.2))).toBe(true);
      expect(await mechanicNudgeFor(ctx.db, me, at(40))).toBeNull();
    });

    it('the pop-up endpoint answers only about the caller, and nobody signed out', async () => {
      expect((await call(null, 'GET', '/me/mechanic-nudge')).status).toBe(401);
      expect((await call(await person(), 'GET', '/me/mechanic-nudge')).body).toEqual({ prompt: null });
      expect((await call(await person('super_admin'), 'GET', '/me/mechanic-nudge')).body).toEqual({
        prompt: null,
      });
    });

    it('signed out and a customer see nothing', async () => {
      expect((await call(null, 'GET', '/ustaad/feed')).status).toBe(401);
      expect((await call(await person(), 'GET', '/ustaad/feed')).status).toBe(404);
    });

    it('a suspended mechanic sees nothing', async () => {
      const p = await approved(false);
      await ctx.db
        .update(s.partnerApplications)
        .set({ standing: 'suspended' })
        .where(eq(s.partnerApplications.applicantUserId, p.id));
      expect((await call(p, 'GET', '/ustaad/feed')).status).toBe(404);
    });

    it('joining makes them a member at once; a second tab is told they are already in', async () => {
      const p = await approved(false);
      const body = {
        track: 'ustaad',
        specialities: ['two_wheeler', 'engine'],
        displayName: 'Test Mechanic',
        showGarage: false,
        pincode: '492001',
        areaLabel: 'Pandri',
        yearsClaimed: 5,
        workPlace: 'shop',
        verifyMethods: [],
        consents: {
          ustaad_profile: true,
          ustaad_directory: false,
          ustaad_training: false,
          ustaad_offers: false,
        },
        source: 'sheet_action',
        turnstileToken: 'human-token-123',
      };
      const [a, b] = await Promise.all([
        call(p, 'POST', '/ustaad/join', body),
        call(p, 'POST', '/ustaad/join', body),
      ]);
      expect([a.status, b.status].sort()).toEqual([201, 409]);
      const me = await call(p, 'GET', '/ustaad/me');
      expect(me.body.member).not.toBeNull();
      expect(me.body.visitor).toBeUndefined();
    });
  });
});
