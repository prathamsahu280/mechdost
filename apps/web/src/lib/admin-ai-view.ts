import {
  FAQ_LIMITS,
  FaqEntryInput,
  REPLY_STYLES,
  type AdminFaqDto,
  type AdminSuggestionDto,
  type FaqTopic,
  type ReplyStyle,
} from '@mechdost/shared/assistant';
import { MICRO_PER_PAISE, type AiFeature } from '@mechdost/shared/ai-usage';
import { formatINR } from '@mechdost/shared/money';

/**
 * Pure helpers of Admin → AI usage & cost and Admin → Chatbot (founder 2026-12-01): money and number display, the
 * share of free answers, and the conversion between the answer editor's text boxes and the API's `FaqEntryInput`.
 * No React here so a unit test covers them.
 */

/** ₹ with two decimals (the costs are tiny), from integer paise. */
export const formatCost = (paise: number): string => formatINR(paise);

/** Micro-paise (1 paise = 1,000,000) as ₹ with four decimals, in integers only (no float money). */
export function formatMicroPaise(micro: number): string {
  const unit = (100 * MICRO_PER_PAISE) / 10_000; // micro-paise per 1/10,000 of a rupee
  const tenThousandths = Math.round(Math.max(0, micro) / unit);
  const rupees = Math.floor(tenThousandths / 10_000);
  const frac = String(tenThousandths % 10_000).padStart(4, '0');
  return `₹${new Intl.NumberFormat('en-IN').format(rupees)}.${frac}`;
}

export const formatCount = (n: number, locale: string): string =>
  new Intl.NumberFormat(locale === 'hi' ? 'hi-IN' : 'en-IN').format(n);

/** Share of answers that cost nothing (FAQ matches) among all answers, whole percent; null when there are none. */
export function freeSharePercent(freeAnswers: number, aiAnswers: number): number | null {
  const total = freeAnswers + aiAnswers;
  return total <= 0 ? null : Math.round((freeAnswers * 100) / total);
}

export const AI_PERIODS = ['today', 'week', 'month'] as const;
export type AiPeriod = (typeof AI_PERIODS)[number];

/** Every feature of the view with a row, stable order, even those with no calls in the period. */
export function featureRows<T extends { feature: AiFeature }>(
  features: readonly AiFeature[],
  rows: readonly T[],
): { feature: AiFeature; row: T | null }[] {
  return features.map((feature) => ({ feature, row: rows.find((r) => r.feature === feature) ?? null }));
}

// ── Answer editor ──────────────────────────────────────────────────────────────────────────────────────────────

export type PerStyle = Record<ReplyStyle, string>;

export interface EditorState {
  topic: FaqTopic;
  /** One phrasing per line. */
  phrasings: PerStyle;
  answer: PerStyle;
  /** Empty = no link. */
  linkHref: string;
  linkLabel: PerStyle;
  active: boolean;
}

const blank = (): PerStyle => ({ en: '', hi: '', hinglish: '' });

export const emptyEditor = (): EditorState => ({
  topic: 'general',
  phrasings: blank(),
  answer: blank(),
  linkHref: '',
  linkLabel: blank(),
  active: true,
});

/** One phrasing per line: trimmed, blank lines dropped, duplicates (ignoring case) kept once. */
export function parseLines(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of text.split(/\r?\n/u)) {
    const line = raw.trim();
    const key = line.toLowerCase();
    if (line === '' || seen.has(key)) continue;
    seen.add(key);
    out.push(line);
  }
  return out;
}

const joinLines = (lines: readonly string[]): string => lines.join('\n');

export function editorFromFaq(f: AdminFaqDto): EditorState {
  return {
    topic: f.topic,
    phrasings: {
      en: joinLines(f.phrasings.en),
      hi: joinLines(f.phrasings.hi),
      hinglish: joinLines(f.phrasings.hinglish),
    },
    answer: { ...f.answer },
    linkHref: f.link?.href ?? '',
    linkLabel: f.link ? { ...f.link.label } : blank(),
    active: f.active,
  };
}

/** A suggestion prefilled for approval: the canonical question and the variants become the phrasings. */
export function editorFromSuggestion(s: AdminSuggestionDto): EditorState {
  const en = [...s.variants.en];
  // The canonical question is in whatever language people used; put it with the variants it shares a style with.
  if (!Object.values(s.variants).some((v) => v.includes(s.canonicalQuestion)))
    en.unshift(s.canonicalQuestion);
  return {
    topic: 'general',
    phrasings: { en: joinLines(en), hi: joinLines(s.variants.hi), hinglish: joinLines(s.variants.hinglish) },
    answer: { ...s.answer },
    linkHref: '',
    linkLabel: blank(),
    active: true,
  };
}

/** A note is one fact for the model; it has no phrasings and no link. */
export function editorFromNote(f: AdminFaqDto | null): EditorState {
  const fact = f?.answer.en ?? '';
  return { ...emptyEditor(), answer: { en: fact, hi: fact, hinglish: '' }, active: f?.active ?? true };
}

export function entryFromFaq(
  f: AdminFaqDto,
  patch: Partial<Pick<FaqEntryInput, 'active'>> = {},
): FaqEntryInput {
  return {
    topic: f.topic,
    phrasings: f.phrasings,
    answer: f.answer,
    link: f.link,
    active: f.active,
    ...patch,
  };
}

export type EditorResult =
  | { ok: true; entry: FaqEntryInput }
  /** `field` is the dotted path of the first problem (`phrasings.en`, `answer.hi`, `link.href` …), `code` a short reason. */
  | { ok: false; field: string; code: 'missing' | 'too_long' | 'bad_link' | 'invalid' };

/** Check the editor against the shared schema (the API checks the same one) and build the request body. */
export function editorToEntry(s: EditorState): EditorResult {
  const href = s.linkHref.trim();
  const candidate = {
    topic: s.topic,
    phrasings: {
      en: parseLines(s.phrasings.en),
      hi: parseLines(s.phrasings.hi),
      hinglish: parseLines(s.phrasings.hinglish),
    },
    answer: { en: s.answer.en.trim(), hi: s.answer.hi.trim(), hinglish: s.answer.hinglish.trim() },
    link:
      href === ''
        ? null
        : {
            href,
            label: {
              en: s.linkLabel.en.trim(),
              hi: s.linkLabel.hi.trim(),
              hinglish: s.linkLabel.hinglish.trim(),
            },
          },
    active: s.active,
  };
  const r = FaqEntryInput.safeParse(candidate);
  if (r.success) return { ok: true, entry: r.data };
  const issue = r.error.issues[0];
  const field = (issue?.path ?? []).map(String).join('.');
  const code: Extract<EditorResult, { ok: false }>['code'] = field.startsWith('link.href')
    ? 'bad_link'
    : issue?.code === 'too_big'
      ? 'too_long'
      : issue?.code === 'too_small'
        ? 'missing'
        : 'invalid';
  return { ok: false, field, code };
}

/** Editor check for a note: one fact (English), copied to Hindi so the shared schema holds. */
export function noteToEntry(fact: string, active: boolean): EditorResult {
  const text = fact.trim();
  return editorToEntry({ ...emptyEditor(), answer: { en: text, hi: text, hinglish: '' }, active });
}

export const EDITOR_LIMITS = FAQ_LIMITS;
export { REPLY_STYLES };

/** First phrasing to show for a row, in the page language first. */
export function firstPhrasing(f: Pick<AdminFaqDto, 'phrasings'>, locale: string): string {
  const order: ReplyStyle[] = locale === 'hi' ? ['hi', 'hinglish', 'en'] : ['en', 'hinglish', 'hi'];
  for (const k of order) {
    const p = f.phrasings[k][0];
    if (p) return p;
  }
  return '';
}

/** Search over phrasings, answers and the topic code; case-insensitive. */
export function faqMatchesSearch(f: AdminFaqDto, q: string): boolean {
  const needle = q.trim().toLowerCase();
  if (needle === '') return true;
  const hay = [
    ...f.phrasings.en,
    ...f.phrasings.hi,
    ...f.phrasings.hinglish,
    f.answer.en,
    f.answer.hi,
    f.answer.hinglish,
  ];
  return hay.some((h) => h.toLowerCase().includes(needle));
}
