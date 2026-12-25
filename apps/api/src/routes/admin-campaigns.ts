import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi';
import type { Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import {
  buildCustomerList,
  campaignDetail,
  campaignPictures,
  cityScopeFrom,
  createCampaign,
  editCampaign,
  linksReport,
  listCampaigns,
  moveCampaign,
  queueCampaignTest,
  startedCampaignLinks,
  ValidationError,
} from '@mechdost/db/repo';
import {
  CAMPAIGN_ACTIONS,
  CampaignActionDto,
  CampaignCreateDto,
  CampaignDetailDto,
  CampaignEditDto,
  CampaignListDto,
  CampaignResultsDto,
  CampaignTestDto,
  type CampaignResults,
} from '@mechdost/shared/admin-campaigns-api';
import type { LinksReport } from '@mechdost/shared/admin-links-api';
import { ANALYTICS_MAX_DAYS, resolveAnalyticsRange, shiftDate } from '@mechdost/shared/analytics-range';
import { istDateString } from '@mechdost/shared/time';
import { linkKey } from '@mechdost/shared/tracked-links';
import type { SessionCache } from '../auth/session-cache';
import { Forbidden } from '../errors';
import { authenticate, requirePermission, requireVerified } from '../middleware/auth';
import { rateLimit, RATE_RULES } from '../middleware/rate-limit';
import { campaignHealth, pictureReady } from '../notify/wa-campaigns';
import { TtlCache } from '../ttl-cache';
import type { AppDeps, AppEnv } from '../types';
import { validationHook } from '../validation';
import { errorResponses, ErrorSchema } from './schemas';

/**
 * Admin → Notifications → Campaigns (founder 2026-12-25; spec 08, spec 13 "WhatsApp campaigns"). Owners only: a campaign writes to numbers
 * people gave us, so it takes the permission to read contact details in full (`customers:read_pii`) AND the one for notifications
 * (`notifications:manage`), both for every city. Everybody else gets 403 with nothing in it. Answers hold counts and codes, never a number,
 * and are never kept by a cache.
 */
const NEEDED = ['customers:read_pii', 'notifications:manage'] as const;

const Id = z.object({ id: z.uuid().openapi({ param: { name: 'id', in: 'path' } }) });
const Version = z.object({ version: z.number().int() });
const json = <T extends z.ZodType>(schema: T, description: string) => ({
  description,
  content: { 'application/json': { schema } },
});
const body = <T extends z.ZodType>(schema: T) => ({
  required: true,
  content: { 'application/json': { schema } },
});
const common = { tags: ['admin'], security: [{ bearerAuth: [] }] };
const refusals = {
  409: json(ErrorSchema, 'Someone changed it meanwhile, or it cannot do that now'),
  422: json(ErrorSchema, 'Not possible, with the reason as a code'),
  ...errorResponses,
};

const listRoute = createRoute({
  ...common,
  method: 'get',
  path: '/admin/campaigns',
  summary: 'WhatsApp campaigns with their counts, the messages they may send and what a new one starts with',
  responses: { 200: json(CampaignListDto, 'Campaigns'), ...errorResponses },
});
const newRoute = createRoute({
  ...common,
  method: 'post',
  path: '/admin/campaigns',
  summary: 'Make a campaign as a draft; nothing is sent',
  request: { body: body(CampaignCreateDto) },
  responses: { 201: json(Version.extend({ id: z.uuid(), key: z.string() }), 'Made'), ...refusals },
});
const resultsRoute = createRoute({
  ...common,
  method: 'get',
  path: '/admin/campaigns/results',
  summary:
    'What the button of each started campaign brought, from the Links report (at most the last 180 days)',
  responses: { 200: json(CampaignResultsDto, 'Results'), ...errorResponses },
});
const detailRoute = createRoute({
  ...common,
  method: 'get',
  path: '/admin/campaigns/{id}',
  summary: 'One campaign: counts, the message in both languages, cost, reasons and history',
  request: { params: Id },
  responses: { 200: json(CampaignDetailDto, 'Campaign'), ...errorResponses },
});
const editRoute = createRoute({
  ...common,
  method: 'patch',
  path: '/admin/campaigns/{id}',
  summary: 'Change the size of a batch, the hours and the days without messages',
  request: { params: Id, body: body(CampaignEditDto) },
  responses: { 200: json(Version, 'Saved'), ...refusals },
});
const testRoute = createRoute({
  ...common,
  method: 'post',
  path: '/admin/campaigns/{id}/test',
  summary: 'Send the message once to your own confirmed number',
  request: { params: Id, body: body(CampaignTestDto) },
  responses: { 200: json(z.object({ ok: z.literal(true) }), 'Queued'), ...refusals },
});
const actionRoute = createRoute({
  ...common,
  method: 'post',
  path: '/admin/campaigns/{id}/{action}',
  summary: 'Make the list of customers, start, pause, resume or end a campaign',
  request: {
    params: Id.extend({
      action: z.enum(CAMPAIGN_ACTIONS).openapi({ param: { name: 'action', in: 'path' } }),
    }),
    body: body(CampaignActionDto),
  },
  responses: { 200: json(Version, 'Done'), ...refusals },
});

const RESULTS_TTL_MS = 120_000;

export function adminCampaignRoutes(deps: AppDeps, cache: SessionCache) {
  const app = new OpenAPIHono<AppEnv>({ defaultHook: validationHook });
  const reports = new TtlCache<LinksReport>(RESULTS_TTL_MS, 5);
  const user = (c: Context<AppEnv>) => c.get('auth').user.id;
  const health =
    deps.campaigns?.health ??
    (deps.config.whatsapp ? campaignHealth(deps.config.whatsapp) : () => Promise.resolve(null));
  const everyCity = createMiddleware<AppEnv>(async (c, next) => {
    if (NEEDED.some((permission) => !cityScopeFrom(c.get('auth').grants, permission).all)) throw Forbidden();
    await next();
    c.header('Cache-Control', 'no-store');
  });
  for (const path of ['/admin/campaigns', '/admin/campaigns/*']) {
    app.use(path, authenticate(deps, cache));
    app.use(path, rateLimit(deps.rateLimiter, RATE_RULES.apiPerUser, user));
    app.use(path, requireVerified);
    for (const permission of NEEDED) app.use(path, requirePermission(permission));
    app.use(path, everyCity);
  }
  app.use('/admin/campaigns/:id/test', rateLimit(deps.rateLimiter, RATE_RULES.campaignTest, user));

  return app
    .openapi(listRoute, async (c) => c.json(await listCampaigns(deps.db), 200))
    .openapi(newRoute, async (c) =>
      c.json(await createCampaign(deps.db, { input: c.req.valid('json'), staffUserId: user(c) }), 201),
    )
    .openapi(resultsRoute, async (c) => c.json(await results(), 200))
    .openapi(detailRoute, async (c) =>
      c.json(
        await campaignDetail(
          deps.db,
          c.req.valid('param').id,
          new Date(),
          (await health())?.tierLimit ?? null,
        ),
        200,
      ),
    )
    .openapi(editRoute, async (c) => {
      const { id } = c.req.valid('param');
      return c.json(await editCampaign(deps.db, { ...c.req.valid('json'), id, staffUserId: user(c) }), 200);
    })
    .openapi(testRoute, async (c) => {
      const { language } = c.req.valid('json');
      await queueCampaignTest(deps.db, {
        id: c.req.valid('param').id,
        language,
        staffUserId: user(c),
        now: new Date(),
      });
      return c.json({ ok: true as const }, 200);
    })
    .openapi(actionRoute, async (c) => {
      const { id, action } = c.req.valid('param');
      const { version: seen } = c.req.valid('json');
      const staffUserId = user(c);
      if (action === 'pause' || action === 'stop') {
        const { version } = await moveCampaign(deps.db, { id, action, staffUserId, now: new Date() });
        return c.json({ version }, 200);
      }
      if (seen === undefined)
        throw new ValidationError('Say which version of the campaign you saw', 'CAMPAIGN_VERSION');
      if (action === 'start' && !(await picturesReady(id)))
        throw new ValidationError('The picture of the message is not on the site yet', 'CAMPAIGN_PICTURE');
      const { version } =
        action === 'build'
          ? await buildCustomerList(deps.db, { id, version: seen, staffUserId })
          : await moveCampaign(deps.db, { id, action, version: seen, staffUserId, now: new Date() });
      return c.json({ version }, 200);
    });

  /** WhatsApp fetches the picture itself, from our site: one HEAD for each language somebody on the list still needs. */
  async function picturesReady(id: string): Promise<boolean> {
    const images = await campaignPictures(deps.db, id);
    const ready = await Promise.all(
      images.map((url) =>
        deps.campaigns?.pictureReady ? deps.campaigns.pictureReady(url) : pictureReady(url),
      ),
    );
    return ready.every(Boolean);
  }

  /** The Links report from the first start on, read once for all campaigns; two campaigns with one message share its link. */
  async function results(): Promise<CampaignResults> {
    const links = await startedCampaignLinks(deps.db);
    const [first] = links;
    if (!first) return { from: null, items: [] };
    const now = new Date();
    const oldest = shiftDate(istDateString(now), 1 - ANALYTICS_MAX_DAYS);
    const started = istDateString(first.startedAt);
    const range = resolveAnalyticsRange({ from: started < oldest ? oldest : started }, now);
    if (!range.ok) return { from: null, items: [] };
    const report = await reports.getOrLoad(`${range.fromDate}:${range.toDate}`, () =>
      linksReport(deps.db, { range }),
    );
    const found = new Map(report.links.map((l) => [linkKey(l), l]));
    return {
      from: range.fromDate,
      items: links.map(({ id, ...tags }) => {
        const l = found.get(linkKey(tags));
        return {
          id,
          visits: l?.visits ?? 0,
          visitors: l?.visitors ?? 0,
          signUps: l?.signUps ?? 0,
          mechanicApplications: l?.goals.mechanic_application ?? 0,
          orders: l?.orders ?? 0,
        };
      }),
    };
  }
}
