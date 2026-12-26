/**
 * Who may read the network without being in it (founder 2026-12-26; spec 23 § 4a-quinquies): an approved, not
 * suspended mechanic with no membership (none, or left), in a region that is open, while the admin switch
 * `ustaad.general.visitor_read` is on. Read fresh on every request; the caller never chooses it.
 */
import { and, desc, eq } from 'drizzle-orm';
import { partnerApplications } from '../../schema';
import type { Tx } from '../orders';
import { ustaadEligibilityOf } from './eligibility';
import { ustaadMemberRowOfUser, ustaadRegionFor } from './members';
import { readUstaadSettingValues } from './settings';

export interface UstaadVisitor {
  /** The city of the application's PIN: what the reads treat as "my city". */
  cityId: string;
  /** The row of a member who left, so their blocks still hold; null for someone who never joined. */
  leftMemberId: string | null;
}

export async function ustaadVisitorOf(tx: Tx, userId: string): Promise<UstaadVisitor | null> {
  const s = await readUstaadSettingValues(tx, ['ustaad.general.visitor_read', 'ustaad.general.enabled']);
  if (s['ustaad.general.visitor_read'] !== true || s['ustaad.general.enabled'] !== true) return null;
  const member = await ustaadMemberRowOfUser(tx, userId);
  if (member && member.status !== 'left') return null;
  if (!(await ustaadEligibilityOf(tx, userId)).eligible) return null;
  const [app] = await tx
    .select({ pincode: partnerApplications.pincode })
    .from(partnerApplications)
    .where(
      and(
        eq(partnerApplications.applicantUserId, userId),
        eq(partnerApplications.kind, 'mechanic'),
        eq(partnerApplications.status, 'approved'),
      ),
    )
    .orderBy(desc(partnerApplications.createdAt))
    .limit(1);
  if (!app?.pincode) return null;
  const cityId = await ustaadRegionFor(tx, { pincode: app.pincode });
  return cityId ? { cityId, leftMemberId: member?.id ?? null } : null;
}
