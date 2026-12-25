import { getConnInfo } from '@hono/node-server/conninfo';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import type { Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import { requestId } from 'hono/request-id';
import { secureHeaders } from 'hono/secure-headers';
import type { Config } from '../config';
import { ApiError, errorBody } from '../errors';
import type { AppEnv } from '../types';

export const MAX_BODY_BYTES = 1024 * 1024; // 1 MB; photo uploads have their own limit (see below)
/**
 * WhatsApp deliveries: "Webhook payloads can be up to 3 MB" (Meta, Cloud API, "Set up webhooks", read 2026-12-25). Refusing a larger one
 * than ours would lose every receipt and every STOP in it. The signature is checked on the raw bytes before anything is parsed.
 */
export const WHATSAPP_WEBHOOK_BODY_BYTES = 3 * 1024 * 1024;
const WHATSAPP_WEBHOOK_PATH = '/webhooks/whatsapp';

/** Client IP: the socket address, or the entry appended by the outermost trusted proxy. */
export function clientIp(config: Config) {
  return createMiddleware<AppEnv>(async (c, next) => {
    let ip = 'unknown';
    if (config.trustedProxyHops > 0) {
      const chain = (c.req.header('x-forwarded-for') ?? '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      ip = chain[chain.length - config.trustedProxyHops] ?? 'unknown';
    } else {
      try {
        ip = getConnInfo(c).remote.address ?? 'unknown';
      } catch {
        // Not running on a Node socket (tests, in-process requests).
      }
    }
    c.set('clientIp', ip);
    await next();
  });
}

/**
 * Compressed request bodies are refused: Node's Brotli decoder had an RCE (CVE-2026-111497) and compressed
 * bodies bypass size limits ("zip bombs"). Clients never need to compress requests to this API.
 */
export const rejectEncodedBodies = createMiddleware<AppEnv>(async (c, next) => {
  const enc = c.req.header('content-encoding');
  if (enc && enc.toLowerCase() !== 'identity') {
    throw new ApiError(415, 'UNSUPPORTED_ENCODING', 'Compressed request bodies are not accepted');
  }
  await next();
});

/** API responses carry user data; never let shared caches store them unless a route opts in. */
export const noStore = createMiddleware<AppEnv>(async (c, next) => {
  await next();
  if (!c.res.headers.has('cache-control')) c.header('Cache-Control', 'no-store');
});

/** Job photo uploads carry up to 8 MB; that route has its own, larger limit (routes/service-photos.ts). */
const PHOTO_UPLOAD_PATH =
  /^\/v1\/(workshop\/requests\/[^/]+\/photos|support\/threads|support\/tickets\/[^/]+\/photo-messages|quotes\/[^/]+\/photo-messages|admin\/quotes\/[^/]+\/photo-messages|admin\/catalogue\/products\/[^/]+\/photos|shop\/products\/[^/]+\/photos|agent\/photos|me\/garage\/[^/]+\/(papers\/read|quote-check|photo-check|photo)|workshop\/requests\/[^/]+\/(photo-check|voice-card))\/?$/;

/** Shop stock CSV uploads carry up to 1 MB of file plus the form envelope; that route has its own limit (routes/shop-tools.ts). */
const SHOP_CSV_PATH = /^\/v1\/shop\/csv\/[^/]+\/(preview|apply)\/?$/;

const limitOf = (maxSize: number) =>
  bodyLimit({
    maxSize,
    onError: (c) => c.json(errorBody(c, 'PAYLOAD_TOO_LARGE', 'Request body is too large'), 413),
  });
const defaultBodyLimit = limitOf(MAX_BODY_BYTES);
const whatsAppWebhookLimit = limitOf(WHATSAPP_WEBHOOK_BODY_BYTES);
/** Routes with their own, larger body limit: the global limit and the NUL check both skip them. */
const hasOwnBodyLimit = (c: Context<AppEnv>) =>
  c.req.method === 'POST' && (PHOTO_UPLOAD_PATH.test(c.req.path) || SHOP_CSV_PATH.test(c.req.path));
const bodyLimitExceptPhotos = createMiddleware<AppEnv>(async (c, next) => {
  if (hasOwnBodyLimit(c)) return next();
  return c.req.path === WHATSAPP_WEBHOOK_PATH ? whatsAppWebhookLimit(c, next) : defaultBodyLimit(c, next);
});

/**
 * Photo images are embedded by the website, which may sit on another origin of the same site; the signed URL is the
 * capability. Runs outside secureHeaders so it can replace its same-site default for this one route.
 */
const imageCorp = createMiddleware<AppEnv>(async (c, next) => {
  await next();
  if (
    (c.req.path.startsWith('/v1/service-photos/') ||
      c.req.path.startsWith('/v1/support-photos/') ||
      c.req.path.startsWith('/v1/quote-photos/') ||
      c.req.path.startsWith('/v1/product-photos/') ||
      c.req.path.startsWith('/v1/delivery-photos/') ||
      c.req.path.startsWith('/v1/vehicle-photos/')) &&
    c.res.status === 200
  )
    c.res.headers.set('Cross-Origin-Resource-Policy', 'cross-origin');
});

/**
 * Postgres text cannot hold a NUL character (error 22021, a 500 per field). Refuse it once, at the edge: a `%00` in the
 * query string or a `\u0000` escape in a JSON body is a 422 INVALID_INPUT (audit 2026-12-09, M2). Only JSON bodies
 * are read (multipart photo uploads carry raw bytes and have their own checks). WhatsApp's deliveries are left out: nothing of them is read
 * before their signature is looked at, and that route takes the NUL out itself.
 */
export const rejectNulBytes = createMiddleware<AppEnv>(async (c, next) => {
  const invalid = () =>
    c.json(errorBody(c, 'INVALID_INPUT', 'Some of the details are not valid; check them and try again'), 422);
  if (/%00/i.test(c.req.url)) return invalid();
  const type = c.req.header('content-type') ?? '';
  if (
    !hasOwnBodyLimit(c) &&
    c.req.path !== WHATSAPP_WEBHOOK_PATH &&
    /^application\/json/i.test(type) &&
    ['POST', 'PUT', 'PATCH', 'DELETE'].includes(c.req.method)
  ) {
    // Runs after the 1 MB body limit, and never on the routes that skip it, so the read is always bounded.
    // `text()` is cached by Hono, so the validator reads the same body afterwards.
    const raw = await c.req.text();
    if (raw.toLowerCase().includes(String.raw`\u0000`) || raw.includes(String.fromCharCode(0)))
      return invalid();
  }
  await next();
});

export function securityMiddleware(config: Config) {
  return [
    requestId({ headerName: 'X-Request-Id', limitLength: 64 }),
    clientIp(config),
    imageCorp,
    secureHeaders({
      contentSecurityPolicy: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
      strictTransportSecurity: 'max-age=63072000; includeSubDomains; preload',
      crossOriginResourcePolicy: 'same-site',
      referrerPolicy: 'no-referrer',
    }),
    cors({
      origin: (origin) => (config.corsOrigins.includes(origin) ? origin : null),
      allowMethods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'],
      allowHeaders: ['Authorization', 'Content-Type', 'Idempotency-Key', 'X-Request-Id'],
      exposeHeaders: [
        'X-Request-Id',
        'Retry-After',
        'RateLimit-Limit',
        'RateLimit-Remaining',
        'RateLimit-Reset',
        // Sign-in stage split, read by the login page for `auth_timing` (2026-12-02); set on successful sign-ins only.
        'Server-Timing',
      ],
      maxAge: 600,
      credentials: false, // bearer tokens, not cookies → no CSRF surface on the API
    }),
    rejectEncodedBodies,
    bodyLimitExceptPhotos,
    rejectNulBytes,
    noStore,
  ];
}
