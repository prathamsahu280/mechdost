import {
  applyWhatsAppOptMessage,
  cappedAt,
  recordBareStopTurn,
  recordWebhookEvent,
  type OptResult,
  type Tx,
} from '@mechdost/db/repo';
import { detectReplyStyle, type ReplyStyle } from '@mechdost/shared/assistant';
import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';
import type { WhatsAppLossKind } from '@mechdost/shared/whatsapp-loss';
import type { OptMessage } from '@mechdost/shared/whatsapp-optout';
import { log, safeError } from '../logger';
import type { WhatsAppTextSender } from './whatsapp';

/**
 * "STOP NOTIFICATIONS" / "START NOTIFICATIONS" on WhatsApp (founder 2026-12-15; spec 10 "WhatsApp updates switch"). Called by
 * the webhook for a text message that is, as a whole, one of the phrases in `@mechdost/shared/whatsapp-optout`. It runs
 * before the support bridge and the assistant, so it costs no model call and never becomes a ticket.
 *
 * One transaction records the webhook event (Meta's retry of the same message is a no-op: no second change, no second
 * reply) and applies the change to the sender's own number: the account's `notification_preferences` row (the same value
 * the website switch uses) when the number belongs to an account with a verified phone, otherwise a digest-only opt-out.
 * Then one free-form reply in the language the person wrote in. A bare "STOP" changes nothing; the reply says how to stop
 * the updates, and the turn is logged so sales talk ends as it always has.
 */
export interface OptDeps {
  db: Tx;
  send: WhatsAppTextSender;
  now?: () => Date;
}

type ReplyKey = 'stopped' | 'started' | 'bare' | 'alreadyOff';

/** The reply text in the person's language: Hinglish and English from the English file, Hindi from the Hindi file. */
export function optReplyText(style: ReplyStyle, key: ReplyKey): string {
  const words = en.waNotices as Record<string, string>;
  if (style === 'hi') return (hi.waNotices as Record<string, string>)[key] ?? words[key] ?? '';
  return (style === 'hinglish' ? words[`${key}_hinglish`] : words[key]) ?? '';
}

/**
 * After a stop, a shop, workshop, rider, mechanic or staff member is told what ELSE goes quiet (review 2026-12-16, Q-OPTOUT-1): one
 * switch silences every WhatsApp message to the account, work messages included. Same language rules as the replies.
 */
export function alsoLoseText(style: ReplyStyle, kinds: readonly WhatsAppLossKind[]): string {
  if (kinds.length === 0) return '';
  const words = en.waNotices as Record<string, string>;
  const pick = (key: string): string =>
    style === 'hi'
      ? ((hi.waNotices as Record<string, string>)[key] ?? words[key] ?? '')
      : (words[style === 'hinglish' ? `${key}_hinglish` : key] ?? '');
  const list = kinds.map((k) => pick(`lose_${k}`)).join(', ');
  return pick('alsoLose').replace('{list}', list);
}

function keyFor(message: OptMessage, result: OptResult): ReplyKey {
  if (message === 'stop_notifications') return 'stopped';
  if (message === 'start_notifications') return 'started';
  return result.on ? 'bare' : 'alreadyOff';
}

/**
 * `duplicate` = Meta delivered this message before: nothing was changed or sent. `stale` = a newer choice already exists (a
 * redelivered older message): handled, nothing changed, and no confirmation (a late "updates are on" would be false).
 */
export async function handleOptMessage(
  deps: OptDeps,
  m: { id: string; from: string; text: string; timestamp: string; message: OptMessage },
): Promise<'done' | 'duplicate' | 'stale'> {
  const now = (deps.now ?? (() => new Date()))();
  const seconds = Number(m.timestamp);
  // Meta's message time, never later than our clock; an unreadable one counts as now.
  const at = Number.isFinite(seconds) && seconds > 0 ? cappedAt(new Date(seconds * 1000), now) : now;
  const phone = `+${m.from}`;
  const eventId = `wa:${m.id}`;
  const result = await deps.db.transaction(async (tx) => {
    const first = await recordWebhookEvent(tx, {
      id: eventId,
      provider: 'whatsapp',
      type: 'optout',
      payload: { type: 'text', kind: m.message, timestamp: m.timestamp },
    });
    return first ? applyWhatsAppOptMessage(tx, { phone, message: m.message, at }) : null;
  });
  if (!result) return 'duplicate';
  if (result.stale) return 'stale';
  const style = detectReplyStyle(m.text, 'en');
  const also = m.message === 'stop_notifications' ? alsoLoseText(style, result.lossKinds) : '';
  const reply = [optReplyText(style, keyFor(m.message, result)), also].filter((x) => x !== '').join(' ');
  let providerId: string | null = null;
  try {
    providerId = (await deps.send(phone, reply)).providerId;
  } catch (err) {
    // The choice is saved; a failed confirmation is never retried (Meta may have delivered it).
    log('warn', 'wa_optout_reply_failed', { kind: m.message, ...safeError(err) });
  }
  if (m.message !== 'start_notifications' && providerId !== null) {
    try {
      await recordBareStopTurn(deps.db, {
        phone,
        eventId,
        text: m.text,
        reply,
        providerId,
        style,
        inboundAt: at,
      });
    } catch (err) {
      log('warn', 'wa_optout_turn_failed', safeError(err));
    }
  }
  return 'done';
}
