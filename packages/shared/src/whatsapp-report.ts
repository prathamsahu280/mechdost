/**
 * Admin → Analytics → WhatsApp (founder 2026-12-25: "which all users the whatsapp sent a message to, and how many users communicated
 * or texted it"; spec 08, spec 12 "WhatsApp report"). The rules the repository, the API and the screen share. Free of Zod.
 */
import type { WaAiOutcome } from './whatsapp-autoreply';

/** What became of a message somebody sent us. One place each, so the parts add up to the messages received. */
export const WA_RESULTS = [
  'answered',
  'faq',
  'photo',
  'person',
  'updates',
  'failed',
  'none',
  'waiting',
] as const;
export type WaResult = (typeof WA_RESULTS)[number];

/** Every outcome of the reply job (`whatsapp_ai_replies.outcome`) has its place; a new one does not compile without it. */
const RESULT_OF_OUTCOME: Record<WaAiOutcome, WaResult> = {
  answer: 'answered',
  faq: 'faq',
  handoff: 'person',
  capped: 'person',
  handoff_ack: 'person',
  media_prompt: 'photo',
  photo_exact: 'photo',
  photo_similar: 'photo',
  photo_none: 'photo',
  photo_not_part: 'photo',
  photo_capped: 'photo',
  photo_unreadable: 'photo',
  switch_off: 'none',
  window_closed: 'none',
  rate_limited: 'none',
  media_throttled: 'none',
  send_failed: 'failed',
  error: 'failed',
};
const known = (outcome: string): outcome is WaAiOutcome => Object.hasOwn(RESULT_OF_OUTCOME, outcome);

/**
 * Where one incoming message is counted. `job` = it reached the reply job, `stop` = it was "STOP" or "STOP NOTIFICATIONS" (stored as
 * an answer, but no question was asked), `ticket` = it stands in a support request, so a person can answer.
 */
export function waResultOf(m: {
  job: boolean;
  stop: boolean;
  ticket: boolean;
  outcome: string | null;
}): WaResult {
  if (m.stop) return 'updates';
  const result = !m.job
    ? 'none'
    : m.outcome === null
      ? 'waiting'
      : known(m.outcome)
        ? RESULT_OF_OUTCOME[m.outcome]
        : 'none';
  return m.ticket && (result === 'none' || result === 'waiting') ? 'person' : result;
}

/** Whom the list of people shows: everybody, whom we sent an update, who wrote to us, or only those with both. */
export const WA_PEOPLE_FILTERS = ['all', 'sent', 'received', 'both'] as const;
export type WaPeopleFilter = (typeof WA_PEOPLE_FILTERS)[number];

/** What somebody's last message was: typed, a photo, another file or voice note, or one that went straight to support. */
export const WA_RECEIVED_KINDS = ['text', 'photo', 'media', 'support'] as const;
export type WaReceivedKind = (typeof WA_RECEIVED_KINDS)[number];

const DOT = '•';
/**
 * A number for staff who are not owners (founder ruling 2026-12-25): the first two and the last two digits, `98••••••21`. Of a number
 * from another country the plus sign stays, so it is not taken for an Indian one.
 */
export function maskReportPhone(phone: string): string {
  const indian = /^\+91(\d{10})$/.exec(phone)?.[1];
  const digits = indian ?? /^\+(\d{8,15})$/.exec(phone)?.[1];
  if (!digits) return DOT.repeat(10);
  return `${indian ? '' : '+'}${digits.slice(0, 2)}${DOT.repeat(digits.length - 4)}${digits.slice(-2)}`;
}
/** What `maskReportPhone` writes: never more than two digits together. */
export const MASKED_PHONE = /^(\+?\d{2}•{4,11}\d{2}|•{10})$/;
