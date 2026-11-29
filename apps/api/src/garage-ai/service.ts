import { recordServerEvent, type Tx } from '@mechdost/db/repo';
import type { ServerEventProps } from '@mechdost/shared/analytics';
import type {
  GarageAiAnswerDto,
  GarageAiFeature,
  GarageAiLocaleCode,
  GarageAiPaperSuggestionDto,
  GarageAiSummaryDto,
} from '@mechdost/shared/garage-ai';
import { istDateString } from '@mechdost/shared/time';
import { ApiError } from '../errors';
import { log } from '../logger';
import type { RateLimiter } from '../rate-limit/limiter';
import { TtlCache } from '../ttl-cache';
import { fixedAnswer, groundAnswer, groundingSet, groundSummary, recordsHash } from './grounding';
import {
  chargeDailyLimits,
  estimateCostMicroPaise,
  featureSwitchedOn,
  IMAGE_TOKENS_ESTIMATE,
  reserveVehicleBudget,
  usageCostMicroPaise,
} from './limits';
import { interpretPaperRead, type PaperInterpretation } from './paper';
import {
  GARAGE_AI_MAX_TOKENS,
  GarageAiProviderError,
  type AiResult,
  type AiUsage,
  type GarageAiProvider,
  type GarageAiTier,
} from './provider';
import type { GarageRecords, GarageVehicleFacts } from './records';

type SummaryBody = Omit<GarageAiSummaryDto, 'cached'>;

export interface GarageAiDeps {
  db: Tx;
  rateLimiter: RateLimiter;
  provider: GarageAiProvider;
  records: GarageRecords;
  /** Summaries by (vehicle, records hash, locale); per instance, an accelerator only. */
  summaryCache: TtlCache<SummaryBody>;
  /** `not_grounded` results, kept only briefly so a repeat does not call the model again. */
  ungroundedCache: TtlCache<SummaryBody>;
  now?: () => Date;
}

export const newSummaryCache = () => new TtlCache<SummaryBody>(6 * 3_600_000, 2_000);
export const newUngroundedCache = () => new TtlCache<SummaryBody>(5 * 60_000, 2_000);

const nowOf = (deps: GarageAiDeps) => (deps.now ?? (() => new Date()))();
const NO_USAGE: AiUsage = { inputTokens: 0, outputTokens: 0 };

/**
 * Who may use a feature on a vehicle: the admin's switch for the feature is on, the vehicle is the caller's (anything
 * else is 404, never a hint that it exists) and, when the consent exists, the person has given it. Nothing is sent to
 * a model before this passes.
 */
export async function garageAiAccess(
  deps: GarageAiDeps,
  feature: GarageAiFeature,
  userId: string,
  vehicleId: string,
): Promise<GarageVehicleFacts> {
  if (!(await featureSwitchedOn(deps.db, feature))) {
    throw new ApiError(503, 'GARAGE_AI_FEATURE_OFF', 'This AI feature is switched off');
  }
  const vehicle = await deps.records.vehicleFor(userId, vehicleId);
  if (!vehicle) throw new ApiError(404, 'NOT_FOUND', 'Not found');
  if (deps.records.hasAiConsent && !(await deps.records.hasAiConsent(userId))) {
    throw new ApiError(403, 'GARAGE_AI_CONSENT_REQUIRED', 'Turn on AI help for your vehicle records first');
  }
  return vehicle;
}

/** Log one finished call (feature, model, tokens, time: never text, images or numbers). */
function logCall(feature: GarageAiFeature, tier: GarageAiTier, model: string, usage: AiUsage, ms: number) {
  log('info', 'garage_ai_call', {
    feature,
    model,
    inputTokens: usage.inputTokens,
    outputTokens: usage.outputTokens,
    costMicroPaise: usageCostMicroPaise(tier, usage),
    ms,
  });
}

/** First-party event (spec 12): ids, codes, token counts and milliseconds. A failed write never fails the answer. */
async function track<E extends 'garage_ai_paper_read' | 'garage_ai_summary_viewed' | 'garage_ai_asked'>(
  deps: GarageAiDeps,
  userId: string,
  event: E,
  props: ServerEventProps[E],
): Promise<void> {
  try {
    await recordServerEvent(deps.db, event, { userId, props });
  } catch {
    log('warn', 'garage_ai_event_failed', { event });
  }
}

async function callProvider<T>(
  deps: GarageAiDeps,
  feature: GarageAiFeature,
  tier: GarageAiTier,
  run: () => Promise<AiResult<T>>,
): Promise<AiResult<T> & { ms: number }> {
  const started = performance.now();
  try {
    const result = await run();
    const ms = Math.round(performance.now() - started);
    logCall(feature, tier, result.model, result.usage, ms);
    return { ...result, ms };
  } catch (err) {
    if (err instanceof GarageAiProviderError) {
      log('warn', 'garage_ai_provider_failed', {
        feature,
        reason: err.reason,
        upstreamStatus: err.upstreamStatus,
        ms: Math.round(performance.now() - started),
      });
      throw new ApiError(502, 'GARAGE_AI_UNAVAILABLE', 'AI help could not answer right now');
    }
    throw err;
  }
}

/** Better = no rejection, and fewer fields for the user to check. */
function better(first: PaperInterpretation, retry: PaperInterpretation): PaperInterpretation {
  if (retry.outcome === 'aadhaar_rejected') return retry;
  if (retry.outcome === 'unreadable' || first.outcome === 'unreadable') return first;
  if (first.outcome === 'aadhaar_rejected') return first;
  return retry.suggestion.needsReview.length <= first.suggestion.needsReview.length ? retry : first;
}

/**
 * Feature 1: read one paper photo into a SUGGESTION (nothing is saved here and the photo is not kept: the caller
 * passes the already re-encoded image and it is dropped when this returns). A Sonnet retry happens once, only when a
 * field the reminder needs came back unsure and the vehicle's budget still allows it.
 */
export async function readPaper(
  deps: GarageAiDeps,
  input: { userId: string; vehicle: GarageVehicleFacts; image: Buffer },
): Promise<GarageAiPaperSuggestionDto> {
  const { userId, vehicle, image } = input;
  await chargeDailyLimits(deps, 'paper_read', userId);
  const cost = (tier: GarageAiTier) =>
    estimateCostMicroPaise({
      tier,
      chars: 0,
      imageTokens: IMAGE_TOKENS_ESTIMATE,
      maxOutputTokens: GARAGE_AI_MAX_TOKENS.paper_read,
    });
  await reserveVehicleBudget(deps, vehicle.id, cost('fast'));

  let usage: AiUsage = NO_USAGE;
  let ms = 0;
  let model = deps.provider.modelFor('fast');
  const track_ = (
    outcome: ServerEventProps['garage_ai_paper_read']['outcome'],
    kind: string | null,
    retried: boolean,
  ) =>
    track(deps, userId, 'garage_ai_paper_read', {
      vehicleId: vehicle.id,
      outcome,
      kind,
      model,
      retried,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      ms,
    });

  let result: PaperInterpretation;
  let retried = false;
  try {
    const first = await callProvider(deps, 'paper_read', 'fast', () =>
      deps.provider.readPaper({ image, tier: 'fast' }),
    );
    usage = first.usage;
    ms = first.ms;
    model = first.model;
    result = interpretPaperRead(first.data, nowOf(deps));

    if ((result.outcome === 'read' || result.outcome === 'needs_review') && result.retryWorthwhile) {
      let allowed = true;
      try {
        await reserveVehicleBudget(deps, vehicle.id, cost('strong'));
      } catch (err) {
        if (!(err instanceof ApiError)) throw err;
        allowed = false; // no budget for a retry: keep the first reading
      }
      if (allowed) {
        try {
          const second = await callProvider(deps, 'paper_read', 'strong', () =>
            deps.provider.readPaper({ image, tier: 'strong' }),
          );
          usage = {
            inputTokens: usage.inputTokens + second.usage.inputTokens,
            outputTokens: usage.outputTokens + second.usage.outputTokens,
          };
          ms += second.ms;
          const retryResult = interpretPaperRead(second.data, nowOf(deps));
          const chosen = better(result, retryResult);
          if (chosen === retryResult) model = second.model;
          retried = true;
          result = chosen;
        } catch (err) {
          if (!(err instanceof ApiError)) throw err; // the stronger model failed: the first reading stands
        }
      }
    }
  } catch (err) {
    await track_('failed', null, retried);
    throw err;
  }

  if (result.outcome === 'aadhaar_rejected') {
    await track_('aadhaar_rejected', null, retried);
    throw new ApiError(422, 'PAPER_AADHAAR', 'This photo shows an Aadhaar number; retake it without it');
  }
  if (result.outcome === 'unreadable') {
    await track_('unreadable', null, retried);
    throw new ApiError(422, 'PAPER_UNREADABLE', 'The photo could not be read; retake it');
  }
  await track_(result.outcome, result.suggestion.kind, retried);
  return { ...result.suggestion, model, retried };
}

/** Feature 2: a short plain summary; every sentence carries record ids; the server drops sentences without one. */
export async function summariseVehicle(
  deps: GarageAiDeps,
  input: { userId: string; vehicle: GarageVehicleFacts; locale: GarageAiLocaleCode },
): Promise<GarageAiSummaryDto> {
  const { userId, vehicle, locale } = input;
  const records = await deps.records.recordsFor(userId, vehicle.id);
  const event = (body: SummaryBody, cached: boolean, usage: AiUsage, ms: number) =>
    track(deps, userId, 'garage_ai_summary_viewed', {
      vehicleId: vehicle.id,
      locale,
      status: body.status,
      cached,
      sentences: body.sentences.length,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      ms,
    });
  if (records.length === 0) {
    const body: SummaryBody = { aiGenerated: true, status: 'no_records', locale, sentences: [] };
    await event(body, false, NO_USAGE, 0);
    return { ...body, cached: false };
  }
  const key = `${vehicle.id}:${recordsHash(records)}:${locale}`;
  const hit = deps.summaryCache.get(key) ?? deps.ungroundedCache.get(key);
  if (hit) {
    await event(hit, true, NO_USAGE, 0);
    return { ...hit, cached: true };
  }

  const set = groundingSet(records);
  await chargeDailyLimits(deps, 'summary', userId);
  await reserveVehicleBudget(
    deps,
    vehicle.id,
    estimateCostMicroPaise({
      tier: 'fast',
      chars: set.prompt.reduce((n, r) => n + r.text.length + 24, 0),
      maxOutputTokens: GARAGE_AI_MAX_TOKENS.summary,
    }),
  );
  const out = await callProvider(deps, 'summary', 'fast', () =>
    deps.provider.summarise({ vehicle, records: set.prompt, locale }),
  );
  const body = groundSummary(out.data, set, locale);
  (body.status === 'ok' ? deps.summaryCache : deps.ungroundedCache).set(key, body);
  await event(body, false, out.usage, out.ms);
  return { ...body, cached: false };
}

/**
 * Feature 3: a grounded answer, from the vehicle's records only. No valid citation, or "not answerable", gives the
 * fixed "I can't find that in your records" answer; a diagnosis question gets the fixed inspection suggestion.
 */
export async function askAboutVehicle(
  deps: GarageAiDeps,
  input: { userId: string; vehicle: GarageVehicleFacts; question: string; locale: GarageAiLocaleCode },
): Promise<GarageAiAnswerDto> {
  const { userId, vehicle, question, locale } = input;
  const records = await deps.records.recordsFor(userId, vehicle.id);
  const event = (answer: GarageAiAnswerDto, usage: AiUsage, ms: number) =>
    track(deps, userId, 'garage_ai_asked', {
      vehicleId: vehicle.id,
      locale,
      status: answer.status,
      cited: answer.citedRecordIds.length,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      ms,
    });
  if (records.length === 0) {
    const answer = fixedAnswer.notInRecords(locale);
    await event(answer, NO_USAGE, 0);
    return answer;
  }
  const set = groundingSet(records);
  await chargeDailyLimits(deps, 'ask', userId);
  await reserveVehicleBudget(
    deps,
    vehicle.id,
    estimateCostMicroPaise({
      tier: 'fast',
      chars: set.prompt.reduce((n, r) => n + r.text.length + 24, 0) + question.length,
      maxOutputTokens: GARAGE_AI_MAX_TOKENS.ask,
    }),
  );
  const out = await callProvider(deps, 'ask', 'fast', () =>
    deps.provider.answer({ vehicle, records: set.prompt, question, locale }),
  );
  const answer = groundAnswer(out.data, set, locale, istDateString(nowOf(deps)));
  await event(answer, out.usage, out.ms);
  return answer;
}
