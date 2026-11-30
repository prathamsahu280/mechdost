import { eq } from 'drizzle-orm';
import { serviceRequests, users } from '../schema';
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
  'service.estimate_sent' | 'service.proposed' | 'service.ready' | 'service.billed';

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
