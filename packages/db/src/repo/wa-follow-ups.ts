/**
 * Follow-ups inside WhatsApp's free 24 hour window (founder 2026-12-27; spec 18 "Follow-ups"; migration 0187): the slots, the
 * facts a follow-up is decided from, the codes in our links and the products shown. Nothing here calls Meta or the model: the
 * worker's job (`apps/api/src/assistant/follow-up.ts`) decides and sends. A slot is claimed by its unique key before anything is
 * read or written, so two workers never send one; a crash after the claim means it is skipped, never repeated.
 */
import { randomBytes } from 'node:crypto';
import { and, desc, eq, gt, gte, inArray, isNull, lt, or, sql } from 'drizzle-orm';
import {
  WA_FOLLOW_UP_LAST_MS,
  WA_FOLLOW_UPS_PER_DAY,
  WA_FOLLOW_UPS_PER_WEEK,
  WA_LINK_CODE,
  WA_LINK_CODE_DAYS,
  freeFormMonthStart,
  type FollowUpNumber,
  type FollowUpReason,
  type FollowUpTopic,
} from '@mechdost/shared/wa-follow-up';
import type { ReplyStyle } from '@mechdost/shared/assistant';
import { TICKET_STATES } from '@mechdost/shared/state';
import {
  notificationOutbox,
  orderGroups,
  roles,
  supportTickets,
  ticketMessages,
  userRoles,
  users,
  ustaadMembers,
  waFollowUps,
  waLinkCodes,
  waShownProducts,
  whatsappAiReplies,
  whatsappAiThreads,
} from '../schema';
import { recordServerEvent } from './events';
import { MECHANIC_FORM_EVENT } from './mechanic-form';
import { numberStance } from './marketing-optout';
import { whatsAppUpdatesOn } from './notification-admin';
import type { Tx } from './orders';
import { globalFlagSetting, globalIntSetting } from './settings-admin';
import { rowsOf } from './sql-rows';

const DAY = 86_400_000;
const OPEN_TICKETS = TICKET_STATES.filter((state) => state !== 'resolved' && state !== 'closed');
const iso = (d: Date) => sql`${d.toISOString()}::timestamptz`;
const digits = (phone: string) => [phone, phone.replace(/^\+/u, '')];

export const whatsAppFollowUpsOn = (db: Tx) => globalFlagSetting(db, 'whatsapp.follow_ups');

export async function followUpSettings(db: Tx): Promise<{ delayMin: number; monthMax: number }> {
  return {
    delayMin: await globalIntSetting(db, 'whatsapp.follow_up_delay_min'),
    monthMax: await globalIntSetting(db, 'whatsapp.free_form_month_max'),
  };
}

export interface FollowUpThread {
  threadId: string;
  phone: string;
  cycleAt: Date;
}

/**
 * Threads that have been quiet long enough, are still inside the window, and whose slot of this moment is not taken. One read
 * by `whatsapp_ai_threads_inbound_idx`; a number with a message still waiting for its answer is left out.
 */
export async function followUpCandidates(
  db: Tx,
  input: { now: Date; delayMin: number; secondAfterMs: number; limit: number },
): Promise<FollowUpThread[]> {
  const { now } = input;
  const rows = rowsOf<{ id: string; phone: string; at: Date | string }>(
    await db.execute(sql`
      select t.id, t.phone, t.last_inbound_at as at from whatsapp_ai_threads t
      where t.last_inbound_at >= ${iso(new Date(now.getTime() - WA_FOLLOW_UP_LAST_MS))}
        and t.last_inbound_at <= ${iso(new Date(now.getTime() - input.delayMin * 60_000))}
        and not exists (select 1 from wa_follow_ups f where f.thread_id = t.id and f.cycle_at = t.last_inbound_at
          and f.number = case when t.last_inbound_at <= ${iso(new Date(now.getTime() - input.secondAfterMs))} then 2 else 1 end)
        and not exists (select 1 from whatsapp_ai_replies r where r.thread_id = t.id and r.status in ('pending','working','sending'))
      order by t.last_inbound_at limit ${input.limit}`),
  );
  return rows.map((r) => ({ threadId: r.id, phone: r.phone, cycleAt: new Date(r.at) }));
}

/** When the first one of this cycle went out, if it did. */
export async function firstFollowUpSentAt(db: Tx, t: FollowUpThread): Promise<Date | null> {
  const [row] = await db
    .select({ sentAt: waFollowUps.sentAt })
    .from(waFollowUps)
    .where(
      and(
        eq(waFollowUps.threadId, t.threadId),
        eq(waFollowUps.cycleAt, t.cycleAt),
        eq(waFollowUps.number, 1),
      ),
    )
    .limit(1);
  return row?.sentAt ?? null;
}

/**
 * Takes the slot. Null = another worker has it, or the person has written since. `limit` = the number already had as many
 * follow-ups as it may (the caller records it as skipped). Under a per-number lock, so two slots are never counted apart.
 */
export async function claimFollowUp(
  db: Tx,
  t: FollowUpThread,
  number: FollowUpNumber,
  now: Date,
): Promise<{ id: string; limit: 'limit_day' | 'limit_week' | null } | null> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`wa-follow-up:${t.phone}`}, 0))`);
    const [thread] = await tx
      .select({ at: whatsappAiThreads.lastInboundAt })
      .from(whatsappAiThreads)
      .where(eq(whatsappAiThreads.id, t.threadId));
    if (thread?.at.getTime() !== t.cycleAt.getTime()) return null;
    const [count] = rowsOf<{ day: number; week: number }>(
      await tx.execute(sql`
        select count(*) filter (where claimed_at > ${iso(new Date(now.getTime() - DAY))})::int as day, count(*)::int as week
        from wa_follow_ups where phone = ${t.phone} and status in ('claimed','sending','sent','failed')
          and claimed_at > ${iso(new Date(now.getTime() - 7 * DAY))}`),
    );
    const [row] = await tx
      .insert(waFollowUps)
      .values({ threadId: t.threadId, phone: t.phone, cycleAt: t.cycleAt, number, claimedAt: now })
      .onConflictDoNothing()
      .returning({ id: waFollowUps.id });
    if (!row) return null;
    const limit =
      (count?.day ?? 0) >= WA_FOLLOW_UPS_PER_DAY
        ? 'limit_day'
        : (count?.week ?? 0) >= WA_FOLLOW_UPS_PER_WEEK
          ? 'limit_week'
          : null;
    return { id: row.id, limit };
  });
}

/** The at-most-once marker, committed BEFORE the Meta call. False = they wrote in the meantime. */
export async function markFollowUpSending(db: Tx, id: string): Promise<boolean> {
  const rows = rowsOf<{ id: string }>(
    await db.execute(sql`
      update wa_follow_ups f set status = 'sending' where f.id = ${id} and f.status = 'claimed'
        and exists (select 1 from whatsapp_ai_threads t where t.id = f.thread_id and t.last_inbound_at = f.cycle_at)
        and not exists (select 1 from whatsapp_ai_replies r where r.thread_id = f.thread_id
          and r.status in ('pending','working','sending'))
      returning f.id`),
  );
  return rows.length > 0;
}

/** Ends a slot and records the one analytics event: codes only. */
export async function finishFollowUp(
  db: Tx,
  input: {
    id: string;
    status: 'sent' | 'skipped' | 'failed';
    reason?: FollowUpReason | null;
    topic?: FollowUpTopic | null;
    body?: string | null;
    providerId?: string | null;
    now: Date;
  },
): Promise<void> {
  await db.transaction(async (tx) => {
    const [row] = await tx
      .update(waFollowUps)
      .set({
        status: input.status,
        reason: input.reason ?? null,
        topic: input.topic ?? null,
        body: input.body?.slice(0, 4096) ?? null,
        providerId: input.providerId ?? null,
        sentAt: input.status === 'sent' ? input.now : null,
      })
      .where(and(eq(waFollowUps.id, input.id), inArray(waFollowUps.status, ['claimed', 'sending'])))
      .returning({ number: waFollowUps.number });
    if (row)
      await recordServerEvent(tx, 'whatsapp_follow_up', {
        props: {
          outcome: input.status,
          number: row.number === 2 ? 2 : 1,
          topic: input.topic ?? null,
          reason: input.reason ?? null,
        },
      });
  });
}

export interface FollowUpFacts {
  /** The conversation of the last 24 hours before their last message, oldest first. */
  turns: { question: string; reply: string | null; outcome: string | null; style: ReplyStyle | null }[];
  human: boolean;
  staffReplied: boolean;
  optedOut: boolean;
  formReminder: boolean;
  /** Free-form sends of ours this month (India time): assistant replies and follow-ups. */
  monthSends: number;
  member: boolean;
  /** Any account of this number that is not deleted, verified or not. */
  userId: string | null;
  staffOrPartner: boolean;
  joinLink: { sent: boolean; opened: boolean };
  shown: { slug: string; at: Date } | null;
  /** An order placed by this number's account since the product was shown. */
  orderedSince: boolean;
  /** What was already sent in this cycle. */
  sentBefore: string[];
}

/** Everything a follow-up is decided from, read fresh when it is about to be sent. */
export async function followUpFacts(db: Tx, t: FollowUpThread, now: Date): Promise<FollowUpFacts> {
  const { threadId, phone, cycleAt } = t;
  const [user] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.phone, phone), isNull(users.deletedAt)))
    .limit(1);
  const userId = user?.id ?? null;

  const turns = await db
    .select({
      question: whatsappAiReplies.question,
      reply: whatsappAiReplies.reply,
      outcome: whatsappAiReplies.outcome,
      style: whatsappAiReplies.style,
    })
    .from(whatsappAiReplies)
    .where(
      and(
        eq(whatsappAiReplies.threadId, threadId),
        gte(whatsappAiReplies.inboundAt, new Date(cycleAt.getTime() - DAY)),
      ),
    )
    .orderBy(desc(whatsappAiReplies.inboundAt))
    .limit(20);

  const [thread] = await db
    .select({ pausedUntil: whatsappAiThreads.pausedUntil })
    .from(whatsappAiThreads)
    .where(eq(whatsappAiThreads.id, threadId));
  const owner = userId
    ? or(eq(supportTickets.userId, userId), eq(supportTickets.guestPhone, phone))
    : eq(supportTickets.guestPhone, phone);
  const [openTicket] = await db
    .select({ id: supportTickets.id })
    .from(supportTickets)
    .where(and(owner, inArray(supportTickets.status, OPEN_TICKETS)))
    .limit(1);
  const [staffMessage] = await db
    .select({ id: ticketMessages.id })
    .from(ticketMessages)
    .innerJoin(supportTickets, eq(supportTickets.id, ticketMessages.ticketId))
    .where(
      and(
        owner,
        eq(ticketMessages.authorRole, 'staff'),
        eq(ticketMessages.internal, false),
        sql`${ticketMessages.createdAt} > ${iso(cycleAt)}`,
      ),
    )
    .limit(1);
  const stance = await numberStance(db, phone);

  const [reminder] = await db
    .select({ id: notificationOutbox.id })
    .from(notificationOutbox)
    .where(
      and(
        eq(notificationOutbox.channel, 'whatsapp'),
        eq(notificationOutbox.templateKey, MECHANIC_FORM_EVENT),
        inArray(notificationOutbox.recipient, digits(phone)),
        or(
          eq(notificationOutbox.status, 'pending'),
          gt(notificationOutbox.sentAt, new Date(now.getTime() - DAY)),
        ),
      ),
    )
    .limit(1);

  const monthStart = iso(freeFormMonthStart(now));
  const [month] = rowsOf<{ n: number }>(
    await db.execute(sql`
      select ((select count(*) from whatsapp_ai_replies where status = 'sent' and inbound_at >= ${monthStart})
        + (select count(*) from wa_follow_ups where status in ('sending','sent') and claimed_at >= ${monthStart}))::int as n`),
  );

  const [member] = userId
    ? await db
        .select({ id: ustaadMembers.userId })
        .from(ustaadMembers)
        .where(eq(ustaadMembers.userId, userId))
        .limit(1)
    : [];
  const [role] = userId
    ? await db
        .select({ key: roles.key })
        .from(userRoles)
        .innerJoin(roles, eq(roles.id, userRoles.roleId))
        .where(and(eq(userRoles.userId, userId), sql`${roles.key} <> 'customer'`))
        .limit(1)
    : [];

  const [link] = rowsOf<{ sent: boolean; opened: boolean }>(
    await db.execute(sql`
      select count(*) filter (where issued_at >= ${iso(new Date(cycleAt.getTime() - DAY))}) > 0 as sent,
        count(first_opened_at) > 0 as opened from wa_link_codes
      where phone = ${phone} and purpose = 'join' and issued_at >= ${iso(new Date(now.getTime() - WA_LINK_CODE_DAYS * DAY))}`),
  );

  const [shown] = await db
    .select({ slug: waShownProducts.productSlug, at: waShownProducts.shownAt })
    .from(waShownProducts)
    .where(
      and(
        eq(waShownProducts.threadId, threadId),
        gte(waShownProducts.shownAt, new Date(cycleAt.getTime() - DAY)),
      ),
    )
    .limit(1);
  const [order] =
    userId && shown
      ? await db
          .select({ id: orderGroups.id })
          .from(orderGroups)
          .where(and(eq(orderGroups.userId, userId), sql`${orderGroups.createdAt} >= ${iso(shown.at)}`))
          .limit(1)
      : [];

  const before = await db
    .select({ body: waFollowUps.body })
    .from(waFollowUps)
    .where(
      and(
        eq(waFollowUps.threadId, threadId),
        eq(waFollowUps.cycleAt, cycleAt),
        eq(waFollowUps.status, 'sent'),
      ),
    )
    .orderBy(waFollowUps.number);

  return {
    turns: turns.reverse().map((r) => ({
      question: r.question ?? '',
      reply: r.reply,
      outcome: r.outcome,
      style: r.style as ReplyStyle | null,
    })),
    human: (thread?.pausedUntil?.getTime() ?? 0) > now.getTime() || openTicket !== undefined,
    staffReplied: staffMessage !== undefined,
    // A registered person's STOP may be kept on the account, a number's on its own entry: either one is enough.
    optedOut:
      stance.off ||
      stance.marketingOffAt !== null ||
      (userId !== null && !(await whatsAppUpdatesOn(db, userId))),
    formReminder: reminder !== undefined,
    monthSends: month?.n ?? 0,
    member: member !== undefined,
    userId,
    staffOrPartner: role !== undefined,
    joinLink: { sent: link?.sent === true, opened: link?.opened === true },
    shown: shown ?? null,
    orderedSince: order !== undefined,
    sentBefore: before.flatMap((r) => (r.body === null ? [] : [r.body])),
  };
}

/** The follow-ups sent to this thread since `since`: the assistant reads them as its own earlier words. */
export async function followUpsSentSince(
  db: Tx,
  threadId: string,
  since: Date,
): Promise<{ body: string; sentAt: Date }[]> {
  const rows = await db
    .select({ body: waFollowUps.body, sentAt: waFollowUps.sentAt })
    .from(waFollowUps)
    .where(
      and(eq(waFollowUps.threadId, threadId), eq(waFollowUps.status, 'sent'), gte(waFollowUps.sentAt, since)),
    )
    .orderBy(waFollowUps.sentAt)
    .limit(4);
  return rows.flatMap((r) => (r.body !== null && r.sentAt ? [{ body: r.body, sentAt: r.sentAt }] : []));
}

export const newWaLinkCode = () => randomBytes(16).toString('base64url');

/** A code for one of our links, valid 7 days. */
export async function createWaLinkCode(
  db: Tx,
  input: { phone: string; purpose: 'join' | 'part'; now: Date; code?: string },
): Promise<string> {
  const code = input.code ?? newWaLinkCode();
  await db.insert(waLinkCodes).values({
    code,
    phone: input.phone,
    purpose: input.purpose,
    issuedAt: input.now,
    expiresAt: new Date(input.now.getTime() + WA_LINK_CODE_DAYS * DAY),
  });
  return code;
}

/** The first open of a link, once. An unknown, used or expired code changes nothing and says nothing. */
export async function recordWaLinkOpen(
  db: Tx,
  input: { code: string; path: string; now: Date },
): Promise<void> {
  if (!WA_LINK_CODE.test(input.code)) return;
  await db
    .update(waLinkCodes)
    .set({ firstOpenedAt: input.now, landingPath: input.path.slice(0, 200) })
    .where(
      and(
        eq(waLinkCodes.code, input.code),
        isNull(waLinkCodes.firstOpenedAt),
        gt(waLinkCodes.expiresAt, input.now),
      ),
    );
}

export async function saveShownProduct(
  db: Tx,
  input: { threadId: string; slug: string; at: Date },
): Promise<void> {
  await db
    .insert(waShownProducts)
    .values({ threadId: input.threadId, productSlug: input.slug, shownAt: input.at })
    .onConflictDoUpdate({
      target: waShownProducts.threadId,
      set: { productSlug: input.slug, shownAt: input.at },
    });
}

/** Follow-up rows are kept this long at least: the weekly limit and the month's count read them. */
const KEPT_MIN_DAYS = 35;

/** Texts go after 2 days; rows after the assistant log's days; link codes 30 days after they ran out. */
export async function purgeWaFollowUps(db: Tx, now: Date): Promise<void> {
  const days = Math.max(KEPT_MIN_DAYS, await globalIntSetting(db, 'assistant.log_retention_days'));
  await db
    .update(waFollowUps)
    .set({ body: null })
    .where(
      and(lt(waFollowUps.claimedAt, new Date(now.getTime() - 2 * DAY)), sql`${waFollowUps.body} is not null`),
    );
  await db.delete(waFollowUps).where(lt(waFollowUps.claimedAt, new Date(now.getTime() - days * DAY)));
  await db.delete(waShownProducts).where(lt(waShownProducts.shownAt, new Date(now.getTime() - 7 * DAY)));
  await db.delete(waLinkCodes).where(lt(waLinkCodes.expiresAt, new Date(now.getTime() - 30 * DAY)));
}
