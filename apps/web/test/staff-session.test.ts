/**
 * The staff-session answer kept per page load (`lib/auth/staff-session.ts`), across a sign-in in that page load. Review
 * 2026-12-22: `/login` asks it, so staff whose session had ended signed in again and met the "Staff sign-in needed" card
 * a second time, from the answer kept before the sign-in.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { fetchMe, dropStaffRole } = vi.hoisted(() => ({ fetchMe: vi.fn(), dropStaffRole: vi.fn() }));
vi.mock('../src/lib/auth/firebase-client', () => ({ currentIdToken: () => Promise.resolve('t'), fetchMe }));
vi.mock('@/demo/session', () => ({ dropStaffRole, useSession: () => null }));

const STAFF = { roles: [{ role: 'super_admin', shopId: null, workshopId: null }] };
const EXPIRED = { roles: [], staffSessionExpired: true };
const CUSTOMER = { roles: [] };

async function pageLoad() {
  vi.resetModules();
  vi.stubGlobal('document', { documentElement: { lang: 'en' } });
  return import('../src/lib/auth/staff-session');
}

describe('the staff-session answer of a page load', () => {
  beforeEach(() => {
    fetchMe.mockReset();
    dropStaffRole.mockReset();
  });

  it('is asked once', async () => {
    fetchMe.mockResolvedValue(EXPIRED);
    const s = await pageLoad();
    expect([await s.staffSessionEnded(), await s.staffSessionEnded()]).toEqual([true, true]);
    expect(fetchMe).toHaveBeenCalledTimes(1);
  });

  it('ended, then signed in again in the same page load: live', async () => {
    fetchMe.mockResolvedValueOnce(EXPIRED).mockResolvedValue(STAFF);
    const s = await pageLoad();
    expect(await s.staffSessionEnded()).toBe(true);
    s.resetStaffSessionCheck();
    expect(await s.staffSessionEnded()).toBe(false);
    expect(dropStaffRole).not.toHaveBeenCalled();
  });

  it('an answer still on its way when the sign-in finishes neither counts nor takes the new role away', async () => {
    let answer: (me: unknown) => void = () => undefined;
    fetchMe
      .mockReturnValueOnce(
        new Promise((resolve) => {
          answer = resolve;
        }),
      )
      .mockResolvedValue(STAFF);
    const s = await pageLoad();
    const before = s.staffSessionEnded();
    await vi.waitFor(() => {
      expect(fetchMe).toHaveBeenCalledTimes(1);
    });
    s.resetStaffSessionCheck();
    answer(CUSTOMER);
    expect(await before).toBe(false);
    expect(dropStaffRole).not.toHaveBeenCalled();
    expect(fetchMe).toHaveBeenCalledTimes(2);
  });

  it('a revoked role is dropped', async () => {
    fetchMe.mockResolvedValue(CUSTOMER);
    const s = await pageLoad();
    expect(await s.staffSessionEnded()).toBe(false);
    expect(dropStaffRole).toHaveBeenCalledWith(CUSTOMER);
  });

  it('the sign-in page forgets it right before the new session is stored', () => {
    const flow = readFileSync(join(__dirname, '../src/components/auth/login-flow.tsx'), 'utf8');
    expect(flow).toMatch(/resetStaffSessionCheck\(\);\s*const account = adoptRealAccount\(me\);/);
  });
});
