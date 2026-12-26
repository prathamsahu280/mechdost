import { createHmac, timingSafeEqual } from 'node:crypto';
import { Hono } from 'hono';
import { z } from 'zod';
import {
  isWorkshopPlaceMessage,
  lastCampaignMessage,
  recordDeliveryReceipt,
  recordWebhookEvent,
  wakeWhatsAppBridge,
} from '@mechdost/db/repo';
import { cleanErrorCode, cleanUnsupportedType, parseWaPickId } from '@mechdost/shared/whatsapp-autoreply';
import { log, safeError } from '../logger';
import { beginsWithStop, classifyOptMessage } from '@mechdost/shared/whatsapp-optout';
import { handleOptMessage } from '../notify/wa-optout';
import { handlePlaceMessage } from '../notify/wa-place';
import { STAFF_BUTTON_PREFIX, handleStaffButton } from '../notify/staff-wa-button';
import { handleMetaNews, isCampaignField } from '../notify/wa-campaigns';
import { createWhatsAppTextSender } from '../notify/whatsapp';
import type { AppDeps, AppEnv } from '../types';

/**
 * Meta WhatsApp Cloud API webhook (decision 2026-11-02; docs/research/whatsapp.md §2.1 step 9).
 * - GET: subscription handshake (`hub.verify_token` must match WHATSAPP_VERIFY_TOKEN).
 * - POST: `X-Hub-Signature-256` = HMAC-SHA256(app secret, raw body), compared in constant time BEFORE parsing.
 *   Each status/message is recorded once (`webhook_events`, Meta retries deliveries); delivery receipts update
 *   the outbox row (delivered/read/failed + Meta pricing category for cost analytics).
 * Inbound messages are stored for the support-ticket bridge (spec 09); the sender's number stays in the
 * operational table only and is never logged. Returns 404 while WhatsApp is switched off.
 */
const Status = z.object({
  id: z.string().min(1).max(256),
  status: z.enum(['sent', 'delivered', 'read', 'failed', 'deleted', 'warning']),
  timestamp: z.string().regex(/^\d{9,11}$/),
  pricing: z.object({ category: z.string().max(40).optional(), billable: z.boolean().optional() }).optional(),
  errors: z.array(z.object({ code: z.number().int() })).optional(),
});

const Inbound = z.object({
  id: z.string().min(1).max(256),
  from: z.string().regex(/^\d{8,15}$/),
  timestamp: z.string().regex(/^\d{9,11}$/),
  type: z.string().max(30),
  text: z.object({ body: z.string().max(4096) }).optional(),
  // A photo (founder 2026-12-14, spec 18 "Photo lookup"): only Meta's media id, MIME type and caption are kept; the bytes
  // are fetched later by the reply job (never inside this request) and never stored.
  image: z
    .object({
      id: z.string().min(1).max(256),
      mime_type: z.string().max(100).optional(),
      caption: z.string().max(4096).optional(),
    })
    .optional(),
  // "Send as document" delivers the original file; accepted only when its MIME type is a supported image type.
  document: z
    .object({
      id: z.string().min(1).max(256),
      mime_type: z.string().max(100).optional(),
      caption: z.string().max(4096).optional(),
    })
    .optional(),
  // A voice note or audio file (founder 2026-12-26, spec 18 "Voice notes"): only Meta's media id and MIME type are kept. A wrong
  // shape never fails the batch: the message is then stored as before, without an id.
  audio: z
    .object({ id: z.string().min(1).max(256), mime_type: z.string().max(100).optional() })
    .optional()
    .catch(undefined),
  voice: z
    .object({ id: z.string().min(1).max(256), mime_type: z.string().max(100).optional() })
    .optional()
    .catch(undefined),
  // A message Meta cannot deliver (Meta marks some as unsupported; founder 2026-12-16): only the type code and the error code are read,
  // and a value of the wrong shape never fails the batch (`.catch`): the message is still stored, with null codes.
  unsupported: z.object({ type: z.unknown().optional() }).optional().catch(undefined),
  errors: z
    .array(z.object({ code: z.unknown().optional() }))
    .optional()
    .catch(undefined),
  // A place shared from the chat (founder 2026-12-25). Meta also sends a name, an address and a link with it: not read, so not
  // kept. A wrong shape never fails the batch: the sender is told that we could not read it.
  location: z
    .object({ latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180) })
    .optional()
    .catch(undefined),
  // A tapped quick-reply button of a template (a staff alert's Approve / Route; founder 2026-12-10).
  button: z
    .object({ payload: z.string().max(512).optional(), text: z.string().max(256).optional() })
    .optional(),
  // A tapped list row (founder 2026-12-07); other interactive replies (buttons) carry no text.
  interactive: z
    .object({
      type: z.string().max(40),
      list_reply: z
        .object({ id: z.string().max(256), title: z.string().max(256) })
        .partial()
        .optional(),
    })
    .optional(),
});

/** The two codes kept of an unsupported message (nothing else of it or of its error is stored): both null when not safe. */
export function inboundUnsupported(
  m: z.infer<typeof Inbound>,
): { unsupportedType: string | null; errorCode: number | null } | null {
  if (m.type !== 'unsupported') return null;
  return {
    unsupportedType: cleanUnsupportedType(m.unsupported?.type),
    errorCode: cleanErrorCode(m.errors?.[0]?.code),
  };
}

/** The media id and MIME type of an image (or image document), voice note or audio message; null for every other type. */
export function inboundMedia(m: z.infer<typeof Inbound>): { mediaId: string; mime: string | null } | null {
  const media =
    m.type === 'image'
      ? m.image
      : m.type === 'document'
        ? m.document
        : m.type === 'audio'
          ? m.audio
          : m.type === 'voice'
            ? (m.voice ?? m.audio)
            : undefined;
  return media ? { mediaId: media.id, mime: media.mime_type ?? null } : null;
}

/**
 * The text stored for an inbound message. A tapped list row: only its id when it is our own `p:<slug>` code (the reply
 * job answers with that product); any other id is never stored, and the row title then counts as typed text.
 */
export function inboundText(m: z.infer<typeof Inbound>): string | null {
  if (m.text) return m.text.body;
  const caption = (m.image ?? m.document)?.caption?.trim();
  if (caption) return caption.slice(0, 500);
  const pick = m.interactive?.list_reply;
  if (!pick) return null;
  if (pick.id !== undefined && parseWaPickId(pick.id) !== null) return pick.id;
  const title = pick.title?.trim() ?? '';
  return title === '' ? null : title.slice(0, 200);
}

const Payload = z.object({
  object: z.literal('whatsapp_business_account'),
  entry: z
    .array(
      z.object({
        /** When Meta sent it (seconds); tells the news of an account apart from the same news delivered again. */
        time: z.number().int().optional().catch(undefined),
        changes: z
          .array(
            z.object({
              field: z.string(),
              // The other fields are read by their own rules (`notify/wa-campaigns.ts`).
              value: z.looseObject({
                // Each is read alone (`readEach`): one of an unknown shape must not cost somebody else their STOP.
                statuses: z.array(z.unknown()).optional(),
                messages: z.array(z.unknown()).optional(),
              }),
            }),
          )
          .max(100),
      }),
    )
    .max(100),
});

/** The items that fit, and how many did not; the caller logs that count, never an item (it can hold a number or a text). */
function readEach<T>(schema: z.ZodType<T>, items: readonly unknown[] = []): { read: T[]; unread: number } {
  const read = items.flatMap((item) => {
    const one = schema.safeParse(item);
    return one.success ? [one.data] : [];
  });
  return { read, unread: items.length - read.length };
}

const PRICING = new Set([
  'utility',
  'authentication',
  'authentication_international',
  'marketing',
  'marketing_lite',
  'service',
  'referral_conversion',
]);

const SIGNATURE = /^sha256=[0-9a-f]{64}$/iu;
/** Postgres text cannot hold a NUL. The check of the other routes reads the body before the signature, so this one takes it out itself. */
const withoutNul = (_: string, value: unknown): unknown =>
  typeof value === 'string' ? value.replaceAll(String.fromCharCode(0), '') : value;

export function validSignature(raw: Uint8Array, header: string | undefined, secret: string): boolean {
  if (!header?.startsWith('sha256=')) return false;
  const given = Buffer.from(header.slice(7), 'hex');
  const expected = createHmac('sha256', secret).update(raw).digest();
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export function whatsAppWebhookRoutes(deps: AppDeps) {
  const app = new Hono<AppEnv>();
  const cfg = deps.config.whatsapp;

  app.get('/webhooks/whatsapp', (c) => {
    if (!cfg) return c.notFound();
    const mode = c.req.query('hub.mode');
    const token = c.req.query('hub.verify_token') ?? '';
    const challenge = c.req.query('hub.challenge') ?? '';
    const a = Buffer.from(token);
    const b = Buffer.from(cfg.verifyToken);
    if (
      mode === 'subscribe' &&
      a.length === b.length &&
      timingSafeEqual(a, b) &&
      /^\d{1,20}$/.test(challenge)
    ) {
      return c.text(challenge, 200);
    }
    return c.text('forbidden', 403);
  });

  app.post('/webhooks/whatsapp', async (c) => {
    if (!cfg) return c.notFound();
    // Nothing of an unsigned request is read: a delivery may be 3 MB.
    if (!SIGNATURE.test(c.req.header('x-hub-signature-256') ?? '')) {
      log('warn', 'whatsapp_webhook_bad_signature', { requestId: c.get('requestId') });
      return c.text('unauthorized', 401);
    }
    const raw = new Uint8Array(await c.req.arrayBuffer());
    if (!validSignature(raw, c.req.header('x-hub-signature-256'), cfg.appSecret)) {
      log('warn', 'whatsapp_webhook_bad_signature', { requestId: c.get('requestId') });
      return c.text('unauthorized', 401);
    }
    let parsed: z.infer<typeof Payload>;
    try {
      parsed = Payload.parse(JSON.parse(new TextDecoder().decode(raw), withoutNul));
    } catch {
      // Signed by Meta but a shape we do not handle (e.g. a new field): acknowledge so Meta does not retry.
      log('warn', 'whatsapp_webhook_unparsed', { requestId: c.get('requestId') });
      return c.text('ok', 200);
    }
    let woken = false;
    // One flag for "Meta has to send it again" (see below), never a silent 200: a stop, a workshop's place or news about our number that
    // could not be stored.
    let retry = false;
    /** For the support bridge and the assistant. Of a location only that there was one: its coordinates are not kept. */
    const storeInbound = async (m: z.infer<typeof Inbound>) => {
      await recordWebhookEvent(deps.db, {
        id: `wa:${m.id}`,
        provider: 'whatsapp',
        type: 'message',
        status: 'received',
        payload: {
          from: m.from,
          type: m.type,
          timestamp: m.timestamp,
          text: inboundText(m),
          ...inboundMedia(m),
          ...inboundUnsupported(m),
        },
      });
    };
    for (const entry of parsed.entry) {
      for (const change of entry.changes) {
        // News about our account, our number, a template, or a person who switched our offers off in WhatsApp.
        if (isCampaignField(change.field)) {
          const { field, value } = change;
          try {
            await handleMetaNews(deps.db, { field, value, time: entry.time, now: new Date() });
          } catch (error: unknown) {
            // Nothing was kept, so Meta has to send it again: a restriction that is missed keeps a campaign running.
            retry = true;
            log('error', 'wa_news_failed', { requestId: c.get('requestId'), field, ...safeError(error) });
          }
          continue;
        }
        const statuses = readEach(Status, change.value.statuses);
        const messages = readEach(Inbound, change.value.messages);
        const unread = statuses.unread + messages.unread;
        if (unread > 0)
          log('warn', 'whatsapp_webhook_unread', { requestId: c.get('requestId'), count: unread });
        for (const s of statuses.read) {
          if (s.status === 'deleted' || s.status === 'warning') continue;
          const category = s.pricing?.category;
          await recordDeliveryReceipt(deps.db, {
            eventId: `wa:${s.id}:${s.status}`,
            provider: 'whatsapp',
            payload: {
              status: s.status,
              timestamp: s.timestamp,
              category: category ?? null,
              billable: s.pricing?.billable ?? null,
              errorCode: s.errors?.[0]?.code ?? null,
            },
            receipt: {
              channel: 'whatsapp',
              providerId: s.id,
              status: s.status,
              at: new Date(Number(s.timestamp) * 1000),
              pricingCategory: category && PRICING.has(category) ? category : null,
              billable: s.pricing?.billable ?? null,
              errorCode: s.errors?.[0]?.code ?? null,
            },
          });
        }
        for (const m of messages.read) {
          // A staff alert button: never stored as a customer message and never woken into the support bridge. The
          // webhook event row (id only, never the token) makes Meta's retries of the same tap a no-op.
          const payload = m.type === 'button' ? m.button?.payload : undefined;
          if (payload?.startsWith(STAFF_BUTTON_PREFIX)) {
            const first = await recordWebhookEvent(deps.db, {
              id: `wa:${m.id}`,
              provider: 'whatsapp',
              type: 'staff_button',
              payload: { type: m.type, timestamp: m.timestamp },
            });
            if (first && deps.keyring) {
              const result = await handleStaffButton(
                {
                  db: deps.db,
                  secret: cfg.actionSecret ?? null,
                  keyring: deps.keyring,
                  send: createWhatsAppTextSender(cfg),
                  mediaHost: deps.mediaHost ?? null,
                },
                { from: m.from, payload },
              ).catch((error: unknown) => {
                log('error', 'staff_wa_button_failed', {
                  requestId: c.get('requestId'),
                  ...safeError(error),
                });
                return null;
              });
              // An approval opens a shop or workshop and a route moves stock: clear those public answers.
              if (result === 'done') c.set('cacheWriteTags', ['catalogue', 'workshops']);
            }
            continue;
          }
          // A location: the place of the sender's own workshop, or a plain answer; never a question for the assistant. When a person
          // is answering this number and no workshop of theirs waits for its place, it goes to the ticket like every message.
          if (m.type === 'location') {
            try {
              if (!(await isWorkshopPlaceMessage(deps.db, `+${m.from}`))) {
                await storeInbound(m);
                woken = true;
                continue;
              }
              await handlePlaceMessage(
                { db: deps.db, send: createWhatsAppTextSender(cfg), limiter: deps.rateLimiter },
                {
                  id: m.id,
                  from: m.from,
                  timestamp: m.timestamp,
                  place: m.location ? { lat: m.location.latitude, lng: m.location.longitude } : null,
                },
              );
            } catch (error: unknown) {
              // Rolled back as a whole, so Meta's redelivery files it once.
              retry = true;
              log('error', 'wa_place_failed', { requestId: c.get('requestId'), ...safeError(error) });
            }
            continue;
          }
          // "STOP NOTIFICATIONS" / "START NOTIFICATIONS" (and a lone STOP, which ends offers and invites): handled here, before the support
          // bridge and the assistant, so it costs no model call and never becomes a ticket (spec 10).
          // For somebody a campaign wrote to, any short message that begins with a stop word is one (spec 10 "A bare STOP").
          const text = m.type === 'text' ? m.text?.body : undefined;
          if (text !== undefined) {
            try {
              const answersCampaign = async () =>
                (await lastCampaignMessage(deps.db, { phone: `+${m.from}`, now: new Date() })) !== null;
              const said = classifyOptMessage(text);
              const message =
                said ?? (beginsWithStop(text) && (await answersCampaign()) ? ('bare_stop' as const) : null);
              if (message !== null) {
                await handleOptMessage(
                  { db: deps.db, send: createWhatsAppTextSender(cfg), limiter: deps.rateLimiter },
                  { id: m.id, from: m.from, text, timestamp: m.timestamp, message, aside: said === null },
                );
                // Only the wider rule saw a stop: it may be a complaint as well ("stop, galat part bheja"), so somebody answers it.
                if (said !== null) continue;
              }
            } catch (error: unknown) {
              // The change and the event row are one transaction, so a failure leaves no trace: the redelivery applies it
              // once. The rest of the batch is still handled now (each message is recorded once, so a redelivery repeats none).
              retry = true;
              log('error', 'wa_optout_failed', { requestId: c.get('requestId'), ...safeError(error) });
              continue;
            }
          }
          await storeInbound(m);
          woken = true;
        }
      }
    }
    // Messages stored: wake the worker's bridge now instead of its next 2 s tick. Best effort, never fails the webhook.
    if (woken) await wakeWhatsAppBridge(deps.db).catch(() => undefined);
    // Meta retries a non-2xx delivery: a person who asked to stop must not be left switched on by a lost 200.
    if (retry) return c.text('retry', 500);
    return c.text('ok', 200);
  });

  return app;
}
