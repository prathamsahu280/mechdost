/**
 * Who may be a Mechanic Network member (founder 2026-11-30; rule in `@mechdost/shared/ustaad/eligibility`): a
 * `workshop_owner` / `workshop_staff` grant on a workshop that is not suspended, or a mechanic application staff
 * approved and that this account filed (`applicant_user_id`). One query, two indexed EXISTS (user_roles by user,
 * partner_applications by applicant). Read fresh on every member request (never a session cache), so losing the
 * link takes effect at once.
 */
import { sql } from 'drizzle-orm';
import { ustaadEligibility, type UstaadEligibility } from '@mechdost/shared/ustaad/eligibility';
import type { Tx } from '../orders';
import { rowsOf } from '../sql-rows';

export async function ustaadEligibilityOf(tx: Tx, userId: string): Promise<UstaadEligibility> {
  const [row] = rowsOf<{ workshop: boolean; mechanic: boolean }>(
    await tx.execute(sql`select
      exists (
        select 1 from user_roles ur
        join roles r on r.id = ur.role_id
        join workshops w on w.id = ur.workshop_id
        where ur.user_id = ${userId}
          and r.key in ('workshop_owner', 'workshop_staff')
          and w.status <> 'suspended'
      ) as workshop,
      exists (
        select 1 from partner_applications a
        where a.applicant_user_id = ${userId} and a.kind = 'mechanic' and a.status = 'approved'
          and a.standing <> 'suspended'
      ) as mechanic`),
  );
  return ustaadEligibility({
    workshopRole: row?.workshop === true,
    approvedMechanicApplication: row?.mechanic === true,
  });
}
