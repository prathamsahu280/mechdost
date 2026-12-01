/**
 * The member's own lists on Me (founder 2026-11-30, spec 23 § 21z.8): `GET /ustaad/me/posts` (my posts, questions and
 * answers with status and counts) and `GET /ustaad/me/reactions` (live posts I liked or marked kaam ka). Members only
 * (`requireUstaadMember`: 404 for anyone else); the member comes from the session, so another member's lists can never
 * be asked for. Reads share the member-read rate rule. Deleting a post stays `DELETE /ustaad/posts/{id}`.
 *
 * Editing my own words (founder 2026-12-01, Q-U-MINE1, spec 23 § 21z.9): `GET /ustaad/me/posts/{id}` loads the full
 * current words, `PATCH /ustaad/me/posts/{id}` saves them (post, question or answer; the kind is in the body). Another
 * member's id is a 404; a stale `version` is a 409; writes share the member-write rate rule.
 */
import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi';
import type { Context } from 'hono';
import {
  editUstaadContent,
  listUstaadMyContent,
  listUstaadMyReactions,
  loadEditableUstaadContent,
} from '@mechdost/db/repo';
import { EditableContentDto, EditContentDto, EditResultDto } from '@mechdost/shared/ustaad/dto/edit';
import { FeedPageDto } from '@mechdost/shared/ustaad/dto/feed';
import { MyContentPageDto, MyContentQueryDto, MyReactionsQueryDto } from '@mechdost/shared/ustaad/dto/mine';
import { ApiError } from '../../errors';
import { requireUstaadMember } from '../../middleware/ustaad-member';
import { rateLimit } from '../../middleware/rate-limit';
import { USTAAD_RATE_RULES } from '../../rate-limit/ustaad-rules';
import type { AppDeps, AppEnv } from '../../types';
import { validationHook } from '../../validation';
import { errorResponses } from '../schemas';
import { body, conflict, json } from '../service-schemas';

const sec = [{ bearerAuth: [] }];
const ItemId = z.object({ id: z.uuid().openapi({ param: { name: 'id', in: 'path' } }) });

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

const editableGet = createRoute({
  method: 'get',
  path: '/ustaad/me/posts/{id}',
  tags: ['ustaad'],
  summary: 'The full current words of one of my posts, questions or answers, for the edit form',
  security: sec,
  request: { params: ItemId },
  responses: { 200: json(EditableContentDto, 'Editable words'), ...errorResponses },
});
const editablePatch = createRoute({
  method: 'patch',
  path: '/ustaad/me/posts/{id}',
  tags: ['ustaad'],
  summary:
    'Edit my own post, question or answer (text only; same first pass as a new one; old words kept; 409 when stale)',
  security: sec,
  request: { params: ItemId, body: body(EditContentDto) },
  responses: { 200: json(EditResultDto, 'Edited'), ...conflict, ...errorResponses },
});

export function ustaadMineRoutes(deps: AppDeps) {
  const app = new OpenAPIHono<AppEnv>({ defaultHook: validationHook });
  const userKey = (c: Context<AppEnv>) => c.get('auth').user.id;
  for (const path of ['/ustaad/me/posts', '/ustaad/me/reactions']) {
    app.use(path, requireUstaadMember(deps));
    app.use(path, rateLimit(deps.rateLimiter, USTAAD_RATE_RULES.memberReads, userKey));
  }
  app.use('/ustaad/me/posts/:id', requireUstaadMember(deps));
  app.on('GET', '/ustaad/me/posts/:id', rateLimit(deps.rateLimiter, USTAAD_RATE_RULES.memberReads, userKey));
  app.on(
    'PATCH',
    '/ustaad/me/posts/:id',
    rateLimit(deps.rateLimiter, USTAAD_RATE_RULES.membershipWrites, userKey),
  );
  const actor = (c: Context<AppEnv>) => {
    const member = c.get('ustaadMember');
    if (!member) throw new ApiError(404, 'NOT_FOUND', 'Not found');
    return { userId: c.get('auth').user.id, memberId: member.id };
  };
  return app
    .openapi(myPosts, async (c) =>
      c.json(await listUstaadMyContent(deps.db, actor(c), c.req.valid('query')), 200),
    )
    .openapi(editableGet, async (c) =>
      c.json(await loadEditableUstaadContent(deps.db, actor(c), c.req.valid('param').id), 200),
    )
    .openapi(editablePatch, async (c) =>
      c.json(await editUstaadContent(deps.db, actor(c), c.req.valid('param').id, c.req.valid('json')), 200),
    )
    .openapi(myReactions, async (c) =>
      c.json(await listUstaadMyReactions(deps.db, actor(c), c.req.valid('query')), 200),
    );
}
