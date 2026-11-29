import { z } from 'zod';
import { GarageAiLocale } from './garage-ai';

/**
 * My Garage AI, second batch (founder 2026-11-29): quote check, upsell guard, message draft, photo part check, voice
 * job card. Same contract as `garage-ai.ts`: every answer is a SUGGESTION, labelled `aiGenerated`, nothing is saved
 * except the append-only `estimated` photo signal, and every wording the person reads is a fixed locale string chosen
 * by a CODE here (the model reads and maps; it never writes the verdict, the accusation-free note or any number).
 */

/** Smallest number of comparable approved estimate lines before a price range is shown (founder: 10). */
export const QUOTE_MIN_SAMPLES = 10;
export const QUOTE_TEXT_MAX = 4000;
export const QUOTE_MAX_LINES = 20;

export const QUOTE_VERDICTS = ['within', 'above', 'below', 'not_enough_data', 'no_price'] as const;
export type QuoteVerdict = (typeof QUOTE_VERDICTS)[number];

export const UPSELL_REASONS = ['recently_done', 'checked_good', 'not_due_yet'] as const;
export type UpsellReason = (typeof UPSELL_REASONS)[number];

/** One note about one quoted line, always with the record it comes from. Numbers are facts from the records. */
export const GarageAiUpsellNote = z
  .object({
    reason: z.enum(UPSELL_REASONS),
    partCode: z.string(),
    /** The record cited (a service entry, a part check or the odometer). */
    recordId: z.string(),
    params: z
      .object({
        kmAgo: z.number().int().nullable(),
        daysAgo: z.number().int().nullable(),
        lifeLeftPct: z.number().int().nullable(),
        kmLeft: z.number().int().nullable(),
      })
      .strict(),
  })
  .strict();
export type GarageAiUpsellNoteDto = z.infer<typeof GarageAiUpsellNote>;

export const GarageAiQuoteLine = z
  .object({
    description: z.string().max(80),
    qty: z.number().int().min(1).max(99),
    /** Price of one unit in paise as written on the quote; null when the quote shows none. */
    unitPaise: z.number().int().min(0).nullable(),
    serviceKey: z.string().nullable(),
    verdict: z.enum(QUOTE_VERDICTS),
    /** Typical range in Raipur (paise) and how many approved jobs it comes from; null unless enough data. */
    typical: z
      .object({
        lowPaise: z.number().int(),
        medianPaise: z.number().int(),
        highPaise: z.number().int(),
        sample: z.number().int(),
      })
      .strict()
      .nullable(),
    upsell: z.array(GarageAiUpsellNote).max(4),
  })
  .strict();
export type GarageAiQuoteLineDto = z.infer<typeof GarageAiQuoteLine>;

export const GarageAiQuoteCheck = z
  .object({
    aiGenerated: z.literal(true),
    status: z.enum(['ok', 'no_lines']),
    lines: z.array(GarageAiQuoteLine).max(QUOTE_MAX_LINES),
    model: z.string(),
  })
  .strict();
export type GarageAiQuoteCheckDto = z.infer<typeof GarageAiQuoteCheck>;

export const GarageAiQuoteTextBody = z
  .object({ text: z.string().trim().min(3).max(QUOTE_TEXT_MAX), locale: GarageAiLocale })
  .strict();

// ── Upsell guard (workshop side reads the open estimate of the job) ─────────────────────────────────────────────
export const GarageAiUpsellResult = z
  .object({
    aiGenerated: z.literal(true),
    status: z.enum(['ok', 'no_lines', 'no_vehicle']),
    lines: z.array(GarageAiQuoteLine.pick({ description: true, upsell: true })).max(QUOTE_MAX_LINES),
  })
  .strict();
export type GarageAiUpsellResultDto = z.infer<typeof GarageAiUpsellResult>;
export const GarageAiLocaleBody = z.object({ locale: GarageAiLocale }).strict();

// ── Message draft ───────────────────────────────────────────────────────────────────────────────────────────────
export const MESSAGE_CHANNELS = ['whatsapp', 'sms', 'email'] as const;
export const MESSAGE_LANGUAGES = ['en', 'hi', 'hinglish'] as const;
export const GarageAiMessageBody = z
  .object({
    channel: z.enum(MESSAGE_CHANNELS),
    language: z.enum(MESSAGE_LANGUAGES),
    locale: GarageAiLocale,
  })
  .strict();
export const GarageAiMessageDraft = z
  .object({
    aiGenerated: z.literal(true),
    status: z.enum(['drafted', 'nothing_due']),
    channel: z.enum(MESSAGE_CHANNELS),
    language: z.enum(MESSAGE_LANGUAGES),
    /** Whole message; names, vehicle and due work were filled by code. Empty when nothing is due. */
    text: z.string().max(1200),
    /** `true` when the model reworded the fixed template; `false` = the plain template (also the safe fallback). */
    reworded: z.boolean(),
    dueParts: z.array(z.string()).max(8),
  })
  .strict();
export type GarageAiMessageDraftDto = z.infer<typeof GarageAiMessageDraft>;

// ── Photo part check ────────────────────────────────────────────────────────────────────────────────────────────
export const PHOTO_FAMILIES = ['tyre', 'brake', 'battery_terminal'] as const;
export const PHOTO_VERDICTS = ['looks_worn', 'looks_fine', 'cannot_tell'] as const;
export const PHOTO_OBSERVATIONS = [
  'tread_looks_low',
  'sidewall_crack_visible',
  'uneven_wear_visible',
  'pad_looks_thin',
  'disc_scoring_visible',
  'corrosion_visible',
  'leak_or_residue_visible',
  'photo_unclear',
  'wrong_part_in_photo',
] as const;
export const GarageAiPhotoCheck = z
  .object({
    aiGenerated: z.literal(true),
    family: z.enum(PHOTO_FAMILIES),
    verdict: z.enum(PHOTO_VERDICTS),
    observations: z.array(z.enum(PHOTO_OBSERVATIONS)).max(4),
    /** Always true: an estimate from a photo, never a measurement, and it never changes a part's status. */
    estimated: z.literal(true),
    /** Id of the stored estimated signal; null when the vehicle is not a saved one. */
    signalId: z.string().nullable(),
    model: z.string(),
  })
  .strict();
export type GarageAiPhotoCheckDto = z.infer<typeof GarageAiPhotoCheck>;

// ── Voice job card ──────────────────────────────────────────────────────────────────────────────────────────────
export const VOICE_ACTIONS = ['replace', 'repair', 'inspect', 'service', 'clean', 'adjust', 'other'] as const;
/** Sarvam's REST call is built for clips under 30 s (longer needs its Batch API: queued as a later step). */
export const VOICE_MAX_SECONDS = 30;
/** 30 s at the 8 KB/s ceiling, plus container overhead. */
export const VOICE_MAX_BYTES = 256 * 1024;
/** The bitrate the recorder asks for (mono Opus or AAC); the server bound is twice this. */
export const VOICE_RECORDER_BITS_PER_SECOND = 32_000;
export const GarageAiVoiceLine = z
  .object({
    /** Garage catalogue code when the spoken item matches one; else null (the mechanic fixes it). */
    partCode: z.string().nullable(),
    action: z.enum(VOICE_ACTIONS),
    qty: z.number().int().min(1).max(99),
    /** What was said about the item, plain text, long numbers masked. */
    text: z.string().max(80),
  })
  .strict();
export const GarageAiVoiceCard = z
  .object({
    aiGenerated: z.literal(true),
    status: z.enum(['ok', 'nothing_heard']),
    lines: z.array(GarageAiVoiceLine).max(20),
    /** What the speech engine heard (the mechanic checks it against the lines). Never stored. */
    transcript: z.string().max(2000),
    provider: z.string(),
  })
  .strict();
export type GarageAiVoiceCardDto = z.infer<typeof GarageAiVoiceCard>;
