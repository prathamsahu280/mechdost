/**
 * WhatsApp AI auto-reply (founder 2026-12-06: "AI-based auto replies to customer queries, just like the website chatbot
 * but working properly"; spec 18 "WhatsApp channel", decision 2026-12-06). Pure rules shared by the ticket bridge
 * (`packages/db`, which routes each inbound message) and the reply job (`apps/api`, which answers it):
 * - replies only inside Meta's 24-hour customer service window (free-form allowed there; never a template);
 * - "agent" / "support" (and Hindi / Hinglish forms) hands the thread to a person;
 * - only typed text goes to the assistant; media gets a short "please type" reply; reactions and system notes nothing.
 */

/** Meta's customer service window: free-form messages are allowed for 24 hours after the customer's last message. */
export const WA_SERVICE_WINDOW_MS = 24 * 3_600_000;
/** Safety margin: a reply that would land in the last 10 minutes of the window is not sent (clock skew, queueing). */
export const WA_WINDOW_MARGIN_MS = 10 * 60_000;

/** True while a free-form reply to a message received at `inboundAt` is still allowed at `now`. */
export function insideServiceWindow(inboundAt: Date, now: Date): boolean {
  const age = now.getTime() - inboundAt.getTime();
  return age >= -5 * 60_000 && age < WA_SERVICE_WINDOW_MS - WA_WINDOW_MARGIN_MS;
}

/** Inbound message types that are a photo, voice note, file or similar: answered with "please type your question". */
export const WA_MEDIA_TYPES: ReadonlySet<string> = new Set([
  'image',
  'audio',
  'voice',
  'video',
  'document',
  'sticker',
  'location',
  'contacts',
]);

/**
 * Voice notes (founder 2026-12-26: "we can use sarvam ai to read the voice notes and reply based on the transcription"; spec 18
 * "Voice notes"). While the switch is on, a voice note's job is kind `media` with Meta's media id in `media_id` (no schema change,
 * as for `cannot_open`); once heard, the words stand in `question` like a typed message.
 */
export const WA_VOICE_TYPES: ReadonlySet<string> = new Set(['audio', 'voice']);
/** The most characters of the heard words quoted back at the start of the reply. */
export const WA_VOICE_ECHO_MAX = 80;

/** Is this reply job a voice note (waiting to be heard, or heard)? Other media has no media id; `cannot_open` is a code. */
export function isWaVoiceJob(job: { kind: string; mediaId: string | null }): boolean {
  return (
    job.kind === 'media' &&
    job.mediaId !== null &&
    job.mediaId !== WA_CANNOT_OPEN_MEDIA_ID &&
    WA_MEDIA_ID_RE.test(job.mediaId)
  );
}

export type WaInboundKind = 'text' | 'media' | 'photo' | 'cannot_open' | 'ignore';

/**
 * A real message Meta cannot deliver to us (founder 2026-12-16): some messages (developers report ordinary photos sent from WhatsApp Web or Desktop) arrive as
 * `type: "unsupported"` (error 131051 or 131060, `unsupported.type`, no media). The customer gets one fixed reply, never silence.
 * The reply job is marked with this code in `whatsapp_ai_replies.media_id` (kind `media`): no schema change.
 */
export const WA_CANNOT_OPEN_MEDIA_ID = 'cannot_open';
/** At most one such reply per number in this time, and `WA_CANNOT_OPEN_DAY_MAX` in a day (two bots must never answer each other). */
export const WA_CANNOT_OPEN_GAP_MS = 10 * 60_000;
export const WA_CANNOT_OPEN_DAY_MAX = 3;

/**
 * What Meta's `unsupported.type` names when it is an action on an EARLIER message (an edit, a pin, a reaction, a poll vote, a link
 * preview, a template echo, a button, an error note): nothing new arrived, so nothing is answered.
 */
export const WA_UNSUPPORTED_ACTIONS: ReadonlySet<string> = new Set([
  'edit',
  'pin',
  'keep_in_chat',
  'poll_update',
  'reaction',
  'link_preview',
  'hsm',
  'button',
  'errors',
]);

/** The only part of `unsupported.type` we keep: a short code of safe characters (lower-cased), else null. */
export function cleanUnsupportedType(raw: unknown): string | null {
  return typeof raw === 'string' && /^[A-Za-z0-9_]{1,40}$/u.test(raw) ? raw.toLowerCase() : null;
}

/** The only part of the message's `errors` we keep: its numeric code (Meta's are six digits), else null. */
export function cleanErrorCode(raw: unknown): number | null {
  return typeof raw === 'number' && Number.isInteger(raw) && raw >= 0 && raw <= 999_999 ? raw : null;
}

/** Photo lookup (founder 2026-12-14; spec 18 "Photo lookup"): what Meta can deliver and what we accept. */
export const WA_PHOTO_MIMES = ['image/jpeg', 'image/png', 'image/webp'] as const;
/** Meta's own limit for WhatsApp images; checked again on the bytes we download. */
export const WA_PHOTO_MAX_BYTES = 5 * 1024 * 1024;
/** Longest Meta media id we accept and store (they are numeric strings of about 16 digits). */
export const WA_MEDIA_ID_RE = /^[A-Za-z0-9_-]{1,128}$/u;

/** True for a photo we may read: an `image` message, or a `document` whose MIME type is a supported image type. */
export function isPhotoMessage(type: string, mime: string | null | undefined): boolean {
  const m = (mime ?? '').toLowerCase().split(';')[0]?.trim() ?? '';
  const ok = (WA_PHOTO_MIMES as readonly string[]).includes(m);
  return type === 'image' ? ok : type === 'document' && ok;
}

/**
 * Text with words → the assistant; a photo (switch on) → the photo lookup; any other media type (or a photo with the
 * switch off) → the "please type" reply; anything else (reactions…) → nothing. A tapped list row (`interactive`)
 * carries the row id or title as its text (stored by the webhook) and counts as text.
 */
export function classifyInbound(
  type: string,
  text: string | null,
  photo?: { enabled: boolean; mime: string | null; mediaId: string | null },
  /** Meta's `unsupported` block of a `type: "unsupported"` message: its type and the error code, both cleaned (codes only). */
  unsupported?: { type: string | null; code: number | null } | null,
): WaInboundKind {
  if (type === 'unsupported')
    return typeof unsupported?.type === 'string' && WA_UNSUPPORTED_ACTIONS.has(unsupported.type.toLowerCase())
      ? 'ignore'
      : 'cannot_open';
  if (type === 'text' || type === 'interactive')
    return text !== null && text.trim() !== '' ? 'text' : 'ignore';
  if (
    photo?.enabled &&
    photo.mediaId !== null &&
    WA_MEDIA_ID_RE.test(photo.mediaId) &&
    isPhotoMessage(type, photo.mime)
  )
    return 'photo';
  return WA_MEDIA_TYPES.has(type) ? 'media' : 'ignore';
}

const HUMAN_WORDS =
  /\b(agent|support|human|person|insaan|insan|executive|customer ?care|helpline|staff|operator)\b|एजेंट|सपोर्ट|सहायता|इंसान|व्यक्ति|कस्टमर ?केयर/iu;

/**
 * The customer asked for a person: a short message (at most 6 words) naming an agent, support, a human… ("agent",
 * "talk to support", "insaan se baat karao", "एजेंट"). Longer questions that merely contain "support" ("does this
 * battery support…") go to the assistant.
 */
export function wantsHumanAgent(text: string): boolean {
  const t = text.trim();
  if (t === '') return false;
  const words = t.split(/\s+/u).filter(Boolean);
  return words.length <= 6 && HUMAN_WORDS.test(t);
}

/**
 * WhatsApp list messages of products (founder 2026-12-07, spec 18 "WhatsApp channel"). A row's id is our own code
 * `p:<product slug>`; the tapped row comes back as `interactive.list_reply.id` and is accepted only in exactly this form
 * (slug rule = `PRODUCT_SLUG_RE`). Anything else is not a product pick (the row title is then treated as typed text).
 */
const WA_PICK_ID_RE = /^p:([a-z0-9][a-z0-9-]{0,119})$/u;
export const waPickId = (slug: string) => `p:${slug}`;
/** The product slug of a list row id we built, else null (forged, foreign or malformed ids). */
export function parseWaPickId(id: string): string | null {
  return WA_PICK_ID_RE.exec(id)?.[1] ?? null;
}

/** Meta's limits for an interactive list message. */
export const WA_LIST_ROWS_MAX = 10;
export const WA_LIST_TITLE_MAX = 24;
export const WA_LIST_DESCRIPTION_MAX = 72;
export const WA_LIST_ID_MAX = 200;
export const WA_LIST_BUTTON_MAX = 20;
export const WA_LIST_SECTION_MAX = 24;
/** Body text of any interactive message (list or link button); longer replies go as plain text. */
export const WA_INTERACTIVE_BODY_MAX = 1024;
/** Header text of an interactive message (Meta: 60 characters). */
export const WA_HEADER_TEXT_MAX = 60;
/** The button label of a link button (`cta_url`, Meta: 20 characters). */
export const WA_BUTTON_LABEL_MAX = 20;

/** Text cut to `max` characters (code points, never half a character), ending in "…" when cut. */
export function clipWaText(text: string, max: number): string {
  const chars = Array.from(text.trim());
  if (chars.length <= max) return chars.join('');
  return `${chars
    .slice(0, max - 1)
    .join('')
    .trimEnd()}…`;
}

/** WhatsApp sender id (digits, as Meta sends it) → the account phone form `+<digits>`, or null when malformed. */
export function waSenderToPhone(from: string): string | null {
  return /^[1-9][0-9]{7,14}$/u.test(from) ? `+${from}` : null;
}

/** What the reply job did with one message (`whatsapp_ai_replies.outcome`). */
export const WA_AI_OUTCOMES = [
  // Sent
  'faq',
  'answer',
  'handoff',
  'capped',
  'media_prompt',
  'handoff_ack',
  // Photo lookup (2026-12-14): what the photo reply said
  'photo_exact',
  'photo_similar',
  'photo_none',
  'photo_not_part',
  'photo_capped',
  'photo_unreadable',
  // Not sent
  'switch_off',
  'window_closed',
  'rate_limited',
  'media_throttled',
  'send_failed',
  'error',
] as const;
export type WaAiOutcome = (typeof WA_AI_OUTCOMES)[number];

export const WA_AI_STATUSES = ['pending', 'working', 'sending', 'sent', 'skipped', 'failed'] as const;

export const WA_AI_KINDS = ['text', 'media', 'photo', 'handoff_ack'] as const;
export type WaAiKind = (typeof WA_AI_KINDS)[number];

/** Why auto-replies stopped for a thread (`whatsapp_ai_threads.pause_reason`). */
export const WA_PAUSE_REASONS = ['customer_asked', 'assistant', 'capped'] as const;
export type WaPauseReason = (typeof WA_PAUSE_REASONS)[number];

/** Longest customer text sent to the assistant (the web chat's limit, `ASSISTANT_TEXT_MAX`). */
export const WA_QUESTION_MAX = 500;
/** Longest reply sent on WhatsApp (Meta allows 4,096; replies are short by rule). */
export const WA_REPLY_MAX = 1_500;
/** Earlier turns of the same thread inside this time count as one conversation (model context, max turns). */
export const WA_CONVERSATION_MS = 30 * 60_000;
/** At most one "please type your question" reply per thread in this time. */
export const WA_MEDIA_PROMPT_GAP_MS = 10 * 60_000;
