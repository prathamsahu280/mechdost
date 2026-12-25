import { and, eq, sql } from 'drizzle-orm';
import { roles, userRoles, users, workshopChangeRequests, workshops } from '../schema';
import { ConflictError, ValidationError } from './errors';
import type { Tx } from './orders';
import { requirePointInRegion } from './region-point';
import { whatsAppRegisteredUserId } from './whatsapp-ai';
import { getAdminWorkshop } from './workshops';
import { requestWorkshopChange } from './workshop-self';

/**
 * A location sent in the WhatsApp chat (founder 2026-12-25: "we can take their location from whatsapp"; spec 18 "A location
 * in the chat"). It becomes the same change request the portal files, and staff decide it; nothing is public by itself.
 *
 * Whose workshop it is comes only from the sender's own number: the account that verified it, and the workshops that
 * account owns. Exactly one workshop, not checked yet: its place is proposed. In every other case nothing is written and the
 * answer says what to do instead. The chat may carry a name and an address with the place; they are not kept.
 */
export type WhatsAppPlaceResult =
  /** Proposed; `needsAddress` when the written address is still missing. */
  | { kind: 'saved'; needsAddress: boolean }
  | { kind: 'several' }
  | { kind: 'verified' }
  /** Paused or suspended: staff have to act first. */
  | { kind: 'stopped' }
  | { kind: 'outside' }
  | { kind: 'unreadable' }
  /** No account with this number, or one that owns no workshop. */
  | { kind: 'unknown' };

export async function proposePlaceFromWhatsApp(
  tx: Tx,
  input: { phone: string; place: { lat: number; lng: number } | null },
): Promise<{ result: WhatsAppPlaceResult; locale: 'en' | 'hi' | null }> {
  const userId = await whatsAppRegisteredUserId(tx, input.phone);
  if (!userId) return { result: { kind: 'unknown' }, locale: null };
  const [user] = await tx.select({ language: users.language }).from(users).where(eq(users.id, userId));
  const locale = user?.language === 'hi' ? 'hi' : 'en';
  const said = (result: WhatsAppPlaceResult) => ({ result, locale: locale as 'en' | 'hi' });
  const owned = await tx
    .selectDistinct({
      id: workshops.id,
      status: workshops.status,
      locationVerified: workshops.locationVerified,
    })
    .from(userRoles)
    .innerJoin(roles, eq(roles.id, userRoles.roleId))
    .innerJoin(workshops, eq(workshops.id, userRoles.workshopId))
    .where(and(eq(userRoles.userId, userId), eq(roles.key, 'workshop_owner')));
  const [w] = owned;
  if (!w) return said({ kind: 'unknown' });
  if (owned.length > 1) return said({ kind: 'several' });
  if (w.status !== 'approved') return said({ kind: 'stopped' });
  if (w.locationVerified) return said({ kind: 'verified' });
  const place = input.place;
  if (!place) return said({ kind: 'unreadable' });
  try {
    // A second place from the same owner replaces the one that waits: the newest counts, and its version moves, so a
    // decision staff were about to make on the old pin is refused.
    await requirePointInRegion(tx, place);
    const replaced = await tx
      .update(workshopChangeRequests)
      .set({
        payload: { ...place, pincode: null, accuracyM: null, source: 'whatsapp' },
        requestedBy: userId,
        updatedAt: sql`now()`,
      })
      .where(
        and(
          eq(workshopChangeRequests.workshopId, w.id),
          eq(workshopChangeRequests.kind, 'location'),
          eq(workshopChangeRequests.status, 'pending'),
        ),
      )
      .returning({ id: workshopChangeRequests.id });
    if (replaced.length === 0)
      await requestWorkshopChange(tx, {
        workshopIds: [w.id],
        workshopId: w.id,
        userId,
        change: { kind: 'location', ...place },
        via: 'whatsapp',
      });
  } catch (err) {
    if (err instanceof ValidationError && err.code === 'LOCATION_OUTSIDE_REGION')
      return said({ kind: 'outside' });
    if (err instanceof ConflictError && err.code === 'CHANGE_PENDING')
      return said({ kind: 'saved', needsAddress: false });
    throw err;
  }
  const listing = (await getAdminWorkshop(tx, { all: true }, w.id)).listing;
  return said({ kind: 'saved', needsAddress: listing?.addressMissing === true });
}
