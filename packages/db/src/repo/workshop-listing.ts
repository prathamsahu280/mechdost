import { sql, type SQL } from 'drizzle-orm';
import { PLACEHOLDER_ADDRESS, type WorkshopListingFacts } from '@mechdost/shared/workshop-listing';
import type { Tx } from './orders';
import { rowsOf } from './sql-rows';

/** An approval without a place puts the pin exactly on a PIN code's centre; this forgives only rounding. */
const SAME_PLACE_M = 25;
/** Written at the approval of an application that said where the workshop is. */
export const PLACE_GIVEN = 'workshop.place_given';

// ---- One reading in SQL, over `workshops w` ------------------------------------------------------------------------------
const addressMissing = sql`(w.address_line ~ ${PLACEHOLDER_ADDRESS})`;
const pinWaiting = sql`exists (select 1 from workshop_change_requests c
  where c.workshop_id = w.id and c.kind = 'location' and c.status = 'pending')`;
/**
 * On the centre of any PIN code (`pincodes_centroid_gix`: the PIN of the workshop may have been corrected since), unless somebody
 * said that this is the place: a location request was approved, the application carried it, or staff typed it. A real workshop can
 * stand 20 m from such a centre.
 */
const pinUnplaced = sql`(exists (select 1 from pincodes p where ST_DWithin(p.centroid, w.location, ${SAME_PLACE_M}))
  and not exists (select 1 from workshop_change_requests c
    where c.workshop_id = w.id and c.kind = 'location' and c.status = 'approved')
  and not exists (select 1 from audit_log a where a.entity = 'workshop' and a.entity_id = w.id::text
    and (a.action = ${PLACE_GIVEN} or (a.action = 'workshop.updated' and a.after -> 'fields' ? 'location'))))`;
const onItsWay = sql`w.status = 'approved' and not (w.published and w.location_verified) and not ${pinWaiting}`;
const ownerActs = sql`(${addressMissing} or (not w.location_verified and ${pinUnplaced}))`;
/** `listingStage` = `owner`: the address or the place is missing. */
export const OWNER_HAS_TO_ACT: SQL = sql`(${onItsWay} and ${ownerActs})`;
/** `listingStage` = `check` or `publish`: approved, invisible, and only staff can change that. */
export const STAFF_HAVE_TO_FINISH: SQL = sql`(${onItsWay} and not ${ownerActs})`;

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
    await db.execute(sql`select w.id, ${addressMissing} as address, ${pinUnplaced} as centre, ${pinWaiting} as waiting,
        exists (select 1 from audit_log a where a.entity = 'workshop' and a.entity_id = w.id::text
          and a.action = 'workshop.profile_saved' and a.after -> 'fields' ? 'hours') as hours
      from workshops w where w.id in (${ids})`),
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
