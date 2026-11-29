import { z } from 'zod';

/**
 * My Garage AI (decision 2026-11-29; docs/research/my-garage-ai-features.md): the shapes the API answers with and the
 * website validates against. Every AI answer is a SUGGESTION or a cited summary: nothing here is saved by the API, and
 * every free-text field is plain text rendered in an "AI-written, check before you rely on it" container.
 */
export const GARAGE_AI_FEATURES = [
  'paper_read',
  'summary',
  'ask',
  'quote_check',
  'upsell_guard',
  'message_draft',
  'photo_check',
  'voice_card',
] as const;
export type GarageAiFeature = (typeof GARAGE_AI_FEATURES)[number];

export const GARAGE_AI_LOCALES = ['en', 'hi'] as const;
export const GarageAiLocale = z.enum(GARAGE_AI_LOCALES);
export type GarageAiLocaleCode = z.infer<typeof GarageAiLocale>;

/** The papers a photo can be read as; `unknown` is what the reader answers when it cannot tell. */
export const GARAGE_AI_PAPER_KINDS = [
  'insurance',
  'puc',
  'rc',
  'driving_licence',
  'road_tax',
  'fitness',
  'permit',
] as const;
export const GarageAiPaperKind = z.enum(GARAGE_AI_PAPER_KINDS);
export type GarageAiPaperKindCode = z.infer<typeof GarageAiPaperKind>;

export const GARAGE_AI_POLICY_TYPES = ['third_party', 'package', 'own_damage'] as const;
export const GARAGE_AI_FUELS = ['petrol', 'diesel', 'cng', 'electric', 'other'] as const;

/** What kinds of record the answers can cite. */
export const GARAGE_AI_RECORD_KINDS = ['paper', 'part_check', 'service', 'odometer'] as const;
export const GarageAiRecordKind = z.enum(GARAGE_AI_RECORD_KINDS);

/** A user's question about their vehicle. */
export const GARAGE_AI_QUESTION_MAX = 300;
export const GarageAiAskBody = z
  .object({
    question: z.string().trim().min(2).max(GARAGE_AI_QUESTION_MAX),
    locale: GarageAiLocale,
  })
  .strict();
export type GarageAiAskBodyDto = z.infer<typeof GarageAiAskBody>;

export const GarageAiSummaryQuery = z.object({ locale: GarageAiLocale.default('en') }).strict();

/** Fields below this confidence are shown empty and highlighted for the user to type (never auto-saved). */
export const GARAGE_AI_REVIEW_THRESHOLD = 0.8;

const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const Last4 = z
  .string()
  .regex(/^[A-Za-z0-9]{1,4}$/)
  .nullable();
const Confidence = z.number().min(0).max(1);

export const GARAGE_AI_PAPER_FIELDS = ['kind', 'validFrom', 'validUntil', 'issuer', 'numberLast4'] as const;
export type GarageAiPaperField = (typeof GARAGE_AI_PAPER_FIELDS)[number];

/** A suggestion read from one photo. Full numbers never appear: only the last four characters. */
export const GarageAiPaperSuggestion = z
  .object({
    aiGenerated: z.literal(true),
    kind: GarageAiPaperKind.nullable(),
    validFrom: IsoDate.nullable(),
    validUntil: IsoDate.nullable(),
    issuer: z.string().max(80).nullable(),
    numberLast4: Last4,
    facts: z
      .object({
        policyType: z.enum(GARAGE_AI_POLICY_TYPES).nullable(),
        fuel: z.enum(GARAGE_AI_FUELS).nullable(),
        registrationLast4: Last4,
      })
      .strict(),
    confidence: z
      .object({
        kind: Confidence,
        validFrom: Confidence,
        validUntil: Confidence,
        issuer: Confidence,
        numberLast4: Confidence,
      })
      .strict(),
    /** Fields the user must look at (low confidence or failed a check). Their values are returned as null. */
    needsReview: z.array(z.enum(GARAGE_AI_PAPER_FIELDS)),
    model: z.string(),
    retried: z.boolean(),
  })
  .strict();
export type GarageAiPaperSuggestionDto = z.infer<typeof GarageAiPaperSuggestion>;

/** A sentence of the summary with the records it comes from (tappable rows in the UI). */
export const GarageAiSentence = z
  .object({ text: z.string().min(1).max(280), recordIds: z.array(z.string()).min(1).max(8) })
  .strict();

export const GarageAiSummary = z
  .object({
    aiGenerated: z.literal(true),
    status: z.enum(['ok', 'no_records', 'not_grounded']),
    locale: GarageAiLocale,
    sentences: z.array(GarageAiSentence).max(8),
    cached: z.boolean(),
  })
  .strict();
export type GarageAiSummaryDto = z.infer<typeof GarageAiSummary>;

export const GARAGE_AI_ASK_STATUSES = ['answered', 'not_in_records', 'refused_diagnosis'] as const;
export const GarageAiAnswer = z
  .object({
    aiGenerated: z.literal(true),
    status: z.enum(GARAGE_AI_ASK_STATUSES),
    answer: z.string().min(1).max(600),
    citedRecordIds: z.array(z.string()).max(8),
    /** True when the answer suggests booking an inspection (diagnosis questions). */
    suggestInspection: z.boolean(),
  })
  .strict();
export type GarageAiAnswerDto = z.infer<typeof GarageAiAnswer>;
