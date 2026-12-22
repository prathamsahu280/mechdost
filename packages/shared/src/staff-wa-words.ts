import en from './notify-templates/en.json';
import hi from './notify-templates/hi.json';
import { STAFF_WA_EXCERPT_MAX, type StaffWaReplyKey, type StaffWaViewReason } from './staff-wa';
import {
  maskForStaffWhatsApp,
  normaliseForScreen,
  phraseHit,
  screenTriggers,
  type ScreenLists,
} from './ustaad/moderation';
import type { WhatsAppLocale } from './whatsapp';

/**
 * The words in the staff WhatsApp alerts and in the replies to a tapped button (founder 2026-12-10). The texts live in the
 * locale files `notify-templates/{en,hi}.json` (`staffAlertWords`, `staffReplies`), never inline (hard rule 10). Every value
 * that goes into a template parameter passes `cleanParam`: one line, no tabs, at most 60 characters (Meta's limits).
 */
const WORDS = { en, hi } as const;

const GRAPHEMES = new Intl.Segmenter('hi', { granularity: 'grapheme' });

type Vars = Record<string, string | number>;

/** Replaces `{name}` placeholders; an unknown one is left as written. */
export function fillWords(text: string, vars: Vars): string {
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => (name in vars ? String(vars[name]) : whole));
}

/** One line, single spaces, at most `max` (60) characters (an ellipsis marks a cut); never empty. */
export function cleanParam(value: string, fallback = '-', max = 60): string {
  const one = value.replace(/\s+/g, ' ').trim();
  if (one === '') return fallback;
  if (one.length <= max) return one;
  // Cut between whole characters as a reader sees them: never half an emoji (a lone surrogate is refused by Postgres jsonb and
  // by Meta), a split family emoji, or a Devanagari letter without its vowel sign.
  let cut = '';
  for (const { segment } of GRAPHEMES.segment(one)) {
    if (cut.length + segment.length > max - 1) break;
    cut += segment;
  }
  return `${cut.trimEnd()}…`;
}

type AlertWords = (typeof en)['staffAlertWords'];

export function alertWords(locale: WhatsAppLocale): AlertWords {
  return WORDS[locale].staffAlertWords;
}

const pick = (table: Record<string, string>, code: string | null | undefined, fallback: string): string =>
  (code ? table[code] : undefined) ?? fallback;

export const kindWord = (locale: WhatsAppLocale, kind: string): string =>
  pick(alertWords(locale).kind, kind, kind);
export const gstWord = (locale: WhatsAppLocale, status: string | null): string =>
  pick(alertWords(locale).gst, status ?? 'unknown', alertWords(locale).gst.unknown);
export const paymentWord = (locale: WhatsAppLocale, cod: boolean): string =>
  alertWords(locale).payment[cod ? 'cod' : 'online'];
export const reasonWord = (locale: WhatsAppLocale, code: string | null): string =>
  pick(alertWords(locale).reason, code, alertWords(locale).reason.other);

/** "ending 4821": the last four digits of a phone and nothing else. */
export function phoneWord(locale: WhatsAppLocale, phone: string): string {
  return fillWords(alertWords(locale).phone, { last4: phone.replace(/\D/g, '').slice(-4) });
}

/** "2 items: Exide battery, Bosch spark plug" (the first two names, the rest only counted). */
export function itemsWord(locale: WhatsAppLocale, names: readonly string[]): string {
  const words = alertWords(locale).items;
  const shown = names.slice(0, 2).join(', ');
  return names.length === 1
    ? fillWords(words.one, { names: shown })
    : fillWords(words.many, { n: names.length, names: shown });
}

export function placeWord(
  locale: WhatsAppLocale,
  input: { pin: string; area: string | null; courier: boolean },
) {
  return fillWords(alertWords(locale).place[input.courier ? 'courier' : 'local'], {
    pin: input.pin,
    area: input.area ?? '',
  }).replace(/\s+/g, ' ');
}

/** "Sharma Auto Parts, 2.4 km away" or the name alone, or the "none yet" phrase. */
export function shopWord(
  locale: WhatsAppLocale,
  shop: { name: string; distanceKm: number | null } | null,
): string {
  const words = alertWords(locale).shop;
  if (!shop) return words.none;
  return shop.distanceKm === null
    ? fillWords(words.far, { name: shop.name })
    : fillWords(words.near, { name: shop.name, km: shop.distanceKm });
}

// ── Mechanic Network staff alerts (founder 2026-12-22) ─────────────────────────────────────────────────────────

const ustaadWords = (locale: WhatsAppLocale) => alertWords(locale).ustaad;

/** A report reason code as plain words ("abusive words"); an unknown code reads "other reason". */
export const ustaadReasonWord = (locale: WhatsAppLocale, code: string | null): string =>
  pick(ustaadWords(locale).reason, code, ustaadWords(locale).reason.other);
export const ustaadLevelWord = (locale: WhatsAppLocale, level: string): string =>
  pick(ustaadWords(locale).level, level, level);
/** The proof kinds of a verification request, joined ("workshop owner, certificate"). */
export const ustaadProofsWord = (locale: WhatsAppLocale, proofs: readonly string[]): string =>
  proofs.map((p) => pick(ustaadWords(locale).proof, p, p)).join(', ');

/** A member's display name for an alert: people put their number in their name, so it is masked like the text. */
export const ustaadNameWord = (name: string | null | undefined): string =>
  cleanParam(maskForStaffWhatsApp(name ?? ''));

/** What a held post carries besides words, counted per kind. */
export interface HeldPostMediaCount {
  photos: number;
  videos: number;
  audio: number;
  /** Anything else (a document). */
  other: number;
}

/** "3 photos", "video, 1 photo", "voice note"; empty when there is none. */
export function ustaadMediaWord(locale: WhatsAppLocale, media: HeldPostMediaCount): string {
  const w = ustaadWords(locale).media;
  const parts: string[] = [];
  if (media.videos > 0) parts.push(w.video);
  if (media.photos > 0) parts.push(fillWords(media.photos === 1 ? w.photo : w.photos, { n: media.photos }));
  if (media.audio > 0) parts.push(w.audio);
  if (media.other > 0) parts.push(w.file);
  return parts.join(', ');
}

/**
 * The short piece of a held post an alert shows: contacts, UPI ids and number plates masked first (no number ever reaches a
 * staff phone, SR-38), then one line of at most `STAFF_WA_EXCERPT_MAX` characters. A post with photos, a video or a voice note
 * says so and how many: "text… (3 photos)". With `lists`, the piece starts further on ("…text") when the beginning does not
 * show what the filter caught; `excerptShowsTriggers` then says whether all of it is readable.
 */
export function ustaadExcerptWord(
  locale: WhatsAppLocale,
  text: string | null,
  media: HeldPostMediaCount,
  lists?: ScreenLists,
): string {
  const words = ustaadWords(locale);
  const masked = maskForStaffWhatsApp(text ?? '');
  const note = ustaadMediaWord(locale, media);
  const suffix = note === '' ? '' : ` (${note})`;
  const max = STAFF_WA_EXCERPT_MAX - suffix.length;
  const piece = lists ? pieceAroundTriggers(masked, max, lists) : masked;
  return cleanParam(piece, words.noText, max) + suffix;
}

const PLACEHOLDER = /\[(?:phone|number|upi|plate|email)\]/g;

/** Only the listed phrases that are in the text at all: enough for every look at a part of it, and much less work. */
function listsHitBy(text: string, lists: ScreenLists): ScreenLists {
  const t = normaliseForScreen(text);
  return {
    banned: lists.banned.filter((p) => phraseHit(t, p)),
    scamPhrases: lists.scamPhrases.filter((p) => phraseHit(t, p)),
    linkDomains: lists.linkDomains,
  };
}

/** The masked text from the first word whose cut shows the most of what the filter caught (placeholders count as well). */
function pieceAroundTriggers(masked: string, max: number, lists: ScreenLists): string {
  if (cleanParam(masked, '', max) === masked) return masked;
  const near = listsHitBy(masked, lists);
  const score = (x: string) => new Set([...screenTriggers(x, near), ...(x.match(PLACEHOLDER) ?? [])]).size;
  const all = score(masked);
  let best = { piece: masked, score: score(cleanParam(masked, '', max)) };
  for (const gap of masked.matchAll(/ /g)) {
    if (best.score === all) break;
    const piece = `…${masked.slice(gap.index + 1)}`;
    const n = score(cleanParam(piece, '', max));
    if (n > best.score) best = { piece, score: n };
  }
  return best.piece;
}

/**
 * May someone who read only `excerpt` publish this text? Only when everything that stopped the post can be read there: every
 * signal of the hold and every listed phrase, each as often as it is in the text. A word the cut splits counts as cut off, and
 * masked words count as not shown ("[upi]" says there is one, not what it asks). `signals` null or empty means the cause is
 * unknown: no. A new member's photo (`new_account_media`) is judged by the photo rule, not here.
 */
export function excerptShowsTriggers(input: {
  text: string | null;
  excerpt: string;
  hasMedia: boolean;
  signals: readonly string[] | null;
  lists: ScreenLists;
}): boolean {
  if (!input.signals || input.signals.length === 0) return false;
  const wordSignals = input.signals.filter((x) => x !== 'new_account_media');
  const masked = maskForStaffWhatsApp(input.text ?? '');
  if (masked === '') return wordSignals.length === 0;
  const shown = shownWords(masked, input.excerpt, input.hasMedia);
  if (shown === null) return false;
  const text = input.text ?? '';
  const near = listsHitBy(text, input.lists);
  const keys = new Set([...wordSignals, ...screenTriggers(text, near)]);
  return [...keys].every((key) => {
    const readable = triggerCount(shown, key, near);
    return readable > 0 && readable === triggerCount(text, key, near);
  });
}

/** The whole words of the text the excerpt shows (without its "…", its media note and a word the cut split); null when it is not from this text. */
function shownWords(masked: string, excerpt: string, hasMedia: boolean): string | null {
  const words = (hasMedia ? excerpt.replace(/ \([^()]*\)$/, '') : excerpt)
    .replace(/^…/, '')
    .replace(/…$/, '');
  const at = masked.indexOf(words);
  if (words === '' || at < 0) return null;
  const next = masked.charAt(at + words.length);
  return next === '' || next === ' ' ? words : words.slice(0, words.lastIndexOf(' ') + 1).trimEnd();
}

/**
 * How often one trigger is in a text: the shortest run of words that has it, then on from the next word. A run that has a trigger
 * keeps it when words are added (the phone and plate shapes that do not are always masked, so never readable), hence the halving.
 */
function triggerCount(text: string, key: string, lists: ScreenLists): number {
  const words = text.split(/\s+/).filter(Boolean);
  const has = (from: number, to: number) =>
    screenTriggers(words.slice(from, to).join(' '), lists).includes(key);
  let count = 0;
  for (let from = 0; has(from, words.length); count++) {
    let low = from + 1;
    let high = words.length;
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      if (has(from, mid)) high = mid;
      else low = mid + 1;
    }
    from = low;
  }
  return count;
}

/** Rupees from integer paise: `₹4,250`, or `₹4,250.50` when there are paise. */
export function rupeesWord(paise: number): string {
  const rupees = Math.trunc(paise / 100);
  const rest = Math.abs(paise % 100);
  const grouped = rupees.toLocaleString('en-IN');
  return rest === 0 ? `₹${grouped}` : `₹${grouped}.${String(rest).padStart(2, '0')}`;
}

/** Date and time in IST in the person's language: "10 Dec, 4:30 pm". */
export function istWhen(locale: WhatsAppLocale, at: Date): string {
  return new Intl.DateTimeFormat(locale === 'hi' ? 'hi-IN' : 'en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  }).format(at);
}

/** The reply text for a result; `needs_view` names the reason. */
export function staffReply(
  locale: WhatsAppLocale,
  key: StaffWaReplyKey,
  vars: Vars & { reason?: StaffWaViewReason } = {},
): string {
  const replies = WORDS[locale].staffReplies;
  if (key === 'needs_view') {
    const why = replies.reason[vars.reason ?? 'other'];
    return fillWords(replies.needs_view, { reason: why });
  }
  const named = key === 'handled' && vars.name === '-' ? { ...vars, name: replies.someone } : vars;
  return fillWords(replies[key], named);
}
