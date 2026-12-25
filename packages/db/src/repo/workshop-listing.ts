import { sql } from 'drizzle-orm';
import type { WorkshopListingFacts } from '@mechdost/shared/workshop-listing';
import type { Tx } from './orders';
import { rowsOf } from './sql-rows';

/** An approval without a place puts the pin exactly on the PIN code's centre; this forgives only rounding. */
const SAME_PLACE_M = 25;

/**
 * What is missing before customers can see these workshops (`@mechdost/shared/workshop-listing`). Hours count as confirmed
 * once the owner saved them: `workshop.profile_saved` names the saved fields in the audit log (indexed by entity).
 */
export async function workshopListingFacts(
  db: Tx,
  workshopIds: readonly string[],
): Promise<Map<string, WorkshopListingFacts>> {
  if (workshopIds.length === 0) return new Map();
  const ids = sql.join(
    workshopIds.map((id) => sql`${id}::uuid`),
    sql`, `,
  );
  const rows = rowsOf<{ id: string; address: boolean; centre: boolean; waiting: boolean; hours: boolean }>(
    await db.execute(sql`select w.id,
        w.address_line = 'PIN ' || w.pincode as address,
        coalesce(ST_DWithin(w.location, p.centroid, ${SAME_PLACE_M}), false) as centre,
        exists (select 1 from workshop_change_requests c
          where c.workshop_id = w.id and c.kind = 'location' and c.status = 'pending') as waiting,
        exists (select 1 from audit_log a where a.entity = 'workshop' and a.entity_id = w.id::text
          and a.action = 'workshop.profile_saved' and a.after -> 'fields' ? 'hours') as hours
      from workshops w join pincodes p on p.pincode = w.pincode where w.id in (${ids})`),
  );
  return new Map(
    rows.map((r) => [
      r.id,
      {
        addressMissing: r.address,
        pinAtPinCentre: r.centre,
        pinWaiting: r.waiting,
        hoursConfirmed: r.hours,
      },
    ]),
  );
}
