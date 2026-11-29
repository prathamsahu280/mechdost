import { OpenAPIHono, z } from '@hono/zod-openapi';
import type { Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { workshopIdsFrom } from '@mechdost/db/repo';
import {
  GarageAiLocaleBody,
  GarageAiMessageBody,
  GarageAiMessageDraft,
  GarageAiPhotoCheck,
  GarageAiQuoteCheck,
  GarageAiQuoteTextBody,
  GarageAiUpsellResult,
  GarageAiVoiceCard,
  PHOTO_FAMILIES,
  VOICE_MAX_BYTES,
  VOICE_MAX_SECONDS,
} from '@mechdost/shared/garage-ai-tools';
import { SERVICE_CODE_RE } from '@mechdost/shared/service-requests';
import { PHOTO_MAX_BYTES } from '@mechdost/shared/service-photos';
import type { SessionCache } from '../auth/session-cache';
import { ApiError, errorBody } from '../errors';
import {
  checkPhoto,
  checkQuote,
  draftMessage,
  ownerAccess,
  voiceJobCard,
  workshopAccess,
  workshopUpsellCheck,
  type GarageAiToolsDeps,
} from '../garage-ai/tools';
import { GARAGE_AI_RULES } from '../garage-ai/limits';
import { authenticate, requirePermission, requireVerified } from '../middleware/auth';
import { rateLimit } from '../middleware/rate-limit';
import { processPhoto } from '../photos/image';
import type { AppDeps, AppEnv } from '../types';

/**
 * My Garage AI, second batch (founder 2026-11-29; spec 18 "My Garage AI: quote check ..."). Customer routes sit on
 * one of the caller's vehicles (foreign = 404); workshop routes sit on the caller's own open job and need
 * `vehicle_inspection:write` plus the customer's AI consent. Every route is off until its admin switch is on
 * (503 GARAGE_AI_FEATURE_OFF) and 503 GARAGE_AI_DISABLED without GARAGE_AI_ENABLED and a key. Answers are
 * `private, no-store`; photos, audio, estimates and answers are never stored or logged.
 */
const NO_STORE = 'private, no-store';
const PHOTO_BODY_MAX = PHOTO_MAX_BYTES + 64 * 1024;
const PDF_MAX_BYTES = 5 * 1024 * 1024;
const AUDIO_MIME = [
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/mpeg',
  'audio/wav',
  'audio/x-wav',
] as const;

const tooLarge = (c: Context) => c.json(errorBody(c, 'PHOTO_TOO_LARGE', 'The upload is too large'), 413);

async function jsonBody<T extends z.ZodType>(c: Context, schema: T): Promise<z.infer<T>> {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    throw new ApiError(422, 'VALIDATION_ERROR', 'Send a JSON body');
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw new ApiError(422, 'VALIDATION_ERROR', 'Check the form and try again');
  return parsed.data;
}

async function uploadedFile(c: Context): Promise<{ file: File; form: Record<string, string | File> }> {
  if (!(c.req.header('content-type') ?? '').toLowerCase().startsWith('multipart/form-data'))
    throw new ApiError(422, 'UPLOAD_TYPE', 'Send the file as a form upload');
  const form = await c.req.parseBody();
  const file = form.file;
  if (!(file instanceof File)) throw new ApiError(422, 'UPLOAD_TYPE', 'Send a file');
  return { file, form };
}

const str = (v: string | File | undefined) => (typeof v === 'string' ? v : '');

export function garageAiToolsRoutes(deps: AppDeps, sessions: SessionCache) {
  const app = new OpenAPIHono<AppEnv>();
  const user = (c: Context<AppEnv>) => c.get('auth').user.id;

  const tools = (): GarageAiToolsDeps => {
    if (!deps.garageAiTools || !deps.garageRecords)
      throw new ApiError(503, 'GARAGE_AI_DISABLED', 'AI help is not available right now');
    return {
      db: deps.db,
      rateLimiter: deps.rateLimiter,
      tools: deps.garageAiTools,
      records: deps.garageRecords,
      stt: deps.speechToText ?? null,
      defaultCityCode: deps.config.defaultCityCode,
    };
  };
  const vehicleParam = (c: Context<AppEnv>) => {
    const id = z.uuid().safeParse(c.req.param('vehicleId'));
    if (!id.success) throw new ApiError(404, 'NOT_FOUND', 'Not found');
    return id.data;
  };
  const requestCode = (c: Context<AppEnv>) => {
    const code = z.string().regex(SERVICE_CODE_RE).safeParse(c.req.param('code'));
    if (!code.success) throw new ApiError(404, 'NOT_FOUND', 'Not found');
    return code.data;
  };
  const workshop = (c: Context<AppEnv>) => ({
    code: requestCode(c),
    workshopIds: workshopIdsFrom(c.get('auth').grants, 'vehicle_inspection:write'),
  });

  const customer = ['/me/garage/:vehicleId/quote-check', '/me/garage/:vehicleId/photo-check'] as const;
  for (const path of customer) app.use(path, authenticate(deps, sessions));
  const workshopPaths = [
    '/workshop/requests/:code/upsell-check',
    '/workshop/requests/:code/message-draft',
    '/workshop/requests/:code/photo-check',
    '/workshop/requests/:code/voice-card',
  ] as const;
  for (const path of workshopPaths) {
    app.use(path, authenticate(deps, sessions));
    app.use(path, requireVerified);
    app.use(path, requirePermission('vehicle_inspection:write'));
  }
  app.use('/me/garage/:vehicleId/quote-check', rateLimit(deps.rateLimiter, GARAGE_AI_RULES.quoteBurst, user));
  app.use('/me/garage/:vehicleId/photo-check', rateLimit(deps.rateLimiter, GARAGE_AI_RULES.photoBurst, user));
  app.use(
    '/workshop/requests/:code/photo-check',
    rateLimit(deps.rateLimiter, GARAGE_AI_RULES.photoBurst, user),
  );
  app.use(
    '/workshop/requests/:code/upsell-check',
    rateLimit(deps.rateLimiter, GARAGE_AI_RULES.toolBurst, user),
  );
  app.use(
    '/workshop/requests/:code/message-draft',
    rateLimit(deps.rateLimiter, GARAGE_AI_RULES.toolBurst, user),
  );
  app.use(
    '/workshop/requests/:code/voice-card',
    rateLimit(deps.rateLimiter, GARAGE_AI_RULES.voiceBurst, user),
  );

  /** A photo upload: bytes decide the type, metadata is dropped, size is bounded; never stored. */
  async function photoOf(c: Context<AppEnv>) {
    const { file, form } = await uploadedFile(c);
    if (file.size > PHOTO_MAX_BYTES)
      throw new ApiError(413, 'PHOTO_TOO_LARGE', 'The photo is bigger than 8 MB');
    const processed = await processPhoto(Buffer.from(await file.arrayBuffer()));
    return { image: processed.large, form };
  }
  const familyOf = (form: Record<string, string | File>) => {
    const family = z.enum(PHOTO_FAMILIES).safeParse(str(form.family));
    if (!family.success) throw new ApiError(422, 'VALIDATION_ERROR', 'Say which part the photo shows');
    return family.data;
  };

  // 1 + 2. Quote check (text, photo or PDF). Multipart (`file`) or JSON (`text`).
  app.post(
    '/me/garage/:vehicleId/quote-check',
    bodyLimit({ maxSize: PDF_MAX_BYTES + 64 * 1024, onError: tooLarge }),
    async (c) => {
      const service = tools();
      const vehicle = await ownerAccess(service, 'quote_check', user(c), vehicleParam(c));
      const multipart = (c.req.header('content-type') ?? '').toLowerCase().startsWith('multipart/form-data');
      let source;
      if (multipart) {
        const { file } = await uploadedFile(c);
        const bytes = Buffer.from(await file.arrayBuffer());
        if (bytes.subarray(0, 5).toString('latin1') === '%PDF-') {
          if (bytes.length > PDF_MAX_BYTES)
            throw new ApiError(413, 'PHOTO_TOO_LARGE', 'The file is bigger than 5 MB');
          source = { kind: 'pdf' as const, pdf: bytes };
        } else {
          if (bytes.length > PHOTO_MAX_BYTES)
            throw new ApiError(413, 'PHOTO_TOO_LARGE', 'The photo is bigger than 8 MB');
          source = { kind: 'image' as const, image: (await processPhoto(bytes)).large };
        }
      } else {
        const body = await jsonBody(c, GarageAiQuoteTextBody);
        source = { kind: 'text' as const, text: body.text };
      }
      const result = await checkQuote(service, { userId: user(c), vehicle, source });
      c.header('Cache-Control', NO_STORE);
      return c.json(GarageAiQuoteCheck.parse(result), 200);
    },
  );

  // 4. Photo part check, customer side.
  app.post(
    '/me/garage/:vehicleId/photo-check',
    bodyLimit({ maxSize: PHOTO_BODY_MAX, onError: tooLarge }),
    async (c) => {
      const service = tools();
      const vehicle = await ownerAccess(service, 'photo_check', user(c), vehicleParam(c));
      const { image, form } = await photoOf(c);
      const result = await checkPhoto(service, {
        userId: user(c),
        by: 'owner',
        vehicleId: vehicle.id,
        request: null,
        family: familyOf(form),
        image,
      });
      c.header('Cache-Control', NO_STORE);
      return c.json(GarageAiPhotoCheck.parse(result), 200);
    },
  );

  // 2. Upsell guard, workshop side: the job's own estimate lines against the customer's records.
  app.post('/workshop/requests/:code/upsell-check', async (c) => {
    const service = tools();
    await jsonBody(c, GarageAiLocaleBody);
    const request = await workshopAccess(service, 'upsell_guard', workshop(c));
    const result = await workshopUpsellCheck(service, { userId: user(c), request });
    c.header('Cache-Control', NO_STORE);
    return c.json(GarageAiUpsellResult.parse(result), 200);
  });

  // 3. Message draft: a draft to copy; nothing is sent from here.
  app.post('/workshop/requests/:code/message-draft', async (c) => {
    const service = tools();
    const body = await jsonBody(c, GarageAiMessageBody);
    const request = await workshopAccess(service, 'message_draft', workshop(c));
    const result = await draftMessage(service, {
      userId: user(c),
      request,
      channel: body.channel,
      language: body.language,
    });
    c.header('Cache-Control', NO_STORE);
    return c.json(GarageAiMessageDraft.parse(result), 200);
  });

  // 4. Photo part check, workshop side (stored against the customer's vehicle when the job has a saved one).
  app.post(
    '/workshop/requests/:code/photo-check',
    bodyLimit({ maxSize: PHOTO_BODY_MAX, onError: tooLarge }),
    async (c) => {
      const service = tools();
      const request = await workshopAccess(service, 'photo_check', workshop(c));
      const { image, form } = await photoOf(c);
      const result = await checkPhoto(service, {
        userId: user(c),
        by: 'workshop',
        vehicleId: request.vehicleId,
        request,
        family: familyOf(form),
        image,
      });
      c.header('Cache-Control', NO_STORE);
      return c.json(GarageAiPhotoCheck.parse(result), 200);
    },
  );

  // 5. Voice job card: audio (`file`, up to 30 s) to structured lines the mechanic confirms one by one.
  app.post(
    '/workshop/requests/:code/voice-card',
    bodyLimit({ maxSize: VOICE_MAX_BYTES + 64 * 1024, onError: tooLarge }),
    async (c) => {
      const service = tools();
      if (!service.stt)
        throw new ApiError(503, 'GARAGE_AI_DISABLED', 'Voice notes are not available right now');
      const request = await workshopAccess(service, 'voice_card', workshop(c));
      const { file, form } = await uploadedFile(c);
      if (file.size > VOICE_MAX_BYTES)
        throw new ApiError(413, 'PHOTO_TOO_LARGE', 'The voice note is too large');
      const mime = file.type.split(';')[0]?.trim().toLowerCase() ?? '';
      if (!(AUDIO_MIME as readonly string[]).includes(mime))
        throw new ApiError(422, 'UPLOAD_TYPE', 'Send the voice note as webm, ogg, mp4, mp3 or wav audio');
      const seconds = z.coerce.number().int().min(1).max(VOICE_MAX_SECONDS).safeParse(str(form.seconds));
      if (!seconds.success)
        throw new ApiError(
          422,
          'VALIDATION_ERROR',
          `A voice note is 1 to ${String(VOICE_MAX_SECONDS)} seconds`,
        );
      const result = await voiceJobCard(service, {
        userId: user(c),
        request,
        audio: Buffer.from(await file.arrayBuffer()),
        mime,
        seconds: seconds.data,
      });
      c.header('Cache-Control', NO_STORE);
      return c.json(GarageAiVoiceCard.parse(result), 200);
    },
  );

  return app;
}
