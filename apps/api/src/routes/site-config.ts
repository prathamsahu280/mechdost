import { VersionInt } from '@mechdost/shared/version';
import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi';
import {
  cityIdByCode,
  getCompany,
  getHomeLayout,
  getHomeLayoutForAdmin,
  getSearchNav,
  globalFlagSetting,
  resetHomeLayout,
  saveCompany,
  saveHomeLayout,
  mechanicsRoadsideOnAnywhere,
  ordersDeliveredThisMonth,
  publicPromises,
  saveSearchNav,
  supportSla,
} from '@mechdost/db/repo';
import { sanitiseHours } from '@mechdost/shared/support-sla';
import { COMPANY_FIELDS, COMPANY_MAX, type CompanyField } from '@mechdost/shared/company';
import { MECHANIC_MODE_KEYS } from '@mechdost/shared/mechanic-mode';
import { MOTION_SWITCHES, MOTION_SWITCH_NAMES, type MotionSwitches } from '@mechdost/shared/motion-switches';
import { SocialProofDto } from '@mechdost/shared/social-proof';
import { HOME_CATEGORY_KEYS, HOME_ICON_KEYS, HOME_SECTIONS, MAP_MODES } from '@mechdost/shared/site-layout';
import type { SessionCache } from '../auth/session-cache';
import { authenticate, requirePermission, requireVerified } from '../middleware/auth';
import { rateLimit, RATE_RULES } from '../middleware/rate-limit';
import { revalidateWeb } from '../revalidate';
import type { AppDeps, AppEnv } from '../types';
import { validationHook } from '../validation';
import { scopedCity } from './city-scope';
import { errorResponses, ErrorSchema } from './schemas';

/**
 * Two whole-site documents the admin edits (design 2026-11-15 items 6 and 8; repo `site-config.ts`):
 * - the home layout: public `GET /site/home-layout?city=` (cacheable); admin read with `content:write`, save and
 *   reset with `content:publish` (it is live at once); a global layout needs an all-cities grant, a city's a grant
 *   covering it (otherwise 404);
 * - the company details: public `GET /company` (only the filled fields; the law wants them shown); admin read with
 *   `settings:read`, save with `settings:write`, all-cities grant only (the legal entity belongs to no city).
 * Both refresh the website's cache by tag after a save.
 */
const CityCode = z.string().regex(/^[A-Z]{3}$/);
const Layout = z
  .object({
    order: z.array(z.enum(HOME_SECTIONS)).max(HOME_SECTIONS.length),
    hidden: z.array(z.enum(HOME_SECTIONS)).max(HOME_SECTIONS.length),
    featured: z.array(z.enum(HOME_CATEGORY_KEYS)).max(HOME_CATEGORY_KEYS.length).nullable(),
    emoji: z.partialRecord(z.enum(HOME_CATEGORY_KEYS), z.string().max(16)),
    icons: z.partialRecord(z.enum(HOME_CATEGORY_KEYS), z.enum(HOME_ICON_KEYS)).optional(),
    mapDefault: z.enum(MAP_MODES),
  })
  .strict()
  .openapi('HomeLayout');

const Company = z
  .object(
    Object.fromEntries(COMPANY_FIELDS.map((f) => [f, z.string().max(COMPANY_MAX[f])])) as Record<
      CompanyField,
      z.ZodString
    >,
  )
  .partial()
  .strict()
  .openapi('CompanyDetails');
const CompanyOut = z.record(z.string(), z.string());

const json = <T extends z.ZodType>(schema: T, description: string) => ({
  description,
  content: { 'application/json': { schema } },
});
const body = <T extends z.ZodType>(schema: T) => ({
  body: { required: true, content: { 'application/json': { schema } } },
});

const publicLayout = createRoute({
  method: 'get',
  path: '/site/home-layout',
  tags: ['content'],
  summary: 'The home layout for a city (its own, else the global one, else the default)',
  request: { query: z.object({ city: CityCode.optional() }) },
  responses: { 200: json(z.object({ layout: Layout }), 'Layout'), ...errorResponses },
});

const publicCompany = createRoute({
  method: 'get',
  path: '/company',
  tags: ['content'],
  summary: 'The company details that are filled in (legal name, CIN, GSTIN, address, grievance officer)',
  responses: { 200: json(z.object({ company: CompanyOut }), 'Company details'), ...errorResponses },
});

const adminLayout = createRoute({
  method: 'get',
  path: '/admin/site/layout',
  tags: ['admin'],
  summary: 'The layout of one scope for editing, with its version and whether a city only inherits it',
  security: [{ bearerAuth: [] }],
  request: { query: z.object({ city: CityCode.optional() }) },
  responses: {
    200: json(
      z.object({ layout: Layout, version: z.number().int().nullable(), inherited: z.boolean() }),
      'Layout',
    ),
    ...errorResponses,
  },
});

const saveLayout = createRoute({
  method: 'put',
  path: '/admin/site/layout',
  tags: ['admin'],
  summary: 'Save the layout (compare-and-set; version null creates). Live at once',
  security: [{ bearerAuth: [] }],
  request: body(
    z
      .object({ city: CityCode.nullable(), layout: Layout, version: VersionInt.nullable() })
      .strict()
      .openapi('AdminLayoutSave'),
  ),
  responses: {
    200: json(z.object({ version: z.number().int(), layout: Layout }), 'Saved'),
    404: json(ErrorSchema, 'Out of scope'),
    409: json(ErrorSchema, 'STALE_SETTING'),
    422: json(ErrorSchema, 'LAYOUT_INVALID (details.problem)'),
    ...errorResponses,
  },
});

const resetLayout = createRoute({
  method: 'post',
  path: '/admin/site/layout/reset',
  tags: ['admin'],
  summary:
    'Remove the saved layout of a scope (a city inherits the global one; the global one is the default)',
  security: [{ bearerAuth: [] }],
  request: body(
    z.object({ city: CityCode.nullable(), version: VersionInt }).strict().openapi('AdminLayoutReset'),
  ),
  responses: {
    200: json(z.object({ ok: z.literal(true) }), 'Reset'),
    404: json(ErrorSchema, 'Out of scope'),
    409: json(ErrorSchema, 'STALE_SETTING'),
    ...errorResponses,
  },
});

const adminCompany = createRoute({
  method: 'get',
  path: '/admin/company',
  tags: ['admin'],
  summary: 'The company details with the version to save against',
  security: [{ bearerAuth: [] }],
  responses: {
    200: json(
      z.object({ details: z.record(z.string(), z.string()), version: z.number().int().nullable() }),
      'Company',
    ),
    ...errorResponses,
  },
});

const saveCompanyRoute = createRoute({
  method: 'put',
  path: '/admin/company',
  tags: ['admin'],
  summary: 'Save the company details (compare-and-set; version null creates). An empty field is not shown',
  security: [{ bearerAuth: [] }],
  request: body(
    z.object({ details: Company, version: VersionInt.nullable() }).strict().openapi('AdminCompanySave'),
  ),
  responses: {
    200: json(z.object({ version: z.number().int(), details: z.record(z.string(), z.string()) }), 'Saved'),
    404: json(ErrorSchema, 'Out of scope'),
    409: json(ErrorSchema, 'STALE_SETTING'),
    422: json(ErrorSchema, 'COMPANY_INVALID (details.field)'),
    ...errorResponses,
  },
});

// Header search destinations (founder 2026-12-02, spec 02): the shape is checked here, the rules (internal paths, both
// titles, known ids, limits) by `cleanSearchNavOverrides` in the repo (422 SEARCH_NAV_INVALID with the problem).
const NavText = z.string().max(200);
const SearchNav = z
  .object({
    entries: z
      .record(
        z.string().max(40),
        z
          .object({
            hidden: z.boolean().optional(),
            titleEn: NavText.optional(),
            titleHi: NavText.optional(),
            keywords: z.array(NavText).max(40).optional(),
          })
          .strict(),
      )
      .refine((r) => Object.keys(r).length <= 100, 'too many entries'),
    custom: z
      .array(
        z
          .object({
            id: z.string().max(40),
            href: NavText,
            titleEn: NavText,
            titleHi: NavText,
            keywords: z.array(NavText).max(40),
            hidden: z.boolean().optional(),
          })
          .strict(),
      )
      .max(40),
  })
  .strict()
  .openapi('SearchDestinations');

const publicSearchNav = createRoute({
  method: 'get',
  path: '/site/search-destinations',
  tags: ['content'],
  summary: "The admin's changes to the header search's Pages results (empty = the built-in list)",
  responses: { 200: json(z.object({ destinations: SearchNav }), 'Destinations'), ...errorResponses },
});

const adminSearchNav = createRoute({
  method: 'get',
  path: '/admin/site/search-destinations',
  tags: ['admin'],
  summary: 'The search destinations document with the version to save against',
  security: [{ bearerAuth: [] }],
  responses: {
    200: json(z.object({ value: SearchNav, version: z.number().int().nullable() }), 'Destinations'),
    ...errorResponses,
  },
});

const saveSearchNavRoute = createRoute({
  method: 'put',
  path: '/admin/site/search-destinations',
  tags: ['admin'],
  summary: 'Save the search destinations (compare-and-set; version null creates). Live at once',
  security: [{ bearerAuth: [] }],
  request: body(
    z
      .object({ value: SearchNav, version: VersionInt.nullable() })
      .strict()
      .openapi('AdminSearchDestinationsSave'),
  ),
  responses: {
    200: json(z.object({ version: z.number().int(), value: SearchNav }), 'Saved'),
    404: json(ErrorSchema, 'Out of scope'),
    409: json(ErrorSchema, 'STALE_SETTING'),
    422: json(ErrorSchema, 'SEARCH_NAV_INVALID (details.problem)'),
    ...errorResponses,
  },
});

/**
 * The site-wide motion switches (founder 2026-12-04; `@mechdost/shared/motion-switches`): which small animations are
 * on. No sign-in, no personal data; the website reads it once per cached render of the locale layout.
 */
const MotionOut = z
  .object(
    Object.fromEntries(MOTION_SWITCH_NAMES.map((n) => [n, z.boolean()])) as Record<
      keyof MotionSwitches,
      z.ZodBoolean
    >,
  )
  .strict()
  .openapi('MotionSwitches');

const publicMotion = createRoute({
  method: 'get',
  path: '/site/motion',
  tags: ['content'],
  summary: 'Which site-wide animations are on (admin switches, default on)',
  responses: { 200: json(z.object({ switches: MotionOut }), 'Motion switches'), ...errorResponses },
});

/**
 * Honest count for the home page (growth item 10; spec 02 "Honest counts"): orders delivered in the city this month, or null when the
 * number is below the admin minimum or switched off. The small number itself is never sent. No sign-in, no personal data.
 */
const publicSocialProof = createRoute({
  method: 'get',
  path: '/site/social-proof',
  tags: ['content'],
  summary:
    'Orders delivered in the city this month (null below the minimum or off), and the two numbers public texts quote',
  request: { query: z.object({ city: CityCode, locale: z.enum(['en', 'hi']).default('en') }) },
  responses: {
    200: json(SocialProofDto, 'Counts that may be shown'),
    ...errorResponses,
  },
});

/**
 * Mechanic mode (founder 2026-12-08, PROPOSED; spec 23 § 4c): the master switch and where a mechanic lands after
 * sign-in. No sign-in, no personal data; the website reads it once per cached render of the locale layout.
 */
const publicMechanicMode = createRoute({
  method: 'get',
  path: '/site/mechanic-mode',
  tags: ['content'],
  summary: 'Is mechanic mode on, and where do mechanics land after sign-in (admin settings)',
  responses: {
    200: json(
      z
        .object({ enabled: z.boolean(), landing: z.enum(['network', 'home']), roadside: z.boolean() })
        .strict()
        .openapi('MechanicMode'),
      'Mechanic mode',
    ),
    ...errorResponses,
  },
});

/**
 * Support hours (founder 2026-12-20: "9 am to 9 pm, every day", shown to customers): the two admin settings the first-reply
 * clock already uses, as minutes after IST midnight. No sign-in, no personal data; the website formats them in the visitor's
 * language in the footer and on the support pages.
 */
const publicSupportHours = createRoute({
  method: 'get',
  path: '/site/support-hours',
  tags: ['content'],
  summary: 'When support is open, minutes after IST midnight, every day (admin settings)',
  responses: {
    200: json(
      z
        .object({ startMinute: z.number().int(), endMinute: z.number().int() })
        .strict()
        .openapi('SupportHours'),
      'Support hours',
    ),
    ...errorResponses,
  },
});

/** Public reads: cacheable for a minute in browsers, five at the CDN. */
const cacheable = 'public, max-age=60, s-maxage=300, stale-while-revalidate=600';

export function siteConfigPublicRoutes(deps: AppDeps) {
  const app = new OpenAPIHono<AppEnv>({ defaultHook: validationHook });
  return app
    .openapi(publicLayout, async (c) => {
      const code = c.req.valid('query').city;
      const cityId = code ? await cityIdByCode(deps.db, code) : null;
      const layout = await getHomeLayout(deps.db, cityId);
      c.header('Cache-Control', cacheable);
      return c.json({ layout }, 200);
    })
    .openapi(publicCompany, async (c) => {
      const { details } = await getCompany(deps.db);
      c.header('Cache-Control', cacheable);
      return c.json(
        { company: Object.fromEntries(Object.entries(details).filter(([, v]) => v !== '')) },
        200,
      );
    })
    .openapi(publicSearchNav, async (c) => {
      const { value } = await getSearchNav(deps.db);
      c.header('Cache-Control', cacheable);
      return c.json({ destinations: value }, 200);
    })
    .openapi(publicMotion, async (c) => {
      const values = await Promise.all(
        MOTION_SWITCH_NAMES.map((n) => globalFlagSetting(deps.db, MOTION_SWITCHES[n])),
      );
      const switches = Object.fromEntries(
        MOTION_SWITCH_NAMES.map((n, i) => [n, values[i] !== false]),
      ) as MotionSwitches;
      c.header('Cache-Control', cacheable);
      return c.json({ switches }, 200);
    })
    .openapi(publicMechanicMode, async (c) => {
      const [enabled, landingNetwork, roadside] = await Promise.all([
        globalFlagSetting(deps.db, MECHANIC_MODE_KEYS.enabled),
        globalFlagSetting(deps.db, MECHANIC_MODE_KEYS.landingNetwork),
        mechanicsRoadsideOnAnywhere(deps.db),
      ]);
      c.header('Cache-Control', cacheable);
      return c.json(
        { enabled, landing: landingNetwork ? ('network' as const) : ('home' as const), roadside },
        200,
      );
    })
    .openapi(publicSocialProof, async (c) => {
      const { city, locale } = c.req.valid('query');
      const [ordersThisMonth, promises] = await Promise.all([
        ordersDeliveredThisMonth(deps.db, { cityCode: city, locale }),
        publicPromises(deps.db, city),
      ]);
      c.header('Cache-Control', cacheable);
      return c.json({ ordersThisMonth, ...promises }, 200);
    })
    .openapi(publicSupportHours, async (c) => {
      const { hours } = await supportSla(deps.db);
      c.header('Cache-Control', cacheable);
      return c.json(sanitiseHours(hours), 200);
    });
}

export function siteConfigAdminRoutes(deps: AppDeps, cache: SessionCache) {
  const app = new OpenAPIHono<AppEnv>({ defaultHook: validationHook });
  const guard = (
    prefix: string,
    read: 'content:write' | 'settings:read',
    write: 'content:publish' | 'settings:write',
  ) => {
    app.use(prefix, authenticate(deps, cache));
    app.use(
      prefix,
      rateLimit(deps.rateLimiter, RATE_RULES.apiPerUser, (c) => c.get('auth').user.id),
    );
    app.use(prefix, requireVerified);
    app.use(prefix, requirePermission(read));
    app.on(['PUT', 'POST'], prefix, requirePermission(write));
  };
  guard('/admin/site/*', 'content:write', 'content:publish'); // one pattern per prefix (L54)
  guard('/admin/company/*', 'settings:read', 'settings:write');

  return app
    .openapi(adminLayout, async (c) => {
      const cityId = await scopedCity(deps, c, c.req.valid('query').city, 'content:write');
      return c.json(await getHomeLayoutForAdmin(deps.db, cityId), 200);
    })
    .openapi(saveLayout, async (c) => {
      const b = c.req.valid('json');
      const cityId = await scopedCity(deps, c, b.city, 'content:publish');
      const saved = await saveHomeLayout(deps.db, {
        cityId,
        layout: b.layout,
        expectedVersion: b.version,
        staffUserId: c.get('auth').user.id,
      });
      await revalidateWeb(deps, ['site-layout']);
      return c.json(saved, 200);
    })
    .openapi(resetLayout, async (c) => {
      const b = c.req.valid('json');
      const cityId = await scopedCity(deps, c, b.city, 'content:publish');
      await resetHomeLayout(deps.db, {
        cityId,
        expectedVersion: b.version,
        staffUserId: c.get('auth').user.id,
      });
      await revalidateWeb(deps, ['site-layout']);
      return c.json({ ok: true as const }, 200);
    })
    .openapi(adminSearchNav, async (c) => {
      await scopedCity(deps, c, null, 'content:write'); // one whole-site document: all-cities grant only
      return c.json(await getSearchNav(deps.db), 200);
    })
    .openapi(saveSearchNavRoute, async (c) => {
      const b = c.req.valid('json');
      await scopedCity(deps, c, null, 'content:publish');
      const saved = await saveSearchNav(deps.db, {
        value: b.value,
        expectedVersion: b.version,
        staffUserId: c.get('auth').user.id,
      });
      await revalidateWeb(deps, ['site-layout']);
      return c.json(saved, 200);
    })
    .openapi(adminCompany, async (c) => {
      await scopedCity(deps, c, null, 'settings:read'); // all-cities grant only
      return c.json(await getCompany(deps.db), 200);
    })
    .openapi(saveCompanyRoute, async (c) => {
      const b = c.req.valid('json');
      await scopedCity(deps, c, null, 'settings:write');
      const saved = await saveCompany(deps.db, {
        details: b.details,
        expectedVersion: b.version,
        staffUserId: c.get('auth').user.id,
      });
      await revalidateWeb(deps, ['company']);
      return c.json(saved, 200);
    });
}
