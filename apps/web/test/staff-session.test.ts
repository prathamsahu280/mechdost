/**
 * The staff-session answer a console page waits for (`lib/auth/staff-session.ts`), review 2026-12-22: staff whose session
 * had ended signed in again and met the "Staff sign-in needed" card a second time, from the answer kept before the
 * sign-in; and a sign-in service or `GET /v1/me` that never answers left the console on an empty skeleton for good.
 * In a browser with real sign-in: `e2e/admin-stuck.api.ts`.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STAFF_ANSWER_LIMIT_MS } from '../src/lib/auth/staff-limit';

const { fetchMe, currentIdToken, dropStaffRole } = vi.hoisted(() => ({
  fetchMe: vi.fn(),
  currentIdToken: vi.fn(),
  dropStaffRole: vi.fn(),
}));
vi.mock('../src/lib/auth/firebase-client', () => ({ currentIdToken, fetchMe }));
vi.mock('@/demo/session', () => ({ dropStaffRole, useSession: () => null }));

const me = (roles: { role: string; shopId: null; workshopId: null }[], expired = false) => ({
  name: 'A',
  phone: '+919876500000',
  email: 'a@example.com',
  emailVerified: true,
  language: 'en',
  roles,
  ...(expired ? { staffSessionExpired: true } : {}),
});
const STAFF = me([{ role: 'super_admin', shopId: null, workshopId: null }]);
const EXPIRED = me([], true);
const CUSTOMER = me([]);
const never = new Promise<never>(() => undefined);

async function pageLoad() {
  vi.resetModules();
  return import('../src/lib/auth/staff-session');
}

describe('the staff-session answer of a page load', () => {
  beforeEach(() => {
    vi.stubGlobal('document', { documentElement: { lang: 'en' } });
    fetchMe.mockReset();
    dropStaffRole.mockReset();
    currentIdToken.mockReset().mockResolvedValue('t');
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it.each([
    ['a live staff session', STAFF, 'live'],
    ['an ended one', EXPIRED, 'expired'],
    ['no browser session, or offline', null, 'unknown'],
    ['a blocked account', 'blocked', 'unknown'],
  ])('%s', async (_, answer, state) => {
    fetchMe.mockResolvedValue(answer);
    const s = await pageLoad();
    expect(await s.askStaffSession().inTime).toBe(state);
    expect(await s.askStaffSession().answer).toBe(state);
    expect(fetchMe).toHaveBeenCalledTimes(1);
    expect(dropStaffRole).not.toHaveBeenCalled();
  });

  it('a revoked role is dropped', async () => {
    fetchMe.mockResolvedValue(CUSTOMER);
    await (await pageLoad()).askStaffSession().answer;
    expect(dropStaffRole).toHaveBeenCalledWith(CUSTOMER);
  });

  it.each([
    ['GET /v1/me', () => fetchMe.mockReturnValue(never)],
    ['the sign-in service', () => currentIdToken.mockReturnValue(never)],
  ])('%s never answers: the wait ends at the limit', async (_, hang) => {
    hang();
    const s = await pageLoad();
    vi.useFakeTimers();
    const seen = vi.fn();
    void s.askStaffSession().inTime.then(seen);
    await vi.advanceTimersByTimeAsync(STAFF_ANSWER_LIMIT_MS - 1);
    expect(seen).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(seen).toHaveBeenCalledWith('unknown');
    expect(STAFF_ANSWER_LIMIT_MS).toBeLessThanOrEqual(10_000);
  });

  it('an answer after the limit still counts', async () => {
    let answer: (v: unknown) => void = () => undefined;
    fetchMe.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    const s = await pageLoad();
    vi.useFakeTimers();
    const asked = s.askStaffSession();
    await vi.advanceTimersByTimeAsync(STAFF_ANSWER_LIMIT_MS);
    expect(await asked.inTime).toBe('unknown');
    answer(EXPIRED);
    expect(await asked.answer).toBe('expired');
  });

  it('ended, then signed in again in the same page load: live, without another request', async () => {
    fetchMe.mockResolvedValue(EXPIRED);
    const s = await pageLoad();
    expect(await s.askStaffSession().inTime).toBe('expired');
    s.noteStaffSignIn(STAFF);
    expect(await s.askStaffSession().inTime).toBe('live');
    expect(fetchMe).toHaveBeenCalledTimes(1);
  });

  it('an answer still on its way when the sign-in finishes neither counts nor takes the new role away', async () => {
    let answer: (v: unknown) => void = () => undefined;
    fetchMe.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    const s = await pageLoad();
    const before = s.askStaffSession().answer;
    await vi.waitFor(() => {
      expect(fetchMe).toHaveBeenCalledTimes(1);
    });
    s.noteStaffSignIn(STAFF);
    answer(CUSTOMER);
    expect(await before).toBe('live');
    expect(dropStaffRole).not.toHaveBeenCalled();
  });

  it('the sign-in page notes it right before the new session is stored, and forwards only a confirmed session', () => {
    const flow = readFileSync(join(__dirname, '../src/components/auth/login-flow.tsx'), 'utf8');
    expect(flow).toMatch(/noteStaffSignIn\(me\);\s*(const )?account = adoptRealAccount\(me\);/);
    expect(flow).toContain("useStaffSessionState() === 'ok' && current?.role === 'admin'");
  });
});
