/**
 * Process entry (Cloud Run asia-south1 / local `pnpm dev`). Wires real dependencies into `createApp`,
 * listens on PORT and shuts down gracefully on SIGTERM (Cloud Run gives 10 s).
 */
import { serve } from '@hono/node-server';
import { createDb, keepPoolWarm, onDbReplyTimeout } from '@mechdost/db';
import { addUsageCounts, ping } from '@mechdost/db/repo';
import { loadKeyring, type Keyring } from '@mechdost/db/crypto';
import { configureNumberIndex } from '@mechdost/db/repo';
import { createApp } from './app';
import { mediaHostFromConfig } from './ustaad/media/from-config';
import { countingMediaHost, countingPhotoStorage, createUsageCounter } from './usage/counter';
import { apiMetrics } from './ops/api-metrics';
import { startApiOps } from './ops/loops';
import { createOpsSender } from './ops/sender';
import { createLimiter, HEAVY_READS_MAX, HEAVY_READS_MAX_WAIT_MS } from './concurrency-limit';
import { createDbHealth } from './ops/db-health';
import { createFixedAlert } from './ops/fixed-alert';
import { createOutageWatchdog, requestWindow } from './ops/outage-watchdog';
import { createAnthropicAssistant } from './assistant/provider';
import { createAiMeter } from './ai-usage/meter';
import { createAssistantRuntime } from './assistant/runtime';
import { createGarageRecords } from './garage-ai/db-records';
import { createAnthropicGarageAi } from './garage-ai/provider';
import { createAnthropicGarageTools } from './garage-ai/provider-tools';
import { createPopplerPdfReader } from './garage-ai/pdf-reader';
import { createOpenAiStt, createSarvamStt } from './garage-ai/stt';
import { createAnthropicCorrection } from './ustaad/correction/anthropic';
import { memoryCorrectionCache, redisCorrectionCache } from './ustaad/correction/cache';
import { memoryFeedSnapshots, redisFeedSnapshots } from './ustaad/feed/snapshot';
import { defaultPreviewDeps } from './ustaad/link-preview';
import { defaultOEmbedDeps } from './ustaad/video-oembed';
import { createGeminiCorrection } from './ustaad/correction/gemini';
import { createFirebaseEmailActionLinks } from './auth/email-actions';
import { createFirebaseVerifier } from './auth/firebase-verifier';
import { createAuthHttp } from './auth/keepalive-http';
import { chatLinkReader } from './notify/wa-chat-link';
import { openGeoIp } from './auth/geoip';
import { createFirebasePasswordAuthority } from './auth/password-authority';
import { qaTurnstileBypassFromEnv } from './auth/qa-turnstile-bypass';
import { createTurnstileVerifier } from './auth/turnstile';
import { httpRazorpay } from './payments/razorpay';
import { ConfigError, loadConfig } from './config';
import { log, safeError } from './logger';
import { schemaGate } from './schema-gate';
import { reportException, startSentry } from './monitoring/sentry';
import { createSentryIssuesClient } from './monitoring/sentry-issues';
import { supabaseStorage } from './photos/storage';
import { cutoutProviderFromEnv } from './photos/cutout';
import { productPhotoStore } from './photos/product-photo-store';
import { r2PhotoStorage } from './photos/r2-storage';
import { createPhotoByteCache } from './photos/byte-cache';
import { MemoryRateLimiter } from './rate-limit/limiter';
import { Redis } from '@upstash/redis';
import { bumpAllAtStart, publicCacheFromConfig } from './cache/from-config';
import { RedisRestRateLimiter } from './rate-limit/redis-rest';
import { MemorySignInThrottle, RedisSignInThrottle } from './auth/signin-throttle';
import { startSignInThrottleSelfTest } from './auth/signin-throttle-selftest';

let config;
try {
  config = loadConfig(process.env);
} catch (err) {
  if (err instanceof ConfigError) {
    log('error', 'config_invalid', { issues: err.issues });
    process.exit(1);
  }
  throw err;
}

// Error reports (decision 2026-11-14): no-op without SENTRY_DSN.
const sentry = await startSentry(config.sentry, 'api');

// Plain pool (incident 2026-12-14): the self-healing wrapper of 2026-12-13 made uncached database requests hang ~40 min
// after start (18 % of GETs 504 for ~2 h) while the plain pool had run 18 h without a fault. The deep health check stays
// for detection only (/ready, the outage watchdog's alerts); it never tears down connections.
// Reply deadline (incident 2026-12-13/14): a query on a connection that went silent fails after
// DATABASE_REPLY_DEADLINE_MS and the pool opens a fresh connection, instead of hanging for ever.
onDbReplyTimeout((afterMs) => {
  log('warn', 'db_reply_timeout', { afterMs });
});
const { db, sql } = createDb(config.databaseUrl, {
  max: config.databasePoolMax,
  transactionPooler: true,
  queryDeadlineMs: config.databaseReplyDeadlineMs,
});
await schemaGate(db, { exit: (code) => process.exit(code) });
// Heavy list reads share a few connections (concurrency-limit.ts); the deep health check knows when they are queued.
const heavyReads = createLimiter({ max: HEAVY_READS_MAX, maxWaitMs: HEAVY_READS_MAX_WAIT_MS });
const dbHealth = createDbHealth({
  ping: () => ping(db),
  busy: () => heavyReads.active() > 0,
  onFailure: (reason) => {
    log('warn', 'db_health_failed', { reason });
  },
});
const stopDbProbe = dbHealth.start();
// TEMPORARY QA Turnstile bypass (decision 2026-11-27): throws here (no start) on a bad window; a no-op when unset.
const withQaBypass = qaTurnstileBypassFromEnv(process.env, db);
/** Kept-alive connections for the sign-in path (Cloudflare, Identity Toolkit), warmed by `POST /v1/auth/warm`. */
const authHttp = createAuthHttp();
// Open connections at boot and keep two warm: the first request after a pause no longer pays a TLS + SCRAM handshake.
const stopWarm = keepPoolWarm(() => sql`select 1`, { connections: Math.min(2, config.databasePoolMax) });
// The server's own Redis behind SRH (or Upstash), spoken to with the Upstash REST client (decision 2026-11-24).
const redis = config.upstash ? new Redis({ url: config.upstash.url, token: config.upstash.token }) : null;
const rateLimiter = redis ? new RedisRestRateLimiter(redis) : new MemoryRateLimiter();
const signInThrottle = redis ? new RedisSignInThrottle(redis) : new MemorySignInThrottle();
// The real script must run on the real Redis before this process is ready (decision 2026-12-03, release.sh gates on /ready).
const signInThrottleSelfTest = redis
  ? startSignInThrottleSelfTest(redis, (reason) => {
      log('error', 'signin_throttle_selftest_failed', { reason });
      reportException(new Error('signin_throttle_selftest_failed'), { reason });
    })
  : undefined;
if (!config.upstash) log('warn', 'rate_limit_memory', { note: 'in-memory limiter — development only' });
// Public response cache (egress pass 3, decision 2026-12-08): the same local Redis through SRH (cache/from-config.ts).
const publicCache = publicCacheFromConfig(config);
// Deliver anything a stopped slot could not (lost bumps while Redis was unreachable): every tag once, at start.
bumpAllAtStart(publicCache);

// Data keyring (spec 13): delivery codes are encrypted. Required in production; without it in development the
// delivery-code steps answer 503 and everything else works.
let keyring: Keyring | null = null;
// Until a keyring is loaded the opt-out index has no key: WhatsApp messages are then not queued, and that is reported as an error
// (Sentry) at most once a minute, never silently. In production a missing key stops this process below.
// The ops alert for it is wired once the ops sender exists (`fixedAlert`, below).
let fixedAlert: ((code: string) => Promise<boolean>) | null = null;
const reportOptOutKey = (code: string) => {
  log('error', code);
  void fixedAlert?.(code);
};
configureNumberIndex(null, reportOptOutKey);
try {
  keyring = loadKeyring(process.env);
  // The WhatsApp opt-out list is indexed with this keyring; without it non-service WhatsApp messages are not queued.
  configureNumberIndex(keyring, reportOptOutKey);
} catch (err) {
  if (config.env === 'production') {
    log('error', 'keyring_missing', safeError(err));
    process.exit(1);
  }
  log('warn', 'keyring_missing', { note: 'DATA_ENCRYPTION_* not set — delivery codes unavailable' });
}

// Job photos (design 2026-11-15): a private Storage bucket, created if missing. A failure here is logged, not fatal:
// uploads then answer 503 until it is fixed (runbook photos.md).
const photoStorage = config.photoStorage ? supabaseStorage(config.photoStorage) : null;
if (photoStorage)
  void photoStorage.ensureBucket().catch((err: unknown) => {
    log('error', 'photo_bucket_failed', safeError(err));
  });
else
  log('warn', 'photos_disabled', {
    note: 'SUPABASE_URL / SUPABASE_SECRET_KEY not set — job photos unavailable',
  });

// Ustaad Network media (spec 23 § 10): R2 when its keys exist and MEDIA_HOST=r2, else Supabase Storage (Q-U1).
const um = config.ustaadMedia;
// Usage & limits (founder 2026-11-26): R2 calls are counted in memory (estimated Class A/B) and flushed every minute.
const usageCounter = createUsageCounter();
const plainHost = mediaHostFromConfig(um);
const mediaHost = plainHost?.id === 'r2' ? countingMediaHost(plainHost, usageCounter) : plainHost;
if (um.host === 'r2' && !um.r2)
  log('warn', 'ustaad_media_r2_missing', { note: 'R2_* not set — using Supabase Storage' });
if (!mediaHost) log('warn', 'ustaad_media_disabled', { note: 'no media host — Ustaad uploads answer 503' });

// Product photos (decision 2026-12-08, runbook photos-to-r2.md): PRODUCT_PHOTO_STORE=r2 writes new photos to the public
// R2 bucket and reads copied ones from it (Supabase as the fallback). Without R2 keys everything stays on Supabase.
const pp = config.productPhotos;
const productPhotoR2 = pp.r2 ? countingPhotoStorage(r2PhotoStorage(pp.r2), usageCounter) : null;
if (pp.mode === 'r2' && !productPhotoR2)
  log('warn', 'product_photos_r2_missing', {
    note: 'R2_* not set — product photos stay on Supabase Storage',
  });
const productPhotos = productPhotoStore({ mode: pp.mode, supabase: photoStorage, r2: productPhotoR2 });
if (productPhotos?.writesToR2)
  void productPhotos.ensureWriter().catch((err: unknown) => {
    log('error', 'product_photo_bucket_failed', safeError(err));
  });

// Owner vehicle photos (My Vehicles, decision 2026-12-08): the private R2 bucket; HEAD check only (the founder creates
// the bucket, this never creates or changes one). Without R2 keys: in production none (owner photos unavailable, the
// admin switch stays off; ship plan 2026-12-09); in development the private Supabase photo bucket, with a warning.
const vp = config.vehiclePhotos;
const vehiclePhotoR2 = vp.r2 ? countingPhotoStorage(r2PhotoStorage(vp.r2), usageCounter) : null;
if (vehiclePhotoR2)
  void vehiclePhotoR2.ensureBucket().catch((err: unknown) => {
    log('error', 'vehicle_photo_bucket_failed', safeError(err));
  });
else
  log('warn', 'vehicle_photo_r2_missing', {
    note:
      config.env === 'production'
        ? 'R2_* not set — owner vehicle photos are unavailable'
        : 'R2_* not set — owner vehicle photos use Supabase Storage (development only)',
  });
const vehiclePhotoStorage = vehiclePhotoR2 ?? (config.env === 'production' ? null : photoStorage);
const cutoutProvider = cutoutProviderFromEnv(vp.cutoutProvider);

// AI cost log (founder 2026-12-01): one meter for every model call; rows are written in batches after the reply.
const ai = createAiMeter(db);
const assistantRuntime = createAssistantRuntime(db, { meter: ai.meter });
const app = createApp({
  aiMeter: ai.meter,
  opsAlert: (code) => fixedAlert?.(code) ?? Promise.resolve(false),
  assistantRuntime,
  keyring,
  config,
  db,
  dbHealth,
  heavyReads,
  verifier: createFirebaseVerifier(config.firebaseProjectId, config.firebaseKeyFile),
  rateLimiter,
  signInThrottle,
  ...(signInThrottleSelfTest ? { signInThrottleSelfTest } : {}),
  // Device list places (decision 2026-11-28): null without GEOIP_CITY_DB or when the file cannot be read.
  geoip: await openGeoIp(config.geoipCityDb),
  chatLink: chatLinkReader(config.whatsapp),
  assistant: config.assistant ? createAnthropicAssistant(config.assistant) : null,
  // My Garage AI (decision 2026-11-29): the model, and the owner's own garage as the only records it may read.
  garageAi: config.garageAi ? createAnthropicGarageAi({ ...config.garageAi, meter: ai.meter }) : null,
  garageRecords: createGarageRecords(db),
  // Second batch (founder 2026-11-29): same switches; the speech vendor is chosen by GARAGE_STT_PROVIDER (none = voice off).
  garageAiTools: config.garageAi ? createAnthropicGarageTools({ ...config.garageAi, meter: ai.meter }) : null,
  // The PDF reader runs poppler (apps/api/Dockerfile) as a limited child process; without poppler it answers "send a photo".
  pdfReader: createPopplerPdfReader(),
  speechToText: !config.garageStt
    ? null
    : config.garageStt.provider === 'sarvam'
      ? createSarvamStt(config.garageStt)
      : createOpenAiStt(config.garageStt),
  // Ustaad smart correction (spec 23 § 11): an LLM only when SMART_CORRECTION_PROVIDER names one; else the word list.
  smartCorrection: !config.smartCorrection
    ? null
    : config.smartCorrection.provider === 'anthropic'
      ? createAnthropicCorrection({ ...config.smartCorrection, meter: ai.meter })
      : createGeminiCorrection(config.smartCorrection),
  correctionCache: redis ? redisCorrectionCache(redis) : memoryCorrectionCache(),
  feedSnapshots: redis ? redisFeedSnapshots(redis) : memoryFeedSnapshots(),
  linkPreview: defaultPreviewDeps(),
  videoOEmbed: defaultOEmbedDeps(),
  passwordAuth: config.firebaseApiKey
    ? createFirebasePasswordAuthority({
        projectId: config.firebaseProjectId,
        apiKey: config.firebaseApiKey,
        keyFile: config.firebaseKeyFile,
        ...(config.authEmulatorHost ? { emulatorHost: config.authEmulatorHost } : {}),
        http: authHttp,
      })
    : null,
  authHttp,
  emailActions: createFirebaseEmailActionLinks({
    projectId: config.firebaseProjectId,
    keyFile: config.firebaseKeyFile,
  }),
  turnstile: config.turnstileSecret
    ? withQaBypass(createTurnstileVerifier(config.turnstileSecret, authHttp))
    : null,
  razorpay: config.razorpay ? httpRazorpay(config.razorpay.keyId, config.razorpay.keySecret) : null,
  sentryIssues: config.sentryIssues ? createSentryIssuesClient(config.sentryIssues) : null,
  photoStorage,
  productPhotoStore: productPhotos,
  vehiclePhotoStorage,
  cutoutProvider,
  mediaHost,
  photoCache: config.photoCacheBytes > 0 ? createPhotoByteCache(config.photoCacheBytes) : null,
  publicCache,
});
if (!config.firebaseApiKey || !config.turnstileSecret)
  log('warn', 'password_sign_in_disabled', {
    note: 'FIREBASE_API_KEY or TURNSTILE_SECRET_KEY not set — /v1/auth/password returns 503',
  });
if (!config.assistant)
  log('warn', 'assistant_disabled', {
    note: 'assistant off (ASSISTANT_ENABLED is not true or ANTHROPIC_API_KEY is unset) — /v1/assistant returns 503',
  });

const server = serve({ fetch: app.fetch, port: config.port }, (info) => {
  log('info', 'listening', { port: info.port, env: config.env, authEmulator: config.usingAuthEmulator });
  // RAZORPAY_ALLOW_TEST_KEYS (pre-launch testing): online payments are fake. Never with real customers.
  if (config.env === 'production' && config.razorpay?.testMode)
    log('warn', 'razorpay_test_keys_in_production', {
      note: 'online payments are test payments; switch to live keys before real customers',
    });
});

const flushUsage = () =>
  usageCounter
    .flush((period, deltas) => addUsageCounts(db, period, deltas))
    .catch((err: unknown) => {
      log('warn', 'usage_counts_flush_failed', safeError(err));
    });
const usageFlushTimer = setInterval(() => {
  void flushUsage();
}, 60_000);
usageFlushTimer.unref();

// System health (founder 2026-12-02): this instance's request numbers every minute, and the worker's heartbeat every
// 5 minutes (a dead worker cannot report itself). Messages go straight to Meta and Resend (ops/sender.ts).
const opsSender = createOpsSender({ whatsapp: config.opsAlerts.whatsapp, email: config.email });
fixedAlert = createFixedAlert({
  sender: opsSender,
  recipients: {
    whatsapp: config.opsAlerts.whatsappTo,
    emails: config.opsAlerts.emailTo.map((email) => ({ email, locale: 'en' as const })),
    whatsappLocale: 'en',
  },
});
// Outage watchdog (incident 2026-12-11..12): memory only, sends straight to Meta and Resend, works with the database down.
const outageWatchdog = createOutageWatchdog({
  window: requestWindow,
  dbState: () => dbHealth.last,
  sender: opsSender,
  recipients: {
    whatsapp: config.opsAlerts.whatsappTo,
    emails: config.opsAlerts.emailTo.map((email) => ({ email, locale: 'en' as const })),
    whatsappLocale: 'en',
  },
});
const stopOutageWatchdog = outageWatchdog.start();
const apiOps = startApiOps({
  db,
  sender: opsSender,
  env: { whatsappTo: config.opsAlerts.whatsappTo, emailTo: config.opsAlerts.emailTo },
  metrics: apiMetrics,
});

let stopping = false;
function shutdown(signal: string) {
  if (stopping) return;
  stopping = true;
  log('info', 'shutdown', { signal });
  stopWarm();
  stopDbProbe();
  stopOutageWatchdog();
  clearInterval(usageFlushTimer);
  apiOps.stop();
  server.close(() => {
    void Promise.all([flushUsage(), ai.writer.flush(), assistantRuntime.flush()])
      .then(() => Promise.all([sql.end({ timeout: 5 }), sentry.flush()]))
      .finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(1), 9000).unref();
}
process.on('SIGTERM', () => {
  shutdown('SIGTERM');
});
process.on('SIGINT', () => {
  shutdown('SIGINT');
});
