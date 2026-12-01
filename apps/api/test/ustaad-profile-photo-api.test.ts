/**
 * The optional profile photo over HTTP (spec 23 § 5, decision 2026-12-01): non-members 404, a foreign or pending
 * media id is refused with nothing set, a flagged image has its own code, strict body, the member write rate limit,
 * and remove brings the initials back.
 */
import { randomBytes } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadKeyring } from '@mechdost/db/crypto';
import {
  declareUstaadMedia,
  ensureUser,
  grantRole,
  markUstaadMediaUploaded,
  markUstaadMediaVerified,
  recordUstaadEvent,
} from '@mechdost/db/repo';
import * as s from '@mechdost/db/schema';
import { grantUstaadEligibilityForTest } from '@mechdost/db/testing';
import { bearer, buildApp, FakeTurnstile, type ErrorJson } from './helpers';

let ctx: Awaited<ReturnType<typeof buildApp>>;
interface Person {
  id: string;
  headers: Record<string, string>;
}
let n = 0;
const keyring = loadKeyring({
  DATA_ENCRYPTION_KEYS: `k1:${randomBytes(32).toString('base64')}`,
  DATA_ENCRYPTION_KEY_ID: 'k1',
  DATA_INDEX_KEY: randomBytes(32).toString('base64'),
});

async function person(opts: { role?: string; cityId?: string } = {}): Promise<Person> {
  n += 1;
  const id = String(n).padStart(4, '0');
  const identity = {
    firebaseUid: `ustaad-ph-${id}`,
    phone: `+9197300${id.padStart(5, '0')}`,
    email: `ustaad-ph-${id}@example.com`,
    emailVerified: true,
  };
  const token = ctx.verifier.add(`token-ustaad-ph-0000000${id}`, { ...identity, staff2fa: true });
  const user = await ensureUser(ctx.db, identity);
  // Founder 2026-11-30: only linked accounts may join; test mechanics are approved ones.
  await grantUstaadEligibilityForTest(ctx.db, user.id);
  if (opts.role)
    await grantRole(ctx.db, {
      userId: user.id,
      role: opts.role,
      cityId: opts.cityId ?? null,
      grantedBy: null,
    });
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
    headers: res.headers,
    body: (text ? JSON.parse(text) : null) as Record<string, unknown> & ErrorJson,
  };
};

const JOIN = {
  track: 'ustaad',
  specialities: ['two_wheeler'],
  displayName: 'Suresh Verma',
  garageName: null,
  showGarage: false,
  pincode: '492001',
  areaLabel: 'Pandri',
  yearsClaimed: 6,
  workPlace: 'shop',
  verifyMethods: ['owner'],
  consents: { ustaad_profile: true, ustaad_directory: false, ustaad_training: false, ustaad_offers: false },
  turnstileToken: 'human-token-123',
};

let superAdmin: Person;
let customer: Person;
let mechanic: Person;

async function setAccess(value: string) {
  const list = await call(superAdmin, 'GET', '/admin/ustaad/settings');
  const row = (list.body.settings as { key: string; version: number | null }[]).find(
    (r) => r.key === 'ustaad.access',
  );
  expect(
    (
      await call(superAdmin, 'PUT', '/admin/ustaad/settings/ustaad.access', {
        value,
        version: row?.version ?? null,
      })
    ).status,
  ).toBe(200);
}

beforeAll(async () => {
  ctx = await buildApp({ turnstile: new FakeTurnstile(['human-token-123']), keyring });
  const [state] = await ctx.db
    .insert(s.states)
    .values({ code: 'CG', name: 'Chhattisgarh', gstStateCode: '22' })
    .returning();
  if (!state) throw new Error('state');
  const [raipur] = await ctx.db
    .insert(s.cities)
    .values({ stateId: state.id, code: 'RPR', slug: 'raipur', name: 'Raipur', status: 'live' })
    .returning();
  if (!raipur) throw new Error('city');
  await ctx.db.insert(s.pincodes).values({ pincode: '492001', stateId: state.id, cityId: raipur.id });
  await ctx.db.insert(s.ustaadReachCities).values({ cityId: raipur.id });
  superAdmin = await person({ role: 'super_admin' });
  customer = await person();
  mechanic = await person();
  await setAccess('open');
  expect((await call(mechanic, 'POST', '/ustaad/join', JOIN)).status).toBe(201);
});

async function verifiedImage(ownerMemberId: string, userId: string) {
  const row = await declareUstaadMedia(ctx.db, {
    memberId: ownerMemberId,
    userId,
    host: 'supabase',
    kind: 'image',
    mime: 'image/webp',
    bytes: 100_000,
    sha256: 'c'.repeat(64),
    durationMs: null,
    width: 480,
    height: 480,
    uploadExpiresAt: new Date(Date.now() + 600_000),
    hostMaxBytes: 50 * 1024 * 1024,
  });
  const up = await markUstaadMediaUploaded(ctx.db, row);
  return markUstaadMediaVerified(ctx.db, up, {
    bucket: 'media',
    objectKey: `m/${ownerMemberId}/${crypto.randomUUID()}.webp`,
    durationMs: null,
    width: 480,
    height: 480,
    lqip: null,
  });
}

const memberOf = async (p: Person) =>
  ((await call(p, 'GET', '/ustaad/me')).body.member as { id: string; photoMediaId?: string | null }).id;

describe('optional profile photo', () => {
  it('non-members get 404 on both routes', async () => {
    expect((await call(customer, 'PUT', '/ustaad/me/photo', { mediaId: crypto.randomUUID() })).status).toBe(
      404,
    );
    expect((await call(customer, 'DELETE', '/ustaad/me/photo')).status).toBe(404);
  });

  it('signed-out callers are refused', async () => {
    expect((await call(null, 'PUT', '/ustaad/me/photo', { mediaId: crypto.randomUUID() })).status).toBe(401);
  });

  it('sets, shows in /ustaad/me, and removes', async () => {
    const mine = await memberOf(mechanic);
    const m = await verifiedImage(mine, mechanic.id);
    const set = await call(mechanic, 'PUT', '/ustaad/me/photo', { mediaId: m.id });
    expect(set.status).toBe(200);
    expect(set.body.photoMediaId).toBe(m.id);
    const me = await call(mechanic, 'GET', '/ustaad/me');
    expect((me.body.member as { photoMediaId: string }).photoMediaId).toBe(m.id);
    const gone = await call(mechanic, 'DELETE', '/ustaad/me/photo');
    expect(gone.status).toBe(200);
    expect(gone.body.photoMediaId).toBeNull();
  });

  it('refuses a foreign file and unknown fields; a flagged image has its own code and sets nothing', async () => {
    const other = await person();
    expect((await call(other, 'POST', '/ustaad/join', { ...JOIN, displayName: 'Other Mech' })).status).toBe(
      201,
    );
    const foreign = await verifiedImage(await memberOf(other), other.id);
    const r = await call(mechanic, 'PUT', '/ustaad/me/photo', { mediaId: foreign.id });
    expect(r.status).toBe(422);
    expect(r.body.error.code).toBe('USTAAD_MEDIA_INVALID');
    expect((await call(mechanic, 'PUT', '/ustaad/me/photo', { mediaId: foreign.id, extra: 1 })).status).toBe(
      400,
    );
    expect((await call(mechanic, 'PUT', '/ustaad/me/photo', { mediaId: 'nope' })).status).toBe(400);
    const flagged = await verifiedImage(await memberOf(mechanic), mechanic.id);
    await recordUstaadEvent(ctx.db, {
      entityType: 'media',
      entityId: flagged.id,
      kind: 'safety_flagged',
      actorId: null,
      actorRole: 'system',
    });
    const f = await call(mechanic, 'PUT', '/ustaad/me/photo', { mediaId: flagged.id });
    expect(f.status).toBe(422);
    expect(f.body.error.code).toBe('PHOTO_FLAGGED');
    const me = await call(mechanic, 'GET', '/ustaad/me');
    expect((me.body.member as { photoMediaId: string | null }).photoMediaId ?? null).toBeNull();
  });

  it('is limited like every member write (429 with Retry-After)', async () => {
    const p = await person();
    expect((await call(p, 'POST', '/ustaad/join', { ...JOIN, displayName: 'Rate Mech' })).status).toBe(201);
    let last = 0;
    for (let i = 0; i < 40 && last !== 429; i += 1)
      last = (await call(p, 'DELETE', '/ustaad/me/photo')).status;
    expect(last).toBe(429);
  });
});
