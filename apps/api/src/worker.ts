/**
 * Worker entry (Cloud Run service with min 1 instance and CPU always allocated, or a VM): background loops that
 * must not live in request handlers: the live relay (decision 2026-11-01), the outbox dispatcher, the order/stock
 * timers, and PostHog forwarding (decision 2026-11-14).
 */
import { RSA_PAYMENT_WINDOW_MINUTES } from '@mechdost/shared/rsa';
import { createDb, createListener, keepPoolWarm, onDbReplyTimeout } from '@mechdost/db';
import { purgeDueVehiclePhotoFiles } from './photos/vehicle-photo-purge';
import { r2PhotoStorage } from './photos/r2-storage';
import { supabaseStorage } from './photos/storage';
import { recyclingPool, runBounded } from './sweep-pool';
import { backstopGate } from './backstop';
import { sweepWatch } from './sweep-watch';
import { offerEdgeWatch } from './offer-edges';
import { createRevalidator } from './revalidate';
import { loadKeyring, type Keyring } from '@mechdost/db/crypto';
import { grievanceContactLine } from '@mechdost/shared/company';
import { trustLineText } from '@mechdost/shared/content';
import { defaultEmailTrustLine } from '@mechdost/shared/email-layout';
import {
  configureNumberIndex,
  opsWhatsAppSkipStats,
  autoCloseResolvedTickets,
  getWhatsAppTemplateStatuses,
  globalFlagSetting,
  readStatusCounts,
  runGarageReminderSweep,
  runCartReminderSweep,
  runWorkshopListingSweep,
  runPriceAlertSweep,
  runReviewRequestSweep,
  runCampaignSweep,
  runMechanicFormReminder,
  purgeCampaignLists,
  stopIdleCampaigns,
  bridgeInboundWhatsApp,
  emailOverrideFor,
  ensureEventPartitions,
  getCompany,
  getPublishedContent,
  expireDueAssignments,
  expireDueServiceRequests,
  expireDueRsaOffers,
  alertUnassignedRsa,
  expireDueDeliveryOffers,
  resumePausedAgents,
  expireUnpaidRsa,
  releaseExpiredReservations,
  expireUnpaidOnlineOrders,
  buildDueDataExports,
  expireDataExports,
  expireDueCoins,
  publicOfferEdges,
  notifyServedWaitlist,
  recomputeCopurchase,
  refreshProductPopularity,
  recordDailyPricesIfChanged,
  buildUstaadZoneCounts,
  expireUstaadJobs,
  releaseUstaadWhatsAppHolds,
  purgeUstaadRemovedArchive,
  runUstaadReportClock,
  sendUstaadRulesReminders,
  sendUstaadWeeklyDigests,
  closeQuietUstaadQuestions,
  warnUstaadMediaBudget,
  expireUstaadStories,
  releaseDueCoinRewards,
  expireQuotes,
  globalIntSetting,
  lastUsageRunAt,
  loadBillSource,
  purgeFinishedNotices,
  purgeWhatsAppAiReplies,
  purgeWaFollowUps,
  purgeOldNotices,
  purgeCodeAttempts,
  queueOfferExpiryReminders,
  queueRefundOverdueAlerts,
  queueOrderSlaAlerts,
  queueQuoteExpiringEmails,
  readForwardableEvents,
  busyEndedSince,
  resumeEndedPauses,
  sweepPendingShops,
  withStatementTimeout,
  type Tx,
  rollupGrowth,
  rollupUstaadAnalytics,
} from '@mechdost/db/repo';
import { createPosthogSender, startPosthogForwarder } from './analytics/posthog';
import { runUstaadHourly, runUstaadNightly, type UstaadHourlyState } from './ustaad/identity-jobs';
import { FailureBackoff } from './backoff';
import { dispatchDueRefunds, reconcileDueRefunds } from './payments/refunds';
import { httpRazorpay } from './payments/razorpay';
import { ConfigError, loadConfig } from './config';
import { createAiMeter } from './ai-usage/meter';
import { runAssistantLearning } from './assistant/learning';
import { createAnthropicAssistant } from './assistant/provider';
import { createAssistantData } from './assistant/data';
import { createAssistantRuntime } from './assistant/runtime';
import { createPartPhotoReader } from './assistant/photo-read';
import { runWhatsAppFollowUps } from './assistant/follow-up';
import { runWhatsAppAutoReplies } from './assistant/whatsapp-autoreply';
import { createSarvamStt } from './garage-ai/stt';
import { createWhatsAppPhotoDownloader, createWhatsAppVoiceDownloader } from './notify/whatsapp-media';
import { chatLinkReader } from './notify/wa-chat-link';
import { createWhatsAppTextSender, createWhatsAppTypingIndicator } from './notify/whatsapp';
import { MemoryRateLimiter } from './rate-limit/limiter';
import { RedisRestRateLimiter } from './rate-limit/redis-rest';
import { Redis } from '@upstash/redis';
import { pollingPublisher, type LivePublisher } from './live/publisher';
import { withDeadline } from './notify/deadline';
import { startDispatcher, type ChannelAdapter } from './notify/dispatcher';
import { createEmailAdapter } from './notify/email';
import { createBillAttachmentLoader } from './notify/pdf/attachment';
import { createFirebaseTransport, createPushAdapter } from './notify/push';
import { createWhatsAppAdapter } from './notify/whatsapp';
import { campaignHealth } from './notify/wa-campaigns';
import { startRelay } from './live/relay';
import { createRtdbPublisher } from './live/rtdb';
import { createHeldPhotoSource } from './notify/held-photo';
import { mediaHostFromConfig } from './ustaad/media/from-config';
import { log, safeError } from './logger';
import { backgroundInvalidator, publicCacheFromConfig } from './cache/from-config';
import { startSentry } from './monitoring/sentry';
import { schemaGate } from './schema-gate';
import { runUsageCheck, usageSourcesFromConfig } from './usage/check';
import { startWorkerOps } from './ops/loops';
import { createReadingCollector } from './ops/readings';
import { checkOptOutSkipSpike, createFixedAlert } from './ops/fixed-alert';
import { createOpsSender } from './ops/sender';
import { createStatusReport } from './ops/status-report';
import { createStatusProbes, statusProbeTargets } from './ops/status-probes';
import { opsRecipients } from './ops/runner';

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
const sentry = await startSentry(config.sentry, 'worker');

// The shared pool is NEVER replaced: the live relay and other long-lived parts are built once with it (live 2026-11-28
// 15:46 IST: swapping it left the relay on an ended pool, `live_relay_failed` every second). The short 30 s sweeps run
// on their own small pool through `boundedShared`, which recycles only that pool when a run hangs on a dead connection
// (DC-B11 root cause, `sweep-pool.ts`).
// Plain shared pool again (incident 2026-12-14): the self-healing wrapper's 2 s health ping timed out whenever the two
// connections were busy, recycled the pool 26 times in 3 h and failed every in-flight sweep. Never swap this pool
// (2026-11-28 lesson); the short sweeps keep their own recyclable pools below.
// Every worker pool behind the transaction pooler has the reply deadline (DEFAULT_REPLY_DEADLINE_MS, 130 s, above the
// 120 s statement_timeout; incident 2026-12-13/14): a query on a connection that went silent fails and the pool replaces
// the connection, instead of the job hanging for ever.
onDbReplyTimeout((afterMs) => {
  log('warn', 'db_reply_timeout', { afterMs });
});
const { db, sql } = createDb(config.databaseUrl, { max: 2, transactionPooler: true });
await schemaGate(db, { exit: (code) => process.exit(code) });
const sweepPool = recyclingPool(() => {
  const c = createDb(config.databaseUrl, { max: 2, transactionPooler: true });
  return { db: c.db, close: () => c.sql.end({ timeout: 0 }) };
});
let recyclingSweeps: Promise<void> | null = null;
const SHARED_SWEEP_DEADLINE_MS = 120_000;
const boundedShared = <T>(phase: string, work: (pool: Tx) => Promise<T>): Promise<T> =>
  runBounded(
    SHARED_SWEEP_DEADLINE_MS,
    phase,
    () => work(sweepPool.db),
    () => {
      if (recyclingSweeps) return recyclingSweeps;
      log('warn', 'sweep_pool_recycled', { sweep: phase, afterMs: SHARED_SWEEP_DEADLINE_MS });
      recyclingSweeps = sweepPool.recycle().finally(() => {
        recyclingSweeps = null;
      });
      return recyclingSweeps;
    },
  );
/**
 * Send-time lookups of the email adapter (template override, company, trust line, bill source): a local
 * statement_timeout plus an app deadline, so a slow or locked query falls back to the safe default text instead of
 * holding a mail for the 120 s server timeout (incident 2026-11-16, SQLSTATE 57014).
 */
// Live 2026-11-28: the mail lookups shared the 2-connection sweep pool and waited behind ~9 interval sweeps until their
// deadlines, so the bill mails (most lookups) failed every retry with send_timeout. They get their own small pool.
const mailLookups = createDb(config.databaseUrl, { max: 2, transactionPooler: true });
const bounded = <T>(ms: number, name: string, fn: (tx: Tx) => Promise<T>): Promise<T> =>
  withDeadline(ms + 2_000, name, () => withStatementTimeout(mailLookups.db, ms, fn));
const publisher: LivePublisher =
  config.live.transport === 'rtdb' && config.live.databaseUrl
    ? createRtdbPublisher({
        projectId: config.firebaseProjectId,
        databaseUrl: config.live.databaseUrl,
        keyFile: config.firebaseKeyFile,
      })
    : pollingPublisher;
// Egress (2026-12-08): while the LISTEN connection is ready, the relay and the WhatsApp bridge are woken by NOTIFY, so
// their timers only backstop missed wake-ups: relay every 5 s (was 1 s), bridge every 10 s (was 2 s). Until LISTEN is
// ready, or if it fails, every tick runs as before (`backstop.ts`).
const listen = { ready: false };
const relay = startRelay({ db, publisher, shouldSweep: backstopGate(5, () => listen.ready) });
const ustaadHost = mediaHostFromConfig(config.ustaadMedia);
const adapters: ChannelAdapter[] = [
  ...(config.whatsapp
    ? [
        createWhatsAppAdapter(config.whatsapp, {
          // The photo of a held Mechanic Network post in the staff alert (2026-12-22); without a media store it goes as text.
          heldPhoto: ustaadHost
            ? createHeldPhotoSource({ db: mailLookups.db, host: ustaadHost, meta: config.whatsapp })
            : null,
        }),
      ]
    : []),
  ...(config.email
    ? [
        createEmailAdapter(config.email, {
          loadOverride: (key, locale) => bounded(4_000, 'override', (d) => emailOverrideFor(d, key, locale)),
          // The grievance officer from Admin -> Company details; EMAIL_GRIEVANCE_CONTACT stays the fallback.
          loadGrievanceContact: async () =>
            bounded(4_000, 'grievance', async (d) => grievanceContactLine((await getCompany(d)).details)),
          // The bill / receipt PDF on the bill emails (Q194): built here from the stored bill or order, not queued.
          loadAttachment: createBillAttachmentLoader({
            loadSource: (input) => bounded(10_000, 'bill_source', (d) => loadBillSource(d, input)),
            loadCompany: () => bounded(4_000, 'company', async (d) => (await getCompany(d)).details),
          }),
          // Order emails' "genuine parts" footer line (Admin -> Content `trust.emailFooter`; design 2026-11-15).
          loadTrustLine: async (locale) =>
            trustLineText(
              (await bounded(4_000, 'trust_line', (d) => getPublishedContent(d, { locale, cityId: null })))[
                'trust.emailFooter'
              ],
              defaultEmailTrustLine(locale),
            ),
        }),
      ]
    : []),
  // Web push through Firebase Cloud Messaging (spec 10, 2026-11-15): only with the real Firebase project (the
  // emulator and demo projects have no messaging). Tokens only exist once the VAPID key is set (Q103).
  ...(config.usingAuthEmulator || config.firebaseProjectId.startsWith('demo-')
    ? []
    : [
        createPushAdapter({
          db,
          webBaseUrl: config.webBaseUrl,
          transport: createFirebaseTransport({
            projectId: config.firebaseProjectId,
            keyFile: config.firebaseKeyFile,
          }),
        }),
      ]),
];
// Encrypted payload fields (delivery codes, invite tokens) need the data keyring; a channel without it must not start.
let keyring: Keyring | null = null;
// Until a keyring is loaded the opt-out index has no key: WhatsApp messages are then not queued, and that is reported as an error
// (Sentry) at most once a minute, never silently. In production a missing key stops this process below.
let optOutKeyAlert: ((code: string) => Promise<boolean>) | null = null;
const reportOptOutKey = (code: string) => {
  log('error', code);
  void optOutKeyAlert?.(code);
};
configureNumberIndex(null, reportOptOutKey);
if (adapters.length > 0) {
  try {
    keyring = loadKeyring(process.env);
    configureNumberIndex(keyring, reportOptOutKey);
  } catch (err) {
    log('error', 'worker_keyring_missing', safeError(err));
    process.exit(1);
  }
}
// The dispatcher has its own connection so long background jobs (exports, copurchase) can never starve it.
// A channel without its key is off by design (rows for it stay pending), so the start line says which are off.
const notifyConn = createDb(config.databaseUrl, { max: 1, transactionPooler: true });
if (!config.email) log('warn', 'notify_channel_off', { channel: 'email', missing: 'RESEND_API_KEY' });
if (!config.whatsapp) log('warn', 'notify_channel_off', { channel: 'whatsapp', missing: 'WHATSAPP_*' });
const dispatcher = startDispatcher({ db: notifyConn.db, adapters, keyring });

// The WhatsApp loops never wait forever (live 2026-12-07: a run that never settled left `bridging` / `replying` true and
// messages sat unhandled): after this deadline the run counts as failed and the next one may start.
const WA_LOOP_DEADLINE_MS = 60_000;
// The WhatsApp loops run on their own small pool, swapped for a fresh one when a run hits the deadline (live
// 2026-12-07: connections to the pooler died silently and every query on them hung, the DC-B11 pattern). Never the
// shared `db`, so long-lived parts are not affected by the swap.
const waPool = recyclingPool(() => {
  const c = createDb(config.databaseUrl, { max: 2, transactionPooler: true });
  return { db: c.db, close: () => c.sql.end({ timeout: 0 }) };
});
let recyclingWa: Promise<void> | null = null;
// Set by the reply loop: its assistant runtime (spend cap, question log) moves to the fresh pool too (live 2026-12-07:
// the runtime on the shared pool hung every reply on the spend check).
let onWaPoolRecycled: () => void = () => undefined;
const recycleWaPool = (phase: string): Promise<void> => {
  if (recyclingWa) return recyclingWa;
  log('warn', 'sweep_pool_recycled', { sweep: phase, afterMs: WA_LOOP_DEADLINE_MS });
  recyclingWa = waPool
    .recycle()
    .then(() => {
      onWaPoolRecycled();
    })
    .finally(() => {
      recyclingWa = null;
    });
  return recyclingWa;
};
// Set once the reply loop exists: a message the bridge routes to the assistant is answered at once, not on the next
// tick (founder 2026-12-07: "can u make the replies faster").
let kickWhatsAppReplies: () => void = () => undefined;
// Inbound WhatsApp → support tickets (spec 09). Only while WhatsApp is on; one event per transaction.
let bridging = false;
const runWhatsAppBridgeOnce = () => {
  if (bridging) return;
  bridging = true;
  // With the assistant configured too, the admin switch `whatsapp.ai_autoreply` decides per message (spec 18).
  void runBounded(
    WA_LOOP_DEADLINE_MS,
    'whatsapp_bridge',
    () =>
      bridgeInboundWhatsApp(waPool.db, {
        cityCode: config.defaultCityCode,
        autoReply: config.assistant !== null,
      }),
    () => recycleWaPool('whatsapp_bridge'),
  )
    .then((r) => {
      if (r.processed > 0) log('info', 'whatsapp_bridge', { ...r });
      if (r.ai > 0) kickWhatsAppReplies();
    })
    .catch((err: unknown) => {
      log('error', 'whatsapp_bridge_failed', safeError(err));
    })
    .finally(() => {
      bridging = false;
    });
};
// The webhook wakes this at once (`wa_inbound` on the live LISTEN connection, founder 2026-12-07: "make it instant");
// the 2 s tick stays as the backstop when the wake-up is missed or LISTEN is not configured; while LISTEN is ready only
// every 5th tick runs (10 s, egress 2026-12-08), and an idle run is one plain read (`hasInboundWhatsApp`).
const bridgeBackstop = backstopGate(5, () => listen.ready);
const bridgeTimer = config.whatsapp
  ? setInterval(() => {
      if (bridgeBackstop()) runWhatsAppBridgeOnce();
    }, 2000)
  : null;
bridgeTimer?.unref();

// Shop accept timers (spec 04): offers past their DB-clock deadline go back to admin for rerouting. Every 30 s;
// each expiry is its own compare-and-set transaction, so several workers may run this safely.
let expiring = false;
const expiryTimer = setInterval(() => {
  if (expiring) return;
  expiring = true;
  void boundedShared('assignments', (pool) => expireDueAssignments(pool))
    .then(({ expired, failed }) => {
      if (expired > 0) log('info', 'assignments_expired', { count: expired });
      for (const f of failed)
        log('error', 'assignment_expiry_failed', {
          assignmentId: f.assignmentId,
          rowKeys: f.rowKeys,
          ...safeError(f.error),
        });
    })
    .catch((err: unknown) => {
      log('error', 'assignment_expiry_failed', safeError(err));
    })
    .finally(() => {
      expiring = false;
    });
}, 30_000);
expiryTimer.unref();

// Workshop acceptance timer (spec 06, workshops tier 1): requests waiting in `awaiting_workshop` past
// `service.acceptance_timeout_min` go back to routing and count against the workshop. Every 30 s; each expiry is its
// own compare-and-set transaction under the request lock, so several workers may run this safely.
let expiringRequests = false;
const requestTimer = setInterval(() => {
  if (expiringRequests) return;
  expiringRequests = true;
  void boundedShared('service_requests', (pool) => expireDueServiceRequests(pool))
    .then(({ expired, failed }) => {
      if (expired > 0) log('info', 'service_requests_expired', { count: expired });
      for (const f of failed)
        log('error', 'service_request_expiry_failed', { requestId: f.requestId, ...safeError(f.error) });
    })
    .catch((err: unknown) => {
      log('error', 'service_request_expiry_failed', safeError(err));
    })
    .finally(() => {
      expiringRequests = false;
    });
}, 30_000);
requestTimer.unref();

// Roadside (spec 22): an offer past the city's accept timer goes back to the dispatch queue, and a request whose advance
// was not paid within the window is closed (nothing was charged). Every 30 s; each is its own compare-and-set
// transaction under the request lock, so several workers may run this safely.
// Delivery agents (spec 24): offers past their timer go back to the admin queue; paused agents with an end date
// resume. One transaction per offer, so several workers may run this safely.
// DC-B11: a heartbeat (due count) every 10 min and one warning when a run hangs, so "nothing due" and "stuck" differ.
const deliveryWatch = sweepWatch('delivery_offers', {
  heartbeatEvery: 20,
  stuckAfterMs: 120_000,
  log: (message, data) => {
    log(message === 'sweep_stuck' ? 'warn' : 'info', message, data);
  },
});
// Live 2026-11-28 (DC-B11 root cause): a run waited ~4 h on a dead connection of the shared pool (nothing on the
// server, no lock), so every later run was skipped. The sweep now has its own one-connection pool, a 60 s deadline per
// run, and a fresh pool after a timeout (`sweep-pool.ts`).
const deliveryPool = recyclingPool(() => {
  const c = createDb(config.databaseUrl, { max: 1, transactionPooler: true });
  return { db: c.db, close: () => c.sql.end({ timeout: 0 }) };
});
let deliveryDue = 0;
const deliveryTimer = setInterval(() => {
  if (!deliveryWatch.begin(Date.now())) return;
  deliveryDue = 0;
  void runBounded(
    60_000,
    'delivery_offers',
    async () => {
      const r = await expireDueDeliveryOffers(deliveryPool.db);
      return { ...r, resumed: await resumePausedAgents(deliveryPool.db) };
    },
    async () => {
      log('warn', 'sweep_pool_recycled', { sweep: 'delivery_offers', afterMs: 60_000 });
      await deliveryPool.recycle();
    },
  )
    .then(({ due, expired, failed, resumed }) => {
      deliveryDue = due;
      if (expired > 0) log('info', 'delivery_offers_expired', { count: expired });
      // A due offer that neither expired nor failed would otherwise be silent (DC-B11): say so.
      if (due > expired + failed.length)
        log('warn', 'delivery_offers_not_expired', { due, expired, failed: failed.length });
      for (const f of failed)
        log('error', 'delivery_offer_expiry_failed', { offerId: f.offerId, ...safeError(f.error) });
      if (resumed > 0) log('info', 'delivery_agents_resumed', { count: resumed });
    })
    .catch((err: unknown) => {
      log('error', 'delivery_sweep_failed', safeError(err));
    })
    .finally(() => {
      deliveryWatch.end(Date.now(), { due: deliveryDue });
    });
}, 30_000);

let expiringRsa = false;
const rsaTimer = setInterval(() => {
  if (expiringRsa) return;
  expiringRsa = true;
  void boundedShared('rsa_offers', (pool) => expireDueRsaOffers(pool))
    .then(async ({ expired, failed }) => {
      if (expired > 0) log('info', 'rsa_offers_expired', { count: expired });
      for (const f of failed)
        log('error', 'rsa_offer_expiry_failed', { offerId: f.offerId, ...safeError(f.error) });
      const stale = await alertUnassignedRsa(db);
      if (stale.alerted > 0) log('info', 'rsa_unassigned_alerted', { count: stale.alerted });
      for (const f of stale.failed)
        log('error', 'rsa_unassigned_alert_failed', { requestId: f.requestId, ...safeError(f.error) });
      const unpaid = await expireUnpaidRsa(db, { olderThanMinutes: RSA_PAYMENT_WINDOW_MINUTES });
      if (unpaid.closed > 0) log('info', 'rsa_unpaid_closed', { count: unpaid.closed });
      for (const f of unpaid.failed)
        log('error', 'rsa_unpaid_close_failed', {
          requestId: f.requestId,
          rowKeys: f.rowKeys,
          ...safeError(f.error),
        });
    })
    .catch((err: unknown) => {
      log('error', 'rsa_sweep_failed', safeError(err));
    })
    .finally(() => {
      expiringRsa = false;
    });
}, 30_000);
rsaTimer.unref();
deliveryTimer.unref();

// Public response cache (egress pass 3, decision 2026-12-08): sweeps that put stock or offers back on sale clear the
// API's cached catalogue answers and ask the website to refresh, like the API's own writes do.
const invalidatePublic = backgroundInvalidator(publicCacheFromConfig(config), config);

// Pauses with an end date resume by themselves (Q28, user 2026-11-13). Every 60 s; each shop is its own
// compare-and-set, so several workers may run this safely.
let resuming = false;
const pauseTimer = setInterval(() => {
  if (resuming) return;
  resuming = true;
  void boundedShared('pauses', (pool) =>
    resumeEndedPauses(pool, new Date(), (shopId, err) => {
      log('error', 'pause_resume_failed', { shopId, ...safeError(err) });
    }),
  )
    .then((count) => {
      if (count > 0) {
        log('info', 'pauses_ended', { count });
        void invalidatePublic(['catalogue']); // the shop's offers are back on sale
      }
    })
    .catch((err: unknown) => {
      log('error', 'pause_resume_failed', safeError(err));
    })
    .finally(() => {
      resuming = false;
    });
}, 60_000);
pauseTimer.unref();

// A shop's "busy for N hours" ends by itself (no write when it does), and a cached catalogue list still hides its offers:
// every 60 s ask which busy times ran out since the last look and clear the catalogue cache (spec 16 "Database egress",
// 2026-12-15: cached answers are now kept for minutes). The window is on the database's clock and the first look reaches 5 minutes back, so a restart misses none.
let lastBusyLook: Date | null = null;
let lookingAtBusy = false;
const busyTimer = setInterval(() => {
  if (lookingAtBusy) return;
  lookingAtBusy = true;
  void boundedShared('busy_ended', (pool) => busyEndedSince(pool, lastBusyLook))
    .then(({ count, at }) => {
      lastBusyLook = at;
      if (count > 0) {
        log('info', 'busy_ended', { count });
        void invalidatePublic(['catalogue']); // the shop's offers are back on sale
      }
    })
    .catch((err: unknown) => {
      log('error', 'busy_ended_check_failed', safeError(err));
    })
    .finally(() => {
      lookingAtBusy = false;
    });
}, 60_000);
busyTimer.unref();

// Pending shops are checked against the go-live gates every hour (audit 2026-12-10, B-H1), so a shop released by
// something no event covers (agreement switched off, a PIN activated) does not wait forever.
let sweepingPending = false;
const pendingShopTimer = setInterval(() => {
  if (sweepingPending) return;
  sweepingPending = true;
  void boundedShared('pending_shops', (pool) =>
    sweepPendingShops(pool, {
      onRowError: (id, err) => {
        log('error', 'pending_shop_sweep_row_failed', { id, ...safeError(err) });
      },
    }),
  )
    .then((r) => {
      if (r.live > 0 || r.failed > 0) {
        log('info', 'pending_shops_swept', r);
        if (r.live > 0) void invalidatePublic(['catalogue']);
      }
    })
    .catch((err: unknown) => {
      log('error', 'pending_shop_sweep_failed', safeError(err));
    })
    .finally(() => {
      sweepingPending = false;
    });
}, 3_600_000);
pendingShopTimer.unref();

// Owner vehicle photos (security review 2026-12-08): files of deleted photos that are still stored, and of photos staff
// hid 90 days ago, are removed every hour (`photos/vehicle-photo-purge.ts`). The stores are the private R2 bucket and,
// for photos written without R2 keys, the private Supabase bucket; a photo's media row names its bucket.
const purgeStores = [
  ...(config.vehiclePhotos.r2
    ? [r2PhotoStorage({ ...config.vehiclePhotos.r2, cacheControl: 'private, max-age=0, no-store' })]
    : []),
  ...(config.photoStorage ? [supabaseStorage(config.photoStorage)] : []),
];
let purgingPhotos = false;
const photoPurgeTimer = setInterval(() => {
  if (purgingPhotos || purgeStores.length === 0) return;
  purgingPhotos = true;
  void boundedShared('vehicle_photo_purge', (pool) => purgeDueVehiclePhotoFiles(pool, purgeStores))
    .then(({ due, purged, failed, skipped }) => {
      if (purged > 0) log('info', 'vehicle_photo_files_purged', { count: purged, due });
      if (skipped > 0) log('warn', 'vehicle_photo_purge_skipped', { count: skipped });
      for (const f of failed)
        log('error', 'vehicle_photo_purge_failed', { photoId: f.photoId, ...safeError(f.error) });
    })
    .catch((err: unknown) => {
      log('error', 'vehicle_photo_purge_sweep_failed', safeError(err));
    })
    .finally(() => {
      purgingPhotos = false;
    });
}, 3_600_000);
photoPurgeTimer.unref();

// Stock hold expiry (spec 04): holds past `checkout.cod_reservation_minutes` go back on sale. Every 60 s; one
// transaction per hold (order row locked first), so several workers may run this safely.
let releasing = false;
const holdTimer = setInterval(() => {
  if (releasing) return;
  releasing = true;
  void boundedShared('reservations', (pool) => releaseExpiredReservations(pool))
    .then(({ released, failed }) => {
      if (released > 0) {
        log('info', 'reservations_expired', { count: released });
        void invalidatePublic(['catalogue']); // stock back on sale
      }
      for (const f of failed)
        log('error', 'reservation_expiry_failed', { reservationId: f.reservationId, ...safeError(f.error) });
    })
    .catch((err: unknown) => {
      log('error', 'reservation_expiry_failed', safeError(err));
    })
    .finally(() => {
      releasing = false;
    });
}, 60_000);
holdTimer.unref();

// Support auto-close (design 2026-11-15 item 5): a request "resolved" `support.auto_close_days` ago with no customer
// reply is closed. Every 10 min; one conditional UPDATE per request on its version, so several workers are safe.
let closingTickets = false;
const ticketCloseTimer = setInterval(() => {
  if (closingTickets) return;
  closingTickets = true;
  void boundedShared('tickets', (pool) =>
    autoCloseResolvedTickets(pool, new Date(), {
      onRowError: (id, err) => {
        log('error', 'support_auto_close_row_failed', { id, ...safeError(err) });
      },
    }),
  )
    .then(({ closed, skipped, failed }) => {
      if (closed > 0 || skipped > 0 || failed > 0)
        log('info', 'support_auto_closed', { closed, skipped, failed });
    })
    .catch((err: unknown) => {
      log('error', 'support_auto_close_failed', safeError(err));
    })
    .finally(() => {
      closingTickets = false;
    });
}, 600_000);
ticketCloseTimer.unref();

// My Garage reminders (design 2026-11-29): the daily rules-only sweep. Every 10 minutes it does a small slice (two
// batches of 100 vehicles) from 09:00 IST on; its progress (day and cursor) is one settings row, so a finished day is a
// single cheap read, a cut-short run resumes, and the unique dedupe key means two workers never send a step twice.
let sweepingGarage = false;
const garageReminderTimer = setInterval(() => {
  if (sweepingGarage) return;
  sweepingGarage = true;
  void boundedShared('garage_reminders', (pool) => runGarageReminderSweep(pool, { maxBatches: 2 }))
    .then((r) => {
      if (r.sent > 0 || r.finished) log('info', 'garage_reminders_swept', { ...r });
    })
    .catch((err: unknown) => {
      log('error', 'garage_reminders_failed', safeError(err));
    })
    .finally(() => {
      sweepingGarage = false;
    });
}, 600_000);
garageReminderTimer.unref();

// Cart reminders and price / back-in-stock alerts (founder 2026-12-21; spec 10): every 10 minutes, daytime IST only (the sweeps do
// nothing between 21:00 and 09:00, except ending old alert requests). Each cart or alert is its own transaction under the person's
// row lock; the unique send keys and the shared weekly budget make a retry or a second worker harmless.
let sweepingEngagement = false;
const engagementTimer = setInterval(() => {
  if (sweepingEngagement) return;
  sweepingEngagement = true;
  void boundedShared('engagement', async (pool) => ({
    cart: await runCartReminderSweep(pool),
    alerts: await runPriceAlertSweep(pool),
  }))
    .then(({ cart, alerts }) => {
      if (cart.sent > 0 || alerts.sent > 0 || alerts.expired > 0)
        log('info', 'engagement_swept', {
          cartSent: cart.sent,
          cartEmails: cart.emails,
          cartCapped: cart.capped,
          alertsSent: alerts.sent,
          alertsCapped: alerts.capped,
          alertsExpired: alerts.expired,
        });
    })
    .catch((err: unknown) => {
      log('error', 'engagement_failed', safeError(err));
    })
    .finally(() => {
      sweepingEngagement = false;
    });
}, 600_000);
engagementTimer.unref();

// Approved workshops customers cannot see, because their place is missing (founder 2026-12-25; spec 10): every 10 minutes,
// daytime in India only. The steps and their dates stand in the audit log, so a restart or a second worker repeats nothing.
let sweepingListings = false;
const chatLink = chatLinkReader(config.whatsapp);
const listingTimer = setInterval(() => {
  if (sweepingListings) return;
  sweepingListings = true;
  void chatLink()
    .then((link) =>
      boundedShared('workshop_listings', (pool) =>
        runWorkshopListingSweep(pool, {
          chatLink: link,
          onError: (err) => {
            log('error', 'workshop_listing_failed', safeError(err));
          },
        }),
      ),
    )
    .then((r) => {
      if (r.sent > 0 || r.failed > 0) log('info', 'workshop_listings_noticed', { ...r });
    })
    .catch((err: unknown) => {
      log('error', 'workshop_listings_failed', safeError(err));
    })
    .finally(() => {
      sweepingListings = false;
    });
}, 600_000);
listingTimer.unref();

// Review requests (growth item 10; spec 10 "Review request"): one bell the day after a delivery or a paid booking, at most one email if
// it was ignored. Its own run, not part of the one above: each run has 120 s before the pool is recycled, and cart and alerts may
// already use it all.
let sweepingReviews = false;
const reviewRequestTimer = setInterval(() => {
  if (sweepingReviews) return;
  sweepingReviews = true;
  void boundedShared('review_requests', (pool) =>
    runReviewRequestSweep(pool, {
      onError: (id, err) => {
        log('error', 'review_request_row_failed', { id, ...safeError(err) });
      },
    }),
  )
    .then((r) => {
      if (r.bells > 0 || r.emails > 0 || r.closed > 0 || r.failed > 0)
        log('info', 'review_requests_swept', { ...r });
    })
    .catch((err: unknown) => {
      log('error', 'review_requests_failed', safeError(err));
    })
    .finally(() => {
      sweepingReviews = false;
    });
}, 600_000);
reviewRequestTimer.unref();

// WhatsApp campaigns (founder 2026-12-25; spec 10 "Campaigns"): every minute one small read; while a campaign sends, what Meta answered is
// written down, the guards are looked at (failures, Meta's rating of our number, the approval of the message), and one batch an hour goes
// into the outbox. Only where WhatsApp is configured. One transaction per step under a lock, so several workers may run it.
let sweepingCampaigns = false;
const askMetaHealth = config.whatsapp ? campaignHealth(config.whatsapp) : null;
const campaignTimer = askMetaHealth
  ? setInterval(() => {
      if (sweepingCampaigns) return;
      sweepingCampaigns = true;
      void boundedShared('wa_campaigns', (pool) =>
        runCampaignSweep(pool, {
          now: new Date(),
          health: askMetaHealth,
          onError: (campaignId, err) => {
            log('error', 'wa_campaign_failed', { campaignId, ...safeError(err) });
          },
        }),
      )
        .then((r) => {
          if (r.queued + r.paused + r.stopped + r.done > 0) log('info', 'wa_campaigns_swept', { ...r });
        })
        .catch((err: unknown) => {
          log('error', 'wa_campaigns_failed', safeError(err));
        })
        .finally(() => {
          sweepingCampaigns = false;
        });
    }, 60_000)
  : null;
campaignTimer?.unref();

// The one reminder to an invited mechanic whose form is still to fill (spec 10 "Form reminder"): every minute, nothing unless
// the admin switched it on. Same number, same 24 h allowance as the campaigns.
let remindingMechanics = false;
const mechanicFormTimer = askMetaHealth
  ? setInterval(() => {
      if (remindingMechanics) return;
      remindingMechanics = true;
      void boundedShared('mechanic_form', (pool) =>
        runMechanicFormReminder(pool, { now: new Date(), health: askMetaHealth }),
      )
        .catch((err: unknown) => {
          log('error', 'mechanic_form_reminder_failed', safeError(err));
        })
        .finally(() => {
          remindingMechanics = false;
        });
    }, 60_000)
  : null;
mechanicFormTimer?.unref();

// The numbers of an imported list are deleted `notifications.campaign_list_keep_days` after its campaign ended (spec 13); a campaign nobody
// touched for 30 days ends first. Every hour and at start, also where WhatsApp is off. One transaction per campaign.
let deletingLists = false;
const deleteCampaignLists = () => {
  if (deletingLists) return;
  deletingLists = true;
  void boundedShared('wa_campaign_lists', async (pool) => ({
    idle: await stopIdleCampaigns(pool, new Date()),
    ...(await purgeCampaignLists(pool, new Date())),
  }))
    .then((r) => {
      if (r.idle + r.campaigns > 0) log('info', 'wa_campaign_lists_deleted', { ...r });
    })
    .catch((err: unknown) => {
      log('error', 'wa_campaign_lists_failed', safeError(err));
    })
    .finally(() => {
      deletingLists = false;
    });
};
deleteCampaignLists();
const campaignListTimer = setInterval(deleteCampaignLists, 3_600_000);
campaignListTimer.unref();

// Unpaid online orders (Razorpay, plan 2026-11-12): after `checkout.online_payment_minutes` of the order's city the
// order is cancelled and its stock goes back on sale. Every 60 s; one transaction per group.
let expiringPayments = false;
const paymentTimer = setInterval(() => {
  if (expiringPayments) return;
  expiringPayments = true;
  void boundedShared('unpaid_orders', (pool) =>
    expireUnpaidOnlineOrders(pool, (id, err) => {
      log('error', 'unpaid_order_expiry_row_failed', { id, ...safeError(err) });
    }),
  )
    .then(({ closed, failed }) => {
      if (closed > 0) {
        log('info', 'unpaid_orders_expired', { count: closed });
        void invalidatePublic(['catalogue']); // stock back on sale
      }
      if (failed > 0) log('error', 'unpaid_orders_expiry_failed', { failedGroups: failed });
    })
    .catch((err: unknown) => {
      log('error', 'unpaid_orders_expiry_failed', safeError(err));
    })
    .finally(() => {
      expiringPayments = false;
    });
}, 60_000);
paymentTimer.unref();

// Approved refunds (spec 05, decision 2026-11-15): the approving request sends the refund to Razorpay at once; this
// sweep sends the ones that never went out (a crash after the approval) and retries failures with a growing delay.
// Razorpay's refund idempotency header makes every try safe. Only while Razorpay is configured.
let sendingRefunds = false;
const refundGateway = config.razorpay ? httpRazorpay(config.razorpay.keyId, config.razorpay.keySecret) : null;
const refundTimer = refundGateway
  ? setInterval(() => {
      if (sendingRefunds) return;
      sendingRefunds = true;
      void (async () => {
        const r = await dispatchDueRefunds(db, refundGateway);
        if (r.sent + r.retry + r.failed + r.reconcile > 0) log('info', 'refunds_dispatched', { ...r });
        if (r.failed > 0) log('error', 'refunds_failed', { count: r.failed });
        // Finance must look at these: Razorpay's outcome is unknown and the amount stays reserved.
        if (r.reconcile > 0) log('error', 'refunds_need_reconciliation', { count: r.reconcile });
        const c = await reconcileDueRefunds(db, refundGateway);
        if (c.found + c.absent > 0) log('info', 'refunds_reconciled', { ...c });
      })()
        .catch((err: unknown) => {
          log('error', 'refund_dispatch_failed', safeError(err));
        })
        .finally(() => {
          sendingRefunds = false;
        });
    }, 30_000)
  : null;
refundTimer?.unref();

// MechDost Coins (spec 20, Q24): rewards whose unlock days have passed become coins; unused coins past their expiry
// lapse. Every 10 minutes; one transaction per reward (row locked, skip locked) or per customer (account row
// locked), each idempotent by its ledger key, so several workers may run this safely.
let coinWork = false;
const coinTimer = setInterval(() => {
  if (coinWork) return;
  coinWork = true;
  void (async () => {
    const released = await releaseDueCoinRewards(db);
    if (released.credited > 0) log('info', 'coin_rewards_credited', { count: released.credited });
    for (const f of released.failed)
      log('error', 'coin_reward_failed', { rewardId: f.rewardId, ...safeError(f.error) });
    const expired = await expireDueCoins(db);
    if (expired.expired > 0) log('info', 'coins_expired', { customers: expired.expired });
    // Customer ids stay out of the log (pseudonymous analytics only); the count is enough to alert on.
    if (expired.failed.length > 0) log('error', 'coin_expiry_failed', { customers: expired.failed.length });
  })()
    .catch((err: unknown) => {
      log('error', 'coin_jobs_failed', safeError(err));
    })
    .finally(() => {
      coinWork = false;
    });
}, 600_000);
coinTimer.unref();

// Ustaad Network identity jobs (spec 23 § 8 worker jobs; plan task B5; `ustaad/identity-jobs.ts`): hourly attestation
// expiry and qualified followers for members whose followers changed; nightly ring check (§ 14, SR-10), counter
// reconcile, 30-day counters, qualified followers, level recompute, badge awards and the evidence purge. Each step is
// idempotent (conditional UPDATEs, unique keys), so several workers may run it; one member failing never stops the rest.
let ustaadWork = false;
let ustaadLastNightly = 0;
const ustaadHourly: UstaadHourlyState = { followCursor: null };
const ustaadTimer = setInterval(() => {
  if (ustaadWork) return;
  ustaadWork = true;
  void (async () => {
    const hourly = await runUstaadHourly(db, ustaadHourly);
    if (hourly.expired > 0) log('info', 'ustaad_attestations_expired', { count: hourly.expired });
    if (Date.now() - ustaadLastNightly < 24 * 3_600_000) return;
    ustaadLastNightly = Date.now();
    const r = await runUstaadNightly(db, log);
    log('info', 'ustaad_identity_nightly', { ...r });
    if (r.failed > 0) log('error', 'ustaad_levels_failed', { members: r.failed });
  })()
    .catch((err: unknown) => {
      log('error', 'ustaad_jobs_failed', safeError(err));
    })
    .finally(() => {
      ustaadWork = false;
    });
}, 3_600_000);
ustaadTimer.unref();

// Bulk quotes (spec 19): offers past `valid_until` and quotes nobody wrote on close as `expired`. Every 5 min; one
// transaction per quote (quote row locked first), so several workers may run this safely.
// A quote that keeps failing is skipped for a growing delay (1 min doubling to 6 h) and logged with its id and
// error code only (no data from the error text).
let expiringQuotes = false;
const quoteBackoff = new FailureBackoff({ baseMs: 60_000, maxMs: 6 * 3_600_000 });
const quoteTimer = setInterval(() => {
  if (expiringQuotes) return;
  expiringQuotes = true;
  void expireQuotes(db, { skip: quoteBackoff.skipped(Date.now()) })
    .then(async ({ offersExpired, expired, failed }) => {
      // The 24-hour "offer ends soon" email (design 2026-11-15); idempotent per offer, so every sweep may call it.
      const reminded = await queueQuoteExpiringEmails(db, {
        onRowError: (id, err) => {
          log('error', 'quote_expiring_email_row_failed', { id, ...safeError(err) });
        },
      }).catch((err: unknown) => {
        log('error', 'quote_expiring_email_failed', safeError(err));
        return 0;
      });
      if (reminded > 0) log('info', 'quote_expiring_emails_queued', { count: reminded });
      if (offersExpired > 0) log('info', 'quote_offers_expired', { count: offersExpired });
      if (expired > 0) log('info', 'quotes_expired', { count: expired });
      for (const f of failed) {
        const retryInMs = quoteBackoff.fail(f.quoteId, Date.now());
        log('error', 'quote_expiry_failed', { quoteId: f.quoteId, code: f.code, retryInMs });
      }
    })
    .catch((err: unknown) => {
      log('error', 'quote_expiry_failed', safeError(err));
    })
    .finally(() => {
      expiringQuotes = false;
    });
}, 300_000);
quoteTimer.unref();

// Bell and push (spec 10, design 2026-11-15). Each body catches its own errors (L141): a throw in an interval would
// become an unhandled rejection and stop the worker.
// 1) A shop is reminded `notifications.offer_expiry_reminder_min` minutes before an order offer expires (every 60 s;
//    one notice per offer and person, so repeated runs and several workers write nothing twice).
let reminding = false;
const reminderTimer = setInterval(() => {
  if (reminding) return;
  reminding = true;
  void (async () => {
    const minutes = await globalIntSetting(db, 'notifications.offer_expiry_reminder_min');
    const sent = await queueOfferExpiryReminders(db, minutes);
    if (sent > 0) log('info', 'offer_reminders_queued', { count: sent });
  })()
    .catch((err: unknown) => {
      log('error', 'offer_reminders_failed', safeError(err));
    })
    .finally(() => {
      reminding = false;
    });
}, 60_000);
reminderTimer.unref();
// A public offer that starts or ends (founder 2026-12-25, the launch offer): the website forgets its copies at that moment, so no
// page still promises an offer that is over. One small read a minute.
const offerEdges = offerEdgeWatch({
  edges: (window) => publicOfferEdges(db, window),
  refreshWebsite: () => createRevalidator(config)(['catalogue']),
  log,
});
const offerEdgeTimer = setInterval(() => void offerEdges.tick(), 60_000);
offerEdgeTimer.unref();
// 2) Refund requests past `refunds.approval_sla_hours` alert the finance staff once each (hourly).
let alertingRefunds = false;
const noticeHourlyTimer = setInterval(() => {
  if (alertingRefunds) return;
  alertingRefunds = true;
  void (async () => {
    const hours = await globalIntSetting(db, 'refunds.approval_sla_hours');
    const sent = await queueRefundOverdueAlerts(db, hours);
    if (sent > 0) log('info', 'refund_overdue_alerts_queued', { count: sent });
  })()
    .catch((err: unknown) => {
      log('error', 'refund_overdue_alerts_failed', safeError(err));
    })
    .finally(() => {
      alertingRefunds = false;
    });
}, 3_600_000);
noticeHourlyTimer.unref();
// 2b) Orders stuck after the shop accepted them (confirmed / packed / out for delivery past the admin limits) alert the
//     ops staff of the city once per order and stage (audit B-H3). Every 15 minutes; each order is isolated.
let alertingOrderSla = false;
const orderSlaTimer = setInterval(() => {
  if (alertingOrderSla) return;
  alertingOrderSla = true;
  void (async () => {
    const hours = {
      confirmed: await globalIntSetting(db, 'orders.sla_confirmed_hours'),
      packed: await globalIntSetting(db, 'orders.sla_packed_hours'),
      out_for_delivery: await globalIntSetting(db, 'orders.sla_out_for_delivery_hours'),
    };
    const sent = await queueOrderSlaAlerts(db, hours, (id, err) => {
      log('error', 'order_sla_alert_row_failed', { id, ...safeError(err) });
    });
    if (sent > 0) log('info', 'order_sla_alerts_queued', { count: sent });
  })()
    .catch((err: unknown) => {
      log('error', 'order_sla_alerts_failed', safeError(err));
    })
    .finally(() => {
      alertingOrderSla = false;
    });
}, 900_000);
orderSlaTimer.unref();
// 3) Retention: bell rows older than `notifications.retention_days` are deleted, and so are the ones the person removed
//    (after 7 days), whose action is done (after 1 day) and read information older than `notifications.info_clear_days`
//    (every 24 h, and once at start; batched deletes, spec 10).
const purgeNotices = () => {
  void globalIntSetting(db, 'notifications.retention_days')
    .then((days) => purgeOldNotices(db, days))
    .then((n) => {
      if (n > 0) log('info', 'notifications_purged', { count: n });
      return globalIntSetting(db, 'notifications.info_clear_days');
    })
    .then((infoDays) => purgeFinishedNotices(db, { infoDays }))
    .then((done) => {
      const n = done.dismissed + done.resolved + done.info;
      if (n > 0) log('info', 'notifications_cleared', done);
    })
    .catch((err: unknown) => {
      log('error', 'notifications_purge_failed', safeError(err));
    });
};
purgeNotices();
const retentionTimer = setInterval(purgeNotices, 24 * 3_600_000);
retentionTimer.unref();
// 4) Who asked for a sign-in code (spec 01): every attempt, with the number of whoever never finished, is deleted 30 days after the
//    first request, as the privacy text says. Every hour, so that it is 30 days and not 31, and once at start.
let purgingCodes = false;
const purgeCodes = () => {
  if (purgingCodes) return;
  purgingCodes = true;
  void boundedShared('code_attempt_purge', (pool) => purgeCodeAttempts(pool))
    .then((n) => {
      if (n > 0) log('info', 'code_attempts_purged', { count: n });
    })
    .catch((err: unknown) => {
      log('error', 'code_attempt_purge_failed', safeError(err));
    })
    .finally(() => {
      purgingCodes = false;
    });
};
purgeCodes();
const codePurgeTimer = setInterval(purgeCodes, 3_600_000);
codePurgeTimer.unref();

// Catalogue tier 2 (design 2026-11-15): background jobs that must not live in request handlers. Each body catches its
// own errors (L141) and is skipped while the previous run is still going.
// 1) "Bought together" counts (spec 11): rebuilt from delivered orders once a night (03:00 IST, checked hourly) and once
//    a minute after start, so a fresh deploy has them. One transaction under an advisory lock: two workers never overlap
//    and a repeat gives the same table.
let recomputing = false;
const recomputeCopurchaseNow = () => {
  if (recomputing) return;
  recomputing = true;
  void recomputeCopurchase(db, {})
    .then((r) => {
      if (r.ran) log('info', 'copurchase_computed', { pairs: r.pairs });
    })
    .catch((err: unknown) => {
      log('error', 'copurchase_failed', safeError(err));
    })
    .finally(() => {
      recomputing = false;
    });
};
const copurchaseStart = setTimeout(recomputeCopurchaseNow, 60_000);
copurchaseStart.unref();
const copurchaseTimer = setInterval(() => {
  const istHour = new Date(Date.now() + 5.5 * 3_600_000).getUTCHours();
  if (istHour === 3) recomputeCopurchaseNow();
}, 3_600_000);
copurchaseTimer.unref();
// Ranking v2 (founder 2026-12-18, spec 02): the hourly popularity score per product and city (orders, cart adds and views of
// the last 30 days, 10-day half-life) that the catalogue ranking reads by primary key. One set-based transaction under an
// advisory lock (two workers never overlap; a repeat gives the same rows), first run 2 minutes after start.
let refreshingPopularity = false;
const refreshPopularityNow = () => {
  if (refreshingPopularity) return;
  refreshingPopularity = true;
  void refreshProductPopularity(db)
    .then((r) => {
      if (r.ran) log('info', 'product_popularity_refreshed', { rows: r.rows });
    })
    .catch((err: unknown) => {
      log('error', 'product_popularity_failed', safeError(err));
    })
    .finally(() => {
      refreshingPopularity = false;
    });
};
const popularityStart = setTimeout(refreshPopularityNow, 120_000);
popularityStart.unref();
const popularityTimer = setInterval(refreshPopularityNow, 3_600_000);
popularityTimer.unref();
// Daily price history (decision 2026-11-26 "Your savings"; Consumer Protection E-Commerce amendment from 1 Jan 2027):
// each live pack's printed MRP and the LOWEST customer price seen that IST day (a later run may lower it, never raise
// it; migration 0164). Checked hourly and at start, and skipped when no price input changed since the last run of the day
// (`recordDailyPricesIfChanged`); a second worker only repeats work, never writes a higher price.
const priceRunState: { fingerprint: string | null } = { fingerprint: null };
const recordPricesNow = () => {
  const day = new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
  void recordDailyPricesIfChanged(db, day, priceRunState)
    .then(({ rows }) => {
      if (rows > 0) log('info', 'price_history_recorded', { day, rows });
    })
    .catch((err: unknown) => {
      log('error', 'price_history_failed', safeError(err));
    });
};
const priceStart = setTimeout(recordPricesNow, 90_000);
priceStart.unref();
const priceTimer = setInterval(recordPricesNow, 3_600_000);
priceTimer.unref();
// Growth analytics roll-up (founder 2026-12-01; docs/research/startup-analytics.md): yesterday's IST day (and up to six
// missed days) into `analytics_daily`, between 03:30 and 06:00 IST, checked every 15 minutes. Each day is one
// transaction with a 60 s statement timeout; a finished day writes a marker, so later checks cost one tiny indexed read.
// Idempotent (upserts), so a second worker or a re-run writes the same rows. The admin reads only these rows.
let rollingGrowth = false;
const growthTimer = setInterval(() => {
  const ist = new Date(Date.now() + 5.5 * 3_600_000);
  const minutes = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  if (minutes < 3 * 60 + 30 || minutes >= 6 * 60 || rollingGrowth) return;
  rollingGrowth = true;
  void rollupGrowth(db, new Date())
    .then((days) => {
      if (days.length > 0) log('info', 'growth_rollup_done', { days: days.length, last: days.at(-1) });
    })
    .catch((err: unknown) => {
      log('error', 'growth_rollup_failed', safeError(err));
    })
    .finally(() => {
      rollingGrowth = false;
    });
}, 15 * 60_000);
growthTimer.unref();
// Mechanic network analytics (founder 2026-12-02; spec 23 § 21-AN): once per IST night between 03:45 and 06:00,
// recompute the last 7 days into `ustaad_analytics_daily` (one transaction per day, 60 s timeout, upserts). A marker
// row makes the later checks of the night one tiny read. The admin reads only these rows.
let rollingUstaad = false;
const ustaadAnalyticsTimer = setInterval(() => {
  const ist = new Date(Date.now() + 5.5 * 3_600_000);
  const minutes = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  if (minutes < 3 * 60 + 45 || minutes >= 6 * 60 || rollingUstaad) return;
  rollingUstaad = true;
  void rollupUstaadAnalytics(db, new Date())
    .then((days) => {
      if (days.length > 0)
        log('info', 'ustaad_analytics_rollup_done', { days: days.length, last: days.at(-1) });
    })
    .catch((err: unknown) => {
      log('error', 'ustaad_analytics_rollup_failed', safeError(err));
    })
    .finally(() => {
      rollingUstaad = false;
    });
}, 15 * 60_000);
ustaadAnalyticsTimer.unref();
// Ustaad Network (spec 23 § 8 worker jobs, plan workstream E):
// a) `ustaad_zone_counts`: zone counts rebuilt nightly (02:00 IST, checked hourly) under an advisory lock, so two
//    workers never overlap; the member API bands them (SR-31). Refresh nightly only (no on-demand rebuild).
let zoning = false;
const ustaadZoneTimer = setInterval(() => {
  const istHour = new Date(Date.now() + 5.5 * 3_600_000).getUTCHours();
  if (istHour !== 2 || zoning) return;
  zoning = true;
  void buildUstaadZoneCounts(db)
    .then((r) => {
      if (r.ran) log('info', 'ustaad_zone_counts_built', { zones: r.zones });
    })
    .catch((err: unknown) => {
      log('error', 'ustaad_zone_counts_failed', safeError(err));
    })
    .finally(() => {
      zoning = false;
    });
}, 3_600_000);
ustaadZoneTimer.unref();
// Assistant FAQ learning (founder 2026-12-01; spec 18, research section h): nightly at 04:00 IST (checked hourly), the
// question-log retention sweep, clustering of the last 30 days' model answers and the FAQ suggestions (bounded reads,
// 60 s statement timeout, at most `assistant.learning_daily_calls` Haiku calls, metered as `assistant_learning`).
// Auto-publish stays off unless the admin turned it on. Skipped while the previous run is still going.
const assistantAi = createAiMeter(db);
const assistantModel = config.assistant ? createAnthropicAssistant(config.assistant) : null;
let learning = false;
const assistantLearningTimer = setInterval(() => {
  const istHour = new Date(Date.now() + 5.5 * 3_600_000).getUTCHours();
  if (istHour !== 4 || learning) return;
  learning = true;
  void runAssistantLearning(db, { model: assistantModel, meter: assistantAi.meter })
    .then((r) => {
      log('info', 'assistant_learning_done', { ...r });
    })
    .catch((err: unknown) => {
      log('error', 'assistant_learning_failed', safeError(err));
    })
    .finally(() => {
      learning = false;
      void assistantAi.writer.flush();
    });
}, 3_600_000);
assistantLearningTimer.unref();
// WhatsApp AI auto-reply (spec 18 "WhatsApp channel", founder 2026-12-06): answers the messages the ticket bridge routed
// to the assistant, every 3 s, outside any request. Needs WhatsApp and the assistant configured; the admin switch
// `whatsapp.ai_autoreply` (default off) and the test list are read per message. The per-number and daily counters use
// the API's Redis (shared with the web chat, fail closed); the ₹ cap is the same assistant spend log.
const waAutoReply =
  config.whatsapp && assistantModel
    ? {
        db,
        model: assistantModel,
        runtime: createAssistantRuntime(waPool.db, { meter: assistantAi.meter, concurrency: 2 }),
        data: createAssistantData(db, config.defaultCityCode),
        limiter: config.upstash
          ? new RedisRestRateLimiter(new Redis({ url: config.upstash.url, token: config.upstash.token }))
          : new MemoryRateLimiter(),
        send: createWhatsAppTextSender(config.whatsapp),
        typing: createWhatsAppTypingIndicator(config.whatsapp),
        // Photo lookup (founder 2026-12-14): the media download and the cheap-then-strong read, metered as `assistant_photo`.
        photo: {
          download: createWhatsAppPhotoDownloader(config.whatsapp),
          read: createPartPhotoReader({
            apiKey: config.assistant?.apiKey ?? '',
            fastModel: config.assistant?.model ?? '',
            strongModel: config.assistant?.photoStrongModel ?? '',
            meter: assistantAi.meter,
          }),
        },
        // Voice notes (founder 2026-12-26): only through Sarvam (the privacy notice names it), and only with its key set.
        ...(config.garageStt?.provider === 'sarvam'
          ? {
              voice: {
                download: createWhatsAppVoiceDownloader(config.whatsapp),
                stt: createSarvamStt(config.garageStt),
              },
            }
          : {}),
        siteOrigin: config.webBaseUrl,
        apiOrigin: config.publicApiUrl,
      }
    : null;
let replying = false;
const runWhatsAppRepliesOnce = (wa: NonNullable<typeof waAutoReply>) => {
  if (replying) return;
  replying = true;
  // The job's own reads and writes use the WhatsApp pool of the moment (fresh after a swap).
  void runBounded(
    WA_LOOP_DEADLINE_MS,
    'whatsapp_ai_replies',
    () =>
      runWhatsAppAutoReplies({
        ...wa,
        db: waPool.db,
        data: createAssistantData(waPool.db, config.defaultCityCode),
      }),
    () => recycleWaPool('whatsapp_ai_replies'),
  )
    .then((r) => {
      if (r.handled > 0 || r.failed > 0) log('info', 'whatsapp_ai_replies', { ...r });
    })
    .catch((err: unknown) => {
      log('error', 'whatsapp_ai_replies_failed', safeError(err));
    })
    .finally(() => {
      replying = false;
      void wa.runtime.flush();
    });
};
if (waAutoReply)
  onWaPoolRecycled = () => {
    const old = waAutoReply.runtime;
    waAutoReply.runtime = createAssistantRuntime(waPool.db, { meter: assistantAi.meter, concurrency: 2 });
    void old.flush().catch(() => undefined);
  };
if (waAutoReply)
  kickWhatsAppReplies = () => {
    runWhatsAppRepliesOnce(waAutoReply);
  };
// New questions are answered at once (the bridge kicks this loop); the timer is the backstop for retries and lapsed
// leases: every 10 s (was 3 s, egress 2026-12-08), and an idle run is one plain read (`whatsAppAiRepliesDue`).
const waAutoReplyTimer = waAutoReply
  ? setInterval(() => {
      runWhatsAppRepliesOnce(waAutoReply);
    }, 10_000)
  : null;
waAutoReplyTimer?.unref();
// Follow-ups inside the free 24 hour window (spec 18 "Follow-ups", founder 2026-12-27): every 5 minutes, on the WhatsApp
// pool. The switch `whatsapp.follow_ups` (default off) is read by the job; outside 09:00-21:00 IST it reads nothing.
let followingUp = false;
const runWhatsAppFollowUpsOnce = (wa: NonNullable<typeof waAutoReply>) => {
  if (followingUp) return;
  followingUp = true;
  void runBounded(
    WA_LOOP_DEADLINE_MS,
    'whatsapp_follow_ups',
    () =>
      runWhatsAppFollowUps({
        ...wa,
        db: waPool.db,
        data: createAssistantData(waPool.db, config.defaultCityCode),
      }),
    () => recycleWaPool('whatsapp_follow_ups'),
  )
    .then((sent) => {
      if (sent > 0) log('info', 'whatsapp_follow_ups', { sent });
    })
    .catch((err: unknown) => {
      log('error', 'whatsapp_follow_ups_failed', safeError(err));
    })
    .finally(() => {
      followingUp = false;
      void wa.runtime.flush();
    });
};
const waFollowUpTimer = waAutoReply
  ? setInterval(() => {
      runWhatsAppFollowUpsOnce(waAutoReply);
    }, 5 * 60_000)
  : null;
waFollowUpTimer?.unref();
// Its texts are kept 2 days for the conversation context, its rows as long as the assistant log (hourly sweep).
const waPurgeTimer = waAutoReply
  ? setInterval(() => {
      void purgeWhatsAppAiReplies(db, new Date()).catch((err: unknown) => {
        log('error', 'whatsapp_ai_purge_failed', safeError(err));
      });
      void purgeWaFollowUps(db, new Date()).catch((err: unknown) => {
        log('error', 'whatsapp_follow_up_purge_failed', safeError(err));
      });
    }, 3_600_000)
  : null;
waPurgeTimer?.unref();
// b) `ustaad_jobs_expire`: open/paused jobs past their expiry → expired, live applications closed (every 10 min;
//    conditional updates on (id, status, version), so overlapping workers are harmless).
let expiringJobs = false;
const ustaadJobsTimer = setInterval(() => {
  if (expiringJobs) return;
  expiringJobs = true;
  void boundedShared('ustaad_jobs', (pool) => expireUstaadJobs(pool))
    .then((n) => {
      if (n > 0) log('info', 'ustaad_jobs_expired', { count: n });
    })
    .catch((err: unknown) => {
      log('error', 'ustaad_jobs_expire_failed', safeError(err));
    })
    .finally(() => {
      expiringJobs = false;
    });
}, 600_000);
ustaadJobsTimer.unref();
// b2) `ustaad_whatsapp_release` (every minute, founder 2026-12-01): Mechanic Network WhatsApps held by the cooldown, the daily
//     cap or the quiet hours are decided again once their time came; a burst leaves as ONE message with its count. Rows are
//     claimed with FOR UPDATE SKIP LOCKED and every queued message has an idempotency key, so overlapping workers are harmless.
let releasingUstaadWhatsApp = false;
const ustaadWhatsAppTimer = setInterval(() => {
  if (releasingUstaadWhatsApp) return;
  releasingUstaadWhatsApp = true;
  void boundedShared('ustaad_whatsapp', (pool) =>
    releaseUstaadWhatsAppHolds(pool, {
      onRowError: (id, err) => {
        log('error', 'ustaad_whatsapp_row_failed', { id, ...safeError(err) });
      },
    }),
  )
    .then((r) => {
      if (r.sent + r.skipped + r.held > 0) log('info', 'ustaad_whatsapp_released', r);
    })
    .catch((err: unknown) => {
      log('error', 'ustaad_whatsapp_release_failed', safeError(err));
    })
    .finally(() => {
      releasingUstaadWhatsApp = false;
    });
}, 60_000);
ustaadWhatsAppTimer.unref();
// c) `ustaad_report_clock` (every minute, F2): moderators get `staff.ustaad_report_overdue` at 50 % and 100 % of each
//    report's clock (once per stage, the notice version dedupes), and bans/restrictions past their end date end.
let ustaadClockRunning = false;
const ustaadClockTimer = setInterval(() => {
  if (ustaadClockRunning) return;
  ustaadClockRunning = true;
  void runUstaadReportClock(db)
    .then((r) => {
      if (r.half + r.overdue + r.lifted > 0) log('info', 'ustaad_report_clock', r);
    })
    .catch((err: unknown) => {
      log('error', 'ustaad_report_clock_failed', safeError(err));
    })
    .finally(() => {
      ustaadClockRunning = false;
    });
}, 60_000);
ustaadClockTimer.unref();
// d) `ustaad_removed_archive_purge` (hourly check, F2): archive rows past `mod.retention_days` (180) without a legal
//    hold are deleted and their archived media marked for the media purge; held rows and their media stay.
// e) `ustaad_rules_reminder` (same hourly tick): the Community Rules reminder once per `mod.rules_reminder_days`
//    period to every member (notice version = period number, so reruns and overlapping workers send nothing twice).
let ustaadHousekeeping = false;
const ustaadHousekeepingTimer = setInterval(() => {
  if (ustaadHousekeeping) return;
  ustaadHousekeeping = true;
  void (async () => {
    const purged = await purgeUstaadRemovedArchive(db);
    if (purged > 0) log('info', 'ustaad_removed_archive_purged', { count: purged });
    let afterId: string | null = null;
    let sent = 0;
    for (let i = 0; i < 200; i += 1) {
      const r = await sendUstaadRulesReminders(db, { afterId, batch: 500 });
      sent += r.sent;
      if (!r.lastId) break;
      afterId = r.lastId;
    }
    if (sent > 0) log('info', 'ustaad_rules_reminder_sent', { count: sent });
  })()
    .catch((err: unknown) => {
      log('error', 'ustaad_housekeeping_failed', safeError(err));
    })
    .finally(() => {
      ustaadHousekeeping = false;
    });
}, 3_600_000);
ustaadHousekeepingTimer.unref();
// e2) Three jobs behind admin settings that did nothing before (founder 2026-12-24), once an hour, one after the other. Each decides
//     by itself whether it is time and is safe to repeat: `ustaad_media_budget` tells staff once a month that the media space is
//     filling up (`media.budget_warn_pct`); `ustaad_quiet_questions` closes questions nobody touched for `qa.auto_close_days`
//     (daytime only, one bell a day per asker); `ustaad_weekly_digest` writes the weekly summary on Monday, or Tuesday when the
//     worker was down (`notify.digest`, one per member and ISO week).
let ustaadSettingsRunning = false;
const ustaadMediaBudgetJob = async () => {
  const r = await boundedShared('ustaad_media_budget', (pool) => warnUstaadMediaBudget(pool));
  if (r) log('warn', 'ustaad_media_budget_warned', r);
};
const ustaadQuietQuestionsJob = async () => {
  const r = await boundedShared('ustaad_quiet_questions', (pool) =>
    closeQuietUstaadQuestions(pool, {
      onError: (id, err) => {
        log('error', 'ustaad_quiet_questions_row_failed', { id, ...safeError(err) });
      },
    }),
  );
  if (r.closed + r.failed > 0) log('info', 'ustaad_quiet_questions_closed', { ...r });
};
const ustaadWeeklyDigestJob = async () => {
  const r = await boundedShared('ustaad_weekly_digest', (pool) =>
    sendUstaadWeeklyDigests(pool, {
      onError: (id, err) => {
        log('error', 'ustaad_weekly_digest_row_failed', { id, ...safeError(err) });
      },
    }),
  );
  if (r.sent + r.failed > 0) log('info', 'ustaad_weekly_digest_sent', { ...r });
};
const ustaadSettingsJobs = async () => {
  for (const [name, job] of [
    ['ustaad_media_budget_failed', ustaadMediaBudgetJob],
    ['ustaad_quiet_questions_failed', ustaadQuietQuestionsJob],
    ['ustaad_weekly_digest_failed', ustaadWeeklyDigestJob],
  ] as const)
    // One job that fails must not keep the later ones from running.
    await job().catch((err: unknown) => {
      log('error', name, safeError(err));
    });
};
const ustaadSettingsTimer = setInterval(() => {
  if (ustaadSettingsRunning) return;
  ustaadSettingsRunning = true;
  void ustaadSettingsJobs().finally(() => {
    ustaadSettingsRunning = false;
  });
}, 3_600_000);
ustaadSettingsTimer.unref();
// d) `ustaad_story_expire` (D1): visible stories past `expires_at` → expired and their media scheduled for the purge
//    after `stories.purge_grace_hours` (every 5 min; reads already hide expired stories on the DB clock).
let expiringStories = false;
const ustaadStoriesTimer = setInterval(() => {
  if (expiringStories) return;
  expiringStories = true;
  void boundedShared('ustaad_stories', (pool) => expireUstaadStories(pool, { limit: 500 }))
    .then((n) => {
      if (n > 0) log('info', 'ustaad_stories_expired', { count: n });
    })
    .catch((err: unknown) => {
      log('error', 'ustaad_story_expire_failed', safeError(err));
    })
    .finally(() => {
      expiringStories = false;
    });
}, 300_000);
ustaadStoriesTimer.unref();
// 2) Data downloads (Account -> Privacy): build the waiting ones (a few per run, each its own transaction with a row
//    lock) and clear the files past their 24 hours. Every 30 s.
let exporting = false;
const exportTimer = setInterval(() => {
  if (exporting) return;
  exporting = true;
  void (async () => {
    const built = await buildDueDataExports(db, {});
    if (built.ready + built.failed > 0) log('info', 'data_exports_built', built);
    const cleared = await expireDataExports(db, {});
    if (cleared > 0) log('info', 'data_exports_expired', { count: cleared });
  })()
    .catch((err: unknown) => {
      log('error', 'data_exports_failed', safeError(err));
    })
    .finally(() => {
      exporting = false;
    });
}, 30_000);
exportTimer.unref();
// 3) "Notify me": customers waiting for a PIN that is now served are told once (every 5 min; the row flips to
//    notified in the same transaction as the notice).
let tellingWaitlist = false;
const waitlistTimer = setInterval(() => {
  if (tellingWaitlist) return;
  tellingWaitlist = true;
  void notifyServedWaitlist(db, {
    onRowError: (id, err) => {
      log('error', 'waitlist_notify_row_failed', { id, ...safeError(err) });
    },
  })
    .then((n) => {
      if (n > 0) log('info', 'waitlist_notified', { count: n });
    })
    .catch((err: unknown) => {
      log('error', 'waitlist_notify_failed', safeError(err));
    })
    .finally(() => {
      tellingWaitlist = false;
    });
}, 300_000);
waitlistTimer.unref();

// Event store partitions (spec 12): this month + 3 ahead, checked at start and every 12 h (idempotent).
const partitions = () => {
  void ensureEventPartitions(db)
    .then((n) => {
      if (n > 0) log('info', 'event_partitions_created', { count: n });
    })
    .catch((err: unknown) => {
      log('error', 'event_partitions_failed', safeError(err));
    });
};
partitions();
const partitionTimer = setInterval(partitions, 12 * 3_600_000);
partitionTimer.unref();
// Usage & limits (founder 2026-11-26; runbook monitoring.md): the daily check. Every hour (and 2 minutes after start)
// it runs when the last daily check finished more than 23 h ago, so a restart never skips a day. Measuring happens
// outside any transaction; storing and alerting is one short transaction under an advisory lock (two workers never
// alert twice: one alert per metric, level and month is a unique row).
let checkingUsage = false;
const usageSources = usageSourcesFromConfig(config);
const dailyUsageCheck = () => {
  if (checkingUsage) return;
  checkingUsage = true;
  void lastUsageRunAt(db, 'schedule')
    .then(async (last) => {
      if (last && Date.now() - last.getTime() < 23 * 3_600_000) return;
      const r = await runUsageCheck(db, usageSources, { trigger: 'schedule', actor: { type: 'system' } });
      log('info', 'usage_checked', { stored: r.stored, alerts: r.alerts.length, ...r.statuses });
    })
    .catch((err: unknown) => {
      log('error', 'usage_check_failed', safeError(err));
    })
    .finally(() => {
      checkingUsage = false;
    });
};
const usageStart = setTimeout(dailyUsageCheck, 120_000);
usageStart.unref();
const usageTimer = setInterval(dailyUsageCheck, 3_600_000);
usageTimer.unref();
// System health and ops alerts (founder 2026-12-02; runbook monitoring.md "Ops alerts"): a heartbeat every minute and
// one round every 5 minutes on its own one-connection pool (swapped for a fresh one when the database probe fails, so a
// dead pooled connection cannot silence the alarm). Messages go straight to Meta and Resend, never through the outbox.
let opsSql: ReturnType<typeof createDb>['sql'] | undefined;
const opsPool = recyclingPool(() => {
  const c = createDb(config.databaseUrl, { max: 1, transactionPooler: true });
  opsSql = c.sql;
  return { db: c.db, close: () => c.sql.end({ timeout: 0 }) };
});
// Keep the ops connection warm (founder 2026-12-14, Q-AUDIT-2): it sat idle between rounds long enough for the pooler to
// drop it silently, so every second round failed with PhaseTimeoutError. A `select 1` every 4 minutes (KEEP_WARM_EVERY_MS,
// the API pool's own keep-warm) keeps it in use; it follows the current pool after a recycle.
const stopOpsWarm = keepPoolWarm(() => (opsSql ? opsSql`select 1` : Promise.resolve()), { connections: 1 });
// The heartbeat has its own connection (live 2026-12-07: it queued behind the round's readings on `opsPool`, timed out,
// and the swap that followed killed the round mid-way).
const heartbeatPool = recyclingPool(() => {
  const c = createDb(config.databaseUrl, { max: 1, transactionPooler: true });
  return { db: c.db, close: () => c.sql.end({ timeout: 0 }) };
});
const opsSender = createOpsSender({ whatsapp: config.opsAlerts.whatsapp, email: config.email });
optOutKeyAlert = createFixedAlert({
  sender: opsSender,
  recipients: {
    whatsapp: config.opsAlerts.whatsappTo,
    emails: config.opsAlerts.emailTo.map((email) => ({ email, locale: 'en' as const })),
    whatsappLocale: 'en',
  },
});
// Most WhatsApp rows skipped as "opted out" in the last hour (at least 20 rows): a bug in the send-time check, or a flood of stops.
const optOutSpikeTimer = setInterval(() => {
  checkOptOutSkipSpike({
    stats: () => opsWhatsAppSkipStats(opsPool.db, new Date()),
    report: reportOptOutKey,
  }).catch((err: unknown) => {
    log('warn', 'optout_spike_check_failed', safeError(err));
  });
}, 600_000);
optOutSpikeTimer.unref();
// Status report (founder 2026-12-13): every few hours 08:00-22:00 IST to WhatsApp, an email summary at 22:00.
const statusReport = createStatusReport({
  sender: opsSender,
  recipients: () =>
    opsRecipients({
      db: opsPool.db,
      sender: opsSender,
      env: { whatsappTo: config.opsAlerts.whatsappTo, emailTo: config.opsAlerts.emailTo },
    }),
  readSettings: async () => ({
    enabled: await globalFlagSetting(db, 'ops.status_report_enabled'),
    hours: await globalIntSetting(db, 'ops.status_report_hours'),
  }),
  readCounts: (from, to) => readStatusCounts(db, from, to),
  templateApproved: async () => {
    const statuses = await getWhatsAppTemplateStatuses(db);
    return statuses?.templates['ops.status_report']?.en === 'approved';
  },
  probes: createStatusProbes(statusProbeTargets(config.webBaseUrl, config.publicApiUrl)),
});
const stopStatusReport = statusReport.start();
const opsCollect = createReadingCollector({
  get db() {
    return opsPool.db;
  },
  diskPath: config.usage.diskPath,
  outboxChannels: adapters.map((a) => a.channel),
  sweepInFlightMs: () => deliveryWatch.inFlightMs(Date.now()),
  whatsapp: config.opsAlerts.whatsapp,
  tlsHosts: config.opsAlerts.tlsHosts,
});
const ops = startWorkerOps({
  get db() {
    return opsPool.db;
  },
  sender: opsSender,
  env: { whatsappTo: config.opsAlerts.whatsappTo, emailTo: config.opsAlerts.emailTo },
  collect: async (now) => opsCollect(now),
  onDbUnreachable: () => opsPool.recycle(),
  heartbeatDb: () => heartbeatPool.db,
  onHeartbeatFailed: () => heartbeatPool.recycle(),
  // Three missed heartbeats in a row (3 min): the worker's connections are broken (founder 2026-12-07, WhatsApp
  // messages sat unhandled until a manual restart). Exit so Docker (`restart: unless-stopped`) starts it fresh.
  onHeartbeatStuck: () => {
    log('error', 'worker_db_stuck_exit', { failedHeartbeats: 3 });
    setTimeout(() => process.exit(1), 1000);
  },
});
// PostHog EU (decision 2026-11-14): consented events from the store, every 30 s (was 10 s; egress 2026-12-08: most
// reads found nothing new, and analytics may arrive a little later), never on a request path. Rows wait 60 s (late
// commits); after a restart the read starts 10 minutes back (PostHog drops duplicates by uuid).
const posthog = config.posthog
  ? startPosthogForwarder({
      read: (after, limit) => readForwardableEvents(db, { after, limit, lagSeconds: 60, startMinutes: 10 }),
      sender: createPosthogSender(config.posthog),
      webBaseUrl: config.webBaseUrl,
      intervalMs: 30_000,
      log,
    })
  : null;

log('info', 'worker_started', {
  posthog: Boolean(posthog),
  sentry: Boolean(config.sentry),
  live: publisher.name,
  listen: Boolean(config.live.listenUrl),
  channels: adapters.map((a) => a.channel),
  // Counts only, never the numbers or addresses (runbook monitoring.md "Ops alerts").
  opsAlerts: {
    whatsapp: opsSender.configured.whatsapp,
    email: opsSender.configured.email,
    whatsappTo: config.opsAlerts.whatsappTo.length,
    emailTo: config.opsAlerts.emailTo.length,
    dropped: config.opsAlerts.dropped,
    tlsHosts: config.opsAlerts.tlsHosts.length,
  },
});

// LISTEN needs a session connection (not the transaction pooler); without it the 1 s sweep still delivers.
const listener = config.live.listenUrl
  ? createListener(
      config.live.listenUrl,
      'live_outbox',
      () => {
        relay.wake();
      },
      config.whatsapp
        ? {
            wa_inbound: () => {
              runWhatsAppBridgeOnce();
            },
          }
        : {},
    )
  : null;
listener?.ready
  .then(() => {
    listen.ready = true;
  })
  .catch((err: unknown) => {
    log('warn', 'live_listen_failed', safeError(err));
  });

let stopping = false;
function shutdown(signal: string) {
  if (stopping) return;
  stopping = true;
  log('info', 'shutdown', { signal });
  if (bridgeTimer) clearInterval(bridgeTimer);
  clearInterval(expiryTimer);
  clearInterval(requestTimer);
  clearInterval(holdTimer);
  clearInterval(ticketCloseTimer);
  clearInterval(garageReminderTimer);
  clearInterval(listingTimer);
  clearInterval(engagementTimer);
  clearInterval(reviewRequestTimer);
  clearInterval(pauseTimer);
  clearInterval(paymentTimer);
  if (refundTimer) clearInterval(refundTimer);
  clearInterval(coinTimer);
  clearInterval(ustaadTimer);
  clearInterval(quoteTimer);
  clearInterval(partitionTimer);
  clearTimeout(usageStart);
  clearInterval(usageTimer);
  ops.stop();
  stopStatusReport();
  stopOpsWarm();
  clearInterval(reminderTimer);
  clearInterval(offerEdgeTimer);
  offerEdges.stop();
  clearInterval(noticeHourlyTimer);
  clearInterval(retentionTimer);
  clearInterval(codePurgeTimer);
  clearTimeout(copurchaseStart);
  clearInterval(copurchaseTimer);
  clearInterval(growthTimer);
  clearInterval(ustaadAnalyticsTimer);
  clearInterval(priceTimer);
  clearTimeout(popularityStart);
  clearInterval(popularityTimer);
  clearTimeout(priceStart);
  clearInterval(exportTimer);
  clearInterval(waitlistTimer);
  clearInterval(ustaadZoneTimer);
  clearInterval(assistantLearningTimer);
  if (waAutoReplyTimer) clearInterval(waAutoReplyTimer);
  if (waPurgeTimer) clearInterval(waPurgeTimer);
  if (waFollowUpTimer) clearInterval(waFollowUpTimer);
  clearInterval(ustaadJobsTimer);
  clearInterval(ustaadClockTimer);
  clearInterval(ustaadHousekeepingTimer);
  clearInterval(ustaadSettingsTimer);
  void Promise.all([
    relay.stop(),
    dispatcher.stop(),
    posthog?.stop(),
    assistantAi.writer.flush(),
    waAutoReply?.runtime.flush(),
  ])
    .then(() =>
      Promise.all([
        sql.end({ timeout: 5 }),
        notifyConn.sql.end({ timeout: 5 }),
        mailLookups.sql.end({ timeout: 5 }),
        deliveryPool.close(),
        opsPool.close(),
        sweepPool.close(),
        listener?.end(),
        sentry.flush(),
      ]),
    )
    .finally(() => process.exit(0));
  setTimeout(() => process.exit(1), 9000).unref();
}
process.on('SIGTERM', () => {
  shutdown('SIGTERM');
});
process.on('SIGINT', () => {
  shutdown('SIGINT');
});
