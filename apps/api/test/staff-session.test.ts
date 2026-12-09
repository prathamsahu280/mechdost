/**
 * Staff access window (founder decision 2026-12-09, spec 01 "Staff session", spec 13): a two-step staff session stays
 * valid while the person keeps using the site, ends after `staff.session_idle_days` (7) without activity, and never
 * outlives `staff.session_max_days` (30) from the staff sign-in. Revocation (role removed, password changed) still
 * applies at once, and a customer session is untouched. Kept in the device-list row (`user_sessions.last_active_at`).
 */
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  ensureUser,
  grantRole,
  revokeAllUserSessions,
  saveOperationalSetting,
  startUserSession,
} from '@mechdost/db/repo';
import * as s from '@mechdost/db/schema';
import { eq } from '@mechdost/db/testing';
import { bearer, buildApp, type ErrorJson } from './helpers';

let ctx: Awaited<ReturnType<typeof buildApp>>;
let n = 0;
const DAY = 86_400;
const nowSec = () => Math.floor(Date.now() / 1000);

beforeAll(async () => {
  ctx = await buildApp({});
});
afterEach(() => {
  vi.useRealTimers();
});

async function person(role: 'ops_manager' | 'super_admin' | null) {
  n += 1;
  const id = String(n).padStart(2, '0');
  const firebaseUid = `ss-${id}`;
  const phone = `+9198555000${id}`;
  const email = `ss-${id}@example.com`;
  const user = await ensureUser(ctx.db, { firebaseUid, phone, email, emailVerified: true });
  if (role) await grantRole(ctx.db, { userId: user.id, role, grantedBy: null });
  const started = await startUserSession(ctx.db, {
    userId: user.id,
    device: { deviceKind: 'desktop', browser: 'chrome', os: 'windows' },
    place: null,
  });
  let t = 0;
  /** An ID token of this sign-in (a new string and sign-in time each call so no cached session is reused). */
  const token = (over: { authTime?: number; staff2fa?: boolean } = {}) => {
    t += 1;
    return ctx.verifier.add(`ss-token-${id}-${String(t).padStart(4, '0')}-abcdefghij`, {
      firebaseUid,
      phone,
      email,
      emailVerified: true,
      signInProvider: 'custom',
      sessionKey: started.publicId,
      staff2fa: over.staff2fa ?? true,
      authTime: (over.authTime ?? nowSec()) - t, // distinct per call: the session cache key includes it
    });
  };
  const setLastActive = (at: Date) =>
    ctx.db.update(s.userSessions).set({ lastActiveAt: at }).where(eq(s.userSessions.userId, user.id));
  const row = async () => {
    const [r] = await ctx.db.select().from(s.userSessions).where(eq(s.userSessions.userId, user.id));
    return r!;
  };
  return { user, token, setLastActive, row };
}

const admin = (token: string) => ctx.app.request('/v1/admin/settings', { headers: bearer(token) });
const me = (token: string) => ctx.app.request('/v1/me', { headers: bearer(token) });
const code = async (r: Response) => ((await r.json()) as ErrorJson).error.code;
const expiredAudits = async (sessionId: string) =>
  (await ctx.db.select().from(s.auditLog).where(eq(s.auditLog.entityId, sessionId))).filter(
    (r) => r.action === 'auth.staff_session_expired',
  );

describe('staff session window', () => {
  it('an active staff session stays valid past 12 hours', async () => {
    const p = await person('ops_manager');
    await p.setLastActive(new Date(Date.now() - 3600_000));
    expect((await admin(p.token({ authTime: nowSec() - 13 * 3600 }))).status).toBe(200);
    expect((await admin(p.token({ authTime: nowSec() - 6 * DAY }))).status).toBe(200);
  });

  it('ends after more than 7 days without activity: staff powers withheld, customer session kept, audited once, not revived', async () => {
    const p = await person('ops_manager');
    const stale = new Date(Date.now() - 8 * DAY * 1000);
    await p.setLastActive(stale);
    const first = await admin(p.token({ authTime: nowSec() - 8 * DAY }));
    expect(first.status).toBe(403);
    expect(await code(first)).toBe('STAFF_2FA_REQUIRED');
    expect((await me(p.token({ authTime: nowSec() - 8 * DAY }))).status).toBe(200);
    expect(await code(await admin(p.token({ authTime: nowSec() - 8 * DAY })))).toBe('STAFF_2FA_REQUIRED');
    const r = await p.row();
    // Browsing while expired does not bring the staff window back.
    expect(r.lastActiveAt.getTime()).toBe(stale.getTime());
    expect(r.revokedAt).toBeNull();
    const audits = await expiredAudits(r.id);
    expect(audits).toHaveLength(1);
    expect(audits[0]?.after).toMatchObject({ reason: 'idle_expired' });
  });

  it('holds the absolute cap (30 days) even when always active', async () => {
    const p = await person('ops_manager');
    await p.setLastActive(new Date());
    const r = await admin(p.token({ authTime: nowSec() - 31 * DAY }));
    expect(r.status).toBe(403);
    expect(await code(r)).toBe('STAFF_2FA_REQUIRED');
    expect((await admin(p.token({ authTime: nowSec() - 29 * DAY }))).status).toBe(200);
    expect((await expiredAudits((await p.row()).id))[0]?.after).toMatchObject({ reason: 'max_age_expired' });
  });

  it('the admin settings change the window', async () => {
    const boss = await person('super_admin');
    await saveOperationalSetting(ctx.db, {
      key: 'staff.session_idle_days',
      cityId: null,
      value: 1,
      expectedVersion: null,
      staffUserId: boss.user.id,
    });
    const p = await person('ops_manager');
    await p.setLastActive(new Date(Date.now() - 2 * DAY * 1000));
    expect(await code(await admin(p.token()))).toBe('STAFF_2FA_REQUIRED');
    await p.setLastActive(new Date(Date.now() - 3600_000));
    expect((await admin(p.token())).status).toBe(200);
    // Leave the shared database as found: later tests use the defaults.
    await ctx.db.delete(s.settings).where(eq(s.settings.key, 'staff.session_idle_days'));
  });

  it('a token with no activity record (no device row) keeps the old 12-hour limit', async () => {
    n += 1;
    const id = `nr${String(n)}`;
    const phone = `+91985566${String(n).padStart(4, '0')}`;
    const email = `ss-${id}@example.com`;
    const user = await ensureUser(ctx.db, { firebaseUid: `ss-${id}`, phone, email, emailVerified: true });
    await grantRole(ctx.db, { userId: user.id, role: 'ops_manager', grantedBy: null });
    const add = (name: string, authTime: number) =>
      ctx.verifier.add(`ss-norow-${name}-${String(n)}-abcdefghij`, {
        firebaseUid: `ss-${id}`,
        phone,
        email,
        emailVerified: true,
        signInProvider: 'custom',
        authTime,
      });
    expect((await admin(add('a', nowSec() - 3600))).status).toBe(200);
    expect(await code(await admin(add('b', nowSec() - 13 * 3600)))).toBe('STAFF_2FA_REQUIRED');
  });

  it('a customer session is unaffected by the staff window and its activity still refreshes', async () => {
    const p = await person(null);
    await p.setLastActive(new Date(Date.now() - 40 * DAY * 1000));
    const res = await me(p.token({ staff2fa: false, authTime: nowSec() - 40 * DAY }));
    expect(res.status).toBe(200);
    const r = await p.row();
    expect(Date.now() - r.lastActiveAt.getTime()).toBeLessThan(60_000);
    expect(await expiredAudits(r.id)).toHaveLength(0);
  });
});

describe('revocation still applies at once', () => {
  it('a removed staff role ends the staff powers (and the sessions) on the next request', async () => {
    const boss = await person('super_admin');
    const target = await person('ops_manager');
    expect((await admin(target.token())).status).toBe(200);
    const [grant] = await ctx.db
      .select({ id: s.userRoles.id })
      .from(s.userRoles)
      .where(eq(s.userRoles.userId, target.user.id));
    const res = await ctx.app.request(`/v1/admin/staff/grants/${grant!.id}/revoke`, {
      method: 'POST',
      headers: { ...bearer(boss.token()), 'content-type': 'application/json' },
      body: JSON.stringify({ reason: 'moved to sales' }),
    });
    expect(res.status).toBe(200);
    const after = await admin(target.token());
    expect([401, 403]).toContain(after.status);
  });

  it('a password change (all sessions ended) ends the staff session at once', async () => {
    const p = await person('ops_manager');
    expect((await admin(p.token())).status).toBe(200);
    await revokeAllUserSessions(ctx.db, p.user.id, 'password_changed');
    const r = await admin(p.token());
    expect(r.status).toBe(401);
    expect(await code(r)).toBe('SESSION_ENDED');
  });
});

describe('clock: a week of use, then a week of silence', () => {
  it('stays in while used every 3 days past 12 hours and 7 days, then ends after 8 idle days', async () => {
    const p = await person('ops_manager');
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() });
    const signedIn = nowSec();
    // Used every 3 days: each visit is past the hourly touch, so the window slides.
    for (let day = 0; day <= 21; day += 3) {
      vi.setSystemTime(Date.now() + (day === 0 ? 13 * 3600_000 : 3 * DAY * 1000));
      const r = await admin(p.token({ authTime: signedIn }));
      expect(r.status, `day ${String(day)}`).toBe(200);
    }
    // 8 days of silence (inside the 30-day cap): ended.
    vi.setSystemTime(Date.now() + 8 * DAY * 1000);
    const idle = await admin(p.token({ authTime: signedIn }));
    expect(await code(idle)).toBe('STAFF_2FA_REQUIRED');
  });
});
