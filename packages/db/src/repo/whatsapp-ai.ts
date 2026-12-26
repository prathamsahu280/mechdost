import { and, desc, eq, gte, inArray, isNotNull, isNull, lt, lte, ne, or, sql } from 'drizzle-orm';
import {
  WA_QUESTION_MAX,
  classifyInbound,
  WA_CANNOT_OPEN_MEDIA_ID,
  WA_VOICE_TYPES,
  cleanErrorCode,
  isWaVoiceJob,
  cleanUnsupportedType,
  wantsHumanAgent,
  type WaAiKind,
  type WaAiOutcome,
  type WaPauseReason,
} from '@mechdost/shared/whatsapp-autoreply';
import type { ReplyStyle } from '@mechdost/shared/assistant';
import {
  notificationOutbox,
  partnerApplications,
  supportTickets,
  ticketMessages,
  users,
  webhookEvents,
  whatsappAiReplies,
  whatsappAiThreads,
} from '../schema';
import { recordServerEvent } from './events';
import { globalFlagSetting, globalIntSetting, globalPhonesSetting } from './settings-admin';
import type { Tx } from './orders';
import { rowsOf } from './sql-rows';

/**
 * WhatsApp AI auto-reply (founder 2026-12-06; spec 18 "WhatsApp channel"). The routing half runs inside the ticket
 * bridge's transaction (per-number advisory lock held), the job half in the worker's reply loop. Nothing here calls
 * Meta or the model: the API's job (`apps/api/src/assistant/whatsapp-autoreply.ts`) does, outside any transaction,
 * with a lease per number (one reply at a time) and a `sending` marker before the Meta call (at most once).
 */

export type WaRoute = 'ai' | 'ticket' | 'drop';

/** Settings read by both halves: the switch, the test list (empty = everyone) and the hand-off pause. */
export async function whatsAppAutoReplyGate(
  db: Tx,
  phone: string,
): Promise<{
  on: boolean;
  allowed: boolean;
  pauseHours: number;
  tickets: boolean;
  photo: boolean;
  voice: { perNumberDay: number; dailyMinutes: number } | null;
}> {
  const on = await globalFlagSetting(db, 'whatsapp.ai_autoreply');
  if (!on) return { on, allowed: false, pauseHours: 0, tickets: true, photo: false, voice: null };
  const list = await globalPhonesSetting(db, 'whatsapp.ai_autoreply_test_numbers');
  return {
    on,
    allowed: list.length === 0 || list.includes(phone),
    pauseHours: await globalIntSetting(db, 'whatsapp.ai_handoff_pause_hours'),
    tickets: await globalFlagSetting(db, 'whatsapp.ai_tickets'),
    // Photo lookup (2026-12-14): a photo is read only while its admin switch is on; off = the old "please type" reply.
    photo: await globalFlagSetting(db, 'whatsapp.ai_photo_lookup'),
    voice: await voiceSetting(db),
  };
}

/** Voice notes (2026-12-26): the switch with its two caps; null = off (also when a cap is 0). */
async function voiceSetting(db: Tx): Promise<{ perNumberDay: number; dailyMinutes: number } | null> {
  if (!(await globalFlagSetting(db, 'whatsapp.ai_voice'))) return null;
  const perNumberDay = await globalIntSetting(db, 'whatsapp.ai_voice_per_number_day');
  const dailyMinutes = await globalIntSetting(db, 'whatsapp.ai_voice_daily_minutes');
  return perNumberDay > 0 && dailyMinutes > 0 ? { perNumberDay, dailyMinutes } : null;
}

/** A person from the team answered this number's ticket recently: the conversation stays with them. */
async function staffInThread(tx: Tx, phone: string, userId: string | null, since: Date): Promise<boolean> {
  const owner = userId
    ? or(eq(supportTickets.userId, userId), eq(supportTickets.guestPhone, phone))
    : eq(supportTickets.guestPhone, phone);
  const [row] = await tx
    .select({ id: ticketMessages.id })
    .from(ticketMessages)
    .innerJoin(supportTickets, eq(supportTickets.id, ticketMessages.ticketId))
    .where(
      and(
        owner,
        eq(ticketMessages.authorRole, 'staff'),
        eq(ticketMessages.internal, false),
        sql`${ticketMessages.createdAt} > ${since.toISOString()}::timestamptz`,
      ),
    )
    .limit(1);
  return row !== undefined;
}

/**
 * Where one inbound message goes (called by the bridge, inside its transaction). `ticket` = the existing support flow
 * exactly as before (switch off, number not on the test list, thread paused, a person already answering, "agent", or a
 * message the reply job handed back); `ai` = a reply job was queued and no ticket is made; `drop` = nothing to answer
 * (a reaction or system note on the AI path).
 */
export async function routeWhatsAppInbound(
  tx: Tx,
  input: {
    eventId: string;
    phone: string;
    userId: string | null;
    type: string;
    text: string | null;
    /** An image message's Meta media id and MIME type (photo lookup); null for every other type. */
    media?: { id: string; mime: string | null } | null;
    /** An unsupported message's cleaned type code and Meta's error number (codes only). */
    unsupported?: { type: string | null; code: number | null } | null;
    inboundAt: Date;
    now: Date;
  },
): Promise<WaRoute> {
  // Handed back by the reply job (it gave up, or handed off): a person answers it.
  const [handled] = await tx
    .select({ id: whatsappAiReplies.id })
    .from(whatsappAiReplies)
    .where(eq(whatsappAiReplies.eventId, input.eventId))
    .limit(1);
  const gate = await whatsAppAutoReplyGate(tx, input.phone);
  // Tickets off (founder 2026-12-07): a message the reply job handed back is done, never a ticket.
  if (handled) return gate.on && !gate.tickets ? 'drop' : 'ticket';
  if (!gate.on || !gate.allowed) return 'ticket';
  const [thread] = await tx
    .insert(whatsappAiThreads)
    .values({ phone: input.phone, lastInboundAt: input.inboundAt })
    .onConflictDoUpdate({
      target: whatsappAiThreads.phone,
      set: { lastInboundAt: sql`greatest(${whatsappAiThreads.lastInboundAt}, excluded.last_inbound_at)` },
    })
    .returning({ id: whatsappAiThreads.id, pausedUntil: whatsappAiThreads.pausedUntil });
  if (!thread) throw new Error('whatsapp thread upsert returned nothing');
  const pauseMs = gate.tickets ? gate.pauseHours * 3_600_000 : 0;
  if (gate.tickets && thread.pausedUntil && thread.pausedUntil > input.now) return 'ticket';
  if (
    gate.tickets &&
    pauseMs > 0 &&
    (await staffInThread(tx, input.phone, input.userId, new Date(input.now.getTime() - pauseMs)))
  )
    return 'ticket';
  const kind = classifyInbound(
    input.type,
    input.text,
    {
      enabled: gate.photo,
      mime: input.media?.mime ?? null,
      mediaId: input.media?.id ?? null,
    },
    input.unsupported ?? null,
  );
  if (kind === 'ignore') return 'drop';
  if (kind === 'cannot_open') {
    // A message we cannot open (Meta marked it unsupported): ONE fixed reply job per burst; the reply job applies the 10-minute and daily limits.
    const [open] = await tx
      .select({ id: whatsappAiReplies.id })
      .from(whatsappAiReplies)
      .where(
        and(
          eq(whatsappAiReplies.threadId, thread.id),
          eq(whatsappAiReplies.mediaId, WA_CANNOT_OPEN_MEDIA_ID),
          inArray(whatsappAiReplies.status, ['pending', 'working']),
        ),
      )
      .limit(1);
    if (open) return 'drop';
    await tx
      .insert(whatsappAiReplies)
      .values({
        eventId: input.eventId,
        threadId: thread.id,
        userId: input.userId,
        // Kind `media` with a code in `media_id`: no schema change (the CHECKs allow it).
        kind: 'media',
        inboundAt: input.inboundAt,
        mediaId: WA_CANNOT_OPEN_MEDIA_ID,
      })
      .onConflictDoNothing();
    return 'ai';
  }
  const text = input.text?.trim() ?? '';
  if (kind === 'text' && wantsHumanAgent(text)) {
    if (pauseMs > 0)
      await tx
        .update(whatsappAiThreads)
        .set({ pausedUntil: new Date(input.now.getTime() + pauseMs), pauseReason: 'customer_asked' })
        .where(eq(whatsappAiThreads.id, thread.id));
    // One short "a person will reply here" message; the message itself goes to the ticket below.
    await tx
      .insert(whatsappAiReplies)
      .values({
        eventId: input.eventId,
        threadId: thread.id,
        userId: input.userId,
        kind: 'handoff_ack',
        inboundAt: input.inboundAt,
        // Kept so the acknowledgement follows the customer's language (en / Hindi / Hinglish).
        question: text.slice(0, WA_QUESTION_MAX),
      })
      .onConflictDoNothing();
    await recordServerEvent(tx, 'whatsapp_ai_handoff', {
      userId: input.userId,
      props: { reason: 'customer_asked', known: input.userId !== null },
    });
    return gate.tickets ? 'ticket' : 'drop';
  }
  const mediaId = input.media?.id ?? null;
  // A voice note's id is kept only while voice is on: switched off, the row is what it always was.
  const voice = gate.voice !== null && WA_VOICE_TYPES.has(input.type) && isWaVoiceJob({ kind, mediaId });
  await tx
    .insert(whatsappAiReplies)
    .values({
      eventId: input.eventId,
      threadId: thread.id,
      userId: input.userId,
      kind,
      inboundAt: input.inboundAt,
      // A photo or voice note stores only Meta's media id (cleared with the texts after 2 days): never the file.
      question: kind === 'text' ? text.slice(0, WA_QUESTION_MAX) : null,
      mediaId: kind === 'photo' || voice ? mediaId : null,
    })
    .onConflictDoNothing();
  return 'ai';
}

export interface ClaimedWaReply {
  id: string;
  eventId: string;
  threadId: string;
  phone: string;
  userId: string | null;
  kind: WaAiKind;
  question: string | null;
  /** Meta's media id of the photo to read (`kind` photo only). */
  mediaId: string | null;
  inboundAt: Date;
  createdAt: Date;
  attempts: number;
  /** The account's site language (unknown numbers: English); the reply style still follows the message. */
  language: 'en' | 'hi';
}

/** How long a claimed job holds its number (a worker that dies frees it after this). */
export const WA_LEASE_MS = 120_000;
/** Jobs that failed before anything was sent are tried this many times, then handed to a person. */
export const WA_MAX_ATTEMPTS = 3;

/**
 * Claims the oldest pending reply whose number is free (short transaction, `SKIP LOCKED`): the job moves to `working`
 * and the thread is leased with a conditional update, so two workers never answer one number at once.
 */
export async function claimWhatsAppAiReply(
  db: Tx,
  now: Date,
  leaseMs = WA_LEASE_MS,
): Promise<ClaimedWaReply | null> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({
        id: whatsappAiReplies.id,
        eventId: whatsappAiReplies.eventId,
        threadId: whatsappAiReplies.threadId,
        phone: whatsappAiThreads.phone,
        userId: whatsappAiReplies.userId,
        kind: whatsappAiReplies.kind,
        question: whatsappAiReplies.question,
        mediaId: whatsappAiReplies.mediaId,
        inboundAt: whatsappAiReplies.inboundAt,
        createdAt: whatsappAiReplies.createdAt,
        attempts: whatsappAiReplies.attempts,
        language: users.language,
      })
      .from(whatsappAiReplies)
      .innerJoin(whatsappAiThreads, eq(whatsappAiThreads.id, whatsappAiReplies.threadId))
      .leftJoin(users, eq(users.id, whatsappAiReplies.userId))
      .where(
        and(
          eq(whatsappAiReplies.status, 'pending'),
          or(isNull(whatsappAiThreads.leaseUntil), lt(whatsappAiThreads.leaseUntil, now)),
        ),
      )
      .orderBy(whatsappAiReplies.createdAt, whatsappAiReplies.id)
      .limit(1)
      .for('update', { of: whatsappAiReplies, skipLocked: true });
    if (!row) return null;
    const until = new Date(now.getTime() + leaseMs);
    const leased = await tx
      .update(whatsappAiThreads)
      .set({ leaseUntil: until })
      .where(
        and(
          eq(whatsappAiThreads.id, row.threadId),
          or(isNull(whatsappAiThreads.leaseUntil), lt(whatsappAiThreads.leaseUntil, now)),
        ),
      )
      .returning({ id: whatsappAiThreads.id });
    if (leased.length === 0) return null;
    const claimed = await tx
      .update(whatsappAiReplies)
      .set({ status: 'working', attempts: sql`${whatsappAiReplies.attempts} + 1`, leaseUntil: until })
      .where(and(eq(whatsappAiReplies.id, row.id), eq(whatsappAiReplies.status, 'pending')))
      .returning({ attempts: whatsappAiReplies.attempts });
    if (claimed.length === 0) return null;
    return {
      ...row,
      kind: row.kind as WaAiKind,
      attempts: claimed[0]?.attempts ?? row.attempts + 1,
      language: row.language === 'hi' ? 'hi' : 'en',
    };
  });
}

/** Earlier answered turns of this thread since `since` (oldest first, at most `limit`), for the model's context. */
export async function whatsAppConversation(
  db: Tx,
  input: {
    threadId: string;
    excludeId: string;
    since: Date;
    limit?: number;
    /** Sales rules look at the whole exchange: photo replies count too (their question is the caption, maybe empty). */
    includePhotos?: boolean;
  },
): Promise<{ question: string; reply: string }[]> {
  // A heard voice note reads as typed: it is the only kind of `media` row that has words.
  const spoken = and(eq(whatsappAiReplies.kind, 'media'), isNotNull(whatsappAiReplies.question));
  const rows = await db
    .select({ question: whatsappAiReplies.question, reply: whatsappAiReplies.reply })
    .from(whatsappAiReplies)
    .where(
      and(
        eq(whatsappAiReplies.threadId, input.threadId),
        input.includePhotos
          ? or(inArray(whatsappAiReplies.kind, ['text', 'photo']), spoken)
          : or(eq(whatsappAiReplies.kind, 'text'), spoken),
        eq(whatsappAiReplies.status, 'sent'),
        ne(whatsappAiReplies.id, input.excludeId),
        input.includePhotos
          ? or(isNotNull(whatsappAiReplies.question), eq(whatsappAiReplies.kind, 'photo'))
          : isNotNull(whatsappAiReplies.question),
        isNotNull(whatsappAiReplies.reply),
        sql`${whatsappAiReplies.createdAt} >= ${input.since.toISOString()}::timestamptz`,
      ),
    )
    .orderBy(desc(whatsappAiReplies.createdAt))
    .limit(Math.min(Math.max(input.limit ?? 40, 1), 100));
  return rows
    .flatMap((r) =>
      r.reply !== null && (r.question !== null || input.includePhotos)
        ? [{ question: r.question ?? '', reply: r.reply }]
        : [],
    )
    .reverse();
}

/**
 * Photo lookup state of one number's thread (founder 2026-12-14): how many photos were read in the last 24 hours (the
 * per-number daily cap counts only rows that reached the model) and whether the one-line privacy notice was already sent
 * in this conversation. `excludeId` is the job being handled.
 */
export async function whatsAppPhotoState(
  db: Tx,
  input: { threadId: string; excludeId: string; since: Date },
): Promise<{ readToday: number; noticeSent: boolean }> {
  const [row] = await db
    .select({
      read: sql<number>`count(*) filter (where ${whatsappAiReplies.outcome} in ('photo_exact','photo_similar','photo_none','photo_not_part'))::int`,
      sent: sql<number>`count(*) filter (where ${whatsappAiReplies.status} = 'sent')::int`,
    })
    .from(whatsappAiReplies)
    .where(
      and(
        eq(whatsappAiReplies.threadId, input.threadId),
        eq(whatsappAiReplies.kind, 'photo'),
        ne(whatsappAiReplies.id, input.excludeId),
        sql`${whatsappAiReplies.createdAt} >= ${input.since.toISOString()}::timestamptz`,
      ),
    );
  return { readToday: row?.read ?? 0, noticeSent: (row?.sent ?? 0) > 0 };
}

/** True when this thread already got a "please type your question" reply since `since` (one per gap). */
export async function mediaPromptSentSince(db: Tx, threadId: string, since: Date): Promise<boolean> {
  const [row] = await db
    .select({ id: whatsappAiReplies.id })
    .from(whatsappAiReplies)
    .where(
      and(
        eq(whatsappAiReplies.threadId, threadId),
        eq(whatsappAiReplies.outcome, 'media_prompt'),
        sql`${whatsappAiReplies.createdAt} >= ${since.toISOString()}::timestamptz`,
      ),
    )
    .limit(1);
  return row !== undefined;
}

/** The two codes the webhook stored with an unsupported message (type code, Meta's error number): codes only, else nulls. */
export async function unsupportedCodes(
  db: Tx,
  eventId: string,
): Promise<{ type: string | null; code: number | null }> {
  const [row] = await db
    .select({ payload: webhookEvents.payload })
    .from(webhookEvents)
    .where(eq(webhookEvents.id, eventId))
    .limit(1);
  const p = (row?.payload ?? {}) as { unsupportedType?: unknown; errorCode?: unknown };
  return { type: cleanUnsupportedType(p.unsupportedType), code: cleanErrorCode(p.errorCode) };
}

/**
 * "I couldn't open that message" replies already sent to this number (founder 2026-12-16): in the last gap and in the last day.
 * The two limits that stop two bots answering each other.
 */
export async function cannotOpenSent(
  db: Tx,
  threadId: string,
  now: Date,
  gapMs: number,
  dayMs: number,
  excludeId: string,
): Promise<{ inGap: boolean; inDay: number }> {
  const rows = await db
    .select({ createdAt: whatsappAiReplies.createdAt })
    .from(whatsappAiReplies)
    .where(
      and(
        eq(whatsappAiReplies.threadId, threadId),
        eq(whatsappAiReplies.mediaId, WA_CANNOT_OPEN_MEDIA_ID),
        eq(whatsappAiReplies.outcome, 'media_prompt'),
        ne(whatsappAiReplies.id, excludeId),
        sql`${whatsappAiReplies.createdAt} >= ${new Date(now.getTime() - dayMs).toISOString()}::timestamptz`,
      ),
    );
  return { inGap: rows.some((r) => r.createdAt.getTime() >= now.getTime() - gapMs), inDay: rows.length };
}

/**
 * The words heard in a voice note, kept on its job BEFORE anything else happens with them: a retry answers from these words
 * and never pays for a second transcription. False = the job is no longer being worked on.
 */
export async function saveWhatsAppHeardWords(db: Tx, id: string, words: string): Promise<boolean> {
  const rows = await db
    .update(whatsappAiReplies)
    .set({ question: words.slice(0, WA_QUESTION_MAX) })
    .where(and(eq(whatsappAiReplies.id, id), eq(whatsappAiReplies.status, 'working')))
    .returning({ id: whatsappAiReplies.id });
  return rows.length > 0;
}

/** What was heard in the voice note of one inbound event, for the support ticket a person reads. */
export async function whatsAppHeardWords(db: Tx, eventId: string): Promise<string | null> {
  const [row] = await db
    .select({ question: whatsappAiReplies.question })
    .from(whatsappAiReplies)
    .where(and(eq(whatsappAiReplies.eventId, eventId), eq(whatsappAiReplies.kind, 'media')))
    .limit(1);
  return row?.question ?? null;
}

/**
 * The WhatsApp templates we sent this number between `since` and `before`, newest first (at most 10): what the person may be
 * answering (founder 2026-12-26, spec 18 "What we last sent"). By the send time (`outbox_whatsapp_sent_idx`); only rows Meta
 * accepted and did not report failed. No payload is read.
 */
export async function whatsAppTemplatesSent(
  db: Tx,
  input: { phone: string; since: Date; before: Date },
): Promise<{ templateKey: string; locale: 'en' | 'hi'; sentAt: Date }[]> {
  const rows = await db
    .select({
      templateKey: notificationOutbox.templateKey,
      locale: notificationOutbox.locale,
      sentAt: notificationOutbox.sentAt,
    })
    .from(notificationOutbox)
    .where(
      and(
        eq(notificationOutbox.channel, 'whatsapp'),
        eq(notificationOutbox.status, 'sent'),
        gte(notificationOutbox.sentAt, input.since),
        lte(notificationOutbox.sentAt, input.before),
        inArray(notificationOutbox.recipient, [input.phone, input.phone.replace(/^\+/u, '')]),
      ),
    )
    .orderBy(desc(notificationOutbox.sentAt))
    .limit(10);
  return rows.flatMap((r) =>
    r.sentAt
      ? [{ templateKey: r.templateKey, locale: r.locale === 'hi' ? 'hi' : 'en', sentAt: r.sentAt }]
      : [],
  );
}

/**
 * Messages of this thread since `since`, apart from the one being handled: all of them, and those we answered. Rows outlive
 * their texts, so the counts hold after the 2-day purge.
 */
export async function whatsAppRepliesSince(
  db: Tx,
  input: { threadId: string; excludeId: string; since: Date },
): Promise<{ total: number; sent: number }> {
  const [row] = await db
    .select({
      total: sql<number>`count(*)::int`,
      sent: sql<number>`count(*) filter (where ${whatsappAiReplies.status} = 'sent')::int`,
    })
    .from(whatsappAiReplies)
    .where(
      and(
        eq(whatsappAiReplies.threadId, input.threadId),
        ne(whatsappAiReplies.id, input.excludeId),
        sql`${whatsappAiReplies.createdAt} >= ${input.since.toISOString()}::timestamptz`,
      ),
    );
  return { total: row?.total ?? 0, sent: row?.sent ?? 0 };
}

/**
 * What this number already is to us, as plain facts for a reply to a campaign (spec 18 "What we last sent"): an account,
 * a mechanic application (its status; approved = a member of the mechanic network) and any other partner application.
 * Only the sender's own number is looked up.
 */
export async function whatsAppNumberStanding(
  db: Tx,
  phone: string,
): Promise<{
  account: boolean;
  mechanic: 'waiting' | 'member' | 'rejected' | null;
  otherApplication: boolean;
}> {
  const applications = await db
    .select({ kind: partnerApplications.kind, status: partnerApplications.status })
    .from(partnerApplications)
    .where(eq(partnerApplications.phone, phone))
    .limit(20);
  const mine = applications.filter((a) => a.kind === 'mechanic').map((a) => a.status);
  const [user] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.phone, phone), isNull(users.deletedAt)))
    .limit(1);
  return {
    account: user !== undefined,
    mechanic: mine.includes('approved')
      ? 'member'
      : mine.some((s) => s === 'new' || s === 'in_review')
        ? 'waiting'
        : mine.length > 0
          ? 'rejected'
          : null,
    otherApplication: applications.some((a) => a.kind !== 'mechanic'),
  };
}

/** The at-most-once marker, committed BEFORE the Meta call: a job found in `sending` is never sent again. */
export async function markWhatsAppAiSending(db: Tx, id: string): Promise<boolean> {
  const rows = await db
    .update(whatsappAiReplies)
    .set({ status: 'sending' })
    .where(and(eq(whatsappAiReplies.id, id), eq(whatsappAiReplies.status, 'working')))
    .returning({ id: whatsappAiReplies.id });
  return rows.length > 0;
}

const SENT_SOURCES = [
  'faq',
  'answer',
  'handoff',
  'capped',
  'media_prompt',
  'handoff_ack',
  'photo_exact',
  'photo_similar',
  'photo_none',
  'photo_not_part',
  'photo_capped',
  'photo_unreadable',
] as const;
type SentSource = (typeof SENT_SOURCES)[number];
const isSentSource = (o: WaAiOutcome): o is SentSource => (SENT_SOURCES as readonly string[]).includes(o);
type SkipReason = Exclude<WaAiOutcome, SentSource>;

/**
 * Ends a job in one transaction: its status and outcome, the thread's lease freed, the hand-off pause, and with
 * `release` the inbound message handed back to the bridge (`webhook_events` → `received`), which tickets it through the
 * existing support flow on its next run (once: the message id is unique per ticket). Analytics: codes only.
 */
export async function finishWhatsAppAiReply(
  db: Tx,
  input: {
    id: string;
    status: 'sent' | 'skipped' | 'failed';
    outcome: WaAiOutcome;
    reply?: string | null;
    providerId?: string | null;
    style?: ReplyStyle | null;
    error?: string | null;
    tools?: number;
    /** What was sent (analytics `kind`): plain text (with or without a link button), a product list, a product pick. */
    format?: 'text' | 'list' | 'pick';
    /** `customer_asked` = a spoken "agent" (the typed one is paused by the bridge). */
    pause?: { reason: WaPauseReason; hours: number };
    release: boolean;
    now: Date;
  },
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [job] = await tx
      .update(whatsappAiReplies)
      .set({
        status: input.status,
        outcome: input.outcome,
        reply: input.reply?.slice(0, 4096) ?? null,
        providerId: input.providerId ?? null,
        style: input.style ?? null,
        error: input.error ?? null,
        leaseUntil: null,
      })
      .where(
        and(eq(whatsappAiReplies.id, input.id), inArray(whatsappAiReplies.status, ['working', 'sending'])),
      )
      .returning({
        eventId: whatsappAiReplies.eventId,
        threadId: whatsappAiReplies.threadId,
        userId: whatsappAiReplies.userId,
      });
    if (!job) return false;
    await tx
      .update(whatsappAiThreads)
      .set(
        input.pause
          ? {
              leaseUntil: null,
              pausedUntil: new Date(input.now.getTime() + input.pause.hours * 3_600_000),
              pauseReason: input.pause.reason,
            }
          : { leaseUntil: null },
      )
      .where(eq(whatsappAiThreads.id, job.threadId));
    if (input.release)
      await tx
        .update(webhookEvents)
        .set({ status: 'received', processedAt: null })
        .where(and(eq(webhookEvents.id, job.eventId), eq(webhookEvents.status, 'processed')));
    const known = job.userId !== null;
    if (input.status === 'sent' && isSentSource(input.outcome))
      await recordServerEvent(tx, 'whatsapp_ai_replied', {
        userId: job.userId,
        props: {
          source: input.outcome,
          style: input.style ?? 'en',
          known,
          tools: input.tools ?? 0,
          kind: input.format ?? 'text',
        },
      });
    else if (!isSentSource(input.outcome))
      await recordServerEvent(tx, 'whatsapp_ai_skipped', {
        userId: job.userId,
        props: { reason: input.outcome satisfies SkipReason, known },
      });
    if (input.pause)
      await recordServerEvent(tx, 'whatsapp_ai_handoff', {
        userId: job.userId,
        props: { reason: input.pause.reason, known },
      });
    return true;
  });
}

/**
 * The account behind a WhatsApp number, read again when the reply is made (founder 2026-12-15: someone who registers in the
 * middle of a conversation is treated as registered from the next message). Only a phone the account verified counts
 * (security review 2026-12-07); only the sender's own number is ever looked up. Null = no account.
 */
export async function whatsAppRegisteredUserId(db: Tx, phone: string): Promise<string | null> {
  const [user] = await db
    .select({ id: users.id, phoneVerifiedAt: users.phoneVerifiedAt })
    .from(users)
    .where(and(eq(users.phone, phone), eq(users.status, 'active'), isNull(users.deletedAt)))
    .limit(1);
  return user?.phoneVerifiedAt ? user.id : null;
}

/** A job that failed before anything was sent: back to `pending`, or after `WA_MAX_ATTEMPTS` handed to a person. */
export async function retryWhatsAppAiReply(
  db: Tx,
  input: { id: string; attempts: number; error: string; now: Date },
): Promise<'pending' | 'failed'> {
  if (input.attempts >= WA_MAX_ATTEMPTS) {
    await finishWhatsAppAiReply(db, {
      id: input.id,
      status: 'failed',
      outcome: 'error',
      error: input.error,
      release: true,
      now: input.now,
    });
    return 'failed';
  }
  await db.transaction(async (tx) => {
    const [job] = await tx
      .update(whatsappAiReplies)
      .set({ status: 'pending', leaseUntil: null, error: input.error })
      .where(and(eq(whatsappAiReplies.id, input.id), eq(whatsappAiReplies.status, 'working')))
      .returning({ threadId: whatsappAiReplies.threadId });
    if (job)
      await tx
        .update(whatsappAiThreads)
        .set({ leaseUntil: null })
        .where(eq(whatsappAiThreads.id, job.threadId));
  });
  return 'pending';
}

/**
 * Jobs whose worker died: `working` past its lease → retried (nothing was sent); `sending` past its lease → failed and
 * handed to a person (Meta may or may not have delivered it; never sent twice).
 */
/**
 * Does the reply loop have anything to do: a pending job, or a working/sending job past its lease? One plain read
 * (egress 2026-12-08): the loop runs every few seconds and almost always finds nothing, which before cost the stale
 * read plus a claim transaction (begin, locking select, commit). A superset of what the claim and the recovery take
 * (a pending job on a leased number still counts), so `false` never skips work.
 */
export async function whatsAppAiRepliesDue(db: Tx, now: Date): Promise<boolean> {
  const [row] = await db
    .select({ due: sql<boolean>`true` })
    .from(whatsappAiReplies)
    .where(
      or(
        eq(whatsappAiReplies.status, 'pending'),
        and(inArray(whatsappAiReplies.status, ['working', 'sending']), lt(whatsappAiReplies.leaseUntil, now)),
      ),
    )
    .limit(1);
  return row !== undefined;
}

export async function recoverStaleWhatsAppAiReplies(
  db: Tx,
  now: Date,
): Promise<{ retried: number; failed: number }> {
  const stale = await db
    .select({
      id: whatsappAiReplies.id,
      status: whatsappAiReplies.status,
      attempts: whatsappAiReplies.attempts,
    })
    .from(whatsappAiReplies)
    .where(
      and(inArray(whatsappAiReplies.status, ['working', 'sending']), lt(whatsappAiReplies.leaseUntil, now)),
    )
    .limit(100);
  let retried = 0;
  let failed = 0;
  for (const job of stale) {
    if (job.status === 'sending') {
      if (
        await finishWhatsAppAiReply(db, {
          id: job.id,
          status: 'failed',
          outcome: 'send_failed',
          error: 'lease_expired_while_sending',
          release: true,
          now,
        })
      )
        failed += 1;
    } else if (
      (await retryWhatsAppAiReply(db, {
        id: job.id,
        attempts: job.attempts,
        error: 'lease_expired',
        now,
      })) === 'failed'
    )
      failed += 1;
    else retried += 1;
  }
  return { retried, failed };
}

/** Text kept only for the conversation context: cleared after this long; rows (codes) follow the assistant log. */
export const WA_TEXT_RETENTION_MS = 2 * 86_400_000;

/** Clears old texts and deletes rows past `assistant.log_retention_days` (bounded batches). */
export async function purgeWhatsAppAiReplies(
  db: Tx,
  now: Date,
): Promise<{ cleared: number; deleted: number }> {
  const textBefore = new Date(now.getTime() - WA_TEXT_RETENTION_MS).toISOString();
  const days = await globalIntSetting(db, 'assistant.log_retention_days');
  const rowsBefore = new Date(now.getTime() - days * 86_400_000).toISOString();
  const cleared = await db.execute(sql`
    update ${whatsappAiReplies} set question = null, reply = null, media_id = null
    where id in (
      select id from ${whatsappAiReplies}
      where created_at < ${textBefore}::timestamptz
        and (question is not null or reply is not null or media_id is not null)
        and status in ('sent','skipped','failed')
      limit 5000)
    returning id`);
  const deleted = await db.execute(sql`
    delete from ${whatsappAiReplies} where id in (
      select id from ${whatsappAiReplies} where created_at < ${rowsBefore}::timestamptz
        and status in ('sent','skipped','failed') limit 5000)
    returning id`);
  await db.execute(sql`
    delete from ${whatsappAiThreads} t
    where t.last_inbound_at < ${rowsBefore}::timestamptz
      and (t.paused_until is null or t.paused_until < ${now.toISOString()}::timestamptz)
      and not exists (select 1 from ${whatsappAiReplies} r where r.thread_id = t.id)`);
  return { cleared: rowsOf(cleared).length, deleted: rowsOf(deleted).length };
}
