/**
 * The member's own lists on Me (founder 2026-11-30, spec 23 § 21z.7): `GET /ustaad/me/posts` (my posts, questions and
 * answers with status and counts) and `GET /ustaad/me/reactions` (live posts I liked or marked kaam ka). Members only
 * (`requireUstaadMember`: 404 for anyone else); the member comes from the session, so another member's lists can never
 * be asked for. Reads share the member-read rate rule. Deleting a post stays `DELETE /ustaad/posts/{id}`.
 */
import { createRoute, OpenAPIHono } from '@hono/zod-openapi';
import type { Context } from 'hono';
import { listUstaadMyContent, listUstaadMyReactions } from '@mechdost/db/repo';
import { FeedPageDto } from '@mechdost/shared/ustaad/dto/feed';
import { MyContentPageDto, MyContentQueryDto, MyReactionsQueryDto } from '@mechdost/shared/ustaad/dto/mine';
import { ApiError } from '../../errors';
import { requireUstaadMember } from '../../middleware/ustaad-member';
import { rateLimit } from '../../middleware/rate-limit';
import { USTAAD_RATE_RULES } from '../../rate-limit/ustaad-rules';
import type { AppDeps, AppEnv } from '../../types';
import { validationHook } from '../../validation';
import { errorResponses } from '../schemas';
import { json } from '../service-schemas';

const sec = [{ bearerAuth: [] }];

const myPosts = createRoute({
  method: 'get',
  path: '/ustaad/me/posts',
  tags: ['ustaad'],
  summary:
    'My posts, questions and answers, newest first, with status (live, held, removed + reason) and counts',
  security: sec,
  request: { query: MyContentQueryDto },
  responses: { 200: json(MyContentPageDto, 'My items'), ...errorResponses },
});
const myReactions = createRoute({
  method: 'get',
  path: '/ustaad/me/reactions',
  tags: ['ustaad'],
  summary: 'Live posts I liked (type=like) or marked kaam ka (type=useful), newest reaction first',
  security: sec,
  request: { query: MyReactionsQueryDto },
  responses: { 200: json(FeedPageDto, 'Posts'), ...errorResponses },
});

export function ustaadMineRoutes(deps: AppDeps) {
  const app = new OpenAPIHono<AppEnv>({ defaultHook: validationHook });
  const userKey = (c: Context<AppEnv>) => c.get('auth').user.id;
  for (const path of ['/ustaad/me/posts', '/ustaad/me/reactions']) {
    app.use(path, requireUstaadMember(deps));
    app.use(path, rateLimit(deps.rateLimiter, USTAAD_RATE_RULES.memberReads, userKey));
  }
  const actor = (c: Context<AppEnv>) => {
    const member = c.get('ustaadMember');
    if (!member) throw new ApiError(404, 'NOT_FOUND', 'Not found');
    return { userId: c.get('auth').user.id, memberId: member.id };
  };
  return app
    .openapi(myPosts, async (c) =>
      c.json(await listUstaadMyContent(deps.db, actor(c), c.req.valid('query')), 200),
    )
    .openapi(myReactions, async (c) =>
      c.json(await listUstaadMyReactions(deps.db, actor(c), c.req.valid('query')), 200),
    );
}
