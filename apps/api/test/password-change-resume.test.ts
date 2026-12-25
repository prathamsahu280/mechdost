/**
 * Change password with a choice, and device resume (founder 2026-11-29: "a password change shouldn't end a sign in
 * unless they opt"; research doc § 7). Firebase ends every session of an account on a password change (verified on the
 * Auth Emulator), so a device that stays signed in trades its device key for a new session at `POST /v1/auth/resume`.
 * Firebase and the clock are fakes.
 */
import { eq } from '@mechdost/db/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  ensureUser,
  grantRole,
  hashSessionKey,
  livePushTokens,
  registerPushDevice,
  startUserSession,
} from '@mechdost/db/repo';
import * as s from '@mechdost/db/schema';
import { RESUME_MAX_IDLE_MS, RESUME_ROTATION_GRACE_MS, SESSION_CLAIM } from '@mechdost/shared/devices';
import { RESUME_PER_IP } from '../src/routes/auth-resume';
import { SIGNIN_FREE_MISSES } from '@mechdost/shared/auth';
import { PASSWORD_CHANGE_RATE } from '../src/routes/password';
import {
  bearer,
  buildApp,
  FakeEmailActions,
  FakePasswordAuthority,
  FakeTurnstile,
  type ErrorJson,
} from './helpers';

const HUMAN = 'turnstile-ok-0000000000';
const OLD = 'Raipur@2026';
const NEW = 'Bilaspur#Nadi-47';

let ctx: Awaited<ReturnType<typeof buildApp>>;
let auth: FakePasswordAuthority;
let links: FakeEmailActions;
let n = 0;

async function account(opts: { staff?: boolean } = {}) {
  n += 1;
  const id = String(n).padStart(2, '0');
  const firebaseUid = `pwc-${id}`;
  const phone = `+9198777777${id}`;
  const email = `pwc-${id}@example.com`;
  const user = await ensureUser(ctx.db, { firebaseUid, phone, email, emailVerified: true });
  auth.add(email, firebaseUid, OLD);
  if (opts.staff) await grantRole(ctx.db, { userId: user.id, role: 'super_admin', grantedBy: null });
  return { user, firebaseUid, phone, email };
}
type Acct = Awaited<ReturnType<typeof account>>;

let tokenN = 0;
function idToken(a: Acct, sessionKey: string | null, staff2fa = false) {
  tokenN += 1;
  return ctx.verifier.add(`pwc-id-token-${String(tokenN).padStart(8, '0')}-abcdef`, {
    firebaseUid: a.firebaseUid,
    phone: a.phone,
    email: a.email,
    emailVerified: true,
    signInProvider: 'custom',
    sessionKey,
    staff2fa,
  });
}

/**
 * A device signed in through the API (a row): `key` is its resume secret (response body only), `publicId` the token claim.
 */
async function device(a: Acct) {
  const { publicId, resumeKey } = await startUserSession(ctx.db, {
    userId: a.user.id,
    device: { deviceKind: 'mobile', browser: 'chrome', os: 'android' },
    place: null,
  });
  const [row] = await ctx.db
    .select()
    .from(s.userSessions)
    .where(eq(s.userSessions.keyHash, hashSessionKey(resumeKey)));
  return { key: resumeKey, publicId, id: row!.id, token: idToken(a, publicId) };
}
const rowOf = async (id: string) => {
  const [r] = await ctx.db.select().from(s.userSessions).where(eq(s.userSessions.id, id));
  return r!;
};

const change = (
  token: string | null,
  body: Record<string, unknown> = { currentPassword: OLD, newPassword: NEW },
  ip = '198.51.100.10',
) =>
  ctx.app.request('/v1/me/password', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': ip, ...(token ? bearer(token) : {}) },
    body: JSON.stringify(body),
  });
const resume = (key: string, ip = '198.51.100.20') =>
  ctx.app.request('/v1/auth/resume', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
    body: JSON.stringify({ key }),
  });
const code = async (r: Response) => ((await r.json()) as ErrorJson).error.code;
const lastIssued = () => {
  const i = auth.issued.at(-1);
  return i ? { uid: i.uid, claims: i.claims } : null;
};

beforeAll(async () => {
  auth = new FakePasswordAuthority();
  links = new FakeEmailActions();
  ctx = await buildApp({
    passwordAuth: auth,
    emailActions: links,
    turnstile: new FakeTurnstile([HUMAN]),
    env: { TRUSTED_PROXY_HOPS: '1' },
  });
});

describe('POST /v1/me/password', () => {
  it('needs a signed-in user', async () => {
    expect((await change(null)).status).toBe(401);
  });

  it('keep (the default): other devices stay live and resumable, this device gets a new session with a new key', async () => {
    const a = await account();
    const here = await device(a);
    const other = await device(a);
    const res = await change(here.token);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { status: string; customToken: string; resumeKey?: string };
    expect(body.status).toBe('changed');
    expect(body.customToken).toMatch(/^ct:/);
    expect(auth.changed.at(-1)).toEqual({ uid: a.firebaseUid, password: NEW });
    // This device: same row, a rotated key in the new token.
    const newKey = String((body as { resumeKey?: string }).resumeKey);
    expect(newKey).toHaveLength(43);
    expect(newKey).not.toBe(here.key);
    expect(lastIssued()?.claims[SESSION_CLAIM]).toBe(here.publicId);
    expect((await rowOf(here.id)).keyHash).toBe(hashSessionKey(newKey));
    expect((await rowOf(here.id)).revokedAt).toBeNull();
    // The other device: still live, stamped, and it can come back.
    const o = await rowOf(other.id);
    expect(o.revokedAt).toBeNull();
    expect(o.survivesChangeAt).not.toBeNull();
    const back = await resume(other.key);
    expect(back.status).toBe(200);
    const backBody = (await back.json()) as { status: string; resumeKey?: string };
    expect(backBody.status).toBe('resumed');
    const resumedKey = String(backBody.resumeKey);
    expect(lastIssued()?.claims[SESSION_CLAIM]).toBe(other.publicId);
    expect(resumedKey).not.toBe(other.key);
    expect((await rowOf(other.id)).keyHash).toBe(hashSessionKey(resumedKey));
  });

  it('sign out of other devices: the others are revoked and cannot resume; this device stays signed in', async () => {
    const a = await account();
    const here = await device(a);
    const other = await device(a);
    const third = await device(a);
    const res = await change(here.token, { currentPassword: OLD, newPassword: NEW, signOutOthers: true });
    expect(res.status).toBe(200);
    expect((await rowOf(here.id)).revokedAt).toBeNull();
    for (const d of [other, third]) {
      expect((await rowOf(d.id)).revokedReason).toBe('password_changed');
      const r = await resume(d.key);
      expect(r.status).toBe(401);
      expect(await code(r)).toBe('RESUME_REFUSED');
    }
    expect(lastIssued()?.claims[SESSION_CLAIM]).toBeDefined();
  });

  it('writes one audit row and one event with no password data', async () => {
    const a = await account();
    const here = await device(a);
    await change(here.token, { currentPassword: OLD, newPassword: NEW, signOutOthers: true });
    const audits = (await ctx.db.select().from(s.auditLog)).filter(
      (r) => r.action === 'auth.password_changed' && r.entityId === a.user.id,
    );
    expect(audits).toHaveLength(1);
    expect(JSON.stringify(audits[0])).not.toContain(NEW);
    expect(JSON.stringify(audits[0])).not.toContain(OLD);
  });

  it('a wrong current password is 401 INVALID_CURRENT_PASSWORD, changes nothing, and one miss does not slow sign-in', async () => {
    const a = await account();
    const here = await device(a);
    const res = await change(here.token, { currentPassword: 'Nope-nope-123', newPassword: NEW });
    expect(res.status).toBe(401);
    expect(await code(res)).toBe('INVALID_CURRENT_PASSWORD');
    expect(auth.changed.filter((c) => c.uid === a.firebaseUid)).toHaveLength(0);
    const signIn = await ctx.app.request('/v1/auth/password', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ identifier: a.email, password: OLD, turnstileToken: HUMAN }),
    });
    expect(signIn.status).toBe(200);
  });

  /** A session of this device signed in an hour ago (not fresh: no escape from the waits). */
  const older = (a: Acct, d: { publicId: string }) =>
    ctx.verifier.add(`pwc-older-${d.publicId}-abcdefgh`, {
      firebaseUid: a.firebaseUid,
      phone: a.phone,
      email: a.email,
      emailVerified: true,
      signInProvider: 'custom',
      sessionKey: d.publicId,
      staff2fa: false,
      authTime: Math.floor(Date.now() / 1000) - 3600,
    });

  it('wrong current passwords use the sign-in count of the account (a stolen session cannot guess the password)', async () => {
    const a = await account();
    const here = { token: older(a, await device(a)) };
    for (let i = 0; i < SIGNIN_FREE_MISSES; i += 1)
      expect(
        (await change(here.token, { currentPassword: `wrong-pass-${String(i)}`, newPassword: NEW })).status,
      ).toBe(401);
    const checks = auth.checks.length;
    const blocked = await change(here.token, { currentPassword: OLD, newPassword: NEW });
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get('retry-after')).toBe('2');
    expect(auth.checks.length).toBe(checks); // the wait is decided before Firebase is asked
    expect(auth.changed.filter((c) => c.uid === a.firebaseUid)).toHaveLength(0);
    // The same account count as sign-in (Q-SEC-3): sign-in is held too, answered like a wrong password.
    const signIn = await ctx.app.request('/v1/auth/password', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ identifier: a.phone, password: OLD, turnstileToken: HUMAN }),
    });
    expect(signIn.status).toBe(401);
  });

  it('sign-in misses count against a password change too', async () => {
    const a = await account();
    const here = { token: older(a, await device(a)) };
    for (let i = 0; i < SIGNIN_FREE_MISSES - 1; i += 1)
      await ctx.app.request('/v1/auth/password', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ identifier: a.email, password: `guess-${String(i)}`, turnstileToken: HUMAN }),
      });
    // The third miss, made here, starts the wait for both.
    expect((await change(here.token, { currentPassword: 'wrong-pass-x', newPassword: NEW })).status).toBe(
      401,
    );
    expect((await change(here.token, { currentPassword: OLD, newPassword: NEW })).status).toBe(429);
  });

  it('a just-signed-in owner is never kept from changing the password by strangers’ misses (fresh session escape)', async () => {
    const a = await account();
    const here = await device(a); // signed in just now
    for (let i = 0; i < 12; i += 1)
      await ctx.app.request('/v1/auth/password', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': `203.0.113.${String(i + 1)}` },
        body: JSON.stringify({
          identifier: a.email,
          password: `stranger-${String(i)}`,
          turnstileToken: HUMAN,
        }),
      });
    expect((await change(here.token, { currentPassword: OLD, newPassword: NEW })).status).toBe(200);
  });

  it('refuses a weak, short or unchanged new password and an unknown field', async () => {
    const a = await account();
    const here = await device(a);
    const weak = await change(here.token, { currentPassword: OLD, newPassword: 'password123' });
    expect(weak.status).toBe(400);
    expect(await code(weak)).toBe('WEAK_PASSWORD');
    expect(await code(await change(here.token, { currentPassword: OLD, newPassword: 'short' }))).toBe(
      'WEAK_PASSWORD',
    );
    expect(await code(await change(here.token, { currentPassword: OLD, newPassword: OLD }))).toBe(
      'SAME_PASSWORD',
    );
    expect((await change(here.token, { currentPassword: OLD, newPassword: NEW, admin: true })).status).toBe(
      400,
    );
    expect(auth.changed.filter((c) => c.uid === a.firebaseUid)).toHaveLength(0);
  });

  it('is limited per account per hour', async () => {
    const a = await account();
    const here = await device(a);
    const token = here.token;
    let current = OLD;
    for (let i = 0; i < PASSWORD_CHANGE_RATE.limit; i += 1) {
      const next = `Chhattisgarh#Mela-${String(i)}x`;
      expect((await change(token, { currentPassword: current, newPassword: next })).status).toBe(200);
      current = next;
    }
    expect((await change(token, { currentPassword: current, newPassword: NEW })).status).toBe(429);
  });

  it('a person without a device row (phone-code session) can still change it', async () => {
    const a = await account();
    const res = await change(idToken(a, null));
    expect(res.status).toBe(200);
    expect(lastIssued()?.claims[SESSION_CLAIM]).toBeUndefined();
  });

  it('staff: the new session carries no staff_2fa (a fresh phone code is needed again)', async () => {
    const a = await account({ staff: true });
    const here = await device(a);
    const res = await change(idToken(a, here.publicId, true));
    expect(res.status).toBe(200);
    expect(JSON.stringify(lastIssued()?.claims)).not.toContain('staff_2fa');
  });
});

describe('the resume secret never travels in a token (security review 2026-11-29, finding 2)', () => {
  it('no custom token claim ever holds a resume secret; only response bodies do', async () => {
    const a = await account();
    const here = await device(a);
    const other = await device(a);
    const changed = (await (await change(here.token)).json()) as { resumeKey: string };
    const back = (await (await resume(other.key)).json()) as { resumeKey: string };
    const all = JSON.stringify(auth.issued);
    for (const secret of [here.key, other.key, changed.resumeKey, back.resumeKey]) {
      expect(secret).toHaveLength(43);
      expect(all).not.toContain(secret);
    }
    expect(all).toContain(here.publicId);
    expect(all).toContain(other.publicId);
  });

  it('a resume secret presented as the token claim is not a session (it cannot call the API)', async () => {
    const a = await account();
    const here = await device(a);
    const forged = idToken(a, here.key);
    const res = await ctx.app.request('/v1/me/devices', { headers: bearer(forged) });
    expect(res.status).toBe(401);
    expect(await code(res)).toBe('SESSION_ENDED');
    const real = await ctx.app.request('/v1/me/devices', { headers: bearer(here.token) });
    expect(real.status).toBe(200);
  });
});

describe('only sessions that were still valid in Firebase are kept (security review 2026-11-29, finding 1)', () => {
  it('a live row that predates a reset is not stamped by a later keep-change: it is ended and cannot resume', async () => {
    const a = await account();
    const attacker = await device(a); // signed in before the victim reset the password
    await ctx.db
      .update(s.userSessions)
      .set({ createdAt: new Date(Date.now() - 600_000) })
      .where(eq(s.userSessions.id, attacker.id));
    await auth.revokeSessions(a.firebaseUid); // the reset: Firebase ended it, our row (hook never ran) is still live
    expect((await rowOf(attacker.id)).revokedAt).toBeNull();
    const here = await device(a); // the victim signs in again after the reset
    const res = await change(here.token);
    expect(res.status).toBe(200);
    const x = await rowOf(attacker.id);
    expect(x.revokedReason).toBe('password_changed');
    expect(x.survivesChangeAt).toBeNull();
    const r = await resume(attacker.key);
    expect(r.status).toBe(401);
    expect(await code(r)).toBe('RESUME_REFUSED');
    // The victim's own device is stamped and the new session works.
    expect((await rowOf(here.id)).revokedAt).toBeNull();
    expect((await rowOf(here.id)).survivesChangeAt).not.toBeNull();
  });

  it('the caller row is kept even when it is older than the boundary, and devices that were valid just before are kept and resume', async () => {
    const a = await account();
    const here = await device(a);
    const other = await device(a);
    expect((await change(here.token)).status).toBe(200);
    expect((await rowOf(other.id)).survivesChangeAt).not.toBeNull();
    // A second change: the first one's survivors (stamped with the previous boundary) are still valid devices.
    expect(
      (await change(here.token, { currentPassword: NEW, newPassword: 'Durg#Bhilai-Chowk-61' })).status,
    ).toBe(200);
    expect((await rowOf(other.id)).revokedAt).toBeNull();
    expect((await resume(other.key)).status).toBe(200);
  });
});

describe('POST /v1/auth/resume', () => {
  async function keepChange(a: Acct) {
    const here = await device(a);
    const other = await device(a);
    expect((await change(here.token)).status).toBe(200);
    return { here, other };
  }

  it('an unknown key, a malformed key and a revoked row all answer the same 401', async () => {
    const a = await account();
    const { other } = await keepChange(a);
    await ctx.db
      .update(s.userSessions)
      .set({ revokedAt: new Date(), revokedReason: 'self_device' })
      .where(eq(s.userSessions.id, other.id));
    for (const key of ['A'.repeat(43), other.key]) {
      const r = await resume(key);
      expect(r.status).toBe(401);
      expect(await code(r)).toBe('RESUME_REFUSED');
    }
    expect((await resume('short')).status).toBe(400);
  });

  it('a legacy row (made before migration 0121, its key travelled in tokens) never resumes, even with a stamp', async () => {
    const a = await account();
    const raw = 'Q'.repeat(43);
    await ctx.db.insert(s.userSessions).values({
      userId: a.user.id,
      keyHash: hashSessionKey(raw),
      deviceKind: 'mobile',
      browser: 'chrome',
      os: 'android',
      survivesChangeAt: new Date(),
    });
    const r = await resume(raw);
    expect(r.status).toBe(401);
    expect(await code(r)).toBe('RESUME_REFUSED');
  });

  it('a device whose sign-in never survived a change (no stamp) cannot resume', async () => {
    const a = await account();
    const d = await device(a);
    expect(await code(await resume(d.key))).toBe('RESUME_REFUSED');
  });

  it('a later password change or revoke (Firebase moved on) ends the row instead of resuming it', async () => {
    const a = await account();
    const { other } = await keepChange(a);
    await auth.revokeSessions(a.firebaseUid); // e.g. a forgot-password reset, or sign out of all devices
    const r = await resume(other.key);
    expect(r.status).toBe(401);
    expect((await rowOf(other.id)).revokedReason).toBe('password_changed');
  });

  it('a deactivated account, a disabled Firebase account and a long-idle device cannot resume', async () => {
    const a = await account();
    const { other } = await keepChange(a);
    await ctx.db.update(s.users).set({ status: 'deactivated' }).where(eq(s.users.id, a.user.id));
    expect((await resume(other.key)).status).toBe(401);
    await ctx.db.update(s.users).set({ status: 'active' }).where(eq(s.users.id, a.user.id));
    auth.disabled.add(a.firebaseUid);
    expect((await resume(other.key)).status).toBe(401);
    auth.disabled.delete(a.firebaseUid);
    await ctx.db
      .update(s.userSessions)
      .set({ lastActiveAt: new Date(Date.now() - RESUME_MAX_IDLE_MS - 3_600_000) })
      .where(eq(s.userSessions.id, other.id));
    expect((await resume(other.key)).status).toBe(401);
    // Each refusal above is final for that row only when it is not a transient one: the idle row is ended.
    expect((await rowOf(other.id)).revokedAt).not.toBeNull();
  });

  it('staff: a resumed device never carries staff powers (no staff_2fa in the new token)', async () => {
    const a = await account({ staff: true });
    const { other } = await keepChange(a);
    expect((await resume(other.key)).status).toBe(200);
    expect(JSON.stringify(lastIssued()?.claims)).not.toContain('staff_2fa');
    expect(lastIssued()?.claims[SESSION_CLAIM]).toBeDefined();
  });

  it('the key rotates on use: the old key is dead, and showing it again after the grace period ends the row (theft signal)', async () => {
    const a = await account();
    const { other } = await keepChange(a);
    const first = await resume(other.key);
    expect(first.status).toBe(200);
    const newKey = String(((await first.json()) as { resumeKey?: string }).resumeKey);
    // Inside the grace period (two tabs racing): refused, but the row lives.
    const raced = await resume(other.key);
    expect(raced.status).toBe(409);
    expect(await code(raced)).toBe('RESUME_RETRY');
    expect((await rowOf(other.id)).revokedAt).toBeNull();
    // After it: a replay of the old key is a theft signal and ends the row, new key included.
    await ctx.db
      .update(s.userSessions)
      .set({ rotatedAt: new Date(Date.now() - RESUME_ROTATION_GRACE_MS - 5_000) })
      .where(eq(s.userSessions.id, other.id));
    const replay = await resume(other.key);
    expect(replay.status).toBe(401);
    expect((await rowOf(other.id)).revokedReason).toBe('resume_replay');
    expect(await code(await resume(newKey))).toBe('RESUME_REFUSED');
  });

  it('two resumes racing with one key: exactly one gets a session', async () => {
    const a = await account();
    const { other } = await keepChange(a);
    const results = await Promise.all([resume(other.key), resume(other.key)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  });

  it('is limited per address', async () => {
    const ip = '203.0.113.77';
    let last = 0;
    for (let i = 0; i <= RESUME_PER_IP.limit; i += 1) last = (await resume('B'.repeat(43), ip)).status;
    expect(last).toBe(429);
  });
});

describe('a reset that did not come through the change endpoint', () => {
  it('the "password changed" call ends rows made before it, but keeps rows stamped with the change', async () => {
    const a = await account();
    const stale = await device(a);
    const { other, here } = await (async () => {
      const here = await device(a);
      const other = await device(a);
      return { here, other };
    })();
    // A forgot-password reset (Firebase moves tokensValidAfterTime; the endpoint is not involved).
    const changedAt = new Date(Date.now() - 30_000);
    await ctx.db
      .update(s.userSessions)
      .set({ createdAt: new Date(Date.now() - 3_600_000) })
      .where(eq(s.userSessions.userId, a.user.id));
    links.changes.set(a.email, {
      uid: a.firebaseUid,
      changedAt,
      createdAt: new Date(Date.now() - 86_400_000 * 30),
    });
    const res = await ctx.app.request('/v1/auth/password-changed', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: a.email, locale: 'en' }),
    });
    expect(res.status).toBe(200);
    for (const d of [stale, here, other]) expect((await rowOf(d.id)).revokedReason).toBe('password_changed');
    // And a resume from any of them is refused.
    expect(await code(await resume(other.key))).toBe('RESUME_REFUSED');
  });

  it('push ends with a reset, but not with a change made inside the account (bug 2026-12-25)', async () => {
    const pushOn = async (a: Acct, token: string) => {
      const { id } = await registerPushDevice(
        ctx.db,
        a.user.id,
        { token, locale: 'en', uaFamily: 'chrome' },
        10,
      );
      await ctx.db
        .update(s.pushDevices)
        .set({ lastSeenAt: new Date(Date.now() - 3_600_000) })
        .where(eq(s.pushDevices.id, id));
    };
    /** What the page calls after either kind of change. */
    const announce = async (a: Acct, changedAt: Date) => {
      await ctx.db
        .update(s.userSessions)
        .set({ createdAt: new Date(Date.now() - 3_600_000) })
        .where(eq(s.userSessions.userId, a.user.id));
      links.changes.set(a.email, {
        uid: a.firebaseUid,
        changedAt,
        createdAt: new Date(Date.now() - 86_400_000 * 30),
      });
      const res = await ctx.app.request('/v1/auth/password-changed', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: a.email, locale: 'en' }),
      });
      expect(res.status).toBe(200);
    };

    const forgot = await account();
    await device(forgot);
    await pushOn(forgot, 'token-reset-aaaaaaaaaaaa');
    await announce(forgot, new Date(Date.now() - 30_000));
    expect(await livePushTokens(ctx.db, forgot.user.id)).toEqual([]);

    const inside = await account();
    const here = await device(inside);
    await pushOn(inside, 'token-inside-bbbbbbbbbbbb');
    expect((await change(here.token)).status).toBe(200);
    const stamp = (await rowOf(here.id)).survivesChangeAt;
    await announce(inside, stamp!);
    expect(await livePushTokens(ctx.db, inside.user.id)).toHaveLength(1);
  });
});
