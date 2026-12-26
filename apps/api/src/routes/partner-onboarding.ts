import { VersionInt } from '@mechdost/shared/version';
import { createHash } from 'node:crypto';
import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi';
import type { Context } from 'hono';
import {
  acceptAgreement,
  approveApplication,
  approveMechanicApplication,
  approveWorkshopApplication,
  cityIdByCode,
  cityScopeFrom,
  createInvite,
  currentLabourPromiseDays,
  currentAgreement,
  decidePriceRequest,
  getApplication,
  listApplications,
  listInvites,
  listPriceRequests,
  mechanicNudgeFor,
  myMechanicApplication,
  recordMechanicNudgeShown,
  myWorkshopApplication,
  NotFoundError,
  findOpenInvite,
  openInvite,
  publishAgreement,
  rejectApplication,
  revokeInvite,
  shopAgreementStatus,
  shopIdsFrom,
  submitMechanicApplication,
  submitPriceRequest,
  submitSellerApplication,
  submitWorkshopApplication,
  withdrawPriceRequest,
} from '@mechdost/db/repo';
import {
  APPLICATION_REJECT_REASONS,
  InviteSchema,
  MechanicApplicationSchema,
  MyMechanicApplicationSchema,
  PRICE_REJECT_REASONS,
  MyWorkshopApplicationSchema,
  SellerApplicationSchema,
  WorkshopApplicationReceivedSchema,
  WorkshopApplicationSchema,
} from '@mechdost/shared/partners';
import { APPLICATION_STATES, PRICE_REQUEST_STATES } from '@mechdost/shared/state';
import { APPROVAL_JOIN_BLOCKS } from '@mechdost/shared/ustaad/approval-join';
import type { SessionCache } from '../auth/session-cache';
import { ApiError } from '../errors';
import { log, safeError } from '../logger';
import { isStaffGrant } from '@mechdost/shared/auth';
import {
  MechanicNudgeResultDto,
  MechanicNudgeShownDto,
  MechanicNudgeViewDto,
} from '@mechdost/shared/ustaad/nudge';
import { authenticate, requirePermission, requireVerified } from '../middleware/auth';
import {
  accountRateLimit,
  enforceRate,
  enforceRateRefundable,
  rateLimit,
  rateLimitRefunding,
} from '../middleware/rate-limit';
import type { RateRule } from '../rate-limit/limiter';
import type { AppDeps, AppEnv } from '../types';
import { validationHook } from '../validation';
import { errorResponses, ErrorSchema } from './schemas';

/**
 * Seller onboarding over HTTP (plan 2026-11-13 Task 4; design `docs/superpowers/specs/2026-11-13-seller-onboarding-design.md`):
 * - public: the application form and the invite link (Turnstile, per-IP limits);
 * - staff: applications (review, approve with the delivery area, reject), invites, the price queue, agreement texts;
 * - shops: price requests and the agreement, under `/shop-onboarding/{shopId}` (own shop only).
 */
const APPLY_PER_IP: RateRule = { name: 'partner_apply_ip', limit: 5, windowSeconds: 3600 };
const INVITE_PER_IP: RateRule = { name: 'partner_invite_ip', limit: 30, windowSeconds: 3600 };
/** Spec: per IP and per phone. Keyed by a hash, so no phone number sits in the limiter store. */
export const APPLY_PER_PHONE: RateRule = {
  name: 'partner_apply_phone',
  limit: 3,
  windowSeconds: 86_400,
  failClosed: true,
};
const phoneKey = (phone: string) => createHash('sha256').update(`partner_apply:${phone}`).digest('hex');

const json = <T extends z.ZodType>(schema: T, description: string) => ({
  description,
  content: { 'application/json': { schema } },
});
const conflict = { 404: json(ErrorSchema, 'Not found'), 409: json(ErrorSchema, 'Changed meanwhile') };
const Loose = z.record(z.string(), z.unknown());
const body = <T extends z.ZodType>(schema: T) => ({
  body: { required: true, content: { 'application/json': { schema } } },
});

/** Keyset paging for the admin and shop lists (final review 2026-11-13, hard rule 7): opaque `nextCursor`. */
export const PageQuery = {
  limit: z.coerce.number().int().min(1).max(100).optional(),
  cursor: z.string().max(200).optional(),
};
interface Keyset {
  createdAt: string;
  id: string;
}
const encodeCursor = (k: Keyset) => Buffer.from(JSON.stringify(k)).toString('base64url');
export function decodeCursor(raw: string | undefined): Keyset | null {
  if (!raw) return null;
  try {
    const v: unknown = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
    const parsed = z
      .object({ createdAt: z.string().max(40), id: z.uuid() })
      .strict()
      .safeParse(v);
    if (parsed.success && !Number.isNaN(Date.parse(parsed.data.createdAt))) return parsed.data;
  } catch {
    // fall through
  }
  throw new ApiError(422, 'INVALID_CURSOR', 'Invalid cursor');
}
export function nextCursorOf(page: { items: readonly { createdAt: Date; id: string }[]; more: boolean }) {
  const last = page.items.at(-1);
  return page.more && last ? encodeCursor({ createdAt: last.createdAt.toISOString(), id: last.id }) : null;
}
export const Page = (name: string) =>
  z.object({ items: z.array(Loose), nextCursor: z.string().nullable() }).openapi(name);

const SubmitBody = z
  .object({ application: Loose, turnstileToken: z.string().min(1).max(2048) })
  .strict()
  .openapi('PartnerApplicationSubmit');
const Token = z.string().regex(/^[A-Za-z0-9_-]{16,64}$/);
const Code = z.string().regex(/^PA-[A-Z]{3}-\d{4}-[0-9A-Z]{6}$/);
const Uuid = z.uuid();
const Coverage = z
  .array(
    z
      .object({
        pincode: z.string().regex(/^[1-9][0-9]{5}$/),
        shippingPaise: z.number().int().min(0).max(50_000),
        leadDays: z.number().int().min(0).max(14),
      })
      .strict(),
  )
  .min(1)
  .max(500);

function keyringOf(deps: AppDeps) {
  if (!deps.keyring) throw new ApiError(503, 'UNAVAILABLE', 'Applications are not available right now');
  return deps.keyring;
}

export async function human(deps: AppDeps, c: Context<AppEnv>, token: string) {
  if (!deps.turnstile) throw new ApiError(503, 'UNAVAILABLE', 'Applications are not available right now');
  let ok: boolean;
  try {
    ok = await deps.turnstile.verify(token, c.get('clientIp'));
  } catch (err) {
    log('error', 'turnstile_unavailable', safeError(err));
    throw new ApiError(503, 'UNAVAILABLE', 'Please try again in a minute');
  }
  if (!ok) throw new ApiError(400, 'TURNSTILE_FAILED', 'Complete the check and try again');
}

function parseApplication(raw: unknown) {
  const parsed = SellerApplicationSchema.safeParse(raw);
  if (!parsed.success)
    throw new ApiError(400, 'APPLICATION_INVALID', 'Check the highlighted fields', {
      fields: [...new Set(parsed.error.issues.map((i) => String(i.path[0] ?? '')))],
    });
  return parsed.data;
}

/** Public: the application form and the invite link. */
export function partnerPublicRoutes(deps: AppDeps) {
  const app = new OpenAPIHono<AppEnv>({ defaultHook: validationHook });
  app.use(
    '/partner-applications',
    rateLimitRefunding(deps.rateLimiter, APPLY_PER_IP, (c) => c.get('clientIp')),
  );
  app.use(
    '/partner-invites/*',
    rateLimit(deps.rateLimiter, INVITE_PER_IP, (c) => c.get('clientIp')),
  );

  app.openapi(
    createRoute({
      method: 'post',
      path: '/partner-applications',
      tags: ['partners'],
      summary: 'Apply as a seller (public; Turnstile)',
      request: body(SubmitBody),
      responses: {
        201: json(z.object({ code: z.string(), status: z.string() }), 'Received'),
        ...errorResponses,
      },
    }),
    async (c) => {
      const b = c.req.valid('json');
      const application = parseApplication(b.application);
      await human(deps, c, b.turnstileToken);
      // A refused application (PIN not served, duplicate GSTIN, bad products) does not use up the phone's tries.
      const r = await enforceRateRefundable(
        c,
        deps.rateLimiter,
        APPLY_PER_PHONE,
        phoneKey(application.phone),
        () => submitSellerApplication(deps.db, { application, source: 'public', keyring: keyringOf(deps) }),
      );
      return c.json(r, 201);
    },
  );

  app.openapi(
    createRoute({
      method: 'get',
      path: '/partner-invites/{token}',
      tags: ['partners'],
      summary: 'What an invite link shows before the form (the phone is masked)',
      request: { params: z.object({ token: Token }) },
      responses: {
        200: json(
          z.object({ name: z.string(), email: z.string(), phoneLast4: z.string(), expiresAt: z.string() }),
          'Open invite',
        ),
        ...conflict,
        ...errorResponses,
      },
    }),
    async (c) => {
      const r = await openInvite(deps.db, c.req.valid('param').token);
      return c.json({ ...r, expiresAt: r.expiresAt.toISOString() }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: 'post',
      path: '/partner-invites/{token}/application',
      tags: ['partners'],
      summary: 'Submit the application of an invited seller (approved on submit)',
      request: { params: z.object({ token: Token }), ...body(SubmitBody) },
      responses: {
        201: json(z.object({ code: z.string(), status: z.string() }), 'Received'),
        ...conflict,
        ...errorResponses,
      },
    }),
    async (c) => {
      const b = c.req.valid('json');
      const token = c.req.valid('param').token;
      await human(deps, c, b.turnstileToken);
      // The invite proves name, email and mobile; the form only shows them (masked phone), so they are taken
      // from the invite, never from the body (final review 2026-11-13). The repository re-reads them locked.
      const invite = await findOpenInvite(deps.db, token);
      const application = parseApplication({
        ...b.application,
        name: invite.name,
        email: invite.email,
        phone: invite.phone,
      });
      const r = await submitSellerApplication(deps.db, {
        application,
        source: 'invite',
        inviteToken: token,
        keyring: keyringOf(deps),
      });
      return c.json(r, 201);
    },
  );
  return app;
}

/** Staff: applications, invites, the price queue and agreement texts. */
export function partnerAdminRoutes(deps: AppDeps, cache: SessionCache) {
  const app = new OpenAPIHono<AppEnv>({ defaultHook: validationHook });
  const prefixes = [
    ['/admin/partner-applications/*', 'applications:review'],
    ['/admin/partner-invites/*', 'partners:write'],
    ['/admin/price-requests/*', 'prices:approve'],
    ['/admin/agreements/*', 'content:write'],
  ] as const;
  for (const [prefix, permission] of prefixes) {
    app.use(prefix, authenticate(deps, cache));
    app.use(prefix, accountRateLimit(deps.rateLimiter));
    app.use(prefix, requireVerified);
    app.use(prefix, requirePermission(permission));
  }
  app.on('POST', '/admin/partner-applications/:code/approve', requirePermission('partners:approve'));
  app.on('POST', '/admin/partner-applications/:code/reject', requirePermission('partners:approve'));
  app.on('POST', '/admin/partner-applications/:code/approve-mechanic', requirePermission('partners:approve'));
  app.on('POST', '/admin/partner-applications/:code/approve-workshop', requirePermission('partners:approve'));
  // An invite pre-approves a seller, so creating one needs the approval permission (security review 2026-11-13).
  app.on('POST', '/admin/partner-invites', requirePermission('partners:approve'));
  // The seller agreement is one platform-wide legal text: only the super admin publishes a version, from an
  // all-cities grant (founder 2026-12-03, Q-ADM-B4; was content:publish, which marketing also holds).
  app.on('POST', '/admin/agreements', requirePermission('agreements:publish'));
  const scope = (c: Context<AppEnv>, permission: string) => cityScopeFrom(c.get('auth').grants, permission);

  app.openapi(
    createRoute({
      method: 'get',
      path: '/admin/partner-applications',
      tags: ['admin'],
      summary: 'Applications in your cities, newest first; `view=waiting` has the longest wait first',
      security: [{ bearerAuth: [] }],
      request: {
        query: z.object({
          status: z.enum(APPLICATION_STATES).optional(),
          view: z.enum(['waiting', 'decided']).optional(),
          ...PageQuery,
        }),
      },
      responses: {
        200: json(Page('PartnerApplicationPage'), 'Applications'),
        ...errorResponses,
      },
    }),
    async (c) => {
      const q = c.req.valid('query');
      const r = await listApplications(deps.db, scope(c, 'applications:review'), {
        status: q.status ?? null,
        view: q.view ?? null,
        cursor: q.cursor ?? null,
        ...(q.limit ? { limit: q.limit } : {}),
      });
      return c.json(
        {
          items: r.items.map(({ id: _id, cityId: _c, ...rest }) => ({
            ...rest,
            createdAt: rest.createdAt.toISOString(),
          })),
          nextCursor: r.nextCursor,
        },
        200,
      );
    },
  );

  app.openapi(
    createRoute({
      method: 'get',
      path: '/admin/partner-applications/{code}',
      tags: ['admin'],
      summary: 'One application with its GST number, duplicate flag, pin and products',
      security: [{ bearerAuth: [] }],
      request: { params: z.object({ code: Code }) },
      responses: { 200: json(Loose, 'Application'), ...conflict, ...errorResponses },
    }),
    async (c) =>
      c.json(
        await getApplication(
          deps.db,
          scope(c, 'applications:review'),
          c.req.valid('param').code,
          keyringOf(deps),
        ),
        200,
      ),
  );

  app.openapi(
    createRoute({
      method: 'post',
      path: '/admin/partner-applications/{code}/approve',
      tags: ['admin'],
      summary: 'Approve a seller with the PIN codes it delivers to (creates a pending shop)',
      security: [{ bearerAuth: [] }],
      request: {
        params: z.object({ code: Code }),
        ...body(z.object({ version: VersionInt, coverage: Coverage }).strict()),
      },
      responses: { 200: json(z.object({ shopId: z.string() }), 'Approved'), ...conflict, ...errorResponses },
    }),
    async (c) => {
      const b = c.req.valid('json');
      const r = await approveApplication(deps.db, {
        scope: scope(c, 'partners:approve'),
        code: c.req.valid('param').code,
        expectedVersion: b.version,
        staffUserId: c.get('auth').user.id,
        coverage: b.coverage,
        keyring: keyringOf(deps),
      });
      return c.json(r, 200);
    },
  );

  app.openapi(
    createRoute({
      method: 'post',
      path: '/admin/partner-applications/{code}/approve-mechanic',
      tags: ['admin'],
      summary: 'Approve a mechanic: the account can then join the Mechanic Network (founder 2026-11-30)',
      security: [{ bearerAuth: [] }],
      request: {
        params: z.object({ code: Code }),
        ...body(z.object({ version: VersionInt, note: z.string().trim().max(300).optional() }).strict()),
      },
      responses: {
        200: json(
          z.object({
            status: z.string(),
            membership: z.union([
              z.object({ created: z.literal(true) }),
              z.object({ created: z.literal(false), reason: z.enum(APPROVAL_JOIN_BLOCKS) }),
            ]),
          }),
          'Approved',
        ),
        ...conflict,
        ...errorResponses,
      },
    }),
    async (c) => {
      const b = c.req.valid('json');
      const r = await approveMechanicApplication(deps.db, {
        scope: scope(c, 'partners:approve'),
        code: c.req.valid('param').code,
        expectedVersion: b.version,
        staffUserId: c.get('auth').user.id,
        note: b.note ?? null,
      });
      // The new `mechanic` grant applies on this instance at once (the member guard reads the row anyway).
      if (r.applicantUserId) cache.invalidateUser(r.applicantUserId);
      if (!r.membership.created && r.membership.reason === 'unexpected')
        log('error', 'approval_join_failed', { code: c.req.valid('param').code });
      return c.json({ status: 'approved', membership: r.membership }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: 'post',
      path: '/admin/partner-applications/{code}/approve-workshop',
      tags: ['admin'],
      summary:
        'Approve a workshop: creates it unpublished (staff complete and publish it) and makes the applicant its owner (founder 2026-12-17)',
      security: [{ bearerAuth: [] }],
      request: {
        params: z.object({ code: Code }),
        ...body(z.object({ version: VersionInt, note: z.string().trim().max(300).optional() }).strict()),
      },
      responses: {
        200: json(z.object({ workshopId: z.string(), slug: z.string() }), 'Approved'),
        ...conflict,
        ...errorResponses,
      },
    }),
    async (c) => {
      const b = c.req.valid('json');
      const r = await approveWorkshopApplication(deps.db, {
        scope: scope(c, 'partners:approve'),
        code: c.req.valid('param').code,
        expectedVersion: b.version,
        staffUserId: c.get('auth').user.id,
        note: b.note ?? null,
        chatLink: (await deps.chatLink?.()) ?? null,
      });
      return c.json(r, 200);
    },
  );

  app.openapi(
    createRoute({
      method: 'post',
      path: '/admin/partner-applications/{code}/reject',
      tags: ['admin'],
      summary: 'Reject an application with a reason code',
      security: [{ bearerAuth: [] }],
      request: {
        params: z.object({ code: Code }),
        ...body(
          z
            .object({
              version: VersionInt,
              reasonCode: z.enum(APPLICATION_REJECT_REASONS),
              note: z.string().trim().max(300).optional(),
            })
            .strict(),
        ),
      },
      responses: { 200: json(z.object({ status: z.string() }), 'Rejected'), ...conflict, ...errorResponses },
    }),
    async (c) => {
      const b = c.req.valid('json');
      await rejectApplication(deps.db, {
        scope: scope(c, 'partners:approve'),
        code: c.req.valid('param').code,
        expectedVersion: b.version,
        staffUserId: c.get('auth').user.id,
        reasonCode: b.reasonCode,
        note: b.note ?? null,
      });
      return c.json({ status: 'rejected' }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: 'post',
      path: '/admin/partner-invites',
      tags: ['admin'],
      summary: 'Invite a seller: emails a one-time link (also returned once, to copy)',
      security: [{ bearerAuth: [] }],
      request: body(
        InviteSchema.extend({
          cityCode: z
            .string()
            .regex(/^[A-Z]{3}$/)
            .optional(),
        }),
      ),
      responses: {
        201: json(
          z.object({ id: z.string(), token: z.string(), link: z.string(), expiresAt: z.string() }),
          'Invited',
        ),
        ...conflict,
        ...errorResponses,
      },
    }),
    async (c) => {
      const { cityCode, ...b } = c.req.valid('json');
      const cityId = await cityIdByCode(deps.db, cityCode ?? deps.config.defaultCityCode);
      const allowed = scope(c, 'partners:approve');
      if (!allowed.all && !allowed.cityIds.includes(cityId))
        throw new ApiError(403, 'CITY_NOT_ALLOWED', 'You cannot invite sellers in this city');
      const r = await createInvite(deps.db, {
        ...b,
        cityId,
        staffUserId: c.get('auth').user.id,
        keyring: keyringOf(deps),
      });
      const link = `${deps.config.webBaseUrl.replace(/\/$/, '')}/partners/invite/${r.token}`;
      return c.json({ id: r.id, token: r.token, link, expiresAt: r.expiresAt.toISOString() }, 201);
    },
  );

  app.openapi(
    createRoute({
      method: 'get',
      path: '/admin/partner-invites',
      tags: ['admin'],
      summary: 'Invites and their status, newest first',
      security: [{ bearerAuth: [] }],
      request: { query: z.object(PageQuery) },
      responses: { 200: json(Page('PartnerInvitePage'), 'Invites'), ...errorResponses },
    }),
    async (c) => {
      const q = c.req.valid('query');
      const page = await listInvites(deps.db, scope(c, 'partners:write'), {
        before: decodeCursor(q.cursor),
        ...(q.limit ? { limit: q.limit } : {}),
      });
      return c.json({ items: page.items, nextCursor: nextCursorOf(page) }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: 'post',
      path: '/admin/partner-invites/{id}/revoke',
      tags: ['admin'],
      summary: 'Withdraw an open invite',
      security: [{ bearerAuth: [] }],
      request: { params: z.object({ id: Uuid }) },
      responses: { 200: json(z.object({ status: z.string() }), 'Revoked'), ...conflict, ...errorResponses },
    }),
    async (c) => {
      await revokeInvite(deps.db, {
        id: c.req.valid('param').id,
        staffUserId: c.get('auth').user.id,
        scope: scope(c, 'partners:write'),
      });
      return c.json({ status: 'revoked' }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: 'get',
      path: '/admin/price-requests',
      tags: ['admin'],
      summary: 'The price queue in your cities (oldest waiting first)',
      security: [{ bearerAuth: [] }],
      request: { query: z.object({ status: z.enum(PRICE_REQUEST_STATES).optional(), ...PageQuery }) },
      responses: { 200: json(Page('PriceRequestQueuePage'), 'Price requests'), ...errorResponses },
    }),
    async (c) => {
      const q = c.req.valid('query');
      const page = await listPriceRequests(deps.db, {
        scope: scope(c, 'prices:approve'),
        status: q.status ?? 'pending',
        cursor: decodeCursor(q.cursor),
        ...(q.limit ? { limit: q.limit } : {}),
      });
      return c.json({ items: page.items, nextCursor: nextCursorOf(page) }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: 'post',
      path: '/admin/price-requests/{id}/decide',
      tags: ['admin'],
      summary: 'Approve a price (on sale) or reject it (off sale for that shop) with a reason',
      security: [{ bearerAuth: [] }],
      request: {
        params: z.object({ id: Uuid }),
        ...body(
          z
            .object({
              version: VersionInt,
              decision: z.enum(['approved', 'rejected']),
              reasonCode: z.enum(PRICE_REJECT_REASONS).optional(),
            })
            .strict(),
        ),
      },
      responses: { 200: json(z.object({ status: z.string() }), 'Decided'), ...conflict, ...errorResponses },
    }),
    async (c) => {
      const b = c.req.valid('json');
      return c.json(
        await decidePriceRequest(deps.db, {
          id: c.req.valid('param').id,
          expectedVersion: b.version,
          staffUserId: c.get('auth').user.id,
          decision: b.decision,
          reasonCode: b.reasonCode ?? null,
          scope: scope(c, 'prices:approve'),
        }),
        200,
      );
    },
  );

  app.openapi(
    createRoute({
      method: 'get',
      path: '/admin/agreements/current',
      tags: ['admin'],
      summary: 'The current seller agreement (null until one is published), for the editor',
      security: [{ bearerAuth: [] }],
      responses: {
        200: json(
          z.object({
            agreement: z
              .object({
                version: z.number().int(),
                textEn: z.string(),
                textHi: z.string(),
                publishedAt: z.string(),
              })
              .nullable(),
          }),
          'Current agreement',
        ),
        ...errorResponses,
      },
    }),
    async (c) => {
      const a = await currentAgreement(deps.db);
      return c.json({ agreement: a ? { ...a, publishedAt: a.publishedAt.toISOString() } : null }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: 'post',
      path: '/admin/agreements',
      tags: ['admin'],
      summary: 'Publish a new version of the seller agreement (English and Hindi)',
      security: [{ bearerAuth: [] }],
      request: body(
        z.object({ textEn: z.string().min(20).max(50_000), textHi: z.string().min(20).max(50_000) }).strict(),
      ),
      responses: { 200: json(z.object({ version: z.number().int() }), 'Published'), ...errorResponses },
    }),
    async (c) => {
      if (!scope(c, 'agreements:publish').all) throw new ApiError(404, 'NOT_FOUND', 'Not found');
      const b = c.req.valid('json');
      return c.json(await publishAgreement(deps.db, { ...b, staffUserId: c.get('auth').user.id }), 200);
    },
  );
  return app;
}

/** Shops: price requests and the agreement (own shop only; another shop → 404). */
export function shopOnboardingRoutes(deps: AppDeps, cache: SessionCache) {
  const app = new OpenAPIHono<AppEnv>({ defaultHook: validationHook });
  const prefix = '/shop-onboarding/*';
  app.use(prefix, authenticate(deps, cache));
  app.use(prefix, accountRateLimit(deps.rateLimiter));
  app.use(prefix, requireVerified);
  app.use(prefix, requirePermission('inventory:write'));
  const own = (c: Context<AppEnv>, shopId: string) => {
    if (!shopIdsFrom(c.get('auth').grants, 'inventory:write').includes(shopId))
      throw new NotFoundError('Shop not found');
  };
  const ShopParam = z.object({ shopId: Uuid });

  app.openapi(
    createRoute({
      method: 'get',
      path: '/shop-onboarding/{shopId}/price-requests',
      tags: ['shop'],
      summary: "Your shop's price requests (newest first)",
      security: [{ bearerAuth: [] }],
      request: { params: ShopParam, query: z.object(PageQuery) },
      responses: {
        200: json(Page('ShopPriceRequestPage'), 'Requests'),
        ...conflict,
        ...errorResponses,
      },
    }),
    async (c) => {
      const { shopId } = c.req.valid('param');
      own(c, shopId);
      const q = c.req.valid('query');
      const page = await listPriceRequests(deps.db, {
        shopId,
        cursor: decodeCursor(q.cursor),
        ...(q.limit ? { limit: q.limit } : {}),
      });
      return c.json({ items: page.items, nextCursor: nextCursorOf(page) }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: 'post',
      path: '/shop-onboarding/{shopId}/price-requests',
      tags: ['shop'],
      summary: 'Ask for a price (and stock) for one product; staff approve it',
      security: [{ bearerAuth: [] }],
      request: {
        params: ShopParam,
        ...body(
          z
            .object({
              sku: z.string().min(1).max(64),
              pricePaise: z.number().int().min(1),
              onHand: z.number().int().min(0).max(100_000).optional(),
            })
            .strict(),
        ),
      },
      responses: { 201: json(z.object({ id: z.string() }), 'Requested'), ...conflict, ...errorResponses },
    }),
    async (c) => {
      const { shopId } = c.req.valid('param');
      own(c, shopId);
      const b = c.req.valid('json');
      return c.json(await submitPriceRequest(deps.db, { shopId, userId: c.get('auth').user.id, ...b }), 201);
    },
  );

  app.openapi(
    createRoute({
      method: 'post',
      path: '/shop-onboarding/{shopId}/price-requests/{id}/withdraw',
      tags: ['shop'],
      summary: 'Take back a request that is still waiting',
      security: [{ bearerAuth: [] }],
      request: { params: z.object({ shopId: Uuid, id: Uuid }) },
      responses: { 200: json(z.object({ status: z.string() }), 'Withdrawn'), ...conflict, ...errorResponses },
    }),
    async (c) => {
      const { shopId, id } = c.req.valid('param');
      own(c, shopId);
      await withdrawPriceRequest(deps.db, { shopId, id });
      return c.json({ status: 'withdrawn' }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: 'get',
      path: '/shop-onboarding/{shopId}/agreement',
      tags: ['shop'],
      summary: 'The current seller agreement and the versions your shop accepted',
      security: [{ bearerAuth: [] }],
      request: { params: ShopParam },
      responses: { 200: json(Loose, 'Agreement'), ...conflict, ...errorResponses },
    }),
    async (c) => {
      const { shopId } = c.req.valid('param');
      own(c, shopId);
      const current = await currentAgreement(deps.db);
      return c.json(
        {
          current: current ? { ...current, publishedAt: current.publishedAt.toISOString() } : null,
          ...(await shopAgreementStatus(deps.db, shopId)),
        },
        200,
      );
    },
  );

  app.openapi(
    createRoute({
      method: 'post',
      path: '/shop-onboarding/{shopId}/agreement',
      tags: ['shop'],
      summary: 'Accept a version of the seller agreement',
      security: [{ bearerAuth: [] }],
      request: { params: ShopParam, ...body(z.object({ version: VersionInt }).strict()) },
      responses: { 200: json(z.object({ live: z.boolean() }), 'Accepted'), ...conflict, ...errorResponses },
    }),
    async (c) => {
      const { shopId } = c.req.valid('param');
      own(c, shopId);
      return c.json(
        await acceptAgreement(deps.db, {
          shopId,
          userId: c.get('auth').user.id,
          version: c.req.valid('json').version,
        }),
        200,
      );
    },
  );
  return app;
}

/**
 * One accepted mechanic application a day per account (a person applies once; a rejected applicant can try again
 * tomorrow). A failed attempt (server error, PIN not served, verification missing) is credited back.
 */
const MECHANIC_APPLY_PER_USER: RateRule = { name: 'mechanic_apply_user', limit: 1, windowSeconds: 86_400 };

/**
 * "Apply as a mechanic", signed in (founder 2026-11-30: the Mechanic Network is for workshops and approved mechanics;
 * staff approve under Partners › Applications). The application is tied to the account and its verified phone.
 */
export function partnerMechanicRoutes(deps: AppDeps, cache: SessionCache) {
  const app = new OpenAPIHono<AppEnv>({ defaultHook: validationHook });
  app.use('/me/mechanic-application', authenticate(deps, cache));
  app.use('/me/mechanic-application', accountRateLimit(deps.rateLimiter));
  app.use('/me/mechanic-nudge', authenticate(deps, cache));
  app.use('/me/mechanic-nudge', accountRateLimit(deps.rateLimiter));
  return app
    .openapi(
      createRoute({
        method: 'get',
        path: '/me/mechanic-nudge',
        tags: ['partners'],
        summary: 'The Mechanic Network pop-up that may be shown to me now, or none',
        security: [{ bearerAuth: [] }],
        responses: { 200: json(MechanicNudgeViewDto, 'Which pop-up'), ...errorResponses },
      }),
      async (c) => {
        // A staff account is never asked to apply or join.
        const prompt = c.get('auth').grants.some(isStaffGrant)
          ? null
          : await mechanicNudgeFor(deps.db, { userId: c.get('auth').user.id });
        return c.json({ prompt }, 200);
      },
    )
    .openapi(
      createRoute({
        method: 'post',
        path: '/me/mechanic-nudge',
        tags: ['partners'],
        summary: 'The pop-up was shown to me (counted: 3 days apart, 3 times at most)',
        security: [{ bearerAuth: [] }],
        request: body(MechanicNudgeShownDto),
        responses: { 200: json(MechanicNudgeResultDto, 'Recorded'), ...errorResponses },
      }),
      async (c) => {
        await recordMechanicNudgeShown(deps.db, { userId: c.get('auth').user.id }, c.req.valid('json').kind);
        return c.json({ ok: true as const }, 200);
      },
    )
    .openapi(
      createRoute({
        method: 'get',
        path: '/me/mechanic-application',
        tags: ['partners'],
        summary: 'My latest mechanic application, or null',
        security: [{ bearerAuth: [] }],
        responses: { 200: json(MyMechanicApplicationSchema, 'Application'), ...errorResponses },
      }),
      async (c) => {
        const a = await myMechanicApplication(deps.db, c.get('auth').user.id);
        return c.json(
          MyMechanicApplicationSchema.parse({
            application: a ? { ...a, createdAt: a.createdAt.toISOString() } : null,
          }),
          200,
        );
      },
    )
    .openapi(
      createRoute({
        method: 'post',
        path: '/me/mechanic-application',
        tags: ['partners'],
        summary: 'Apply as a mechanic while signed in: verified phone, one open application per account',
        security: [{ bearerAuth: [] }],
        request: body(MechanicApplicationSchema),
        responses: {
          201: json(z.object({ code: z.string(), status: z.string() }), 'Received'),
          ...conflict,
          ...errorResponses,
        },
      }),
      async (c) => {
        const userId = c.get('auth').user.id;
        // Only an accepted application uses up the day's one try (live bug 2026-12-09: a failed insert locked the
        // mechanic out with 429 on every retry). A repeat after an accepted one is refused by the open-application
        // check itself, so crediting here loses no protection.
        const r = await enforceRateRefundable(c, deps.rateLimiter, MECHANIC_APPLY_PER_USER, userId, () =>
          submitMechanicApplication(deps.db, { userId, ...c.req.valid('json') }),
        );
        return c.json(r, 201);
      },
    );
}

/**
 * One accepted workshop application a day per account (cleared when staff reject it; a failed attempt, such as a PIN not served or a missing
 * verification, is credited back), and a few per address an hour on top, so one network cannot flood the review queue.
 */
const WORKSHOP_APPLY_PER_USER: RateRule = { name: 'workshop_apply_user', limit: 1, windowSeconds: 86_400 };
const WORKSHOP_APPLY_PER_IP: RateRule = { name: 'workshop_apply_ip', limit: 30, windowSeconds: 3600 };

/**
 * "Apply as a workshop", signed in (founder 2026-12-17, Q111: the form is on the page, not a WhatsApp hand-off). The same
 * `partner_applications` row, `PA-` code, statuses, review queue and staff notice as the other kinds; the application is
 * tied to the account and its verified phone (no phone is typed, no Turnstile: a signed-in account is the check, like
 * the mechanic application). Staff approve under Partners › Applications, which creates the workshop.
 */
export function partnerWorkshopRoutes(deps: AppDeps, cache: SessionCache) {
  const app = new OpenAPIHono<AppEnv>({ defaultHook: validationHook });
  app.use('/me/workshop-application', authenticate(deps, cache));
  app.use('/me/workshop-application', accountRateLimit(deps.rateLimiter));
  return app
    .openapi(
      createRoute({
        method: 'get',
        path: '/me/workshop-application',
        tags: ['partners'],
        summary: 'My latest workshop application, or null',
        security: [{ bearerAuth: [] }],
        responses: { 200: json(MyWorkshopApplicationSchema, 'Application'), ...errorResponses },
      }),
      async (c) => {
        const a = await myWorkshopApplication(deps.db, c.get('auth').user.id);
        return c.json(
          MyWorkshopApplicationSchema.parse({
            application: a ? { ...a, createdAt: a.createdAt.toISOString() } : null,
            labourPromiseDays: await currentLabourPromiseDays(deps.db),
          }),
          200,
        );
      },
    )
    .openapi(
      createRoute({
        method: 'post',
        path: '/me/workshop-application',
        tags: ['partners'],
        summary: 'Apply as a workshop while signed in: verified phone, one open application per account',
        security: [{ bearerAuth: [] }],
        request: body(WorkshopApplicationSchema),
        responses: {
          201: json(WorkshopApplicationReceivedSchema, 'Received'),
          ...conflict,
          ...errorResponses,
        },
      }),
      async (c) => {
        const userId = c.get('auth').user.id;
        await enforceRate(c, deps.rateLimiter, WORKSHOP_APPLY_PER_IP, c.get('clientIp'));
        // A rejected applicant may apply again right away (2026-12-18 audit): the one-a-day count was spent on the
        // application staff turned down, so it is cleared; a new or approved application keeps the limit.
        if ((await myWorkshopApplication(deps.db, userId))?.status === 'rejected')
          await deps.rateLimiter.reset(WORKSHOP_APPLY_PER_USER, userId);
        const r = await enforceRateRefundable(c, deps.rateLimiter, WORKSHOP_APPLY_PER_USER, userId, () => {
          const { consent, ...form } = c.req.valid('json');
          return submitWorkshopApplication(deps.db, { userId, ...form, consent });
        });
        return c.json(r, 201);
      },
    );
}
