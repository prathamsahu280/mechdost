import { and, desc, eq, gt, inArray, or, sql } from 'drizzle-orm';
import {
  roles,
  supportTickets,
  userRoles,
  users,
  whatsappAiThreads,
  workshopChangeRequests,
  workshops,
} from '../schema';
import { ConflictError, ValidationError } from './errors';
import type { Tx } from './orders';
import { requirePointInRegion } from './region-point';
import { whatsAppRegisteredUserId } from './whatsapp-ai';
import { getAdminWorkshop } from './workshops';
import { recordPlaceRequested, requestWorkshopChange } from './workshop-self';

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
  /** A newer place is already with us: Meta delivered an old message late. Nothing changes and nothing is said. */
  | { kind: 'older' }
  | { kind: 'several' }
  /** Customers see it: moving it is a request on the website. */
  | { kind: 'live' }
  /** Staff have checked it and not shown it yet. */
  | { kind: 'checked' }
  /** Paused or suspended: staff have to act first. */
  | { kind: 'stopped' }
  | { kind: 'outside' }
  | { kind: 'unreadable' }
  /** No account with this number, or one that owns no workshop. */
  | { kind: 'unknown' };

async function workshopsOwnedBy(tx: Tx, userId: string) {
  return tx
    .selectDistinct({
      id: workshops.id,
      cityId: workshops.cityId,
      status: workshops.status,
      published: workshops.published,
      locationVerified: workshops.locationVerified,
    })
    .from(userRoles)
    .innerJoin(roles, eq(roles.id, userRoles.roleId))
    .innerJoin(workshops, eq(workshops.id, userRoles.workshopId))
    .where(and(eq(userRoles.userId, userId), eq(roles.key, 'workshop_owner')));
}

/**
 * Is a location from this number about a workshop's place? Yes for an owner whose workshop still needs one. Everybody else may be
 * telling the person who is helping them where they stand: while a ticket or a conversation with staff is open for the number, the
 * message goes there as every other one. With nobody listening, the sender gets a plain answer here.
 */
export async function isWorkshopPlaceMessage(tx: Tx, phone: string, now = new Date()): Promise<boolean> {
  const userId = await whatsAppRegisteredUserId(tx, phone);
  if (userId) {
    const owned = await workshopsOwnedBy(tx, userId);
    if (owned.some((w) => w.status === 'approved' && !w.locationVerified)) return true;
  }
  // The same ticket the bridge would add the message to (`bridgeInboundWhatsApp`).
  const [account] = await tx
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.phone, phone), eq(users.status, 'active')))
    .limit(1);
  const [ticket] = await tx
    .select({ id: supportTickets.id })
    .from(supportTickets)
    .where(
      and(
        account
          ? or(eq(supportTickets.userId, account.id), eq(supportTickets.guestPhone, phone))
          : eq(supportTickets.guestPhone, phone),
        inArray(supportTickets.status, ['open', 'in_review', 'awaiting_customer']),
      ),
    )
    .limit(1);
  if (ticket) return false;
  const [paused] = await tx
    .select({ id: whatsappAiThreads.id })
    .from(whatsappAiThreads)
    .where(and(eq(whatsappAiThreads.phone, phone), gt(whatsappAiThreads.pausedUntil, now)))
    .limit(1);
  return !paused;
}

export async function proposePlaceFromWhatsApp(
  tx: Tx,
  input: {
    phone: string;
    place: { lat: number; lng: number } | null;
    /** When the owner sent it, by Meta's clock: a message delivered late never wins over a newer one. */
    sentAt: Date;
  },
): Promise<{ result: WhatsAppPlaceResult; locale: 'en' | 'hi' | null }> {
  const userId = await whatsAppRegisteredUserId(tx, input.phone);
  if (!userId) return { result: { kind: 'unknown' }, locale: null };
  const [user] = await tx.select({ language: users.language }).from(users).where(eq(users.id, userId));
  const locale = user?.language === 'hi' ? 'hi' : 'en';
  const said = (result: WhatsAppPlaceResult) => ({ result, locale: locale as 'en' | 'hi' });
  const owned = await workshopsOwnedBy(tx, userId);
  const [w] = owned;
  if (!w) return said({ kind: 'unknown' });
  if (owned.length > 1) return said({ kind: 'several' });
  if (w.status !== 'approved') return said({ kind: 'stopped' });
  if (w.locationVerified) return said({ kind: w.published ? 'live' : 'checked' });
  const place = input.place;
  if (!place) return said({ kind: 'unreadable' });
  try {
    await requirePointInRegion(tx, place);
  } catch (err) {
    if (err instanceof ValidationError && err.code === 'LOCATION_OUTSIDE_REGION')
      return said({ kind: 'outside' });
    throw err;
  }
  // Two messages of one owner at the same moment take turns. Its own lock, not the workshop's row: a decision by staff locks the
  // request first and the workshop second, and must never wait for us while we wait for it.
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`wa-place:${w.id}`}, 0))`);
  const [newest] = await tx
    .select({
      at: sql<string>`coalesce(${workshopChangeRequests.payload} ->> 'sentAt', to_json(${workshopChangeRequests.createdAt}) #>> '{}')`,
    })
    .from(workshopChangeRequests)
    .where(and(eq(workshopChangeRequests.workshopId, w.id), eq(workshopChangeRequests.kind, 'location')))
    .orderBy(desc(workshopChangeRequests.createdAt))
    .limit(1);
  if (newest && Date.parse(newest.at) > input.sentAt.getTime()) return said({ kind: 'older' });

  /** The newest place counts. The version moves, so a decision staff were about to make on the old pin is refused. */
  const replaceWaiting = async (): Promise<boolean> => {
    const [row] = await tx
      .update(workshopChangeRequests)
      .set({
        // The PIN code of a request from the website stays: the chat has none to put in its place.
        payload: sql`jsonb_build_object('pincode', ${workshopChangeRequests.payload} -> 'pincode') || ${JSON.stringify(
          {
            ...place,
            accuracyM: null,
            source: 'whatsapp',
            sentAt: input.sentAt.toISOString(),
          },
        )}::jsonb`,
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
    if (!row) return false;
    await recordPlaceRequested(tx, {
      userId,
      workshopId: w.id,
      cityId: w.cityId,
      kind: 'location',
      via: 'whatsapp',
      replaced: true,
    });
    return true;
  };
  if (!(await replaceWaiting()))
    try {
      await requestWorkshopChange(tx, {
        workshopIds: [w.id],
        workshopId: w.id,
        userId,
        change: { kind: 'location', ...place },
        via: 'whatsapp',
        sentAt: input.sentAt,
      });
    } catch (err) {
      // The website filed one between the two statements. Never say "received" about a place that was thrown away: ours replaces
      // it, or the whole message is rolled back and Meta delivers it again.
      if (!(err instanceof ConflictError && err.code === 'CHANGE_PENDING') || !(await replaceWaiting()))
        throw err;
    }
  const listing = (await getAdminWorkshop(tx, { all: true }, w.id)).listing;
  return said({ kind: 'saved', needsAddress: listing?.addressMissing === true });
}
