import Anthropic from '@anthropic-ai/sdk';
import type { AiFeature } from '@mechdost/shared/ai-usage';
import { sendToAnthropic } from '../ai-usage/anthropic-send';
import type { AiMeter } from '../ai-usage/meter';
import { z } from 'zod';
import { GARAGE_AI_FUELS, GARAGE_AI_PAPER_KINDS, GARAGE_AI_POLICY_TYPES } from '@mechdost/shared/garage-ai';
import {
  ANSWER_SYSTEM,
  PAPER_SYSTEM,
  SUMMARY_SYSTEM,
  answerMessage,
  summaryMessage,
  type PromptRecord,
  type PromptVehicle,
} from './prompts';

/**
 * The model seam for My Garage AI (decision 2026-11-29). The service only sees this interface, so tests use a fake and
 * no test ever calls the real API. Replies are validated with Zod before they leave this file; anything else (refusal,
 * cut-off, bad JSON, non-200) is a `GarageAiProviderError` and the route answers 502.
 */
export type GarageAiTier = 'fast' | 'strong';

export interface AiUsage {
  inputTokens: number;
  outputTokens: number;
}
export interface AiResult<T> {
  data: T;
  usage: AiUsage;
  model: string;
}

/**
 * Whether a failed call may have been billed (security review 2026-11-29): `none` = refused before any work (429, a
 * 4xx, a connection that never opened), `usage` = the provider answered and reported what it used, `unknown` = it may
 * have run (a 5xx, a timeout, a connection lost after sending or while the reply was read): the reservation is then
 * KEPT in full, never refunded.
 */
export type FailureBilling = 'none' | 'usage' | 'unknown';

export class GarageAiProviderError extends Error {
  constructor(
    readonly reason: 'provider_error' | 'rate_limited' | 'refused' | 'truncated' | 'bad_reply' | 'too_large',
    readonly upstreamStatus?: number,
    readonly billing: FailureBilling = 'unknown',
    readonly usage?: AiUsage,
  ) {
    super(reason);
    this.name = 'GarageAiProviderError';
  }
}

const Confidence = z.number();
/** What the paper reader returns. Constraints (ranges, formats) are checked in code, not in the schema. */
export const RawPaperRead = z
  .object({
    kind: z.enum([...GARAGE_AI_PAPER_KINDS, 'unknown']),
    legible: z.boolean(),
    contains_aadhaar: z.boolean(),
    valid_from: z.string().nullable(),
    valid_until: z.string().nullable(),
    issuer: z.string().nullable(),
    number: z.string().nullable(),
    registration: z.string().nullable(),
    policy_type: z.enum(GARAGE_AI_POLICY_TYPES).nullable(),
    fuel: z.enum(GARAGE_AI_FUELS).nullable(),
    confidence: z
      .object({
        kind: Confidence,
        valid_from: Confidence,
        valid_until: Confidence,
        issuer: Confidence,
        number: Confidence,
      })
      .strict(),
  })
  .strict();
export type RawPaperReadDto = z.infer<typeof RawPaperRead>;

export const RawSummary = z
  .object({ sentences: z.array(z.object({ text: z.string(), record_ids: z.array(z.string()) }).strict()) })
  .strict();
export type RawSummaryDto = z.infer<typeof RawSummary>;

export const RawAnswer = z
  .object({
    answerable: z.boolean(),
    refusal: z.enum(['none', 'diagnosis', 'other']),
    answer: z.string(),
    /** Each record the answer rests on, with a quote copied word for word from it (checked in code). */
    citations: z.array(z.object({ record_id: z.string(), quote: z.string() }).strict()),
  })
  .strict();
export type RawAnswerDto = z.infer<typeof RawAnswer>;

export interface GarageAiProvider {
  /** The model id behind a tier (logged, returned to the user as "read by"). */
  modelFor(tier: GarageAiTier): string;
  readPaper(input: { image: Buffer; tier: GarageAiTier }): Promise<AiResult<RawPaperReadDto>>;
  summarise(input: {
    vehicle: PromptVehicle;
    records: PromptRecord[];
    locale: 'en' | 'hi';
  }): Promise<AiResult<RawSummaryDto>>;
  answer(input: {
    vehicle: PromptVehicle;
    records: PromptRecord[];
    question: string;
    locale: 'en' | 'hi';
  }): Promise<AiResult<RawAnswerDto>>;
}

/** Output ceilings per call; the cost estimate reserves them in full. */
/**
 * Sized for Hindi (audit A-M2, 2026-12-10): Devanagari costs about 2.5x the tokens of English and low-effort thinking
 * counts against the ceiling, and a stop at `max_tokens` is a hard failure. A cap, not a spend: billed on use.
 */
export const GARAGE_AI_MAX_TOKENS = { paper_read: 1_200, summary: 2_000, ask: 1_500 } as const;

function schemaOf(schema: z.ZodType): Record<string, unknown> {
  const { $schema: _ignored, ...json } = z.toJSONSchema(schema) as Record<string, unknown>;
  return json;
}

/** One structured call. No tools, no metadata, no user identifiers; the system prompt is the cached prefix. */
export type StructuredCall = <T>(args: {
  model: string;
  system: string;
  maxTokens: number;
  content: Anthropic.MessageParam['content'];
  schema: z.ZodType<T>;
  /** When set, the exact payload is measured first with the free `count_tokens` call and refused above this. */
  maxInputTokens?: number;
}) => Promise<AiResult<T>>;

/** `meter` records every answered call in the AI cost log (founder 2026-12-01); `feature` names the caller. */
export function createStructuredCall(
  apiKey: string,
  meter?: AiMeter,
  feature: AiFeature = 'garage_ai',
): StructuredCall {
  // No SDK retries: the one resend is ours (`sendToAnthropic`), the SDK's would pay for a dropped reply twice.
  const client = new Anthropic({ apiKey, maxRetries: 0, timeout: 25_000 });
  /** `free`: a call that is never billed (token counting), so however it fails there is nothing to keep. */
  async function send<R>(request: () => Promise<R>, free = false): Promise<R> {
    const sent = await sendToAnthropic(request);
    if (sent.ok) return sent.reply;
    const billing = free ? 'none' : sent.billing;
    if (sent.error instanceof Anthropic.RateLimitError)
      throw new GarageAiProviderError('rate_limited', 429, billing);
    const status: unknown = sent.error instanceof Anthropic.APIError ? sent.error.status : undefined;
    const code = typeof status === 'number' ? status : undefined;
    throw new GarageAiProviderError('provider_error', code, billing);
  }
  async function call<T>(args: {
    model: string;
    system: string;
    maxTokens: number;
    content: Anthropic.MessageParam['content'];
    schema: z.ZodType<T>;
    maxInputTokens?: number;
  }): Promise<AiResult<T>> {
    try {
      if (args.maxInputTokens !== undefined) {
        // Token counting is free and has its own rate limit: a refusal or a failure here costs nothing (billing 'none').
        const counted = await send(
          () =>
            client.messages.countTokens({
              model: args.model,
              system: [{ type: 'text', text: args.system }],
              messages: [{ role: 'user', content: args.content }],
            }),
          true,
        );
        if (counted.input_tokens > args.maxInputTokens)
          throw new GarageAiProviderError('too_large', undefined, 'none');
      }
      const response = await send(() =>
        client.messages.create({
          model: args.model,
          max_tokens: args.maxTokens,
          system: [{ type: 'text', text: args.system, cache_control: { type: 'ephemeral' } }],
          messages: [{ role: 'user', content: args.content }],
          output_config: { effort: 'low', format: { type: 'json_schema', schema: schemaOf(args.schema) } },
        }),
      );
      // The provider answered: whatever it reports as used is billed, even when the answer is unusable.
      meter?.(feature, response.model, response.usage);
      const used: AiUsage = {
        inputTokens:
          response.usage.input_tokens +
          (response.usage.cache_creation_input_tokens ?? 0) +
          (response.usage.cache_read_input_tokens ?? 0),
        outputTokens: response.usage.output_tokens,
      };
      if (response.stop_reason === 'refusal')
        throw new GarageAiProviderError('refused', undefined, 'usage', used);
      if (response.stop_reason !== 'end_turn')
        throw new GarageAiProviderError('truncated', undefined, 'usage', used);
      const text = response.content.flatMap((block) => (block.type === 'text' ? [block.text] : [])).join('');
      let json: unknown;
      try {
        json = JSON.parse(text);
      } catch {
        throw new GarageAiProviderError('bad_reply', undefined, 'usage', used);
      }
      const parsed = args.schema.safeParse(json);
      if (!parsed.success) throw new GarageAiProviderError('bad_reply', undefined, 'usage', used);
      return {
        data: parsed.data,
        usage: {
          inputTokens:
            response.usage.input_tokens +
            (response.usage.cache_creation_input_tokens ?? 0) +
            (response.usage.cache_read_input_tokens ?? 0),
          outputTokens: response.usage.output_tokens,
        },
        model: response.model,
      };
    } catch (err) {
      if (err instanceof GarageAiProviderError) throw err;
      // A 200 we could not read as a message: it may have been billed, so the default (`unknown`) keeps the reservation.
      throw new GarageAiProviderError('provider_error');
    }
  }

  return call;
}

export function createAnthropicGarageAi(opts: {
  apiKey: string;
  model: string;
  strongModel: string;
  meter?: AiMeter;
}): GarageAiProvider {
  const call = createStructuredCall(opts.apiKey, opts.meter, 'garage_ai');
  const modelFor = (tier: GarageAiTier) => (tier === 'strong' ? opts.strongModel : opts.model);

  return {
    modelFor,
    readPaper: ({ image, tier }) =>
      call({
        model: modelFor(tier),
        system: PAPER_SYSTEM,
        maxTokens: GARAGE_AI_MAX_TOKENS.paper_read,
        content: [
          {
            type: 'image',
            source: { type: 'base64', media_type: 'image/webp', data: image.toString('base64') },
          },
          { type: 'text', text: 'Read this paper.' },
        ],
        schema: RawPaperRead,
      }),
    summarise: ({ vehicle, records, locale }) =>
      call({
        model: modelFor('fast'),
        system: SUMMARY_SYSTEM,
        maxTokens: GARAGE_AI_MAX_TOKENS.summary,
        content: summaryMessage(vehicle, records, locale),
        schema: RawSummary,
      }),
    answer: ({ vehicle, records, question, locale }) =>
      call({
        model: modelFor('fast'),
        system: ANSWER_SYSTEM,
        maxTokens: GARAGE_AI_MAX_TOKENS.ask,
        content: answerMessage(vehicle, records, question, locale),
        schema: RawAnswer,
      }),
  };
}
