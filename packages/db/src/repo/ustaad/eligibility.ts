/**
 * Who may be a Mechanic Network member (founder 2026-12-06, reverses 2026-11-30; rule in
 * `@mechdost/shared/ustaad/eligibility`): a mechanic application staff approved, that this account filed
 * (`applicant_user_id`) and that is not suspended. A workshop owner or staff grant never counts. One indexed EXISTS
 * (partner_applications by applicant). Read fresh on every member request (never a session cache), so losing the
 * approval takes effect at once.
 */
import { sql } from 'drizzle-orm';
import { ustaadEligibility, type UstaadEligibility } from '@mechdost/shared/ustaad/eligibility';
import type { Tx } from '../orders';
import { rowsOf } from '../sql-rows';

export async function ustaadEligibilityOf(tx: Tx, userId: string): Promise<UstaadEligibility> {
  const [row] = rowsOf<{ mechanic: boolean }>(
    await tx.execute(sql`select
      exists (
        select 1 from partner_applications a
        where a.applicant_user_id = ${userId} and a.kind = 'mechanic' and a.status = 'approved'
          and a.standing <> 'suspended'
      ) as mechanic`),
  );
  return ustaadEligibility({ approvedMechanicApplication: row?.mechanic === true });
}
