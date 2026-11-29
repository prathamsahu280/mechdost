import { globalFlagSetting, globalIntSetting, type Tx } from '@mechdost/db/repo';
import type { GarageAiFeature } from '@mechdost/shared/garage-ai';
import type { SettingKey } from '@mechdost/shared/settings';
import { ApiError } from '../errors';
import { RateLimitUnavailable, type RateLimiter, type RateRule } from '../rate-limit/limiter';
import type { GarageAiTier } from './provider';

/**
 * Cost control for My Garage AI (docs/research/my-garage-ai-features.md sections 2 and 6). Every limit here fails
 * CLOSED: when the counter store cannot answer, the call is refused rather than spent. Money is in micro-paise
 * (1 paise = 1,000,000) so a token is a whole number: Haiku input is 900 per token, Sonnet 18,000.
 */
const MICRO = 1_000_000;
/** Price per token in micro-paise at INR 90 per USD (re-check at build time; decision 2026-11-29). */
export const PRICE_MICRO_PAISE = {
  fast: { input: 900, output: 4_500 }, // Haiku 5.5: $0.10 / $0.50 per MTok
  strong: { input: 18_000, output: 90_000 }, // Sonnet 5.5: $2 / $10 per MTok
} as const satisfies Record<GarageAiTier, { input: number; output: number }>;

/**
 * Tokens of one image after our own downscale to fit a 1,568 px box (`MODEL_IMAGE_EDGE`): width x height / 750, so the
 * worst case is the full square, 1,568 x 1,568 / 750 = 3,279 (a typical 4:3 photo is about 2,450, an A4 page about
 * 2,320). Raised from 2,000 on 2026-11-29: the old figure assumed the older 1.15-megapixel cap, which the newer models
 * no longer apply, and a photo was 1,600 px before the model saw it (research how-to 1.3 step 9).
 */
export const IMAGE_TOKENS_ESTIMATE = 3_300;
/** Longest side of any image sent to a model: the routes ask `processPhoto` for exactly this. */
export const MODEL_IMAGE_EDGE = 1_568;
const SYSTEM_TOKENS_ESTIMATE = 700;

/** Over-estimates on purpose: Devanagari and numbers cost about one token per two characters; output at its ceiling. */
export function estimateCostMicroPaise(input: {
  tier: GarageAiTier;
  chars: number;
  imageTokens?: number;
  maxOutputTokens: number;
}): number {
  const price = PRICE_MICRO_PAISE[input.tier];
  const inTokens = Math.ceil(input.chars / 2) + SYSTEM_TOKENS_ESTIMATE + (input.imageTokens ?? 0);
  return inTokens * price.input + input.maxOutputTokens * price.output;
}

/** The actual cost of a finished call, for the log (micro-paise). */
export function usageCostMicroPaise(tier: GarageAiTier, u: { inputTokens: number; outputTokens: number }) {
  const price = PRICE_MICRO_PAISE[tier];
  return u.inputTokens * price.input + u.outputTokens * price.output;
}

const DAY = 86_400;
export const GARAGE_AI_RULES = {
  /** Bursts per person (spec 18 style): applied by the route as middleware. */
  askBurst: { name: 'garage_ai_ask_min', limit: 3, windowSeconds: 60 },
  paperBurst: { name: 'garage_ai_paper_min', limit: 5, windowSeconds: 60 },
  summaryBurst: { name: 'garage_ai_summary_min', limit: 20, windowSeconds: 60 },
  quoteBurst: { name: 'garage_ai_quote_min', limit: 3, windowSeconds: 60 },
  photoBurst: { name: 'garage_ai_photo_min', limit: 5, windowSeconds: 60 },
  toolBurst: { name: 'garage_ai_tool_min', limit: 10, windowSeconds: 60 },
  voiceBurst: { name: 'garage_ai_voice_min', limit: 6, windowSeconds: 60 },
} as const satisfies Record<string, RateRule>;

const FEATURE_SWITCH = {
  paper_read: 'garage_ai.paper_read_enabled',
  summary: 'garage_ai.summary_enabled',
  ask: 'garage_ai.ask_enabled',
  quote_check: 'garage_ai.quote_check_enabled',
  upsell_guard: 'garage_ai.upsell_guard_enabled',
  message_draft: 'garage_ai.message_draft_enabled',
  photo_check: 'garage_ai.photo_check_enabled',
  voice_card: 'garage_ai.voice_card_enabled',
} as const satisfies Record<GarageAiFeature, SettingKey>;

const USER_DAY_SETTING = {
  paper_read: 'garage_ai.paper_reads_per_user_day',
  ask: 'garage_ai.asks_per_user_day',
  summary: 'garage_ai.summaries_per_user_day',
  quote_check: 'garage_ai.quote_checks_per_user_day',
  upsell_guard: 'garage_ai.upsell_checks_per_user_day',
  message_draft: 'garage_ai.message_drafts_per_user_day',
  photo_check: 'garage_ai.photo_checks_per_user_day',
  voice_card: 'garage_ai.voice_cards_per_user_day',
} as const satisfies Record<GarageAiFeature, SettingKey>;

export async function featureSwitchedOn(db: Tx, feature: GarageAiFeature): Promise<boolean> {
  return globalFlagSetting(db, FEATURE_SWITCH[feature]);
}

const unavailable = () => new ApiError(503, 'GARAGE_AI_UNAVAILABLE', 'AI help could not answer right now');

async function hit(limiter: RateLimiter, rule: RateRule, key: string, weight = 1) {
  try {
    return await limiter.hit({ ...rule, failClosed: true }, key, weight);
  } catch (err) {
    if (err instanceof RateLimitUnavailable) throw unavailable();
    throw err;
  }
}

/** IST calendar month of `now` as `YYYY-MM` (the monthly cap resets on the 1st, India time). */
export function istMonth(now: Date): string {
  return new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 7);
}

/** The per-person daily limit (asks, paper reads) and the site-wide daily number of model calls. */
export async function chargeDailyLimits(
  deps: { db: Tx; rateLimiter: RateLimiter },
  feature: GarageAiFeature,
  userId: string,
): Promise<void> {
  // The person's own limit first, so a refused person never spends the site's counter.
  const cap = await globalIntSetting(deps.db, USER_DAY_SETTING[feature]);
  const day = await hit(
    deps.rateLimiter,
    { name: `garage_ai_${feature}_day`, limit: cap, windowSeconds: DAY },
    userId,
  );
  if (cap === 0 || !day.allowed) {
    throw new ApiError(429, 'GARAGE_AI_DAILY_LIMIT', "You have used today's AI help");
  }
  const siteCap = await globalIntSetting(deps.db, 'garage_ai.daily_site_calls');
  const site = await hit(
    deps.rateLimiter,
    { name: 'garage_ai_site_day', limit: siteCap, windowSeconds: DAY },
    'site',
  );
  if (siteCap === 0 || !site.allowed) {
    throw new ApiError(429, 'GARAGE_AI_DAILY_LIMIT', 'AI help is resting for today');
  }
}

/**
 * A reservation against a monthly cap. `settle(actual)` reconciles it with what the call really cost (security
 * review 2026-11-29): the unused part is credited back, and a call that cost more than reserved is charged the
 * difference (it is already spent, so it never fails the answer; the next call sees the true total).
 */
export interface BudgetReservation {
  settle(actualMicroPaise: number): Promise<void>;
}

function reservation(limiter: RateLimiter, rule: RateRule, key: string, reserved: number): BudgetReservation {
  return {
    async settle(actual) {
      const spent = Math.max(0, Math.round(actual));
      try {
        if (spent < reserved) await limiter.credit?.(rule, key, reserved - spent);
        else if (spent > reserved) await limiter.hit({ ...rule, failClosed: false }, key, spent - reserved);
      } catch {
        // The reservation stands: a store hiccup must not fail an answer that was already paid for.
      }
    },
  };
}

/**
 * Reserve the estimated cost of one call against the vehicle's monthly cap before the model is called. Refused with
 * `GARAGE_AI_BUDGET_REACHED` once the cap is used up (the rest of My Garage keeps working).
 */
export async function reserveVehicleBudget(
  deps: { db: Tx; rateLimiter: RateLimiter; now?: () => Date },
  vehicleId: string,
  costMicroPaise: number,
): Promise<BudgetReservation> {
  const capPaise = await globalIntSetting(deps.db, 'garage_ai.vehicle_month_cap_paise');
  const month = istMonth((deps.now ?? (() => new Date()))());
  const rule: RateRule = {
    name: 'garage_ai_vehicle_month',
    limit: capPaise * MICRO,
    windowSeconds: 35 * DAY,
  };
  const result = await hit(deps.rateLimiter, rule, `${vehicleId}:${month}`, costMicroPaise);
  if (capPaise === 0 || !result.allowed) {
    throw new ApiError(429, 'GARAGE_AI_BUDGET_REACHED', 'AI help is resting for this vehicle this month');
  }
  return reservation(deps.rateLimiter, rule, `${vehicleId}:${month}`, costMicroPaise);
}

/**
 * Workshop features (message draft, upsell guard, photo check, voice card) are paid by the platform per workshop per
 * month, not per vehicle (research section 6): same fixed-window counter, keyed by workshop and IST month.
 */
export async function reserveWorkshopBudget(
  deps: { db: Tx; rateLimiter: RateLimiter; now?: () => Date },
  workshopId: string,
  costMicroPaise: number,
): Promise<BudgetReservation> {
  const capPaise = await globalIntSetting(deps.db, 'garage_ai.workshop_month_cap_paise');
  const month = istMonth((deps.now ?? (() => new Date()))());
  const rule: RateRule = {
    name: 'garage_ai_workshop_month',
    limit: capPaise * MICRO,
    windowSeconds: 35 * DAY,
  };
  const result = await hit(deps.rateLimiter, rule, `${workshopId}:${month}`, costMicroPaise);
  if (capPaise === 0 || !result.allowed) {
    throw new ApiError(429, 'GARAGE_AI_BUDGET_REACHED', 'AI help is resting for this workshop this month');
  }
  return reservation(deps.rateLimiter, rule, `${workshopId}:${month}`, costMicroPaise);
}
