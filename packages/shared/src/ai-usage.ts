/**
 * AI usage and cost (founder 2026-12-01: "I need the admin to be able to see daily, weekly and monthly ai cost").
 * Every model call in the product writes one append-only `ai_usage_events` row through one recorder; this file holds
 * the feature codes, the price table and the admin view DTO. Money is in micro-paise (1 paise = 1,000,000) so a token
 * costs a whole number; the view rounds to paise.
 */
import { z } from 'zod';

export const AI_FEATURES = [
  'assistant',
  'assistant_learning',
  'assistant_photo',
  'ustaad_correction',
  'garage_ai',
  'garage_ai_tools',
] as const;
export type AiFeature = (typeof AI_FEATURES)[number];

/** INR per USD used for every estimate (decision 2026-11-29; re-check when prices move). */
export const INR_PER_USD = 90;

interface Price {
  /** Micro-paise per token. */
  input: number;
  output: number;
  cacheWrite: number;
  cacheRead: number;
}

/** USD per million tokens → micro-paise per token: $1/MTok = ₹90/MTok = 9,000 paise/MTok = 9,000 micro-paise/token. */
const usd = (input: number, output: number, cacheRead: number): Price => {
  const m = INR_PER_USD * 100;
  return { input: input * m, output: output * m, cacheWrite: input * 1.25 * m, cacheRead: cacheRead * m };
};

/**
 * Anthropic first-party prices (claude-api skill, cached 2026-11-03; prompts up to 100K tokens): cache writes are the
 * 5-minute TTL (1.25x input). Unknown models are priced as the most expensive listed one, never as free.
 */
export const AI_PRICES: Readonly<Record<string, Price>> = {
  'claude-haiku-5-5': usd(0.1, 0.5, 0.01),
  'claude-sonnet-5-5': usd(2, 10, 0.1),
  'claude-opus-5-5': usd(4, 20, 0.2),
};
const FALLBACK_PRICE: Price = usd(4, 20, 0.4);

export function priceOf(model: string): Price {
  return AI_PRICES[model] ?? FALLBACK_PRICE;
}

export interface AiTokens {
  /** Uncached input tokens. */
  inputTokens: number;
  cacheWriteTokens: number;
  cacheReadTokens: number;
  outputTokens: number;
}

export function aiCostMicroPaise(model: string, t: AiTokens): number {
  const p = priceOf(model);
  return Math.round(
    t.inputTokens * p.input +
      t.cacheWriteTokens * p.cacheWrite +
      t.cacheReadTokens * p.cacheRead +
      t.outputTokens * p.output,
  );
}

/** Read the four token counts from an Anthropic `usage` object (SDK or raw JSON). */
export function tokensFromAnthropicUsage(u: {
  input_tokens?: number | null;
  output_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
}): AiTokens {
  const n = (v: number | null | undefined) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
  return {
    inputTokens: n(u.input_tokens),
    cacheWriteTokens: n(u.cache_creation_input_tokens),
    cacheReadTokens: n(u.cache_read_input_tokens),
    outputTokens: n(u.output_tokens),
  };
}

export const MICRO_PER_PAISE = 1_000_000;

const Totals = z.object({
  calls: z.number().int(),
  inputTokens: z.number().int(),
  cacheWriteTokens: z.number().int(),
  cacheReadTokens: z.number().int(),
  outputTokens: z.number().int(),
  costPaise: z.number().int(),
});
export type AiUsageTotals = z.infer<typeof Totals>;

const Period = z.object({
  /** IST start of the period (YYYY-MM-DD). */
  from: z.string(),
  total: Totals,
  byFeature: z.array(Totals.extend({ feature: z.enum(AI_FEATURES) })),
});

export const AiUsageView = z.object({
  today: Period,
  week: Period,
  month: Period,
  /** The last 31 IST days, oldest first, with zero days filled in. */
  daily: z.array(z.object({ day: z.string(), costPaise: z.number().int(), calls: z.number().int() })),
  /** The assistant's caps, shown beside the cost (edited in Settings). */
  caps: z.object({
    assistantDailyCostCapPaise: z.number().int(),
    assistantDailyMessages: z.number().int(),
  }),
  inrPerUsd: z.number(),
});
export type AiUsageView = z.infer<typeof AiUsageView>;
