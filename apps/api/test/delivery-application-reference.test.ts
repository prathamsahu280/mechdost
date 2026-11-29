/**
 * Rider application reference over HTTP (Q-DC-2, decision 2026-11-29 "Ask them to sign in to apply"; spec 24): the
 * public apply route is retired (401); a signed-in applicant gets and sees their reference, and nobody else ever does.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { ensureUser } from '@mechdost/db/repo';
import * as s from '@mechdost/db/schema';
import { loadKeyring } from '@mechdost/db/crypto';
import { bearer, buildApp, FakeTurnstile } from './helpers';

const keyring = loadKeyring({
  DATA_ENCRYPTION_KEYS: `k1:${randomBytes(32).toString('base64')}`,
  DATA_ENCRYPTION_KEY_ID: 'k1',
  DATA_INDEX_KEY: randomBytes(32).toString('base64'),
});

let ctx: Awaited<ReturnType<typeof buildApp>>;
let n = 0;

beforeAll(async () => {
  ctx = await buildApp({ keyring, turnstile: new FakeTurnstile(['human-ok']) });
  const [state] = await ctx.db
    .insert(s.states)
    .values({ code: 'CG', name: 'Chhattisgarh', gstStateCode: '22' })
    .onConflictDoNothing()
    .returning();
  const stateId = state?.id ?? (await ctx.db.select().from(s.states))[0]!.id;
  await ctx.db
    .insert(s.cities)
    .values({ stateId, code: 'RPR', slug: 'raipur', name: 'raipur', status: 'live' })
    .onConflictDoNothing();
});

async function login() {
  n += 1;
  const phone = `+9196${String(20_000_000 + n).slice(-8)}`;
  const uid = `dl-ref-${String(n)}-${randomUUID().slice(0, 6)}`;
  const token = ctx.verifier.add(`token-ref-${uid}`, {
    firebaseUid: uid,
    phone,
    email: `${uid}@example.com`,
    emailVerified: true,
  });
  await ensureUser(ctx.db, { firebaseUid: uid, phone, email: `${uid}@example.com`, emailVerified: true });
  return { headers: bearer(token), phone };
}

const mine = { name: 'Asha Rao', cityCode: 'RPR', vehicleType: 'bike', consent: true };
const json = { 'Content-Type': 'application/json' };

describe('signed out', () => {
  it('the public application route is retired: 401, nothing stored, nothing mailed', async () => {
    const fresh = await buildApp({ keyring, turnstile: new FakeTurnstile(['human-ok']) });
    const res = await fresh.app.request('/v1/delivery-agent-applications', {
      method: 'POST',
      body: JSON.stringify({
        application: { ...mine, phone: '9876500020', email: 'asha.ref@example.com' },
        turnstileToken: 'human-ok',
      }),
      headers: json,
    });
    expect(res.status).toBe(401);
    expect(await fresh.db.select().from(s.notificationOutbox)).toEqual([]);
  });
});

describe('signed in', () => {
  const post = (body: unknown, headers: Record<string, string> = {}) =>
    ctx.app.request('/v1/me/delivery-agent-applications', {
      method: 'POST',
      body: JSON.stringify(body),
      headers: { ...json, ...headers },
    });
  const list = (headers: Record<string, string> = {}) =>
    ctx.app.request('/v1/me/delivery-agent-applications', { headers });

  it('limits the signed-in path per email address too (same budget as the public form)', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 4; i++) {
      const who = await login();
      statuses.push((await post({ ...mine, email: `Shared+${String(i)}@example.com` }, who.headers)).status);
    }
    expect(statuses).toEqual([200, 200, 200, 429]);
  });

  it('returns the reference to the applicant and lists it for them only', async () => {
    const owner = await login();
    const stranger = await login();
    expect((await post(mine)).status).toBe(401);
    // The phone is the account's, never typed: a phone in the body is refused (no mass assignment).
    expect((await post({ ...mine, phone: '9876500099' }, owner.headers)).status).toBe(400);
    const made = await post(mine, owner.headers);
    expect(made.status).toBe(200);
    const { code } = (await made.json()) as { code: string };
    expect(code).toMatch(/^PA-RPR-/);
    const own = (await (await list(owner.headers)).json()) as { applications: { code: string }[] };
    expect(own.applications.map((a) => a.code)).toEqual([code]);
    const theirs = await list(stranger.headers);
    expect(theirs.status).toBe(200);
    const text = await theirs.text();
    expect(JSON.parse(text)).toEqual({ applications: [] });
    expect(text).not.toContain(code);
    expect((await list()).status).toBe(401);
  });
});
