import { createHash, randomUUID } from 'node:crypto';
import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi';
import type { Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type { Keyring } from '@mechdost/db/crypto';
import {
  adminHideVehiclePhoto,
  adminListOwnerPhotos,
  deleteVehiclePhoto,
  findVehiclePhotoForServing,
  findVehiclePhotoThumbForStaff,
  getVehiclePicture,
  globalFlagSetting,
  globalIntSetting,
  adminClearPhotoHideBlock,
  saveVehiclePhoto,
  setPictureSource,
  setVehiclePhotoFace,
  vehicleForPhotoUpload,
  type OwnPhotoRow,
} from '@mechdost/db/repo';
import {
  AdminOwnerPhotoClearInput,
  AdminOwnerPhotoHideInput,
  AdminOwnerPhotoListDto,
  AdminOwnerPhotoQuery,
  VEHICLE_FACES,
  VEHICLE_PHOTO_MAX_BYTES,
  VEHICLE_PHOTO_UPLOADS_PER_DAY,
  VEHICLE_PHOTO_UPLOADS_PER_VEHICLE_DAY,
  VehiclePhotoPatch,
  VehiclePictureDto,
  VehiclePictureInput,
  type OwnVehiclePhotoDto,
} from '@mechdost/shared/garage';
import type { SessionCache } from '../auth/session-cache';
import { ApiError, errorBody } from '../errors';
import { log } from '../logger';
import { authenticate, requirePermission, requireVerified } from '../middleware/auth';
import { rateLimit } from '../middleware/rate-limit';
import { noopCutoutProvider } from '../photos/cutout';
import { processVehiclePhoto } from '../photos/image';
import type { PhotoStorage } from '../photos/storage';
import { signPhotoUrl, verifyPhotoUrl } from '../photos/url-token';
import type { RateRule } from '../rate-limit/limiter';
import type { AppDeps, AppEnv } from '../types';
import { validationHook } from '../validation';
import { requireAllCities } from './city-scope';
import { errorResponses, ErrorSchema } from './schemas';

/**
 * The owner's own vehicle photo in My Vehicles (founder 2026-12-08; design
 * docs/superpowers/specs/2026-12-08-my-vehicles-add-and-photos-design.md § 3–4; spec 01, 08, 13).
 *
 *  - `POST /me/garage/{vehicleId}/photo` (multipart `file`, optional `face`): rights first (another customer's vehicle
 *    is 404), then the picture gate (first bytes decide the type, HEIC and anything not JPEG/PNG/WebP refused, pixel
 *    bomb limit, EXIF orientation applied and every tag, GPS included, dropped by the WebP re-encode), then the private
 *    bucket (R2 `mechdost-vehicle-photos`, or the private Supabase bucket without R2 keys) under random keys. One live
 *    photo per vehicle: a new one replaces the old (its files are deleted after the commit). 10 uploads a day per
 *    account and 3 per vehicle. With no cut-out engine (`VEHICLE_CUTOUT_PROVIDER=off`, Q-VPH-1) the photo is framed.
 *  - `GET|PATCH|DELETE /me/garage/{vehicleId}/photo` and `PUT /me/garage/{vehicleId}/picture` (the picture choice):
 *    compare-and-set on `version` (409 when it changed elsewhere).
 *  - `GET /vehicle-photos/{mediaId}/{thumb|large|cutout}?e=&s=`: 10-minute HMAC links for one photo; hidden, deleted
 *    or replaced photos and bad links are 404 without a reason. `staff-thumb` links (Admin → Owner photos) are signed
 *    over a different id, so an owner's link never opens a hidden photo.
 *  - Admin switch `garage.own_photos_enabled` off: every owner route answers 404 FEATURE_OFF.
 *  - Admin → My Garage → Owner photos: list (newest first, cursor) and hide with a reason code, `garage:review`, all
 *    cities, audited; the owner is told in the bell.
 */
// Fail closed (security review 2026-12-08): if the limit store does not answer, uploads are refused, never unlimited.
export const VEHICLE_PHOTO_UPLOAD_RATE: RateRule = {
  name: 'vehicle_photo_upload',
  limit: VEHICLE_PHOTO_UPLOADS_PER_DAY,
  windowSeconds: 86_400,
  failClosed: true,
};
export const VEHICLE_PHOTO_VEHICLE_RATE: RateRule = {
  name: 'vehicle_photo_upload_vehicle',
  limit: VEHICLE_PHOTO_UPLOADS_PER_VEHICLE_DAY,
  windowSeconds: 86_400,
  failClosed: true,
};
const VEHICLE_PHOTO_READ_RATE: RateRule = { name: 'vehicle_photo_read_ip', limit: 600, windowSeconds: 60 };

const json = <T extends z.ZodType>(schema: T, description: string) => ({
  description,
  content: { 'application/json': { schema } },
});
const problems = {
  404: json(ErrorSchema, 'Not found (or not yours), or own photos are switched off (FEATURE_OFF)'),
  409: json(ErrorSchema, 'Changed elsewhere'),
  ...errorResponses,
};
const body = <T extends z.ZodType>(schema: T) => ({
  body: { required: true, content: { 'application/json': { schema } } },
});
const tags = ['garage'];
const security = [{ bearerAuth: [] }];
const vehicleParams = z.object({ vehicleId: z.uuid().openapi({ param: { name: 'vehicleId', in: 'path' } }) });
const VersionQuery = z.object({ version: z.coerce.number().int().min(1).max(2_147_483_647) });
const OkDto = z.object({ ok: z.literal(true) });
const SavedVersion = z.object({ version: z.number().int() });
const PictureSaved = z.object({ vehicleVersion: z.number().int() });

const getPhoto = createRoute({
  method: 'get',
  path: '/me/garage/{vehicleId}/photo',
  tags,
  summary: "Your vehicle's picture choice and your own photo (10-minute links)",
  security,
  request: { params: vehicleParams },
  responses: { 200: json(VehiclePictureDto, 'Picture'), ...problems },
});
const patchPhoto = createRoute({
  method: 'patch',
  path: '/me/garage/{vehicleId}/photo',
  tags,
  summary: 'Which way the vehicle points in your photo (send the photo version you last read)',
  security,
  request: { params: vehicleParams, ...body(VehiclePhotoPatch) },
  responses: { 200: json(SavedVersion, 'Saved'), ...problems },
});
const deletePhoto = createRoute({
  method: 'delete',
  path: '/me/garage/{vehicleId}/photo',
  tags,
  summary: 'Remove your photo (send its version as ?version=); the files are deleted',
  security,
  request: { params: vehicleParams, query: VersionQuery },
  responses: { 200: json(OkDto, 'Removed'), ...problems },
});
const putPicture = createRoute({
  method: 'put',
  path: '/me/garage/{vehicleId}/picture',
  tags,
  summary: 'Choose what the bay shows: auto, own cut-out, own full photo, catalogue photo or drawing',
  security,
  request: { params: vehicleParams, ...body(VehiclePictureInput) },
  responses: { 200: json(PictureSaved, 'Saved'), ...problems },
});

const adminMeta = { tags: ['garage-admin'], security };
const adminList = createRoute({
  ...adminMeta,
  method: 'get',
  path: '/admin/garage/owner-photos',
  summary: 'Owner vehicle photos, newest first (live or hidden)',
  request: { query: AdminOwnerPhotoQuery },
  responses: { 200: json(AdminOwnerPhotoListDto, 'Photos'), ...problems },
});
const adminHide = createRoute({
  ...adminMeta,
  method: 'post',
  path: '/admin/garage/owner-photos/{id}/hide',
  summary: 'Hide an owner photo with a reason code (audited; the owner is told in the bell)',
  request: {
    params: z.object({ id: z.uuid().openapi({ param: { name: 'id', in: 'path' } }) }),
    ...body(AdminOwnerPhotoHideInput),
  },
  responses: { 200: json(SavedVersion, 'Hidden'), ...problems },
});
const adminClear = createRoute({
  ...adminMeta,
  method: 'post',
  path: '/admin/garage/owner-photos/{id}/allow-new',
  summary: 'Allow a new photo for the vehicle of a hidden photo before the upload block ends (audited)',
  request: {
    params: z.object({ id: z.uuid().openapi({ param: { name: 'id', in: 'path' } }) }),
    ...body(AdminOwnerPhotoClearInput),
  },
  responses: { 200: json(SavedVersion, 'Allowed'), ...problems },
});

/** A 10-minute link to one variant of one photo; staff links are signed over `<mediaId>:staff`. */
export function vehiclePhotoLink(keyring: Keyring, mediaId: string, variant: 'thumb' | 'large' | 'cutout') {
  const { exp, sig } = signPhotoUrl(keyring, mediaId);
  return `/vehicle-photos/${mediaId}/${variant}?e=${String(exp)}&s=${sig}`;
}
function staffThumbLink(keyring: Keyring, mediaId: string) {
  const { exp, sig } = signPhotoUrl(keyring, `${mediaId}:staff`);
  return `/vehicle-photos/${mediaId}/staff-thumb?e=${String(exp)}&s=${sig}`;
}

/** The repository row → the answer shape, with signed links (the garage answer and `GET .../photo`). */
export function ownPhotoDto(keyring: Keyring, r: OwnPhotoRow): OwnVehiclePhotoDto {
  return {
    id: r.id,
    status: r.status,
    version: r.version,
    face: r.face,
    largeUrl: vehiclePhotoLink(keyring, r.mediaId, 'large'),
    thumbUrl: vehiclePhotoLink(keyring, r.mediaId, 'thumb'),
    width: r.width,
    height: r.height,
    cutoutUrl: r.status === 'cutout' && r.hasCutout ? vehiclePhotoLink(keyring, r.mediaId, 'cutout') : null,
    ground: r.groundX1000 === null ? null : r.groundX1000 / 1000,
    contact: r.contactLBp === null || r.contactRBp === null ? null : [r.contactLBp / 100, r.contactRBp / 100],
  };
}

/** The store owner photos use: the private R2 bucket, else the private Supabase photo bucket. */
// Only the store the server chose for owner photos (the private R2 bucket in production); never the shared Supabase
// photo bucket by accident (ship plan 2026-12-09). No store = photos unavailable (503) and no own photo in answers.
export const vehiclePhotoStore = (deps: AppDeps): PhotoStorage | null => deps.vehiclePhotoStorage ?? null;

/** Deletes files after a commit; a failure is logged (the nightly orphan sweep is a follow-up), never surfaced. */
export async function removeVehiclePhotoFiles(deps: AppDeps, paths: readonly string[]): Promise<void> {
  const store = vehiclePhotoStore(deps);
  if (!store || paths.length === 0) return;
  const res = await Promise.allSettled(paths.map((p) => store.remove(p)));
  if (res.some((r) => r.status === 'rejected'))
    log('warn', 'vehicle_photo_delete_failed', { count: res.filter((r) => r.status === 'rejected').length });
}

export function vehiclePhotoRoutes(deps: AppDeps, cache: SessionCache) {
  const app = new OpenAPIHono<AppEnv>({ defaultHook: validationHook });
  const user = (c: Context<AppEnv>) => c.get('auth').user.id;
  const ready = () => {
    const store = vehiclePhotoStore(deps);
    if (!deps.keyring || !store)
      throw new ApiError(503, 'PHOTOS_UNAVAILABLE', 'Photos are not available right now');
    return { keyring: deps.keyring, store };
  };
  const featureOn = async () => {
    if (!(await globalFlagSetting(deps.db, 'garage.own_photos_enabled')))
      throw new ApiError(404, 'FEATURE_OFF', 'Own vehicle photos are switched off');
  };
  const provider = deps.cutoutProvider ?? noopCutoutProvider;

  // Owner routes: `/me/garage/*` also gets the per-user and the garage write limits from routes/garage.ts (mounted
  // before this file); sign-in is checked here too, so these routes never depend on the mount order for it.
  for (const p of ['/me/garage/:vehicleId/photo', '/me/garage/:vehicleId/picture'])
    app.use(p, authenticate(deps, cache));

  app.post(
    '/me/garage/:vehicleId/photo',
    rateLimit(deps.rateLimiter, VEHICLE_PHOTO_UPLOAD_RATE, (c) => c.get('auth').user.id),
    rateLimit(
      deps.rateLimiter,
      VEHICLE_PHOTO_VEHICLE_RATE,
      (c) => `${c.get('auth').user.id}:${c.req.param('vehicleId') ?? ''}`,
    ),
    bodyLimit({
      maxSize: VEHICLE_PHOTO_MAX_BYTES + 64 * 1024,
      onError: (c) => c.json(errorBody(c, 'PHOTO_TOO_LARGE', 'The photo is bigger than 8 MB'), 413),
    }),
    async (c) => {
      await featureOn();
      const kc = ready();
      const vehicleId = z.uuid().safeParse(c.req.param('vehicleId'));
      if (!vehicleId.success) throw new ApiError(404, 'NOT_FOUND', 'Not found');
      // Rights first (404 for a foreign vehicle), then the hide block (409 VEHICLE_PHOTO_HIDDEN), before reading the body
      // or any image work.
      const blockDays = await globalIntSetting(deps.db, 'garage.own_photo_hidden_block_days');
      await vehicleForPhotoUpload(deps.db, user(c), vehicleId.data, blockDays);
      if (!(c.req.header('content-type') ?? '').toLowerCase().startsWith('multipart/form-data'))
        throw new ApiError(422, 'PHOTO_TYPE', 'Send the photo as a form upload');
      const form = await c.req.parseBody();
      const file = form.file;
      if (!(file instanceof File)) throw new ApiError(422, 'PHOTO_TYPE', 'Send a photo');
      if (file.size > VEHICLE_PHOTO_MAX_BYTES)
        throw new ApiError(413, 'PHOTO_TOO_LARGE', 'The photo is bigger than 8 MB');
      const face = z
        .enum(VEHICLE_FACES)
        .catch('left')
        .parse(form.face ?? 'left');
      const processed = await processVehiclePhoto(Buffer.from(await file.arrayBuffer()));
      const mediaId = randomUUID();
      const path = `vehicle-photo/${vehicleId.data}/${mediaId}.webp`;
      const thumbPath = `vehicle-photo/${vehicleId.data}/${mediaId}-thumb.webp`;
      const cleanup = () => removeVehiclePhotoFiles(deps, [path, thumbPath]);
      try {
        await kc.store.put(path, processed.large);
        await kc.store.put(thumbPath, processed.thumb);
      } catch (err) {
        log('error', 'vehicle_photo_storage_failed', {
          message: err instanceof Error ? err.message : 'unknown',
        });
        await cleanup();
        throw new ApiError(503, 'PHOTOS_UNAVAILABLE', 'Photos are not available right now');
      }
      let replacedPaths: string[];
      try {
        ({ replacedPaths } = await saveVehiclePhoto(
          deps.db,
          user(c),
          vehicleId.data,
          {
            mediaId,
            bucket: kc.store.bucket,
            path,
            thumbPath,
            width: processed.width,
            height: processed.height,
            bytes: processed.large.length,
            thumbBytes: processed.thumb.length,
            sha256: createHash('sha256').update(processed.large).digest('hex'),
          },
          // A real engine would queue `vehicle_photo.cutout` here (status pending_cutout); none exists yet (Q-VPH-1).
          { face, provider: provider.id, status: provider.enabled ? 'pending_cutout' : 'framed', blockDays },
        ));
      } catch (err) {
        await cleanup();
        throw err;
      }
      await removeVehiclePhotoFiles(deps, replacedPaths);
      const pic = await getVehiclePicture(deps.db, user(c), vehicleId.data);
      return c.json(
        {
          source: pic.source,
          vehicleVersion: pic.vehicleVersion,
          photo: pic.photo ? ownPhotoDto(kc.keyring, pic.photo) : null,
        },
        201,
      );
    },
  );

  // The image route: signed (10 minutes, one photo), private; anything else is 404, never a hint why.
  app.get(
    '/vehicle-photos/:mediaId/:variant',
    rateLimit(deps.rateLimiter, VEHICLE_PHOTO_READ_RATE, (c) => c.get('clientIp')),
    async (c) => {
      const kc = ready();
      const mediaId = z.uuid().safeParse(c.req.param('mediaId'));
      const variant = z.enum(['thumb', 'large', 'cutout', 'staff-thumb']).safeParse(c.req.param('variant'));
      if (!mediaId.success || !variant.success) throw new ApiError(404, 'NOT_FOUND', 'Not found');
      const staff = variant.data === 'staff-thumb';
      const exp = Number(c.req.query('e'));
      const sig = c.req.query('s');
      if (
        sig === undefined ||
        !verifyPhotoUrl(kc.keyring, staff ? `${mediaId.data}:staff` : mediaId.data, exp, sig)
      )
        throw new ApiError(404, 'NOT_FOUND', 'Not found');
      let key: string | null;
      if (staff) key = await findVehiclePhotoThumbForStaff(deps.db, mediaId.data);
      else {
        const media = await findVehiclePhotoForServing(deps.db, mediaId.data);
        key =
          media === null
            ? null
            : variant.data === 'thumb'
              ? media.thumbPath
              : variant.data === 'large'
                ? media.path
                : media.cutoutPath;
      }
      if (!key) throw new ApiError(404, 'NOT_FOUND', 'Not found');
      const bytes = await kc.store.get(key);
      if (!bytes) throw new ApiError(404, 'NOT_FOUND', 'Not found');
      return c.body(new Uint8Array(bytes), 200, {
        'Content-Type': 'image/webp',
        'Content-Disposition': 'inline; filename="vehicle.webp"',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, max-age=300',
        'Cross-Origin-Resource-Policy': 'cross-origin',
      });
    },
  );

  // Admin → My Garage → Owner photos: same gate as the other review queues (routes/admin-garage.ts, whose
  // `/admin/garage/*` middleware also adds the per-user limit and runs first).
  const adminPrefix = '/admin/garage/owner-photos/*';
  app.use(adminPrefix, authenticate(deps, cache));
  app.use(adminPrefix, requireVerified);
  app.use(adminPrefix, requirePermission('garage:review'));
  app.use(adminPrefix, requireAllCities('garage:review'));
  app.use(adminPrefix, async (c, next) => {
    await next();
    c.header('Cache-Control', 'no-store');
  });

  return app
    .openapi(getPhoto, async (c) => {
      await featureOn();
      const kc = ready();
      const pic = await getVehiclePicture(deps.db, user(c), c.req.valid('param').vehicleId);
      return c.json(
        {
          source: pic.source,
          vehicleVersion: pic.vehicleVersion,
          photo: pic.photo ? ownPhotoDto(kc.keyring, pic.photo) : null,
        },
        200,
      );
    })
    .openapi(patchPhoto, async (c) => {
      await featureOn();
      return c.json(
        await setVehiclePhotoFace(deps.db, user(c), c.req.valid('param').vehicleId, c.req.valid('json')),
        200,
      );
    })
    .openapi(deletePhoto, async (c) => {
      await featureOn();
      const { paths } = await deleteVehiclePhoto(
        deps.db,
        user(c),
        c.req.valid('param').vehicleId,
        c.req.valid('query').version,
      );
      await removeVehiclePhotoFiles(deps, paths);
      return c.json({ ok: true as const }, 200);
    })
    .openapi(putPicture, async (c) => {
      await featureOn();
      return c.json(
        await setPictureSource(deps.db, user(c), c.req.valid('param').vehicleId, c.req.valid('json')),
        200,
      );
    })
    .openapi(adminList, async (c) => {
      const kc = ready();
      const q = c.req.valid('query');
      const page = await adminListOwnerPhotos(deps.db, { status: q.status, cursor: q.cursor });
      return c.json(
        {
          items: page.items.map((r) => ({
            id: r.id,
            vehicleId: r.vehicleId,
            ownerRef: r.userId.slice(0, 8),
            vehicleType: r.vehicleType,
            status: r.status,
            failReason: r.failReason,
            hideReason: r.hideReason,
            provider: r.provider,
            thumbUrl: staffThumbLink(kc.keyring, r.mediaId),
            createdAt: r.createdAt.toISOString(),
            version: r.version,
            hideClearedAt: r.hideClearedAt ? r.hideClearedAt.toISOString() : null,
          })),
          nextCursor: page.nextCursor,
        },
        200,
      );
    })
    .openapi(adminClear, async (c) =>
      c.json(
        await adminClearPhotoHideBlock(
          deps.db,
          c.get('auth').user.id,
          c.req.valid('param').id,
          c.req.valid('json').version,
        ),
        200,
      ),
    )
    .openapi(adminHide, async (c) =>
      c.json(
        await adminHideVehiclePhoto(
          deps.db,
          c.get('auth').user.id,
          c.req.valid('param').id,
          c.req.valid('json'),
        ),
        200,
      ),
    );
}
