import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi';
import { bodyLimit } from 'hono/body-limit';
import {
  GarageAiAnswer,
  GarageAiAskBody,
  GarageAiPaperSuggestion,
  GarageAiSummary,
  GarageAiSummaryQuery,
} from '@mechdost/shared/garage-ai';
import { PHOTO_MAX_BYTES } from '@mechdost/shared/service-photos';
import type { SessionCache } from '../auth/session-cache';
import { ApiError, errorBody } from '../errors';
import {
  newSummaryCache,
  newUngroundedCache,
  askAboutVehicle,
  garageAiAccess,
  readPaper,
  summariseVehicle,
} from '../garage-ai/service';
import type { GarageAiDeps } from '../garage-ai/service';
import { GARAGE_AI_RULES, MODEL_IMAGE_EDGE } from '../garage-ai/limits';
import { authenticate } from '../middleware/auth';
import { rateLimit } from '../middleware/rate-limit';
import { processPhoto } from '../photos/image';
import type { AppDeps, AppEnv } from '../types';
import { validationHook } from '../validation';
import { errorResponses } from './schemas';

/**
 * My Garage AI (decision 2026-11-29; docs/research/my-garage-ai-features.md). Three signed-in routes on one of the
 * caller's vehicles. Off unless GARAGE_AI_ENABLED=true with a key (503 GARAGE_AI_DISABLED), then switched per feature
 * and capped by the admin's `garage_ai.*` settings. A foreign or unknown vehicle is 404. Every answer is
 * `private, no-store`, labelled `aiGenerated`, and is a suggestion or a cited read of the person's own records:
 * nothing is saved here. Photos, questions and answers are never logged or stored.
 */
const security = [{ bearerAuth: [] }];
const tags = ['garage-ai'];
const NO_STORE = 'private, no-store';
const UPLOAD_BODY_MAX = PHOTO_MAX_BYTES + 64 * 1024;
const VehicleParam = z.object({ vehicleId: z.uuid() });

const json = <T extends z.ZodType>(schema: T, description: string) => ({
  description,
  content: { 'application/json': { schema } },
});

const summaryRoute = createRoute({
  method: 'get',
  path: '/me/garage/{vehicleId}/summary',
  tags,
  summary: 'AI-written summary of the vehicle from its records; every sentence cites record ids',
  security,
  request: { params: VehicleParam, query: GarageAiSummaryQuery },
  responses: { 200: json(GarageAiSummary, 'Summary'), ...errorResponses },
});

const askRoute = createRoute({
  method: 'post',
  path: '/me/garage/{vehicleId}/ask',
  tags,
  summary: 'Ask about the vehicle: answered only from its records, with citations, else a fixed answer',
  security,
  request: {
    params: VehicleParam,
    body: { required: true, content: { 'application/json': { schema: GarageAiAskBody } } },
  },
  responses: { 200: json(GarageAiAnswer, 'Answer'), ...errorResponses },
});

export function garageAiRoutes(deps: AppDeps, sessions: SessionCache) {
  const app = new OpenAPIHono<AppEnv>({ defaultHook: validationHook });
  const summaryCache = newSummaryCache();
  const ungroundedCache = newUngroundedCache();
  const user = (c: { get: (k: 'auth') => { user: { id: string } } }) => c.get('auth').user.id;

  /** The service's dependencies, or 503 when the feature is off or not wired (key missing, flag not true). */
  const ai = (): GarageAiDeps => {
    if (!deps.garageAi || !deps.garageRecords) {
      throw new ApiError(503, 'GARAGE_AI_DISABLED', 'AI help is not available right now');
    }
    return {
      db: deps.db,
      rateLimiter: deps.rateLimiter,
      provider: deps.garageAi,
      records: deps.garageRecords,
      summaryCache,
      ungroundedCache,
    };
  };

  for (const path of ['/me/garage/:vehicleId/summary', '/me/garage/:vehicleId/ask']) {
    app.use(path, authenticate(deps, sessions));
  }
  app.use('/me/garage/:vehicleId/papers/read', authenticate(deps, sessions));
  app.use('/me/garage/:vehicleId/summary', rateLimit(deps.rateLimiter, GARAGE_AI_RULES.summaryBurst, user));
  app.use('/me/garage/:vehicleId/ask', rateLimit(deps.rateLimiter, GARAGE_AI_RULES.askBurst, user));

  // Paper photo: multipart (`file`), not an OpenAPI route. Its own body limit; the global 1 MB limit skips this path.
  app.post(
    '/me/garage/:vehicleId/papers/read',
    rateLimit(deps.rateLimiter, GARAGE_AI_RULES.paperBurst, user),
    bodyLimit({
      maxSize: UPLOAD_BODY_MAX,
      onError: (c) => c.json(errorBody(c, 'PHOTO_TOO_LARGE', 'The photo is bigger than 8 MB'), 413),
    }),
    async (c) => {
      const service = ai();
      const vehicleId = z.uuid().safeParse(c.req.param('vehicleId'));
      if (!vehicleId.success) throw new ApiError(404, 'NOT_FOUND', 'Not found');
      // Switch, ownership and consent before any image work (404 for another person's vehicle).
      const vehicle = await garageAiAccess(service, 'paper_read', user(c), vehicleId.data);
      if (!(c.req.header('content-type') ?? '').toLowerCase().startsWith('multipart/form-data'))
        throw new ApiError(422, 'PHOTO_TYPE', 'Send the photo as a form upload');
      const form = await c.req.parseBody();
      const file = form.file;
      if (!(file instanceof File)) throw new ApiError(422, 'PHOTO_TYPE', 'Send a photo');
      if (file.size > PHOTO_MAX_BYTES)
        throw new ApiError(413, 'PHOTO_TOO_LARGE', 'The photo is bigger than 8 MB');
      // The shared upload door: bytes decide the type, metadata (GPS) is dropped, size is bounded. Never stored.
      const processed = await processPhoto(Buffer.from(await file.arrayBuffer()), {
        largeEdge: MODEL_IMAGE_EDGE,
      });
      const suggestion = await readPaper(service, { userId: user(c), vehicle, image: processed.large });
      c.header('Cache-Control', NO_STORE);
      return c.json(GarageAiPaperSuggestion.parse(suggestion), 200);
    },
  );

  return app
    .openapi(summaryRoute, async (c) => {
      const service = ai();
      const { vehicleId } = c.req.valid('param');
      const { locale } = c.req.valid('query');
      const vehicle = await garageAiAccess(service, 'summary', user(c), vehicleId);
      c.header('Cache-Control', NO_STORE);
      return c.json(await summariseVehicle(service, { userId: user(c), vehicle, locale }), 200);
    })
    .openapi(askRoute, async (c) => {
      const service = ai();
      const { vehicleId } = c.req.valid('param');
      const { question, locale } = c.req.valid('json');
      const vehicle = await garageAiAccess(service, 'ask', user(c), vehicleId);
      c.header('Cache-Control', NO_STORE);
      return c.json(await askAboutVehicle(service, { userId: user(c), vehicle, question, locale }), 200);
    });
}
