/**
 * Area leaderboard and Ustaad of the Month, member side (founder 2026-12-08; spec 23 § 9.7, § 9.8). Boards are
 * city-scoped (a staff reader only inside their city scope, 404 otherwise), ranked lists cached a minute per instance
 * (`board-cache.ts`), blocked members removed per viewer after the cache. The winner's consent answer is the member's
 * own (actor-scoped, versioned). Reads 120 a minute per member, the consent answer 30 per 10 minutes.
 */
import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi';
import type { Context } from 'hono';
import {
  answerUstaadMonthConsent,
  myUstaadMonthAward,
  ustaadAreaOfPin,
  ustaadBlockedIdsOf,
  ustaadBoardCities,
  ustaadBoardSettings,
  ustaadBoardStillListed,
  ustaadBoardViewerPlace,
  ustaadCityByCode,
  ustaadMemberCards,
  ustaadMemberPin,
  ustaadMonthSettings,
  ustaadMonthWinners,
  ustaadStaffHomeCity,
  type CityRef,
} from '@mechdost/db/repo';
import {
  BoardCitiesDto,
  BoardDto,
  BoardQueryDto,
  MemberMonthBadgesDto,
  MonthConsentBodyDto,
  MonthHistoryDto,
  MonthHistoryQueryDto,
  MyMonthAwardDto,
  type Board,
} from '@mechdost/shared/ustaad/dto/recognition';
import { MemberIdParamDto } from '@mechdost/shared/ustaad/dto/social';
import { istMonthOf, sliceBoard } from '@mechdost/shared/ustaad/recognition';
import { ApiError } from '../../errors';
import { requireUstaadMember, ustaadStaffViewerOf } from '../../middleware/ustaad-member';
import { rateLimit } from '../../middleware/rate-limit';
import { USTAAD_RATE_RULES } from '../../rate-limit/ustaad-rules';
import type { AppDeps, AppEnv } from '../../types';
import { validationHook } from '../../validation';
import { cachedUstaadBoard } from '../../ustaad/board-cache';
import { errorResponses } from '../schemas';
import { json } from '../service-schemas';
import { onUstaadPaths, ustaadActor } from './social';

const sec = [{ bearerAuth: [] }];
const tags = ['ustaad'];
const PAGE = 20;
const AwardId = z.object({ id: z.uuid().openapi({ param: { name: 'id', in: 'path' } }) });

const r = {
  board: createRoute({
    method: 'get',
    path: '/ustaad/leaderboard',
    tags,
    security: sec,
    summary: 'Top Ustaads of a city or area, this month or all time; the viewer’s own place (20 a page)',
    request: { query: BoardQueryDto },
    responses: { 200: json(BoardDto, 'Board'), ...errorResponses },
  }),
  cities: createRoute({
    method: 'get',
    path: '/ustaad/leaderboard/cities',
    tags,
    security: sec,
    summary: 'Cities with network members (the board’s city tabs), from data',
    responses: { 200: json(BoardCitiesDto, 'Cities'), ...errorResponses },
  }),
  winners: createRoute({
    method: 'get',
    path: '/ustaad/month/winners',
    tags,
    security: sec,
    summary: 'Past Ustaads of the Month, newest first; names and photos only with the winner’s consent',
    request: { query: MonthHistoryQueryDto },
    responses: { 200: json(MonthHistoryDto, 'Winners'), ...errorResponses },
  }),
  memberAwards: createRoute({
    method: 'get',
    path: '/ustaad/members/{memberId}/month-awards',
    tags,
    security: sec,
    summary: 'The months a member was Ustaad of the Month (the badge on their card)',
    request: { params: MemberIdParamDto },
    responses: { 200: json(MemberMonthBadgesDto, 'Months'), ...errorResponses },
  }),
  mine: createRoute({
    method: 'get',
    path: '/ustaad/me/month-award',
    tags,
    security: sec,
    summary: 'My latest Ustaad of the Month award and my answer about showing my name',
    responses: { 200: json(MyMonthAwardDto, 'Award'), ...errorResponses },
  }),
  consent: createRoute({
    method: 'put',
    path: '/ustaad/me/month-award/{id}/consent',
    tags,
    security: sec,
    summary: 'Yes or no to showing my name and photo (DPDP purpose ustaad_public_recognition)',
    request: {
      params: AwardId,
      body: { content: { 'application/json': { schema: MonthConsentBodyDto } }, required: true },
    },
    responses: { 200: json(MyMonthAwardDto, 'Award'), ...errorResponses },
  }),
};

const cityRef = (c: CityRef) => ({ code: c.code, name: c.name, nameHi: c.nameHi });

export function ustaadRecognitionRoutes(deps: AppDeps) {
  const app = new OpenAPIHono<AppEnv>({ defaultHook: validationHook });
  const userKey = (c: Context<AppEnv>) => c.get('auth').user.id;
  const prefixes = ['/ustaad/leaderboard', '/ustaad/month', '/ustaad/me/month-award'];
  app.use('/ustaad/*', onUstaadPaths(prefixes, requireUstaadMember(deps)));
  app.use('/ustaad/members/:memberId/month-awards', requireUstaadMember(deps));
  app.on(
    'GET',
    [
      '/ustaad/leaderboard',
      '/ustaad/leaderboard/cities',
      '/ustaad/month/winners',
      '/ustaad/me/month-award',
      '/ustaad/members/:memberId/month-awards',
    ],
    rateLimit(deps.rateLimiter, USTAAD_RATE_RULES.memberReads, userKey),
  );
  app.on(
    'PUT',
    '/ustaad/me/month-award/*',
    rateLimit(deps.rateLimiter, USTAAD_RATE_RULES.membershipWrites, userKey),
  );

  const boardOn = async () => {
    const s = await ustaadBoardSettings(deps.db);
    if (!s.enabled) throw new ApiError(404, 'USTAAD_BOARD_OFF', 'The board is switched off');
    return s;
  };
  const monthOn = async () => {
    if (!(await ustaadMonthSettings(deps.db)).enabled)
      throw new ApiError(404, 'USTAAD_MONTH_OFF', 'Ustaad of the Month is switched off');
  };

  return app
    .openapi(r.board, async (c) => {
      const s = await boardOn();
      const q = c.req.valid('query');
      const staff = ustaadStaffViewerOf(c);
      const member = staff ? null : (c.get('ustaadMember') ?? null);
      const city = q.city
        ? await ustaadCityByCode(deps.db, q.city, staff?.scope)
        : staff
          ? await cityOfId(await ustaadStaffHomeCity(deps.db, staff.scope))
          : await ustaadCityByCode(deps.db, member?.cityCode ?? '');
      const wantsMine = q.pin === 'mine';
      const pincode = wantsMine
        ? member
          ? await ustaadMemberPin(deps.db, member.id)
          : null
        : (q.pin ?? null);
      const areaMissing = wantsMine && pincode === null;
      const month = istMonthOf(new Date());
      const key = { cityId: city.id, period: q.period, month, pincode };
      const ranked = await cachedUstaadBoard(deps.db, key, s.minHunar);
      const blocked = member ? await ustaadBlockedIdsOf(deps.db, member.id) : new Set<string>();
      const listed = ranked.slice(0, s.size).filter((x) => !blocked.has(x.memberId));
      const page = sliceBoard(listed, q.cursor, PAGE);
      // The ranked list is cached a minute: re-check the page's members (and the viewer) now, so a withdrawn consent,
      // a ban or a restriction drops them at once (security review 2026-12-08).
      const still = await ustaadBoardStillListed(deps.db, [
        ...page.items.map((x) => x.memberId),
        ...(member ? [member.id] : []),
      ]);
      const cards = await ustaadMemberCards(
        deps.db,
        page.items.filter((x) => still.has(x.memberId)).map((x) => x.memberId),
      );
      let me: Board['me'] = null;
      if (member) {
        const hit = still.has(member.id) ? ranked.find((x) => x.memberId === member.id) : undefined;
        me = hit
          ? { rank: hit.rank, hunar: hit.points, reason: null }
          : { rank: null, ...(await ustaadBoardViewerPlace(deps.db, member.id, key, s.minHunar)) };
      }
      const area = pincode ? await ustaadAreaOfPin(deps.db, city.id, pincode) : null;
      c.header('Cache-Control', 'private, max-age=30');
      return c.json(
        {
          period: q.period,
          month: q.period === 'month' ? month : null,
          city: cityRef(city),
          area: pincode && area ? { pin: pincode, label: area.label, labelHi: area.labelHi } : null,
          items: page.items.flatMap((x) => {
            const card = cards.get(x.memberId);
            return card ? [{ rank: x.rank, hunar: x.points, member: card }] : [];
          }),
          nextCursor: page.nextCursor,
          me,
          minHunar: s.minHunar,
          areaMissing,
        },
        200,
      );
    })
    .openapi(r.cities, async (c) => {
      await boardOn();
      const staff = ustaadStaffViewerOf(c);
      const all = await ustaadBoardCities(deps.db);
      const items = staff ? all.filter((x) => staff.scope.all || staff.scope.cityIds.includes(x.id)) : all;
      const mine = staff ? null : (c.get('ustaadMember')?.cityCode ?? null);
      c.header('Cache-Control', 'private, max-age=300');
      return c.json(
        { items: items.map(cityRef), mine: items.find((x) => x.code === mine)?.code ?? null },
        200,
      );
    })
    .openapi(r.winners, async (c) => {
      await monthOn();
      const q = c.req.valid('query');
      const staff = ustaadStaffViewerOf(c);
      const city = q.city ? await ustaadCityByCode(deps.db, q.city, staff?.scope) : null;
      c.header('Cache-Control', 'private, max-age=60');
      return c.json(await ustaadMonthWinners(deps.db, { cityId: city?.id ?? null, cursor: q.cursor }), 200);
    })
    .openapi(r.memberAwards, async (c) => {
      await monthOn();
      const { memberId } = c.req.valid('param');
      // Security review 2026-12-08: someone else's filter sees only the wins the winner agreed to show; the member
      // and staff readers see all (the badge on the member's own card shows every month).
      const self = c.get('ustaadMember')?.id === memberId;
      const publicOnly = !self && !ustaadStaffViewerOf(c);
      const out = await ustaadMonthWinners(deps.db, { memberId, publicOnly }, 24);
      return c.json({ items: out.items.map((w) => ({ month: w.month, city: w.city })) }, 200);
    })
    .openapi(r.mine, async (c) => {
      c.header('Cache-Control', 'private, no-store');
      return c.json(await myUstaadMonthAward(deps.db, ustaadActor(c).memberId), 200);
    })
    .openapi(r.consent, async (c) => {
      const out = await answerUstaadMonthConsent(
        deps.db,
        ustaadActor(c),
        c.req.valid('param').id,
        c.req.valid('json'),
      );
      return c.json(out, 200);
    });

  async function cityOfId(id: string): Promise<CityRef> {
    const all = await ustaadBoardCities(deps.db);
    const hit = all.find((x) => x.id === id);
    if (hit) return hit;
    throw new ApiError(404, 'NOT_FOUND', 'Not found');
  }
}
