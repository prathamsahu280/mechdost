import { createHash } from 'node:crypto';
import { CONSENT_INIT_SCRIPT } from './consent-init';
import { SIGNED_IN_INIT_SCRIPT } from './signed-in-hint';
import { IMG_FALLBACK_SCRIPT } from './item-placeholder';
import { OFFER_OVER_SCRIPT } from './offer-over';
import { SITE_LAYOUT_SCRIPT } from './site-layout';
import { THEME_INIT_SCRIPT } from './theme';
import { ZOD_JITLESS_SCRIPT } from './zod-jitless';

/**
 * Content-Security-Policy for every page (security research #21, ruling 2026-11-09). Static pages stay static, so
 * this is an **allow-list** policy, not a nonce one (Next 16: nonces force every page to render per request, docs
 * `content-security-policy.md`): scripts, connections, frames and workers may come only from this site and the
 * few origins below; plugins, `<base>` hijacks, foreign form targets and framing are refused. `'unsafe-inline'`
 * stays for scripts and styles because Next's prerendered pages carry inline bootstrap scripts and inlined CSS.
 * The third-party origins of real sign-in (Turnstile, reCAPTCHA, Firebase Auth) are added only in firebase mode.
 */
export interface CspInput {
  dev: boolean;
  authMode: 'firebase' | 'demo';
  /** `NEXT_PUBLIC_API_URL`, when the web talks to the API. */
  apiUrl?: string | undefined;
  /** `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` (frames for Firebase Auth helpers). */
  firebaseAuthDomain?: string | undefined;
  /** `NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST` (local tests only). */
  authEmulatorHost?: string | undefined;
  /**
   * Per-request nonce (the `/login` page in real mode, added by the proxy): scripts then need the nonce or must be
   * loaded by a script that had it (`'strict-dynamic'`), so injected inline script no longer runs there.
   */
  nonce?: string | undefined;
  /**
   * `NEXT_PUBLIC_USTAAD_MEDIA_ORIGINS` (comma list, https only): the Ustaad media host(s) the phone uploads to
   * (presigned PUT, connect-src) and reads from (signed GET, img-src / media-src); spec 23 § 10. The docs host is
   * never listed: PDFs are only ever a download link.
   */
  ustaadMediaOrigins?: string | undefined;
  /**
   * `NEXT_PUBLIC_PRODUCT_PHOTO_BASE`: the public host of the product photo bucket on Cloudflare R2 (decision 2026-12-08),
   * an image source only (img-src), https only.
   */
  productPhotoBase?: string | undefined;
  /** `NEXT_PUBLIC_FIREBASE_DATABASE_URL`: the live-updates socket (spec 10), only a Firebase-hosted database host. */
  databaseUrl?: string | undefined;
  /** `NEXT_PUBLIC_SENTRY_DSN`: error reports go to its ingest host (EU region, decision 2026-11-14). */
  sentryDsn?: string | undefined;
}

/** Map styles, vector tiles, glyphs, sprites (OpenFreeMap) and satellite tiles (Esri), fetched by MapLibre. */
const MAP_ORIGINS = ['https://tiles.openfreemap.org', 'https://server.arcgisonline.com'];
const TURNSTILE = 'https://challenges.cloudflare.com';
const RECAPTCHA_SCRIPTS = ['https://www.google.com/recaptcha/', 'https://www.gstatic.com/recaptcha/'];
const RECAPTCHA_FRAMES = ['https://www.google.com/recaptcha/', 'https://recaptcha.google.com/recaptcha/'];
/** The invisible reCAPTCHA of phone sign-in posts to /recaptcha/api2/clr (real-API pass 2026-11-16). */
const RECAPTCHA_CONNECT = 'https://www.google.com/recaptcha/';
const FIREBASE_AUTH_APIS = ['https://identitytoolkit.googleapis.com', 'https://securetoken.googleapis.com'];
/** Web push (spec 10): the browser registers its push token with Firebase Installations and FCM Registrations. */
const FIREBASE_PUSH_APIS = [
  'https://fcmregistrations.googleapis.com',
  'https://firebaseinstallations.googleapis.com',
];
/**
 * The root layout's two fixed inline scripts (theme before first paint, admin home layout). The shared layout
 * cannot read a nonce without making every page dynamic, so under a nonce policy they are allowed by hash.
 */
export const INLINE_SCRIPT_HASHES = [
  THEME_INIT_SCRIPT,
  SITE_LAYOUT_SCRIPT,
  // Every pre-paint script in the root layout `<head>` must be listed (2026-11-30: the consent script was missing).
  CONSENT_INIT_SCRIPT,
  SIGNED_IN_INIT_SCRIPT,
  IMG_FALLBACK_SCRIPT,
  ZOD_JITLESS_SCRIPT,
  // In the strip above every page while an offer runs, so on /login too (2026-12-26: it was refused there).
  OFFER_OVER_SCRIPT,
].map((source) => `'sha256-${createHash('sha256').update(source).digest('base64')}'`);

// Razorpay Standard Checkout (pay online, real-sign-in builds): checkout.js, its iframe and its API.
const RAZORPAY_SCRIPTS = ['https://checkout.razorpay.com'];
const RAZORPAY_FRAMES = ['https://api.razorpay.com', 'https://checkout.razorpay.com'];
const RAZORPAY_CONNECT = ['https://api.razorpay.com', 'https://lumberjack.razorpay.com'];
const RAZORPAY_IMAGES = ['https://cdn.razorpay.com'];
/**
 * Video-link posts (spec 23 § 10b): the privacy-enhanced YouTube player, framed only after a tap, and its thumbnails.
 * No YouTube script or connection is allowed on our pages; the player's own scripts run inside its frame.
 */
const YOUTUBE_FRAME = 'https://www.youtube-nocookie.com';
const YOUTUBE_IMAGES = 'https://i.ytimg.com';

/**
 * The Sentry ingest origin of a DSN (`https://<key>@o<n>.ingest.de.sentry.io/<id>` → `https://o<n>.ingest.de.sentry.io`),
 * derived rather than hard-coded so the region follows the project; only https hosts under sentry.io qualify.
 */
export function sentryIngestOrigin(dsn: string | undefined): string | null {
  if (!dsn) return null;
  try {
    const u = new URL(dsn);
    if (u.protocol !== 'https:' || !/^[a-z0-9.-]+\.sentry\.io$/u.test(u.hostname)) return null;
    return u.origin;
  } catch {
    return null;
  }
}

/** The Realtime Database host (`https` plus `wss` for the socket), or null when unset or not a Firebase host. */
export function databaseOrigins(url: string | undefined): string[] {
  if (!url) return [];
  try {
    const u = new URL(url);
    if (
      u.protocol !== 'https:' ||
      !/^[a-z0-9-]+(\.[a-z0-9-]+)*\.(firebasedatabase\.app|firebaseio\.com)$/u.test(u.hostname)
    )
      return [];
    return [u.origin, `wss://${u.host}`];
  } catch {
    return [];
  }
}

const origin = (url: string | undefined) => {
  if (!url) return null;
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
};

export function contentSecurityPolicy(input: CspInput): string {
  const real = input.authMode === 'firebase';
  const api = origin(input.apiUrl);
  const authDomain = real && input.firebaseAuthDomain ? origin(`https://${input.firebaseAuthDomain}`) : null;
  const emulator = real && input.authEmulatorHost ? `http://${input.authEmulatorHost}` : null;

  // With a nonce, CSP2+ browsers ignore 'unsafe-inline' (kept only as a CSP1 fallback) and, with
  // 'strict-dynamic', the host list too; scripts loaded by nonced scripts (Turnstile, reCAPTCHA) still run.
  const script = input.nonce
    ? ["'self'", `'nonce-${input.nonce}'`, "'strict-dynamic'", ...INLINE_SCRIPT_HASHES, "'unsafe-inline'"]
    : ["'self'", "'unsafe-inline'"];
  if (input.dev) script.push("'unsafe-eval'");
  if (real) script.push(TURNSTILE, ...RECAPTCHA_SCRIPTS, ...RAZORPAY_SCRIPTS);

  const media = (input.ustaadMediaOrigins ?? '')
    .split(',')
    .map((o) => origin(o.trim()))
    .filter((o): o is string => o?.startsWith('https://') === true);
  const photoCdn = origin(input.productPhotoBase);
  const productPhotos = photoCdn?.startsWith('https://') ? [photoCdn] : [];
  const connect = ["'self'", ...MAP_ORIGINS, ...media];
  if (api) connect.push(api);
  if (real)
    connect.push(
      ...FIREBASE_AUTH_APIS,
      ...FIREBASE_PUSH_APIS,
      TURNSTILE,
      RECAPTCHA_CONNECT,
      ...RAZORPAY_CONNECT,
    );
  if (real) connect.push(...databaseOrigins(input.databaseUrl));
  if (emulator) connect.push(emulator);
  const sentry = sentryIngestOrigin(input.sentryDsn);
  if (sentry) connect.push(sentry);
  if (input.dev) connect.push('ws:');

  const frame = real
    ? [TURNSTILE, ...RECAPTCHA_FRAMES, ...RAZORPAY_FRAMES, ...(authDomain ? [authDomain] : []), YOUTUBE_FRAME]
    : [YOUTUBE_FRAME];

  const directives: [string, string[]][] = [
    ['default-src', ["'self'"]],
    ['script-src', script],
    ['style-src', ["'self'", "'unsafe-inline'"]],
    [
      'img-src',
      [
        "'self'",
        'data:',
        'blob:',
        ...MAP_ORIGINS,
        YOUTUBE_IMAGES,
        ...(api ? [api] : []),
        ...(real ? RAZORPAY_IMAGES : []),
        ...media,
        ...productPhotos,
      ],
    ],
    ['media-src', ["'self'", 'blob:', ...media]],
    ['font-src', ["'self'", 'data:']],
    ['connect-src', connect],
    ['worker-src', ["'self'", 'blob:']],
    ['frame-src', frame],
    ['object-src', ["'none'"]],
    ['base-uri', ["'self'"]],
    ['form-action', ["'self'"]],
    ['frame-ancestors', ["'none'"]],
  ];
  return directives.map(([name, values]) => `${name} ${values.join(' ')}`).join('; ');
}

/** The policy for this build (env values are fixed at build time); `nonce` only for `/login` in real mode. */
export function cspFromEnv(nonce?: string): string {
  return contentSecurityPolicy({
    dev: process.env.NODE_ENV === 'development',
    authMode: process.env.NEXT_PUBLIC_AUTH_MODE === 'firebase' ? 'firebase' : 'demo',
    apiUrl: process.env.NEXT_PUBLIC_API_URL,
    firebaseAuthDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
    authEmulatorHost: process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST,
    databaseUrl: process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL,
    sentryDsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
    ustaadMediaOrigins: process.env.NEXT_PUBLIC_USTAAD_MEDIA_ORIGINS,
    productPhotoBase: process.env.NEXT_PUBLIC_PRODUCT_PHOTO_BASE,
    nonce,
  });
}

/** The sign-in page as it is served (`/en/login`, `/hi/login`): the one page with a per-request nonce in real mode. */
export const isLoginPath = (pathname: string) => /^\/(?:(?:en|hi)\/)?login\/?$/.test(pathname);
