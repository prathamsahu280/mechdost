import {
  lastCampaignMessage,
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
import { createHash } from 'node:crypto';
import { log, safeError } from '../logger';
import { MemoryRateLimiter, type RateLimiter, type RateRule } from '../rate-limit/limiter';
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
/**
 * Per WhatsApp number: 10 choices an hour get a confirmation (and a staff notice). More are still STORED, so an opt-out is never
 * refused, but they are answered with nothing: a flood of toggles cannot make us send a flood of replies (review 2026-12-16).
 */
export const WA_OPT_NUMBER_RATE: RateRule = { name: 'wa_optout_number', limit: 10, windowSeconds: 3600 };

const fallbackLimiter = new MemoryRateLimiter();

/** Counter key for a number: hashed (the counter lives an hour in the limiter; the number itself is never a key). */
const optNumberKey = (phone: string) =>
  `wa-opt:${createHash('sha256').update(phone).digest('hex').slice(0, 32)}`;

export interface OptDeps {
  db: Tx;
  send: WhatsAppTextSender;
  limiter?: RateLimiter;
  now?: () => Date;
}

type ReplyKey = 'stopped' | 'started' | 'bare' | 'offersOn' | 'alreadyOff';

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
  if (!result.on) return 'alreadyOff';
  return message === 'start_offers' ? 'offersOn' : 'bare';
}

/**
 * `duplicate` = Meta delivered this message before: nothing was changed or sent. `stale` = a newer choice already exists (a
 * redelivered older message): handled, nothing changed, and no confirmation (a late "updates are on" would be false).
 */
export async function handleOptMessage(
  deps: OptDeps,
  m: {
    id: string;
    from: string;
    text: string;
    timestamp: string;
    message: OptMessage;
    /** Only the wider rule for the readers of a campaign saw a stop in it: the message itself is handled as an ordinary one too. */
    aside?: boolean;
  },
): Promise<'done' | 'duplicate' | 'stale'> {
  const now = (deps.now ?? (() => new Date()))();
  const seconds = Number(m.timestamp);
  // Meta's message time, never later than our clock; an unreadable one counts as now.
  const at = Number.isFinite(seconds) && seconds > 0 ? cappedAt(new Date(seconds * 1000), now) : now;
  const phone = `+${m.from}`;
  // Beside an ordinary message the stop needs a name of its own: the message's own name marks the message.
  const eventId = m.aside ? `wa:${m.id}:stop` : `wa:${m.id}`;
  // Over the limit the choice is still stored; only the outgoing reply and the staff notice are skipped (never a refused opt-out).
  const rule = { ...WA_OPT_NUMBER_RATE, failClosed: true };
  const key = optNumberKey(phone);
  let quiet: boolean;
  try {
    quiet = !(await (deps.limiter ?? fallbackLimiter).hit(rule, key)).allowed;
  } catch {
    // ANY limiter error (store down, bad reply, timeout): the choice must not depend on it.
    // The shared store is down: a small in-memory limit per process, so the explanation still goes out (and cannot flood).
    quiet = !(await fallbackLimiter.hit(rule, key)).allowed;
  }
  // Asked before the stop is written down: whoever answers a campaign is answered in its language.
  const campaign = await lastCampaignMessage(deps.db, { phone, now });
  const result = await deps.db.transaction(async (tx) => {
    const first = await recordWebhookEvent(tx, {
      id: eventId,
      provider: 'whatsapp',
      type: 'optout',
      payload: { type: 'text', kind: m.message, timestamp: m.timestamp },
    });
    return first ? applyWhatsAppOptMessage(tx, { phone, message: m.message, at, quiet }) : null;
  });
  if (!result) return 'duplicate';
  if (result.stale) return 'stale';
  const own = detectReplyStyle(m.text, 'en');
  const style = campaign !== null && own !== 'hi' ? campaign : own;
  const also = m.message === 'stop_notifications' ? alsoLoseText(style, result.lossKinds) : '';
  const reply = [optReplyText(style, keyFor(m.message, result)), also].filter((x) => x !== '').join(' ');
  let providerId: string | null = null;
  // Over the limit only the outgoing message is skipped; the choice is stored and the turn is still recorded below.
  if (!quiet)
    try {
      providerId = (await deps.send(phone, reply)).providerId;
    } catch (err) {
      // The choice is saved; a failed confirmation is never retried (Meta may have delivered it).
      log('warn', 'wa_optout_reply_failed', { kind: m.message, ...safeError(err) });
    }
  // A stop (bare or "stop notifications") ends sales talk for the conversation whether or not a reply went out.
  if (m.message !== 'start_notifications' && m.message !== 'start_offers' && !m.aside) {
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
