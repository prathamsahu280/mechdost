import { markMechanicApproved, type DemoAccount } from '@/demo/session';
import { AUTH_MODE } from '@/lib/auth/mode';
import { partnerKindsOf } from '@/lib/partner-space';

/**
 * Mechanic mode for approved mechanics who have not joined the network yet (founder 2026-12-08, PROPOSED; spec 23 § 4c).
 * Only while the admin switch is on (`<html data-mx>`), only for a real customer account without the `mechanic` kind,
 * and at most once per tab per account (sessionStorage): one `GET /v1/me/mechanic-application`, an existing read scoped
 * to the account. "approved" marks the account (`markMechanicApproved`); anything else changes nothing.
 * Returns whether the account counts as a mechanic now.
 */
const ASKED = 'md-mx-asked';

export function needsApprovalCheck(account: DemoAccount | null, modeOn: boolean): boolean {
  if (!modeOn || AUTH_MODE !== 'firebase' || !account) return false;
  if (account.role !== 'customer' && account.role !== 'workshop') return false;
  return !partnerKindsOf(account).includes('mechanic');
}

export async function checkMechanicApproval(
  locale: string,
  account: DemoAccount | null,
  modeOn: boolean,
  /** Sign-in: ask even if this tab asked before (a new sign-in recomputed the kinds from the grants). */
  force = false,
): Promise<boolean> {
  if (account && partnerKindsOf(account).includes('mechanic')) return true;
  if (!needsApprovalCheck(account, modeOn) || !account) return false;
  const key = `${ASKED}:${account.id}`;
  try {
    if (!force && sessionStorage.getItem(key) === '1') return false;
    sessionStorage.setItem(key, '1');
  } catch {
    // storage refused: ask anyway (once per page load at worst)
  }
  const { myMechanicApplication } = await import('@/lib/mechanic-application-api');
  const r = await myMechanicApplication(locale);
  if (r.ok && r.data.application?.status === 'approved') {
    markMechanicApproved(account.id);
    return true;
  }
  return false;
}
