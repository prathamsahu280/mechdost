import type { WhatsAppLocale, WhatsAppTemplateKey } from '@mechdost/shared/whatsapp';
import { marketingRefused, numberStance } from './marketing-optout';
import { whatsAppEnabledFor, whatsAppUpdatesOn } from './notification-admin';
import { enqueueNotification } from './notify';
import { NumberIndexKeyMissing } from './optout-key';
import type { Tx } from './orders';

/**
 * Who a WhatsApp message goes to. `userId: null` is a phone with no account (a rider invite before joining): there is
 * no WhatsApp switch to read, so only the approval gate applies. `supportThread` marks a reply on a support ticket the
 * person raised on WhatsApp: it answers them on the channel they chose (and has no email fallback), so it is not an
 * "order and booking update" and the updates switch does not silence it; the approval gate still applies.
 */
export interface WhatsAppRecipient {
  userId: string | null;
  phone: string;
  locale: WhatsAppLocale;
  supportThread?: true;
}

/**
 * The one way to queue a WhatsApp message (spec 10; Q-NT-4 follow-up 2026-12-01). Queues only when the recipient's
 * language has an enabled template that Meta approved (once statuses are synced; `whatsAppEnabledFor`) and, for a
 * person with an account, their WhatsApp updates switch is on (`whatsAppUpdatesOn`). Called inside the transaction of
 * the change it announces (outbox). Returns false when a gate said no or the dedupe key was already queued.
 * `packages/db/test/whatsapp-gate.test.ts` fails when any other file enqueues a WhatsApp row directly.
 */
export async function queueWhatsApp(
  tx: Tx,
  input: {
    event: WhatsAppTemplateKey;
    dedupeKey: string;
    to: WhatsAppRecipient;
    payload: Record<string, string | number>;
    /** Send no earlier than this; default: now. */
    notBefore?: Date;
  },
): Promise<boolean> {
  const { to } = input;
  if (!(await whatsAppEnabledFor(tx, input.event, to.locale))) return false;
  if (to.userId !== null && to.supportThread !== true && !(await whatsAppUpdatesOn(tx, to.userId)))
    return false;
  // The number's own opt-out list as well as the account switch (a STOP NOTIFICATIONS from before the account had this number,
  // or from a number that moved). A reply the person asked for on a support thread is a service message and is not checked.
  // With no index key the check cannot be made: fail closed (the missing key is reported once a minute as a code).
  if (to.supportThread !== true) {
    try {
      const stance = await numberStance(tx, to.phone);
      if (stance.off) return false;
      // A bare STOP: no offers and invites any more, whoever queues them.
      if (
        await marketingRefused(tx, stance, { templateKey: input.event, locale: to.locale, userId: to.userId })
      )
        return false;
    } catch (err) {
      if (err instanceof NumberIndexKeyMissing) return false;
      throw err;
    }
  }
  return enqueueNotification(tx, {
    dedupeKey: input.dedupeKey,
    channel: 'whatsapp',
    recipientUserId: to.userId,
    recipient: to.phone,
    templateKey: input.event,
    locale: to.locale,
    ...(input.notBefore ? { notBefore: input.notBefore } : {}),
    // The marker lets the dispatcher keep a support-thread reply while it re-checks the switch just before sending.
    payload: to.supportThread === true ? { ...input.payload, supportThread: 1 } : input.payload,
  });
}
