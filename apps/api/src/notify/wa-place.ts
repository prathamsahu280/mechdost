import { createHash } from 'node:crypto';
import {
  proposePlaceFromWhatsApp,
  recordWebhookEvent,
  type Tx,
  type WhatsAppPlaceResult,
} from '@mechdost/db/repo';
import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';
import { WHATSAPP_BUTTON_ORIGIN } from '@mechdost/shared/whatsapp-meta';
import { log, safeError } from '../logger';
import { MemoryRateLimiter, type RateLimiter, type RateRule } from '../rate-limit/limiter';
import type { WhatsAppTextSender } from './whatsapp';

/**
 * A location sent in the WhatsApp chat (founder 2026-12-25; spec 18 "A location in the chat"). Called by the webhook before
 * the support bridge and the assistant, so it costs no model call and never becomes a ticket or a question about a picture.
 * One transaction records Meta's message id and files the place, so a redelivery changes and answers nothing. The reply goes
 * out inside the 24 hours the message itself opens. The stored event and the log carry the outcome as a code: never the
 * coordinates, a name or a number.
 */
export const WA_PLACE_RATE: RateRule = { name: 'wa_place_number', limit: 10, windowSeconds: 3600 };

const fallbackLimiter = new MemoryRateLimiter();
const numberKey = (phone: string) =>
  `wa-place:${createHash('sha256').update(phone).digest('hex').slice(0, 32)}`;

type Words = typeof en.waNotices;
const text = (locale: 'en' | 'hi', key: keyof Words): string => (locale === 'hi' ? hi : en).waNotices[key];

/** The answer to a place, in the owner's language; a number we do not know gets both. */
export function placeReplyText(result: WhatsAppPlaceResult, locale: 'en' | 'hi' | null): string {
  if (locale === null) return (['en', 'hi'] as const).map((l) => placeReplyText(result, l)).join('\n\n');
  const base = `${WHATSAPP_BUTTON_ORIGIN}${locale === 'hi' ? '/hi' : ''}`;
  const portal = `${base}/partner/workshop?listing=finish`;
  switch (result.kind) {
    case 'saved':
      return [
        text(locale, 'place_saved'),
        ...(result.needsAddress ? [text(locale, 'place_address').replace('{link}', portal)] : []),
      ].join('\n\n');
    case 'unknown':
      return text(locale, 'place_unknown')
        .replace('{workshops}', `${base}/workshops`)
        .replace('{roadside}', `${base}/roadside`);
    case 'several':
    case 'verified':
    case 'stopped':
    case 'outside':
    case 'unreadable':
      return text(locale, `place_${result.kind}`).replace('{link}', portal);
  }
}

export interface PlaceDeps {
  db: Tx;
  send: WhatsAppTextSender;
  limiter?: RateLimiter;
}

export async function handlePlaceMessage(
  deps: PlaceDeps,
  m: { id: string; from: string; timestamp: string; place: { lat: number; lng: number } | null },
): Promise<WhatsAppPlaceResult['kind'] | 'duplicate' | 'limited'> {
  const phone = `+${m.from}`;
  const rule = { ...WA_PLACE_RATE, failClosed: true };
  let allowed: boolean;
  try {
    allowed = (await (deps.limiter ?? fallbackLimiter).hit(rule, numberKey(phone))).allowed;
  } catch {
    allowed = (await fallbackLimiter.hit(rule, numberKey(phone))).allowed;
  }
  const answer = await deps.db.transaction(async (tx) => {
    const first = await recordWebhookEvent(tx, {
      id: `wa:${m.id}`,
      provider: 'whatsapp',
      type: 'place',
      payload: { type: 'location', timestamp: m.timestamp },
    });
    if (!first) return 'duplicate' as const;
    if (!allowed) return 'limited' as const;
    return proposePlaceFromWhatsApp(tx, { phone, place: m.place });
  });
  if (typeof answer === 'string') return answer;
  try {
    await deps.send(phone, placeReplyText(answer.result, answer.locale));
  } catch (err) {
    // The place is saved; a failed answer is never retried (Meta may have delivered it).
    log('warn', 'wa_place_reply_failed', { result: answer.result.kind, ...safeError(err) });
  }
  log('info', 'wa_place', { result: answer.result.kind });
  return answer.result.kind;
}
