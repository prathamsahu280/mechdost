/**
 * Admin → Ustaad of the Month (founder 2026-12-08; spec 23 § 9.8). The shortlist, past awards and the share data are
 * read with `ustaad:read`, `ustaad:moderate` or `ustaad:recognition` (city-scoped: another city is 404); the pick and
 * the appreciation-post retry need `ustaad:recognition` (super admin only by default: the pick grants Coins, and coin
 * grants are super admin only, user 2026-11-14). Verified staff session, two-step, the staff rate limit, guarded on
 * its own exact paths. The share answer signs the winner's photo for 10 minutes only when the winner said yes.
 */
import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi';
import type { Context, MiddlewareHandler } from 'hono';
import {
  cityScopeFrom,
  pickUstaadOfMonth,
  retryUstaadMonthPost,
  ustaadMonthAwardsForStaff,
  ustaadMonthShare,
  ustaadMonthShortlist,
  ustaadSharePhotoKey,
  type CityScope,
} from '@mechdost/db/repo';
import { can, type Permission } from '@mechdost/shared/rbac';
import {
  AdminAwardsDto,
  AdminAwardsQueryDto,
  MonthShareDto,
  PickBodyDto,
  PickResultDto,
  ShortlistDto,
  ShortlistQueryDto,
} from '@mechdost/shared/ustaad/dto/recognition';
import { monthCaption } from '@mechdost/shared/ustaad/recognition-copy';
import type { SessionCache } from '../auth/session-cache';
import { assertAnyPermission, authenticate, requireVerified } from '../middleware/auth';
import { rateLimit } from '../middleware/rate-limit';
import { USTAAD_RATE_RULES } from '../rate-limit/ustaad-rules';
import type { AppDeps, AppEnv } from '../types';
import { readWindow } from '../ustaad/media/host';
import { validationHook } from '../validation';
import { errorResponses } from './schemas';
import { body, conflict, json } from './service-schemas';

const meta = { tags: ['ustaad-admin'], security: [{ bearerAuth: [] }] };
const ok = (schema: z.ZodType, what: string) => ({ 200: json(schema, what), ...conflict, ...errorResponses });
const AwardId = z.object({ id: z.uuid().openapi({ param: { name: 'id', in: 'path' } }) });
const READ: readonly Permission[] = ['ustaad:read', 'ustaad:moderate', 'ustaad:recognition'];
const PICK: readonly Permission[] = ['ustaad:recognition'];

const R = {
  shortlist: createRoute({
    ...meta,
    method: 'get',
    path: '/admin/ustaad/month/shortlist',
    summary: 'Ranked shortlist of a city and IST month (monthly Hunar, best answers, helpful %, strikes)',
    request: { query: ShortlistQueryDto },
    responses: ok(ShortlistDto.openapi('UstaadMonthShortlist'), 'Shortlist'),
  }),
  awards: createRoute({
    ...meta,
    method: 'get',
    path: '/admin/ustaad/month/awards',
    summary: 'Past Ustaad of the Month awards in the caller’s cities (newest first, 48 at most)',
    request: { query: AdminAwardsQueryDto },
    responses: ok(AdminAwardsDto.openapi('UstaadMonthAwards'), 'Awards'),
  }),
  pick: createRoute({
    ...meta,
    method: 'post',
    path: '/admin/ustaad/month/awards',
    summary: 'Pick the winner: Coins (admin-set), badge, appreciation post, notice; one per city and month',
    request: { body: body(PickBodyDto.openapi('UstaadMonthPick')) },
    responses: ok(PickResultDto.openapi('UstaadMonthPicked'), 'Picked'),
  }),
  post: createRoute({
    ...meta,
    method: 'post',
    path: '/admin/ustaad/month/awards/{id}/post',
    summary: 'Create the appreciation post later (when no official account existed at the pick)',
    request: { params: AwardId },
    responses: ok(PickResultDto, 'Posted or not'),
  }),
  share: createRoute({
    ...meta,
    method: 'get',
    path: '/admin/ustaad/month/awards/{id}/share',
    summary:
      'Names per consent, a short-lived photo URL (only with consent) and the captions in both languages',
    request: { params: AwardId },
    responses: ok(MonthShareDto.openapi('UstaadMonthShare'), 'Share'),
  }),
};

const OWN_PATHS = ['/admin/ustaad/month/*'];

const permissionGuard: MiddlewareHandler<AppEnv> = async (c, next) => {
  assertAnyPermission(c, c.req.method === 'GET' ? READ : PICK);
  await next();
};

/** The union of the caller's city scopes for the given permissions. */
function scopeOf(c: Context<AppEnv>, perms: readonly Permission[]): CityScope {
  const grants = c.get('auth').grants;
  const scopes = perms.filter((p) => can(grants, p)).map((p) => cityScopeFrom(grants, p));
  if (scopes.some((s) => s.all)) return { all: true };
  return { all: false, cityIds: [...new Set(scopes.flatMap((s) => (s.all ? [] : s.cityIds)))] };
}

export function adminUstaadMonthRoutes(deps: AppDeps, cache: SessionCache) {
  const app = new OpenAPIHono<AppEnv>({ defaultHook: validationHook });
  for (const p of OWN_PATHS) {
    app.use(p, authenticate(deps, cache));
    app.use(
      p,
      rateLimit(deps.rateLimiter, USTAAD_RATE_RULES.staff, (c) => c.get('auth').user.id),
    );
    app.use(p, requireVerified);
    app.use(p, permissionGuard);
  }
  const picker = (c: Context<AppEnv>) => ({ userId: c.get('auth').user.id, scope: scopeOf(c, PICK) });

  return app
    .openapi(R.shortlist, async (c) => {
      c.header('Cache-Control', 'private, no-store');
      const grants = c.get('auth').grants;
      return c.json(
        await ustaadMonthShortlist(
          deps.db,
          { scope: scopeOf(c, READ), canPick: can(grants, 'ustaad:recognition') },
          c.req.valid('query'),
        ),
        200,
      );
    })
    .openapi(R.awards, async (c) => {
      c.header('Cache-Control', 'private, no-store');
      return c.json(
        { items: await ustaadMonthAwardsForStaff(deps.db, scopeOf(c, READ), c.req.valid('query')) },
        200,
      );
    })
    .openapi(R.pick, async (c) =>
      c.json(await pickUstaadOfMonth(deps.db, picker(c), c.req.valid('json')), 200),
    )
    .openapi(R.post, async (c) =>
      c.json(await retryUstaadMonthPost(deps.db, picker(c), c.req.valid('param').id), 200),
    )
    .openapi(R.share, async (c) => {
      const s = await ustaadMonthShare(deps.db, scopeOf(c, READ), c.req.valid('param').id);
      let photoUrl: string | null = null;
      if (s.photoMediaId && deps.mediaHost) {
        const key = await ustaadSharePhotoKey(deps.db, s.photoMediaId);
        if (key) {
          const w = readWindow(Date.now(), 600);
          photoUrl = await deps.mediaHost.presignGet(key.bucket, key.key, w.expiresSec, { signAt: w.signAt });
        }
      }
      const vars = (l: 'en' | 'hi') => ({
        name: l === 'hi' ? (s.shownNameHi ?? s.shownName) : s.shownName,
        month: s.month,
        city: l === 'hi' ? (s.city.nameHi ?? s.city.name) : s.city.name,
      });
      c.header('Cache-Control', 'private, no-store');
      return c.json(
        {
          awardId: s.award.id,
          month: s.month,
          monthNameEn: s.monthNameEn,
          monthNameHi: s.monthNameHi,
          city: { code: s.city.code, name: s.city.name, nameHi: s.city.nameHi },
          shownName: s.shownName,
          shownNameHi: s.shownNameHi,
          initialsOnly: s.initialsOnly,
          photoUrl,
          captionEn: monthCaption('en', vars('en')),
          captionHi: monthCaption('hi', vars('hi')),
        },
        200,
      );
    });
}
