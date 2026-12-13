import { eq } from 'drizzle-orm';
import { serviceRequests, userRoles, users } from '../schema';
import { queueEmail } from './email-notifications';
import { notificationChannelEnabled } from './notification-admin';
import type { Tx } from './orders';
import { queueWhatsApp } from './whatsapp-send';

/**
 * Customer WhatsApp updates for service requests (spec 06 "Notifications", spec 10). Called inside the transaction
 * that makes the change (a rolled-back change never sends); queued only when staff switched the event on and the
 * customer has a phone and has not turned WhatsApp updates off. One message per transition: the dedupe key carries the
 * request version reached by it. Slot proposed, vehicle ready and bill ready wired 2026-11-30 (templates submitted
 * 2026-11-29): each still waits for Meta's approval of that language and the staff switch in Admin → Notifications.
 */
export type ServiceWhatsAppEvent =
  | 'service.estimate_sent'
  | 'service.proposed'
  | 'service.ready'
  | 'service.billed'
  // Staff cancelled or rejected the request (gap audit 2026-12-13): no work will happen, the customer must hear it.
  | 'service.closed';

export async function queueServiceWhatsApp(
  tx: Tx,
  input: { requestId: string; event: ServiceWhatsAppEvent; requestVersion: number },
): Promise<boolean> {
  if (!(await notificationChannelEnabled(tx, input.event, 'whatsapp'))) return false;
  const [row] = await tx
    .select({ code: serviceRequests.code, phone: users.phone, language: users.language, userId: users.id })
    .from(serviceRequests)
    .innerJoin(users, eq(users.id, serviceRequests.userId))
    .where(eq(serviceRequests.id, input.requestId))
    .limit(1);
  if (!row?.phone) return false;
  // The language gate (Meta approval) and the person's WhatsApp switch live in `queueWhatsApp`.
  return queueWhatsApp(tx, {
    event: input.event,
    dedupeKey: `${input.event}:${input.requestId}:v${String(input.requestVersion)}:whatsapp`,
    to: { userId: row.userId, phone: row.phone, locale: row.language === 'hi' ? 'hi' : 'en' },
    payload: { requestCode: row.code },
  });
}

/**
 * The workshop holding a booking is told it is cancelled (founder 2026-12-01, Q-CS-1): a bell and an email to every person
 * of the workshop, plus WhatsApp when staff switched `service.workshop_cancelled` on and Meta approved the language. Called
 * inside the cancel's transaction (customer cancel and staff cancel), once per person and request version, so a repeat is
 * a no-op. Only the request code goes out: never the customer's name, phone or vehicle. A request no workshop holds yet
 * tells nobody.
 */
export async function queueWorkshopBookingCancelled(
  tx: Tx,
  input: { requestId: string; code: string; workshopId: string | null; version: number },
): Promise<void> {
  if (!input.workshopId) return;
  const people = await tx
    .selectDistinct({ userId: users.id, phone: users.phone, language: users.language, status: users.status })
    .from(userRoles)
    .innerJoin(users, eq(users.id, userRoles.userId))
    .where(eq(userRoles.workshopId, input.workshopId));
  for (const p of people) {
    if (p.status !== 'active') continue;
    await queueEmail(tx, {
      template: 'workshop_booking_cancelled',
      entityId: `${input.requestId}:${p.userId}`,
      version: input.version,
      audience: 'partner',
      userId: p.userId,
      payload: { requestCode: input.code },
    });
    if (!p.phone) continue;
    await queueWhatsApp(tx, {
      event: 'service.workshop_cancelled',
      dedupeKey: `service.workshop_cancelled:${input.requestId}:${p.userId}:v${String(input.version)}:whatsapp`,
      to: { userId: p.userId, phone: p.phone, locale: p.language === 'hi' ? 'hi' : 'en' },
      payload: { requestCode: input.code },
    });
  }
}

/**
 * A service request now waits for this workshop to propose a time (the customer picked it, or staff sent it; gap audit
 * 2026-12-13): WhatsApp `partner.new_service_request` to every active person of the workshop with a phone. Called inside
 * the transaction of the move, once per person, workshop and request version. Only the request code goes out.
 */
export async function queueWorkshopNewRequest(
  tx: Tx,
  input: { requestId: string; code: string; workshopId: string | null; version: number },
): Promise<void> {
  if (!input.workshopId) return;
  if (!(await notificationChannelEnabled(tx, 'partner.new_service_request', 'whatsapp'))) return;
  const people = await tx
    .selectDistinct({ userId: users.id, phone: users.phone, language: users.language, status: users.status })
    .from(userRoles)
    .innerJoin(users, eq(users.id, userRoles.userId))
    .where(eq(userRoles.workshopId, input.workshopId));
  for (const p of people) {
    if (p.status !== 'active' || !p.phone) continue;
    await queueWhatsApp(tx, {
      event: 'partner.new_service_request',
      dedupeKey: `partner.new_service_request:${input.requestId}:${p.userId}:${input.workshopId}:v${String(input.version)}:whatsapp`,
      to: { userId: p.userId, phone: p.phone, locale: p.language === 'hi' ? 'hi' : 'en' },
      payload: { requestCode: input.code },
    });
  }
}
