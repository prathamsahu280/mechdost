import { createHash, randomUUID } from 'node:crypto';
import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi';
import type { Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import {
  actOnReminder,
  addFlag,
  addOwnerOdometer,
  addOwnerPartCheck,
  addServiceLog,
  createPaper,
  deletePaper,
  deleteServiceLog,
  findPaperMediaForServing,
  getGarage,
  globalFlagSetting,
  getGarageAiConsent,
  getReminderPrefs,
  listGarage,
  listGarageFull,
  listOwnVehiclePhotos,
  paperForUpload,
  paperPhotoMedia,
  putReminderPrefs,
  setGarageAiConsent,
  recordInspection,
  savePaperPhoto,
  updatePaper,
  workshopIdsFrom,
} from '@mechdost/db/repo';
import {
  FlagInput,
  GarageDto,
  GarageFullDto,
  GarageListDto,
  InspectionInput,
  OdometerInput,
  PaperInput,
  PaperPatch,
  PartCheckInput,
  GarageAiConsentDto,
  GarageAiConsentInput,
  ReminderPrefsDto,
  ReminderPrefsInput,
  ReminderSnoozeInput,
  ServiceLogInput,
} from '@mechdost/shared/garage';
import { istDateString } from '@mechdost/shared/time';
import type { SessionCache } from '../auth/session-cache';
import { ApiError, errorBody } from '../errors';
import { log } from '../logger';
import { authenticate, requirePermission, requireVerified } from '../middleware/auth';
import { rateLimit, RATE_RULES } from '../middleware/rate-limit';
import { processPhoto } from '../photos/image';
import { signPhotoUrl, verifyPhotoUrl } from '../photos/url-token';
import type { RateRule } from '../rate-limit/limiter';
import type { AppDeps, AppEnv } from '../types';
import { validationHook } from '../validation';
import { ownPhotoDto, vehiclePhotoStore } from './vehicle-photos';
import { errorResponses, ErrorSchema } from './schemas';

/**
 * My Garage (design 2026-11-29, spec 01 "My Garage", spec 06 "Workshop inspection"). Everything under `/me/garage` is
 * the signed-in customer's own data: the repository takes the user id from the session, so another customer's
 * vehicle, paper or flag target is 404. Writes are limited per customer. A paper photo goes through the same pipeline as
 * job photos (first-bytes check, decode, re-encode as WebP with metadata gone, private bucket, random keys) and is
 * read only through short-lived signed URLs. The workshop route needs `vehicle_inspection:write` and only works on a
 * request the workshop holds, while the job is open.
 */
export const GARAGE_WRITE_RATE: RateRule = { name: 'garage_write', limit: 120, windowSeconds: 3600 };
export const GARAGE_UPLOAD_RATE: RateRule = { name: 'garage_paper_upload', limit: 20, windowSeconds: 3600 };
const GARAGE_PHOTO_READ_RATE: RateRule = { name: 'garage_photo_read_ip', limit: 600, windowSeconds: 60 };
const INSPECTION_RATE: RateRule = { name: 'garage_inspection', limit: 120, windowSeconds: 3600 };
const PAPER_PHOTO_MAX_BYTES = 8 * 1024 * 1024;

const json = <T extends z.ZodType>(schema: T, description: string) => ({
  description,
  content: { 'application/json': { schema } },
});
const problems = {
  404: json(ErrorSchema, 'Not found (or not yours)'),
  409: json(ErrorSchema, 'Changed elsewhere, or a duplicate'),
  422: json(ErrorSchema, 'A business rule was not met'),
  ...errorResponses,
};
const body = <T extends z.ZodType>(schema: T) => ({
  body: { required: true, content: { 'application/json': { schema } } },
});

const VehicleId = z.uuid().openapi({ param: { name: 'vehicleId', in: 'path' } });
const PaperId = z.uuid().openapi({ param: { name: 'paperId', in: 'path' } });
const LogId = z.uuid().openapi({ param: { name: 'logId', in: 'path' } });
const ReminderKey = z
  .string()
  .regex(/^(paper|part|service):[a-z0-9_]{2,40}$/)
  .openapi({ param: { name: 'key', in: 'path' } });
const RequestCode = z
  .string()
  .regex(/^SR-[A-Z]{3}-[0-9]{4}-[0-9A-HJKMNP-TV-Z]{6}$/)
  .openapi({ param: { name: 'code', in: 'path' } });
const vehicleParams = z.object({ vehicleId: VehicleId });
const versionQuery = z.object({ version: z.coerce.number().int().min(1).max(2_147_483_647) });

const WrittenDto = z.object({ id: z.uuid(), version: z.number().int() });
const CheckWrittenDto = z.object({ id: z.uuid(), lifeLeftPct: z.number().int() });
const OkDto = z.object({ ok: z.literal(true) });
const FlagWrittenDto = z.object({ id: z.uuid(), created: z.boolean() });
const OdometerWrittenDto = z.object({ km: z.number().int() });
const PaperPhotoDto = z.object({ thumbUrl: z.string(), largeUrl: z.string() });
const InspectionDoneDto = z.object({
  checks: z.number().int(),
  odometerRecorded: z.boolean(),
  odometerSuspect: z.boolean(),
});

const tags = ['garage'];
const security = [{ bearerAuth: [] }];

const listRoute = createRoute({
  method: 'get',
  path: '/me/garage',
  tags,
  summary: 'All your vehicles with health score and the next reminder',
  security,
  responses: { 200: json(GarageListDto, 'Vehicles'), ...problems },
});
const fullRoute = createRoute({
  method: 'get',
  path: '/me/garage/full',
  tags,
  summary: "Every vehicle's full garage in one answer (the garage screen's single load)",
  security,
  responses: { 200: json(GarageFullDto, 'Garages, primary vehicle first'), ...problems },
});
const prefsGet = createRoute({
  method: 'get',
  path: '/me/garage/reminder-prefs',
  tags,
  summary: 'Which channels you want garage reminders on, and your own lead days',
  security,
  responses: { 200: json(ReminderPrefsDto, 'Preferences'), ...problems },
});
const aiConsentGet = createRoute({
  method: 'get',
  path: '/me/garage/ai-consent',
  tags,
  summary: 'Your "use AI on my vehicle records" choice (off until you switch it on)',
  security,
  responses: { 200: json(GarageAiConsentDto, 'Choice'), ...problems },
});
const aiConsentPut = createRoute({
  method: 'put',
  path: '/me/garage/ai-consent',
  tags,
  summary: 'Give or withdraw the AI consent (effective at once; every change is kept as a dated record)',
  security,
  request: body(GarageAiConsentInput),
  responses: { 200: json(GarageAiConsentDto, 'Saved'), ...problems },
});
const prefsPut = createRoute({
  method: 'put',
  path: '/me/garage/reminder-prefs',
  tags,
  summary: 'Save your reminder channels (WhatsApp and SMS only when you choose them) and lead days',
  security,
  request: body(ReminderPrefsInput),
  responses: { 200: json(ReminderPrefsDto, 'Saved'), ...problems },
});
const garageRoute = createRoute({
  method: 'get',
  path: '/me/garage/{vehicleId}',
  tags,
  summary: "One vehicle's garage: score, parts, papers, history, reminders",
  security,
  request: { params: vehicleParams },
  responses: { 200: json(GarageDto, 'Garage'), ...problems },
});
const paperCreate = createRoute({
  method: 'post',
  path: '/me/garage/{vehicleId}/papers',
  tags,
  summary: 'Add a paper (printed valid-until date, last four characters only)',
  security,
  request: { params: vehicleParams, ...body(PaperInput) },
  responses: { 201: json(WrittenDto, 'Added'), ...problems },
});
const paperPatch = createRoute({
  method: 'patch',
  path: '/me/garage/{vehicleId}/papers/{paperId}',
  tags,
  summary: 'Edit a paper (send the version you last read)',
  security,
  request: { params: z.object({ vehicleId: VehicleId, paperId: PaperId }), ...body(PaperPatch) },
  responses: { 200: json(WrittenDto, 'Saved'), ...problems },
});
const paperDelete = createRoute({
  method: 'delete',
  path: '/me/garage/{vehicleId}/papers/{paperId}',
  tags,
  summary: 'Remove a paper (send the version as ?version=)',
  security,
  request: { params: z.object({ vehicleId: VehicleId, paperId: PaperId }), query: versionQuery },
  responses: { 200: json(OkDto, 'Removed'), ...problems },
});
const paperPhotoGet = createRoute({
  method: 'get',
  path: '/me/garage/{vehicleId}/papers/{paperId}/photo',
  tags,
  summary: "Short-lived links to a paper's photo (10 minutes)",
  security,
  request: { params: z.object({ vehicleId: VehicleId, paperId: PaperId }) },
  responses: { 200: json(PaperPhotoDto, 'Links'), ...problems },
});
const checkCreate = createRoute({
  method: 'post',
  path: '/me/garage/{vehicleId}/part-checks',
  tags,
  summary: 'Record a check of a part yourself ("Added by you")',
  security,
  request: { params: vehicleParams, ...body(PartCheckInput) },
  responses: { 201: json(CheckWrittenDto, 'Recorded'), ...problems },
});
const logCreate = createRoute({
  method: 'post',
  path: '/me/garage/{vehicleId}/service-logs',
  tags,
  summary: 'Log a service visit that happened outside MechDost',
  security,
  request: { params: vehicleParams, ...body(ServiceLogInput) },
  responses: { 201: json(WrittenDto, 'Logged'), ...problems },
});
const logDelete = createRoute({
  method: 'delete',
  path: '/me/garage/{vehicleId}/service-logs/{logId}',
  tags,
  summary: 'Remove an entry you logged (send the version as ?version=)',
  security,
  request: { params: z.object({ vehicleId: VehicleId, logId: LogId }), query: versionQuery },
  responses: { 200: json(OkDto, 'Removed'), ...problems },
});
const odometerCreate = createRoute({
  method: 'post',
  path: '/me/garage/{vehicleId}/odometer',
  tags,
  summary: 'Record an odometer reading (never below the last trusted one)',
  security,
  request: { params: vehicleParams, ...body(OdometerInput) },
  responses: { 201: json(OdometerWrittenDto, 'Recorded'), ...problems },
});
const flagCreate = createRoute({
  method: 'post',
  path: '/me/garage/{vehicleId}/flags',
  tags,
  summary: 'Flag a workshop entry that looks wrong (reason code and a short note)',
  security,
  request: { params: vehicleParams, ...body(FlagInput) },
  responses: { 201: json(FlagWrittenDto, 'Flagged'), ...problems },
});
const reminderDone = createRoute({
  method: 'post',
  path: '/me/garage/{vehicleId}/reminders/{key}/done',
  tags,
  summary: 'Tick off a reminder',
  security,
  request: { params: z.object({ vehicleId: VehicleId, key: ReminderKey }) },
  responses: { 200: json(OkDto, 'Done'), ...problems },
});
const reminderSnooze = createRoute({
  method: 'post',
  path: '/me/garage/{vehicleId}/reminders/{key}/snooze',
  tags,
  summary: 'Snooze a reminder for some days',
  security,
  request: { params: z.object({ vehicleId: VehicleId, key: ReminderKey }), ...body(ReminderSnoozeInput) },
  responses: { 200: json(OkDto, 'Snoozed'), ...problems },
});
const inspectionRoute = createRoute({
  method: 'post',
  path: '/workshop/requests/{code}/inspection',
  tags: ['workshop'],
  summary: 'Record part checks and the odometer on the vehicle of a job your workshop holds (open jobs only)',
  security,
  request: { params: z.object({ code: RequestCode }), ...body(InspectionInput) },
  responses: { 201: json(InspectionDoneDto, 'Recorded'), ...problems },
});

export function garageRoutes(deps: AppDeps, cache: SessionCache) {
  const app = new OpenAPIHono<AppEnv>({ defaultHook: validationHook });
  const user = (c: Context<AppEnv>) => c.get('auth').user.id;
  const today = () => istDateString(new Date());
  const storage = () => {
    if (!deps.keyring || !deps.photoStorage)
      throw new ApiError(503, 'PHOTOS_UNAVAILABLE', 'Photos are not available right now');
    return { keyring: deps.keyring, storage: deps.photoStorage };
  };

  app.use('/me/garage', authenticate(deps, cache));
  app.use('/me/garage/*', authenticate(deps, cache));
  for (const path of ['/me/garage', '/me/garage/*']) {
    app.use(
      path,
      rateLimit(deps.rateLimiter, RATE_RULES.apiPerUser, (c) => c.get('auth').user.id),
    );
    app.on(
      ['POST', 'PUT', 'PATCH', 'DELETE'],
      path,
      rateLimit(deps.rateLimiter, GARAGE_WRITE_RATE, (c) => c.get('auth').user.id),
    );
  }
  app.use('/workshop/requests/:code/inspection', authenticate(deps, cache));
  app.use('/workshop/requests/:code/inspection', requireVerified);
  app.use('/workshop/requests/:code/inspection', requirePermission('vehicle_inspection:write'));
  app.use(
    '/workshop/requests/:code/inspection',
    rateLimit(deps.rateLimiter, INSPECTION_RATE, (c) => c.get('auth').user.id),
  );

  // Paper photo upload: multipart (not an OpenAPI body), its own limits; the global 1 MB limit skips this path.
  app.post(
    '/me/garage/:vehicleId/papers/:paperId/photo',
    rateLimit(deps.rateLimiter, GARAGE_UPLOAD_RATE, (c) => c.get('auth').user.id),
    bodyLimit({
      maxSize: PAPER_PHOTO_MAX_BYTES + 64 * 1024,
      onError: (c) => c.json(errorBody(c, 'PHOTO_TOO_LARGE', 'The photo is bigger than 8 MB'), 413),
    }),
    async (c) => {
      const kc = storage();
      const ids = z.object({ vehicleId: z.uuid(), paperId: z.uuid() }).safeParse(c.req.param());
      if (!ids.success) throw new ApiError(404, 'NOT_FOUND', 'Not found');
      if (!(c.req.header('content-type') ?? '').toLowerCase().startsWith('multipart/form-data'))
        throw new ApiError(422, 'PHOTO_TYPE', 'Send the photo as a form upload');
      const form = await c.req.parseBody();
      const file = form.file;
      if (!(file instanceof File)) throw new ApiError(422, 'PHOTO_TYPE', 'Send a photo');
      if (file.size > PAPER_PHOTO_MAX_BYTES)
        throw new ApiError(413, 'PHOTO_TOO_LARGE', 'The photo is bigger than 8 MB');
      // Rights first (404 for a foreign paper), before any image work.
      await paperForUpload(deps.db, user(c), ids.data.vehicleId, ids.data.paperId);
      const processed = await processPhoto(Buffer.from(await file.arrayBuffer()));
      const mediaId = randomUUID();
      const path = `paper/${ids.data.vehicleId}/${mediaId}.webp`;
      const thumbPath = `paper/${ids.data.vehicleId}/${mediaId}-thumb.webp`;
      const cleanup = async (paths: string[]) => {
        await Promise.allSettled(paths.map((p) => kc.storage.remove(p)));
      };
      try {
        await kc.storage.put(path, processed.large);
        await kc.storage.put(thumbPath, processed.thumb);
      } catch (err) {
        log('error', 'photo_storage_failed', {
          op: 'put',
          message: err instanceof Error ? err.message : 'unknown',
        });
        await cleanup([path, thumbPath]);
        throw new ApiError(503, 'PHOTOS_UNAVAILABLE', 'Photos are not available right now');
      }
      try {
        const saved = await savePaperPhoto(deps.db, user(c), ids.data.vehicleId, ids.data.paperId, {
          mediaId,
          bucket: kc.storage.bucket,
          path,
          thumbPath,
          width: processed.width,
          height: processed.height,
          bytes: processed.large.length,
          thumbBytes: processed.thumb.length,
          sha256: createHash('sha256').update(processed.large).digest('hex'),
        });
        await cleanup(saved.replacedPaths);
        const { exp, sig } = signPhotoUrl(kc.keyring, mediaId);
        const q = `?e=${String(exp)}&s=${sig}`;
        return c.json(
          {
            thumbUrl: `/garage-photos/${mediaId}/thumb${q}`,
            largeUrl: `/garage-photos/${mediaId}/large${q}`,
          },
          201,
        );
      } catch (err) {
        await cleanup([path, thumbPath]);
        throw err;
      }
    },
  );

  // The image route: signed (10 minutes, one photo), private; anything else is 404, never a hint why.
  app.get(
    '/garage-photos/:mediaId/:variant',
    rateLimit(deps.rateLimiter, GARAGE_PHOTO_READ_RATE, (c) => c.get('clientIp')),
    async (c) => {
      const kc = storage();
      const mediaId = z.uuid().safeParse(c.req.param('mediaId'));
      const variant = z.enum(['thumb', 'large']).safeParse(c.req.param('variant'));
      if (!mediaId.success || !variant.success) throw new ApiError(404, 'NOT_FOUND', 'Not found');
      const exp = Number(c.req.query('e'));
      const sig = c.req.query('s');
      if (sig === undefined || !verifyPhotoUrl(kc.keyring, mediaId.data, exp, sig))
        throw new ApiError(404, 'NOT_FOUND', 'Not found');
      const media = await findPaperMediaForServing(deps.db, mediaId.data);
      if (!media) throw new ApiError(404, 'NOT_FOUND', 'Not found');
      const bytes = await kc.storage.get(variant.data === 'thumb' ? media.thumbPath : media.path);
      if (!bytes) throw new ApiError(404, 'NOT_FOUND', 'Not found');
      return c.body(new Uint8Array(bytes), 200, {
        'Content-Type': 'image/webp',
        'Content-Disposition': 'inline; filename="paper.webp"',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, max-age=300',
        'Cross-Origin-Resource-Policy': 'cross-origin',
      });
    },
  );

  return app
    .openapi(listRoute, async (c) => c.json({ vehicles: await listGarage(deps.db, user(c), today()) }, 200))
    .openapi(fullRoute, async (c) => {
      // One after the other on purpose: parallel reads on the shared pool took every connection in the 2026-11-29
      // outage (guard packages/db/test/garage-no-parallel-db.test.ts). The switch is one indexed row.
      const vehicles = await listGarageFull(deps.db, user(c), today());
      const vehiclePhotos = await globalFlagSetting(deps.db, 'garage.vehicle_photos_enabled');
      const bayLightCord = await globalFlagSetting(deps.db, 'garage.bay_light_cord');
      // Owner photos (2026-12-08): one more read for every vehicle at once, only when the switch is on and links can
      // be signed (keyring + a photo store); otherwise no own photo is shown.
      const ownOn = await globalFlagSetting(deps.db, 'garage.own_photos_enabled');
      const canSign = deps.keyring && vehiclePhotoStore(deps) ? deps.keyring : null;
      const own = ownOn && canSign ? await listOwnVehiclePhotos(deps.db, user(c)) : [];
      const byVehicle = new Map(own.map((r) => [r.vehicleId, r]));
      const withPhotos = vehicles.map((g) => {
        const r = byVehicle.get(g.vehicle.id);
        return r && canSign ? { ...g, vehicle: { ...g.vehicle, ownPhoto: ownPhotoDto(canSign, r) } } : g;
      });
      return c.json(
        { vehicles: withPhotos, vehiclePhotos, bayLightCord, ownPhotos: ownOn && canSign !== null },
        200,
      );
    })
    .openapi(aiConsentGet, async (c) => c.json(await getGarageAiConsent(deps.db, user(c)), 200))
    .openapi(aiConsentPut, async (c) =>
      c.json(await setGarageAiConsent(deps.db, user(c), c.req.valid('json').granted), 200),
    )
    .openapi(prefsGet, async (c) => c.json(await getReminderPrefs(deps.db, user(c)), 200))
    .openapi(prefsPut, async (c) =>
      c.json(await putReminderPrefs(deps.db, user(c), c.req.valid('json')), 200),
    )
    .openapi(garageRoute, async (c) =>
      c.json(await getGarage(deps.db, user(c), c.req.valid('param').vehicleId, today()), 200),
    )
    .openapi(paperCreate, async (c) =>
      c.json(
        await createPaper(deps.db, user(c), c.req.valid('param').vehicleId, c.req.valid('json'), today()),
        201,
      ),
    )
    .openapi(paperPatch, async (c) => {
      const p = c.req.valid('param');
      return c.json(
        await updatePaper(deps.db, user(c), p.vehicleId, p.paperId, c.req.valid('json'), today()),
        200,
      );
    })
    .openapi(paperDelete, async (c) => {
      const p = c.req.valid('param');
      await deletePaper(deps.db, user(c), p.vehicleId, p.paperId, c.req.valid('query').version);
      return c.json({ ok: true as const }, 200);
    })
    .openapi(paperPhotoGet, async (c) => {
      const kc = storage();
      const p = c.req.valid('param');
      const media = await paperPhotoMedia(deps.db, user(c), p.vehicleId, p.paperId);
      const { exp, sig } = signPhotoUrl(kc.keyring, media.mediaId);
      const q = `?e=${String(exp)}&s=${sig}`;
      return c.json(
        {
          thumbUrl: `/garage-photos/${media.mediaId}/thumb${q}`,
          largeUrl: `/garage-photos/${media.mediaId}/large${q}`,
        },
        200,
      );
    })
    .openapi(checkCreate, async (c) =>
      c.json(
        await addOwnerPartCheck(
          deps.db,
          user(c),
          c.req.valid('param').vehicleId,
          c.req.valid('json'),
          today(),
        ),
        201,
      ),
    )
    .openapi(logCreate, async (c) =>
      c.json(
        await addServiceLog(deps.db, user(c), c.req.valid('param').vehicleId, c.req.valid('json'), today()),
        201,
      ),
    )
    .openapi(logDelete, async (c) => {
      const p = c.req.valid('param');
      await deleteServiceLog(deps.db, user(c), p.vehicleId, p.logId, c.req.valid('query').version);
      return c.json({ ok: true as const }, 200);
    })
    .openapi(odometerCreate, async (c) => {
      const input = c.req.valid('json');
      return c.json(
        await addOwnerOdometer(deps.db, user(c), c.req.valid('param').vehicleId, input, today()),
        201,
      );
    })
    .openapi(flagCreate, async (c) =>
      c.json(await addFlag(deps.db, user(c), c.req.valid('param').vehicleId, c.req.valid('json')), 201),
    )
    .openapi(reminderDone, async (c) => {
      const p = c.req.valid('param');
      await actOnReminder(deps.db, user(c), p.vehicleId, p.key, { type: 'done' }, today());
      return c.json({ ok: true as const }, 200);
    })
    .openapi(reminderSnooze, async (c) => {
      const p = c.req.valid('param');
      await actOnReminder(
        deps.db,
        user(c),
        p.vehicleId,
        p.key,
        { type: 'snooze', days: c.req.valid('json').days },
        today(),
      );
      return c.json({ ok: true as const }, 200);
    })
    .openapi(inspectionRoute, async (c) => {
      const res = await recordInspection(deps.db, {
        requestCode: c.req.valid('param').code,
        workshopIds: workshopIdsFrom(c.get('auth').grants, 'vehicle_inspection:write'),
        userId: user(c),
        input: c.req.valid('json'),
        today: today(),
      });
      return c.json(
        { checks: res.checks, odometerRecorded: res.odometerRecorded, odometerSuspect: res.odometerSuspect },
        201,
      );
    });
}
