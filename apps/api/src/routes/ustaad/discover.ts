/**
 * Ustaad Discover routes (spec 23 § 8 "Discover", § 9.4, SR-37; workstream D2): people ranked by helpfulness (20 a
 * page, cursor only, no total, `discover.profiles_per_day` a day in the repository), popular tags and top posts of the
 * week, trending tags (per-city cache). Search 60 a minute per member. Distance bands only when `USTAAD_LOCATION_SECRET` is set.
 */
import { createRoute, OpenAPIHono } from '@hono/zod-openapi';
import type { Context } from 'hono';
import {
  discoverUstaadPeople,
  discoverUstaadTags,
  suggestUstaadDiscover,
  ustaadTopPosts,
} from '@mechdost/db/repo';
import {
  DiscoverPageDto,
  DiscoverQueryDto,
  DiscoverSuggestDto,
  DiscoverSuggestQueryDto,
  DiscoverTagsDto,
  TopPostsDto,
  TrendingTagsDto,
  UstaadCityQueryDto,
} from '@mechdost/shared/ustaad/dto/discover';
import { requireUstaadMember, ustaadStaffViewerOf, ustaadViewerOf } from '../../middleware/ustaad-member';
import { ApiError } from '../../errors';
import { rateLimit } from '../../middleware/rate-limit';
import { USTAAD_RATE_RULES } from '../../rate-limit/ustaad-rules';
import type { AppDeps, AppEnv } from '../../types';
import { validationHook } from '../../validation';
import { errorResponses } from '../schemas';
import { json } from '../service-schemas';
import { cachedUstaadTrendingTags } from '../../ustaad/trending-cache';
import { onUstaadPaths } from './social';

const sec = [{ bearerAuth: [] }];
const tags = ['ustaad'];

const r = {
  people: createRoute({
    method: 'get',
    path: '/ustaad/discover',
    tags,
    security: sec,
    summary: 'Find mechanics by name, area, work or level; ranked by helpful and best answers, not followers',
    request: { query: DiscoverQueryDto },
    responses: { 200: json(DiscoverPageDto, 'People'), ...errorResponses },
  }),
  suggest: createRoute({
    method: 'get',
    path: '/ustaad/discover/suggest',
    tags,
    security: sec,
    summary:
      'Autocomplete for the Discover search: up to 6 members by name, 3 work words, 3 tags (40 a minute)',
    request: { query: DiscoverSuggestQueryDto },
    responses: { 200: json(DiscoverSuggestDto, 'Suggestions'), ...errorResponses },
  }),
  tags: createRoute({
    method: 'get',
    path: '/ustaad/discover/tags',
    tags,
    security: sec,
    summary: 'Popular tags in my reach (14 days); staff readers may pick a city in their scope',
    request: { query: UstaadCityQueryDto },
    responses: { 200: json(DiscoverTagsDto, 'Tags'), ...errorResponses },
  }),
  trending: createRoute({
    method: 'get',
    path: '/ustaad/discover/trending-tags',
    tags,
    security: sec,
    summary: 'Trending tags in my city (decayed uses, at least two members; cached 5 minutes per city)',
    responses: { 200: json(TrendingTagsDto, 'Tags'), ...errorResponses },
  }),
  topPosts: createRoute({
    method: 'get',
    path: '/ustaad/discover/top-posts',
    tags,
    security: sec,
    summary:
      'Most saved and liked posts of the week in my city; staff readers may pick a city in their scope',
    request: { query: UstaadCityQueryDto },
    responses: { 200: json(TopPostsDto, 'Posts'), ...errorResponses },
  }),
};

export function ustaadDiscoverRoutes(deps: AppDeps) {
  const app = new OpenAPIHono<AppEnv>({ defaultHook: validationHook });
  const userKey = (c: Context<AppEnv>) => c.get('auth').user.id;
  app.use('/ustaad/*', onUstaadPaths(['/ustaad/discover'], requireUstaadMember(deps)));
  app.on(
    'GET',
    [
      '/ustaad/discover',
      '/ustaad/discover/tags',
      '/ustaad/discover/trending-tags',
      '/ustaad/discover/top-posts',
    ],
    rateLimit(deps.rateLimiter, USTAAD_RATE_RULES.search, userKey),
  );
  app.get('/ustaad/discover/suggest', rateLimit(deps.rateLimiter, USTAAD_RATE_RULES.suggest, userKey));
  /**
   * Security review L3: a staff reader sees at most `staffMemberCards` member cards a day (counted after the page is
   * built, never shown when over; fail closed: the limiter throws when its store cannot answer). Members keep their
   * own Discover caps in the repositories.
   */
  const capStaffCards = async (c: Context<AppEnv>, cards: number) => {
    const staff = ustaadStaffViewerOf(c);
    if (!staff || cards === 0) return;
    const r = await deps.rateLimiter.hit(USTAAD_RATE_RULES.staffMemberCards, staff.userId, cards);
    if (!r.allowed) throw new ApiError(429, 'USTAAD_DAILY_CAP', 'Daily limit reached. Try again tomorrow');
  };
  return app
    .openapi(r.suggest, async (c) => {
      // Typing-time answers differ per member (blocks) and per city: never shared, kept a short while by the browser.
      c.header('Cache-Control', 'private, max-age=30');
      const out = await suggestUstaadDiscover(deps.db, ustaadViewerOf(c), c.req.valid('query'));
      await capStaffCards(c, out.members.length);
      return c.json(out, 200);
    })
    .openapi(r.people, async (c) => {
      const out = await discoverUstaadPeople(deps.db, ustaadViewerOf(c), c.req.valid('query'), {
        distanceSecret: deps.config.ustaadLocationSecret,
      });
      await capStaffCards(c, out.items.length);
      return c.json(out, 200);
    })
    .openapi(r.tags, async (c) => {
      const q = c.req.valid('query');
      return c.json(
        await discoverUstaadTags(deps.db, ustaadViewerOf(c), q.city ? { city: q.city } : {}),
        200,
      );
    })
    .openapi(r.trending, async (c) => {
      const actor = ustaadViewerOf(c);
      // Cached per city for members; a staff reader (Q-U-STAFF1) gets their own key.
      const city = c.get('ustaadMember')?.cityCode ?? `staff-${actor.userId}`;
      return c.json(await cachedUstaadTrendingTags(deps.db, city, actor), 200);
    })
    .openapi(r.topPosts, async (c) => {
      const q = c.req.valid('query');
      return c.json(await ustaadTopPosts(deps.db, ustaadViewerOf(c), q.city ? { city: q.city } : {}), 200);
    });
}
