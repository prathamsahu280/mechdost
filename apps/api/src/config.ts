import { z } from 'zod';
import { DEFAULT_ANTHROPIC_CORRECTION_MODEL } from './ustaad/correction/anthropic';

/**
 * API configuration, validated once at boot (fail fast). Every variable is documented in `.env.example`.
 * Production refuses unsafe setups: no in-memory rate limiting (rule 7: no single-server assumptions),
 * no Firebase emulator, explicit CORS origins.
 */
const csv = z
  .string()
  .default('')
  .transform((s) =>
    s
      .split(',')
      .map((v) => v.trim())
      .filter(Boolean),
  );

const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    DATABASE_POOL_URL: z.string().min(1),
    DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(50).default(10),
    // A connection that has not answered a query for this long is destroyed and replaced (0 = off; incident 2026-12-13/14).
    DATABASE_REPLY_DEADLINE_MS: z.coerce.number().int().min(0).max(600_000).default(30_000),
    CORS_ORIGINS: csv,
    FIREBASE_PROJECT_ID: z.string().default('demo-mechdost'),
    FIREBASE_AUTH_EMULATOR_HOST: z.string().optional(),
    /** Service-account key file, local development only (outside the repo); production uses Cloud Run identity. */
    GOOGLE_APPLICATION_CREDENTIALS: z.string().min(1).optional(),
    /** Web API key of the Firebase project: the API checks passwords with it (spec 01). Not a secret by itself. */
    FIREBASE_API_KEY: z.string().min(10).optional(),
    /** Cloudflare Turnstile secret; development may use Cloudflare's always-pass test secret. */
    TURNSTILE_SECRET_KEY: z.string().min(10).optional(),
    UPSTASH_REDIS_REST_URL: z.url().optional(),
    UPSTASH_REDIS_REST_TOKEN: z.string().optional(),
    /** Proxies in front of the API that append to X-Forwarded-For (Cloud Run LB = 1, + Cloudflare = 2). */
    TRUSTED_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
    /** Set by Cloud Run on every service; used only to refuse a non-production NODE_ENV there (review C3). */
    /** Path of the DB-IP City Lite .mmdb file for the device list's rough place (decision 2026-11-28); unset = no places. */
    GEOIP_CITY_DB: z.string().min(1).optional(),
    K_SERVICE: z.string().optional(),
    API_DOCS: z.enum(['on', 'off']).optional(),
    ANTHROPIC_API_KEY: z.string().min(20).optional(),
    /** Haiku (founder 2026-11-26 / 2026-12-01: cost first; research docs/research/assistant-chatbot.md). */
    ASSISTANT_MODEL: z.string().default('claude-haiku-5-5'),
    /** The stronger model the WhatsApp photo lookup retries once with on a low-confidence read (spec 18 "Photo lookup"). */
    ASSISTANT_PHOTO_MODEL_STRONG: z.string().trim().min(1).max(100).default('claude-sonnet-5-5'),
    /** Customer assistant chat (spec 18). Off unless `true`, even with ANTHROPIC_API_KEY set (founder 2026-11-26: off for now). */
    ASSISTANT_ENABLED: z.enum(['true', 'false']).default('false'),
    /**
     * My Garage AI (decision 2026-11-29): paper reading, vehicle summary, grounded questions. Off unless `true` AND
     * ANTHROPIC_API_KEY is set; the admin's per-feature switches and caps (`garage_ai.*` settings) apply on top.
     */
    GARAGE_AI_ENABLED: z.enum(['true', 'false']).default('false'),
    /** Cheap default model for every My Garage AI call. */
    GARAGE_AI_MODEL: z.string().trim().min(1).max(100).default('claude-haiku-5-5'),
    /** Stronger model, used only to retry a paper read when confidence is low. */
    GARAGE_AI_MODEL_STRONG: z.string().trim().min(1).max(100).default('claude-sonnet-5-5'),
    /** Voice job card speech vendor (founder 2026-11-29: built, turned on later). none = voice off. */
    GARAGE_STT_PROVIDER: z.enum(['none', 'sarvam', 'openai']).default('none'),
    GARAGE_STT_MODEL: z.string().trim().min(1).max(100).optional(),
    /** Sarvam only: send hi-IN + codemix + the workshop's part names as keyterms (research 2026-11-29). false = auto-detect. */
    GARAGE_STT_HINDI_HINTS: z.enum(['true', 'false']).default('true'),
    SARVAM_API_KEY: z.string().min(10).optional(),
    OPENAI_API_KEY: z.string().min(10).optional(),
    /**
     * Ustaad smart correction (spec 23 § 11, Q-U3): `none` (default) = the word list on our server only. The assistant's
     * ANTHROPIC_API_KEY alone never switches it on: member text goes to an LLM only when this names a provider.
     */
    SMART_CORRECTION_PROVIDER: z.enum(['anthropic', 'gemini', 'none']).default('none'),
    /** Model id; default claude-haiku-5-5 for anthropic, required for gemini. */
    SMART_CORRECTION_MODEL: z.string().trim().min(1).max(100).optional(),
    GEMINI_API_KEY: z.string().min(20).optional(),
    /** Live updates transport (decision 2026-11-01): polling (no push) or rtdb (Firebase Realtime Database). */
    LIVE_TRANSPORT: z.enum(['polling', 'rtdb']).default('polling'),
    FIREBASE_DATABASE_URL: z.url().optional(),
    /** Session-mode connection for the relay's LISTEN wake-up (port 5432); optional, the 1 s sweep is the backstop. */
    DATABASE_URL: z.string().optional(),
    /** WhatsApp via the Meta Cloud API directly (decision 2026-11-02). Off until the Meta account is ready. */
    /** Razorpay (plan 2026-11-12): online payment is offered only when key id + secret are set. */
    RAZORPAY_KEY_ID: z
      .string()
      .regex(/^rzp_(test|live)_[A-Za-z0-9]{8,32}$/)
      .optional(),
    RAZORPAY_KEY_SECRET: z.string().min(16).max(64).optional(),
    /** Webhook secret (Razorpay Dashboard → Webhooks); the webhook route answers 404 until it is set. */
    RAZORPAY_WEBHOOK_SECRET: z.string().min(8).max(128).optional(),
    /** Pre-launch testing only (user 2026-11-14): lets production start with `rzp_test_` keys. Remove before real customers. */
    RAZORPAY_ALLOW_TEST_KEYS: z.enum(['true', 'false']).optional(),
    /** Email through Resend (plan 2026-11-13): sending is on when the key is set. */
    RESEND_API_KEY: z
      .string()
      .regex(/^re_[A-Za-z0-9_]{20,}$/)
      .optional(),
    /** Sender domain: updates@, billing@, support@ (reply-to), promotions@, noreply@ (decision 2026-11-13). */
    EMAIL_DOMAIN: z
      .string()
      .regex(/^[a-z0-9-]+(\.[a-z0-9-]+)+$/)
      .default('mechdost.com'),
    /** The website origin, for links in emails. */
    WEB_BASE_URL: z.url().default('http://localhost:3000'),
    /**
     * The API's public https address (e.g. https://api.mechdost.com). WhatsApp product cards fetch the photo from
     * `{this}/v1/product-photos-jpeg/...`; unset = cards carry a text header instead of the photo.
     */
    PUBLIC_API_URL: z.url().optional(),
    /** Grievance officer contact shown in the email footer; the line stays hidden while this is unset (Q15b). */
    EMAIL_GRIEVANCE_CONTACT: z.string().trim().min(3).max(200).optional(),
    /**
     * Shared secret with the website's `/api/revalidate` route: after staff publish content, the API asks the website
     * to refresh what it cached by tag (design 2026-11-15 items 5, 6, 8). Unset = the website refreshes within 60 s.
     */
    REVALIDATE_SECRET: z.string().trim().min(32).max(200).optional(),
    /**
     * Shared secret with the website server (`x-mechdost-ssr` header on its server-side API reads, also the host
     * watchdog's probes): such calls are counted in their own `api_ssr` bucket instead of the per-visitor guest limit
     * (incident 2026-12-21). Unset = no trusted bucket; every request is counted as before.
     */
    SSR_API_SECRET: z.string().trim().min(32).max(200).optional(),
    /**
     * The website on the private network (compose alias `web-internal`, egress pass 3 review): the cache refresh goes
     * there so the secret never passes Caddy. Unset = `WEB_BASE_URL` (development).
     */
    WEB_INTERNAL_URL: z.url().optional(),
    /** HMAC key for Ustaad WhatsApp share teaser links (spec 23 § 10 step 7). Unset = sharing answers 503. */
    USTAAD_SHARE_SECRET: z.string().trim().min(32).max(200).optional(),
    /** Ustaad distance bands (spec 23 SR-29): HMAC key for the stable per-pair noise; unset = Discover shows no bands. */
    USTAAD_LOCATION_SECRET: z.string().trim().min(32).max(200).optional(),
    WHATSAPP_ENABLED: z.enum(['on', 'off']).default('off'),
    WHATSAPP_PHONE_NUMBER_ID: z
      .string()
      .regex(/^\d{5,20}$/)
      .optional(),
    WHATSAPP_ACCESS_TOKEN: z.string().min(20).optional(),
    WHATSAPP_APP_SECRET: z.string().min(16).optional(),
    WHATSAPP_VERIFY_TOKEN: z.string().min(16).optional(),
    /**
     * HMAC key that signs the one-tap Approve / Route buttons of the staff WhatsApp alerts (founder 2026-12-10; spec 13
     * "Actions from WhatsApp"). Unset = those alerts are never sent with buttons (the send fails as `action_secret_missing`)
     * and a tapped button is refused. 32+ random characters, only in the server env; change it to cancel every open button.
     */
    WA_ACTION_SECRET: z.string().trim().min(32).max(200).optional(),
    /**
     * City used when a request carries none: catalogue reads without `city`, ticket codes from WhatsApp when the
     * sender's city is unknown (code segment only). Launch city Raipur.
     */
    DEFAULT_CITY_CODE: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .default('RPR'),
    WHATSAPP_API_VERSION: z
      .string()
      .regex(/^v\d{2}\.\d$/)
      .default('v23.0'),
    /** Sentry error reports (decision 2026-11-14): off until the DSN is set. Same DSN for the API and the worker. */
    SENTRY_DSN: z
      .string()
      .regex(
        /^https:\/\/[A-Za-z0-9]{16,64}@[a-z0-9.-]+(:\d{2,5})?\/\d{1,20}$/,
        'a Sentry DSN (https://<key>@<host>/<id>)',
      )
      .optional(),
    /** Environment name shown in Sentry; defaults to NODE_ENV. */
    SENTRY_ENVIRONMENT: z
      .string()
      .regex(/^[a-z][a-z0-9-]{0,31}$/)
      .optional(),
    /** Release (the deployed commit, set from IMAGE_TAG by deploy/compose.yml) so issues show which build broke. */
    SENTRY_RELEASE: z
      .string()
      .regex(/^[A-Za-z0-9._-]{1,64}$/)
      .optional(),
    /**
     * Admin → Errors (decision 2026-11-14): a read-only Sentry token (`event:read`, `project:read`, `org:read`;
     * never the CI upload token) and the org/project slugs. The panel shows "not connected" until all are set.
     */
    SENTRY_API_TOKEN: z
      .string()
      .regex(/^[A-Za-z0-9_=+./-]{32,400}$/)
      .optional(),
    SENTRY_ORG: z
      .string()
      .regex(/^[a-z0-9][a-z0-9_-]{0,49}$/)
      .optional(),
    SENTRY_PROJECT_WEB: z
      .string()
      .regex(/^[a-z0-9][a-z0-9_-]{0,99}$/)
      .optional(),
    SENTRY_PROJECT_API: z
      .string()
      .regex(/^[a-z0-9][a-z0-9_-]{0,99}$/)
      .optional(),
    /** Sentry's API for the org's data region (EU: de.sentry.io, decision 2026-11-14). */
    SENTRY_REGION_URL: z
      .string()
      .regex(/^https:\/\/([a-z0-9-]+\.)*sentry\.io\/?$/, 'https://<region>.sentry.io')
      .default('https://de.sentry.io'),
    /** PostHog project API key (`phc_…`, decision 2026-11-14): the worker forwards consented events; off when unset. */
    POSTHOG_KEY: z
      .string()
      .regex(/^phc_[A-Za-z0-9]{20,80}$/, 'a PostHog project API key (phc_…)')
      .optional(),
    /**
     * Supabase Storage for job photos (design 2026-11-15): the project URL and the SECRET key (server only, never sent
     * to a browser). A placeholder or empty value counts as unset: photo routes then answer 503 PHOTOS_UNAVAILABLE.
     */
    SUPABASE_URL: z
      .string()
      .optional()
      .transform((v) =>
        v && /^https:\/\/[a-z0-9]{8,40}\.supabase\.co\/?$/.test(v.trim())
          ? v.trim().replace(/\/$/, '')
          : undefined,
      ),
    SUPABASE_SECRET_KEY: z
      .string()
      .optional()
      .transform((v) => (v && v.trim().length >= 20 && !v.includes('<') ? v.trim() : undefined)),
    /**
     * Ustaad Network media (spec 23 § 10; Q-U1): `supabase` (default) or `r2`. R2 needs every `R2_*` value; a missing
     * one falls back to Supabase with a warning. Supabase uses SUPABASE_URL / SUPABASE_SECRET_KEY above.
     */
    MEDIA_HOST: z.enum(['supabase', 'r2']).default('supabase'),
    R2_ACCOUNT_ID: z
      .string()
      .regex(/^[a-f0-9]{32}$/)
      .optional()
      .catch(undefined),
    R2_ACCESS_KEY_ID: z.string().min(16).optional().catch(undefined),
    R2_SECRET_ACCESS_KEY: z.string().min(32).optional().catch(undefined),
    R2_BUCKET_QUARANTINE: z.string().default('ustaad-quarantine'),
    R2_BUCKET_MEDIA: z.string().default('ustaad-media'),
    R2_BUCKET_DOCS: z.string().default('ustaad-docs'),
    R2_BUCKET_EVIDENCE: z.string().default('ustaad-evidence'),
    /**
     * Product photos on Cloudflare R2 (decision 2026-12-08, runbook photos-to-r2.md): `supabase` (default) or `r2` =
     * new product photos go to R2 and copied ones are read from there (Supabase as the fallback). Same R2 keys as above;
     * a missing key falls back to Supabase with a warning. The bucket is public (custom domain) and separate from the
     * private Ustaad buckets.
     */
    PRODUCT_PHOTO_STORE: z.enum(['supabase', 'r2']).default('supabase'),
    R2_BUCKET_PRODUCT_PHOTOS: z
      .string()
      .regex(/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/)
      .default('mechdost-product-photos'),
    /**
     * My Vehicles own photos (founder 2026-12-08, decision 2026-12-08): a PRIVATE R2 bucket (never public, no custom
     * domain); the API serves each picture through 10-minute signed links after its own rights check. Same R2 keys as
     * above; without them the photos go to the private Supabase bucket with a warning.
     */
    R2_BUCKET_VEHICLE_PHOTOS: z
      .string()
      .regex(/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/)
      .default('mechdost-vehicle-photos'),
    /** Cut-out engine for owner vehicle photos (Q-VPH-1). Only `off` is built: every photo is shown framed. */
    VEHICLE_CUTOUT_PROVIDER: z.string().optional(),
    /** Public host of the media bucket (CSP img-src / media-src) and of the docs bucket (downloads only, SR-16). */
    R2_MEDIA_HOST: z.string().optional(),
    R2_DOCS_HOST: z.string().optional(),
    /** The Supabase project's per-file upload limit in MB (free plan 50); caps are clamped to it. */
    SUPABASE_MAX_UPLOAD_MB: z.coerce.number().int().min(5).max(5000).default(50),
    /**
     * Usage & limits (founder 2026-11-26): optional Cloudflare API token with "Account Analytics: Read" for exact R2
     * Class A/B counts (else our own estimate), and the path whose filesystem is the server disk (default `/`).
     */
    CLOUDFLARE_ANALYTICS_TOKEN: z
      .string()
      .regex(/^[A-Za-z0-9_-]{20,200}$/, 'expected a Cloudflare API token')
      .optional(),
    USAGE_DISK_PATH: z
      .string()
      .regex(/^\/[^\0]{0,200}$/, 'expected an absolute path')
      .default('/'),
    /**
     * Ops alerts (founder 2026-12-02; runbook monitoring.md "Ops alerts"): PRIVATE recipient lists, comma separated,
     * set only in the server env (never in the repo). WhatsApp numbers in E.164 (+91...), up to 5; emails up to 10. They
     * add to the lists on Admin -> System health and Usage & limits. Empty = only the admin's lists. Deliberately NOT
     * fail-fast: a typo here must never stop the API; invalid entries are dropped and counted in `worker_started`.
     */
    OPS_ALERT_WHATSAPP_TO: z.string().max(1000).optional(),
    OPS_ALERT_EMAIL_TO: z.string().max(2000).optional(),
    /** Hosts whose TLS certificate expiry is watched (comma separated), e.g. mechdost.com,api.mechdost.com; empty = none. */
    OPS_TLS_HOSTS: z.string().max(500).optional(),
    /** PostHog ingestion host; EU cloud by default (decision 2026-11-14). */
    POSTHOG_HOST: z.url().default('https://eu.i.posthog.com'),
    /** Megabytes of public product-photo bytes kept in memory (0 = off; capped so it fits the container, decision 2026-11-24). */ PHOTO_CACHE_MB:
      z.coerce.number().int().min(0).max(128).default(64),
    /** Shared cache of public anonymous GET answers (egress pass 3, decision 2026-12-08): `on` (default) or `off`. */
    PUBLIC_CACHE: z.enum(['on', 'off']).default('on'),
    /** Megabytes of cached answers one API process may keep in the server's Redis at once (Redis holds 64 MB in all). */
    PUBLIC_CACHE_REDIS_MB: z.coerce.number().int().min(1).max(32).default(8),
  })
  .superRefine((env, ctx) => {
    if (env.SMART_CORRECTION_PROVIDER === 'gemini' && !env.SMART_CORRECTION_MODEL) {
      ctx.addIssue({
        code: 'custom',
        path: ['SMART_CORRECTION_MODEL'],
        message: 'required when SMART_CORRECTION_PROVIDER=gemini',
      });
    }
    if (env.DATABASE_POOL_URL.includes('<')) {
      ctx.addIssue({ code: 'custom', path: ['DATABASE_POOL_URL'], message: 'still a placeholder' });
    }
    if (env.LIVE_TRANSPORT === 'rtdb') {
      const url = env.FIREBASE_DATABASE_URL ?? '';
      if (!/^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)*\.(firebasedatabase\.app|firebaseio\.com)\/?$/.test(url)) {
        ctx.addIssue({
          code: 'custom',
          path: ['FIREBASE_DATABASE_URL'],
          message: 'https://<db>.<region>.firebasedatabase.app required for LIVE_TRANSPORT=rtdb',
        });
      }
    }
    if (env.WHATSAPP_ENABLED === 'on') {
      const needed = [
        'WHATSAPP_PHONE_NUMBER_ID',
        'WHATSAPP_ACCESS_TOKEN',
        'WHATSAPP_APP_SECRET',
        'WHATSAPP_VERIFY_TOKEN',
      ] as const;
      for (const key of needed) {
        if (!env[key])
          ctx.addIssue({ code: 'custom', path: [key], message: 'required when WHATSAPP_ENABLED=on' });
      }
    }
    if (env.K_SERVICE && env.NODE_ENV !== 'production') {
      ctx.addIssue({
        code: 'custom',
        path: ['NODE_ENV'],
        message:
          'must be production on Cloud Run (K_SERVICE is set); development skips every production check',
      });
    }
    if (Boolean(env.RAZORPAY_KEY_ID) !== Boolean(env.RAZORPAY_KEY_SECRET)) {
      ctx.addIssue({
        code: 'custom',
        path: [env.RAZORPAY_KEY_ID ? 'RAZORPAY_KEY_SECRET' : 'RAZORPAY_KEY_ID'],
        message: 'Razorpay needs both the key id and the key secret',
      });
    }
    if (env.NODE_ENV !== 'production') return;
    if (env.POSTHOG_KEY && !env.POSTHOG_HOST.startsWith('https://')) {
      ctx.addIssue({ code: 'custom', path: ['POSTHOG_HOST'], message: 'https required in production' });
    }
    if (!env.WEB_BASE_URL.startsWith('https://')) {
      ctx.addIssue({ code: 'custom', path: ['WEB_BASE_URL'], message: 'https required in production' });
    }
    if (env.RAZORPAY_KEY_ID?.startsWith('rzp_test_') && env.RAZORPAY_ALLOW_TEST_KEYS !== 'true') {
      ctx.addIssue({
        code: 'custom',
        path: ['RAZORPAY_KEY_ID'],
        message: 'test keys are not allowed in production',
      });
    }
    // Without the webhook, a payment whose browser closed before the callback is never confirmed or flagged
    // (final review 2026-11-12, finding 5).
    if (env.RAZORPAY_KEY_ID && !env.RAZORPAY_WEBHOOK_SECRET) {
      ctx.addIssue({
        code: 'custom',
        path: ['RAZORPAY_WEBHOOK_SECRET'],
        message: 'required in production when Razorpay keys are set',
      });
    }
    if (env.TRUSTED_PROXY_HOPS < 1) {
      ctx.addIssue({
        code: 'custom',
        path: ['TRUSTED_PROXY_HOPS'],
        message:
          'at least 1 in production (Cloud Run load balancer), else every user shares one rate-limit bucket',
      });
    }
    const required = [
      'UPSTASH_REDIS_REST_URL',
      'UPSTASH_REDIS_REST_TOKEN',
      'FIREBASE_API_KEY',
      'TURNSTILE_SECRET_KEY',
    ] as const;
    for (const key of required) {
      if (!env[key]) ctx.addIssue({ code: 'custom', path: [key], message: 'required in production' });
    }
    // The AWS server has no automatic Google credentials (Q93, 2026-11-14): firebase-admin needs the project's
    // service-account key for revocation checks, sign-in tokens and the Realtime Database — only as a file mounted
    // read-only under /run/secrets (compose), never baked into an image or the repository.
    const key = env.GOOGLE_APPLICATION_CREDENTIALS;
    if (key && !/^\/run\/secrets\/[\w.-]+\.json$/.test(key)) {
      ctx.addIssue({
        code: 'custom',
        path: ['GOOGLE_APPLICATION_CREDENTIALS'],
        message: 'in production, only a key file mounted under /run/secrets/',
      });
    }
    if (env.FIREBASE_AUTH_EMULATOR_HOST) {
      ctx.addIssue({
        code: 'custom',
        path: ['FIREBASE_AUTH_EMULATOR_HOST'],
        message: 'must be unset in production',
      });
    }
    if (env.FIREBASE_PROJECT_ID.startsWith('demo-')) {
      ctx.addIssue({ code: 'custom', path: ['FIREBASE_PROJECT_ID'], message: 'real project id required' });
    }
    if (env.CORS_ORIGINS.length === 0 || env.CORS_ORIGINS.some((o) => !o.startsWith('https://'))) {
      ctx.addIssue({
        code: 'custom',
        path: ['CORS_ORIGINS'],
        message: 'https origins required in production',
      });
    }
  });

export type Config = ReturnType<typeof toConfig>;

/** "a, b ,c" -> ["a", "b", "c"]; empty or unset -> []. */
function splitList(v: string | undefined): string[] {
  return v
    ? [
        ...new Set(
          v
            .split(',')
            .map((x) => x.trim())
            .filter((x) => x !== ''),
        ),
      ]
    : [];
}
const PHONE = /^\+[1-9][0-9]{7,14}$/;
const MAIL = /^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/;
const HOST = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;
/** The valid entries only, at most `max`. */
function validList(v: string | undefined, re: RegExp, max: number): string[] {
  return splitList(v)
    .filter((x) => re.test(x))
    .slice(0, max);
}

function toConfig(env: z.infer<typeof schema>) {
  return {
    env: env.NODE_ENV,
    port: env.PORT,
    databaseUrl: env.DATABASE_POOL_URL,
    databasePoolMax: env.DATABASE_POOL_MAX,
    databaseReplyDeadlineMs: env.DATABASE_REPLY_DEADLINE_MS,
    corsOrigins: env.CORS_ORIGINS,
    firebaseProjectId: env.FIREBASE_PROJECT_ID,
    usingAuthEmulator: Boolean(env.FIREBASE_AUTH_EMULATOR_HOST),
    authEmulatorHost: env.FIREBASE_AUTH_EMULATOR_HOST ?? null,
    firebaseApiKey: env.FIREBASE_API_KEY ?? null,
    firebaseKeyFile: env.GOOGLE_APPLICATION_CREDENTIALS ?? null,
    turnstileSecret: env.TURNSTILE_SECRET_KEY ?? null,
    upstash:
      env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN
        ? { url: env.UPSTASH_REDIS_REST_URL, token: env.UPSTASH_REDIS_REST_TOKEN }
        : null,
    trustedProxyHops: env.TRUSTED_PROXY_HOPS,
    geoipCityDb: env.GEOIP_CITY_DB ?? null,
    apiDocs: env.API_DOCS ? env.API_DOCS === 'on' : env.NODE_ENV !== 'production',
    razorpay:
      env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET
        ? {
            keyId: env.RAZORPAY_KEY_ID,
            keySecret: env.RAZORPAY_KEY_SECRET,
            webhookSecret: env.RAZORPAY_WEBHOOK_SECRET ?? null,
            /** Test keys: payments are free and fake. Logged loudly at start-up in production. */
            testMode: env.RAZORPAY_KEY_ID.startsWith('rzp_test_'),
          }
        : null,
    email: env.RESEND_API_KEY
      ? {
          apiKey: env.RESEND_API_KEY,
          domain: env.EMAIL_DOMAIN,
          webBaseUrl: env.WEB_BASE_URL,
          grievanceContact: env.EMAIL_GRIEVANCE_CONTACT ?? null,
        }
      : null,
    webBaseUrl: env.WEB_BASE_URL,
    publicApiUrl: env.PUBLIC_API_URL ?? null,
    webInternalUrl: env.WEB_INTERNAL_URL ?? null,
    revalidateSecret: env.REVALIDATE_SECRET ?? null,
    ssrApiSecret: env.SSR_API_SECRET ?? null,
    ustaadShareSecret: env.USTAAD_SHARE_SECRET ?? null,
    ustaadLocationSecret: env.USTAAD_LOCATION_SECRET ?? null,
    whatsapp:
      env.WHATSAPP_ENABLED === 'on' &&
      env.WHATSAPP_PHONE_NUMBER_ID &&
      env.WHATSAPP_ACCESS_TOKEN &&
      env.WHATSAPP_APP_SECRET &&
      env.WHATSAPP_VERIFY_TOKEN
        ? {
            phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID,
            accessToken: env.WHATSAPP_ACCESS_TOKEN,
            appSecret: env.WHATSAPP_APP_SECRET,
            verifyToken: env.WHATSAPP_VERIFY_TOKEN,
            apiVersion: env.WHATSAPP_API_VERSION,
            actionSecret: env.WA_ACTION_SECRET ?? null,
          }
        : null,
    defaultCityCode: env.DEFAULT_CITY_CODE,
    /** Private Storage bucket for job photos; null = photos unavailable (503), everything else works. */
    photoCacheBytes: env.PHOTO_CACHE_MB * 1024 * 1024,
    publicCache: { on: env.PUBLIC_CACHE === 'on', redisBudgetBytes: env.PUBLIC_CACHE_REDIS_MB * 1024 * 1024 },
    opsAlerts: {
      whatsappTo: validList(env.OPS_ALERT_WHATSAPP_TO, PHONE, 5),
      emailTo: validList(env.OPS_ALERT_EMAIL_TO?.toLowerCase(), MAIL, 10),
      tlsHosts: validList(env.OPS_TLS_HOSTS?.toLowerCase(), HOST, 5),
      /** Entries dropped as invalid (counted in worker_started, never printed). */
      dropped:
        splitList(env.OPS_ALERT_WHATSAPP_TO).length -
        validList(env.OPS_ALERT_WHATSAPP_TO, PHONE, 5).length +
        splitList(env.OPS_ALERT_EMAIL_TO).length -
        validList(env.OPS_ALERT_EMAIL_TO?.toLowerCase(), MAIL, 10).length,
      /** WhatsApp alerts need only the phone number id and a token (not WHATSAPP_ENABLED): they are our own team's. */
      whatsapp:
        env.WHATSAPP_PHONE_NUMBER_ID && env.WHATSAPP_ACCESS_TOKEN
          ? {
              phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID,
              accessToken: env.WHATSAPP_ACCESS_TOKEN,
              apiVersion: env.WHATSAPP_API_VERSION,
            }
          : null,
    },
    usage: {
      cloudflareAnalyticsToken: env.CLOUDFLARE_ANALYTICS_TOKEN ?? null,
      diskPath: env.USAGE_DISK_PATH,
    },
    photoStorage:
      env.SUPABASE_URL && env.SUPABASE_SECRET_KEY
        ? { url: env.SUPABASE_URL, secretKey: env.SUPABASE_SECRET_KEY, bucket: 'service-photos' }
        : null,
    productPhotos: {
      mode: env.PRODUCT_PHOTO_STORE,
      r2:
        env.R2_ACCOUNT_ID && env.R2_ACCESS_KEY_ID && env.R2_SECRET_ACCESS_KEY
          ? {
              accountId: env.R2_ACCOUNT_ID,
              credentials: { accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY },
              bucket: env.R2_BUCKET_PRODUCT_PHOTOS,
            }
          : null,
    },
    vehiclePhotos: {
      r2:
        env.R2_ACCOUNT_ID && env.R2_ACCESS_KEY_ID && env.R2_SECRET_ACCESS_KEY
          ? {
              accountId: env.R2_ACCOUNT_ID,
              credentials: { accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY },
              bucket: env.R2_BUCKET_VEHICLE_PHOTOS,
              cacheControl: 'private, max-age=0, no-store',
            }
          : null,
      cutoutProvider: env.VEHICLE_CUTOUT_PROVIDER,
    },
    ustaadMedia: {
      host: env.MEDIA_HOST,
      buckets: {
        quarantine: env.R2_BUCKET_QUARANTINE,
        media: env.R2_BUCKET_MEDIA,
        docs: env.R2_BUCKET_DOCS,
        evidence: env.R2_BUCKET_EVIDENCE,
      },
      r2:
        env.R2_ACCOUNT_ID && env.R2_ACCESS_KEY_ID && env.R2_SECRET_ACCESS_KEY
          ? {
              accountId: env.R2_ACCOUNT_ID,
              credentials: { accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY },
            }
          : null,
      supabase:
        env.SUPABASE_URL && env.SUPABASE_SECRET_KEY
          ? {
              url: env.SUPABASE_URL,
              secretKey: env.SUPABASE_SECRET_KEY,
              maxFileBytes: env.SUPABASE_MAX_UPLOAD_MB * 1024 * 1024,
            }
          : null,
    },
    live: {
      transport: env.LIVE_TRANSPORT,
      databaseUrl: env.FIREBASE_DATABASE_URL ?? null,
      listenUrl: env.DATABASE_URL && !env.DATABASE_URL.includes('<') ? env.DATABASE_URL : null,
    },
    assistant:
      env.ANTHROPIC_API_KEY && env.ASSISTANT_ENABLED === 'true'
        ? {
            apiKey: env.ANTHROPIC_API_KEY,
            model: env.ASSISTANT_MODEL,
            photoStrongModel: env.ASSISTANT_PHOTO_MODEL_STRONG,
          }
        : null,
    /** My Garage AI (decision 2026-11-29); null = off (flag not `true`, or no key). */
    garageAi:
      env.ANTHROPIC_API_KEY && env.GARAGE_AI_ENABLED === 'true'
        ? {
            apiKey: env.ANTHROPIC_API_KEY,
            model: env.GARAGE_AI_MODEL,
            strongModel: env.GARAGE_AI_MODEL_STRONG,
          }
        : null,
    /** Speech-to-text for the voice job card; null = off (provider none, a key missing, or GARAGE_AI_ENABLED not true). */
    garageStt: garageSttConfig(env),
    /** Smart-correction LLM; null = word list only (no provider named, or its key missing). */
    smartCorrection: smartCorrectionConfig(env),
    /** Error reports to Sentry; null = off (nothing loaded, nothing sent). */
    sentry: env.SENTRY_DSN
      ? {
          dsn: env.SENTRY_DSN,
          environment: env.SENTRY_ENVIRONMENT ?? env.NODE_ENV,
          release: env.SENTRY_RELEASE ?? null,
        }
      : null,
    /** Read-only Sentry issues for Admin → Errors; null = "not connected". */
    sentryIssues:
      env.SENTRY_API_TOKEN && env.SENTRY_ORG && (env.SENTRY_PROJECT_WEB || env.SENTRY_PROJECT_API)
        ? {
            token: env.SENTRY_API_TOKEN,
            org: env.SENTRY_ORG,
            projects: {
              web: env.SENTRY_PROJECT_WEB ?? null,
              api: env.SENTRY_PROJECT_API ?? null,
            },
            baseUrl: env.SENTRY_REGION_URL.replace(/\/+$/, ''),
            environment: env.SENTRY_ENVIRONMENT ?? env.NODE_ENV,
          }
        : null,
    /** Consented events forwarded to PostHog by the worker; null = off. */
    posthog: env.POSTHOG_KEY ? { key: env.POSTHOG_KEY, host: env.POSTHOG_HOST.replace(/\/+$/, '') } : null,
  };
}

export class ConfigError extends Error {
  constructor(readonly issues: string[]) {
    super(`Invalid API configuration:\n  ${issues.join('\n  ')}`);
    this.name = 'ConfigError';
  }
}

/** Parse environment variables. Error messages name the variable, never its value (no secret leaks). */
export function loadConfig(source: Record<string, string | undefined>): Config {
  // `.env` lines like `UPSTASH_REDIS_REST_URL=` mean "not set", not "set to an empty string".
  const present = Object.fromEntries(
    Object.entries(source).filter(([, v]) => v !== undefined && v.trim() !== ''),
  );
  const parsed = schema.safeParse(present);
  if (!parsed.success) {
    throw new ConfigError(parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`));
  }
  return toConfig(parsed.data);
}

function garageSttConfig(env: {
  GARAGE_AI_ENABLED: 'true' | 'false';
  GARAGE_STT_PROVIDER: 'none' | 'sarvam' | 'openai';
  GARAGE_STT_MODEL?: string | undefined;
  GARAGE_STT_HINDI_HINTS: 'true' | 'false';
  SARVAM_API_KEY?: string | undefined;
  OPENAI_API_KEY?: string | undefined;
}): { provider: 'sarvam' | 'openai'; apiKey: string; model: string; hindiHints: boolean } | null {
  if (env.GARAGE_AI_ENABLED !== 'true') return null;
  if (env.GARAGE_STT_PROVIDER === 'sarvam' && env.SARVAM_API_KEY)
    return {
      provider: 'sarvam',
      apiKey: env.SARVAM_API_KEY,
      model: env.GARAGE_STT_MODEL ?? 'saaras:v4',
      hindiHints: env.GARAGE_STT_HINDI_HINTS === 'true',
    };
  if (env.GARAGE_STT_PROVIDER === 'openai' && env.OPENAI_API_KEY)
    return {
      provider: 'openai',
      apiKey: env.OPENAI_API_KEY,
      model: env.GARAGE_STT_MODEL ?? 'gpt-4o-mini-transcribe',
      hindiHints: false,
    };
  return null;
}

function smartCorrectionConfig(env: {
  SMART_CORRECTION_PROVIDER: 'anthropic' | 'gemini' | 'none';
  SMART_CORRECTION_MODEL?: string | undefined;
  ANTHROPIC_API_KEY?: string | undefined;
  GEMINI_API_KEY?: string | undefined;
}): { provider: 'anthropic' | 'gemini'; apiKey: string; model: string } | null {
  if (env.SMART_CORRECTION_PROVIDER === 'anthropic' && env.ANTHROPIC_API_KEY)
    return {
      provider: 'anthropic',
      apiKey: env.ANTHROPIC_API_KEY,
      model: env.SMART_CORRECTION_MODEL ?? DEFAULT_ANTHROPIC_CORRECTION_MODEL,
    };
  if (env.SMART_CORRECTION_PROVIDER === 'gemini' && env.GEMINI_API_KEY && env.SMART_CORRECTION_MODEL)
    return { provider: 'gemini', apiKey: env.GEMINI_API_KEY, model: env.SMART_CORRECTION_MODEL };
  return null;
}
