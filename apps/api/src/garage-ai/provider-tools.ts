import { z } from 'zod';
import type { PHOTO_FAMILIES } from '@mechdost/shared/garage-ai-tools';
import { PHOTO_OBSERVATIONS, PHOTO_VERDICTS, VOICE_ACTIONS } from '@mechdost/shared/garage-ai-tools';
import {
  ESTIMATE_SYSTEM,
  PHOTO_SYSTEM,
  REWORD_SYSTEM,
  VOICE_SYSTEM,
  estimateListsBlock,
  estimateTextMessage,
  rewordMessage,
  voiceMessage,
} from './prompts-tools';
import type { AiMeter } from '../ai-usage/meter';
import { createStructuredCall, type AiResult, type GarageAiTier } from './provider';

/**
 * The model seam for the second batch of My Garage AI. Like `GarageAiProvider` it is an interface so tests use a fake;
 * replies are validated with Zod before they leave this file, and every constraint (ranges, codes, the verdict, the
 * placeholders) is re-checked in code by the service. A model never writes a price, a verdict wording or a number.
 */
export const RawEstimate = z
  .object({
    legible: z.boolean(),
    lines: z.array(
      z
        .object({
          description: z.string(),
          qty: z.number(),
          unit_price_rupees: z.number().nullable(),
          line_total_rupees: z.number().nullable(),
          service_key: z.string().nullable(),
          part_code: z.string().nullable(),
        })
        .strict(),
    ),
  })
  .strict();
export type RawEstimateDto = z.infer<typeof RawEstimate>;

export const RawReword = z.object({ text: z.string() }).strict();
export type RawRewordDto = z.infer<typeof RawReword>;

export const RawPhoto = z
  .object({
    photo_clear: z.boolean(),
    verdict: z.enum(PHOTO_VERDICTS),
    observations: z.array(z.enum(PHOTO_OBSERVATIONS)),
  })
  .strict();
export type RawPhotoDto = z.infer<typeof RawPhoto>;

export const RawVoice = z
  .object({
    lines: z.array(
      z
        .object({
          part_code: z.string().nullable(),
          action: z.enum(VOICE_ACTIONS),
          qty: z.number(),
          text: z.string(),
        })
        .strict(),
    ),
  })
  .strict();
export type RawVoiceDto = z.infer<typeof RawVoice>;

export type EstimateSource =
  | { kind: 'text'; text: string }
  | { kind: 'image'; image: Buffer }
  /** Pages of a PDF that WE rendered (PNG, at most three, 1,568 px): the PDF itself never reaches a model. */
  | { kind: 'pages'; pages: readonly Buffer[] };

type PartList = readonly { code: string; nameEn: string }[];

export interface GarageAiTools {
  modelFor(tier: GarageAiTier): string;
  readEstimate(input: {
    source: EstimateSource;
    serviceKeys: readonly string[];
    partCodes: PartList;
  }): Promise<AiResult<RawEstimateDto>>;
  reword(input: { template: string; language: string; channel: string }): Promise<AiResult<RawRewordDto>>;
  checkPhoto(input: {
    image: Buffer;
    family: (typeof PHOTO_FAMILIES)[number];
  }): Promise<AiResult<RawPhotoDto>>;
  structureVoice(input: { transcript: string; partCodes: PartList }): Promise<AiResult<RawVoiceDto>>;
}

/**
 * Most input tokens a quote read may send (research how-to 1.3 step 9): three 1,568 px pages plus the prompt are about
 * 5,500, so 9,000 only trips when something unexpected is in the payload. Measured by the free `count_tokens` call.
 */
export const ESTIMATE_MAX_INPUT_TOKENS = 9_000;

/** Output ceilings per call; the cost estimate reserves them in full. */
// reword and photo were 300, too small for Hindi (audit A-M2, 2026-12-10); the estimate reads a quote (mostly numbers); voice raised for Hindi speech.
export const GARAGE_AI_TOOL_MAX_TOKENS = { estimate: 1_500, reword: 750, photo: 750, voice: 1_200 } as const;

export function createAnthropicGarageTools(opts: {
  apiKey: string;
  model: string;
  strongModel: string;
  meter?: AiMeter;
}): GarageAiTools {
  const call = createStructuredCall(opts.apiKey, opts.meter, 'garage_ai_tools');
  const modelFor = (tier: GarageAiTier) => (tier === 'strong' ? opts.strongModel : opts.model);
  return {
    modelFor,
    readEstimate: ({ source, serviceKeys, partCodes }) => {
      const lists = estimateListsBlock(serviceKeys, partCodes);
      const content =
        source.kind === 'text'
          ? estimateTextMessage(source.text, serviceKeys, partCodes)
          : source.kind === 'image'
            ? [
                {
                  type: 'image' as const,
                  source: {
                    type: 'base64' as const,
                    media_type: 'image/webp' as const,
                    data: source.image.toString('base64'),
                  },
                },
                { type: 'text' as const, text: lists },
              ]
            : [
                ...source.pages.map((page) => ({
                  type: 'image' as const,
                  source: {
                    type: 'base64' as const,
                    media_type: 'image/png' as const,
                    data: page.toString('base64'),
                  },
                })),
                { type: 'text' as const, text: lists },
              ];
      return call({
        model: modelFor('fast'),
        system: ESTIMATE_SYSTEM,
        maxTokens: GARAGE_AI_TOOL_MAX_TOKENS.estimate,
        content,
        schema: RawEstimate,
        // Free pre-check with the exact payload: more than this and the paid call is never made.
        maxInputTokens: ESTIMATE_MAX_INPUT_TOKENS,
      });
    },
    reword: ({ template, language, channel }) =>
      call({
        model: modelFor('fast'),
        system: REWORD_SYSTEM,
        maxTokens: GARAGE_AI_TOOL_MAX_TOKENS.reword,
        content: rewordMessage(template, language, channel),
        schema: RawReword,
      }),
    checkPhoto: ({ image, family }) =>
      call({
        // Fine texture needs the stronger model (research 4.7); a wrong "looks fine" is the dangerous direction.
        model: modelFor('strong'),
        system: PHOTO_SYSTEM,
        maxTokens: GARAGE_AI_TOOL_MAX_TOKENS.photo,
        content: [
          {
            type: 'image',
            source: { type: 'base64', media_type: 'image/webp', data: image.toString('base64') },
          },
          { type: 'text', text: `Part asked about: ${family}` },
        ],
        schema: RawPhoto,
      }),
    structureVoice: ({ transcript, partCodes }) =>
      call({
        model: modelFor('fast'),
        system: VOICE_SYSTEM,
        maxTokens: GARAGE_AI_TOOL_MAX_TOKENS.voice,
        content: voiceMessage(transcript, partCodes),
        schema: RawVoice,
      }),
  };
}
