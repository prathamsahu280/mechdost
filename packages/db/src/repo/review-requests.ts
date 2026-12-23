import { and, eq, inArray, sql, type SQL } from 'drizzle-orm';
import {
  askDueAt,
  REVIEW_REQUEST_FAULT_CODES,
  REVIEW_REQUEST_FAULT_KINDS,
  REVIEW_REQUEST_REST_DAYS,
  REVIEW_REQUEST_UNCODED_FAULT_KINDS,
  reviewItemsPhrase,
  reviewRequestDecision,
  reviewRequestMachine,
  type ReviewRequestCloseReason,
  type ReviewRequestFacts,
  type ReviewRequestKind,
  type ReviewRequestRules,
  type ReviewRequestStatus,
} from '@mechdost/shared/review-request';
import { REVIEWABLE_SERVICE_STATES, type ReviewRequestSource } from '@mechdost/shared/reviews';
import type { Actor } from '@mechdost/shared/state';
import { auditLog, orders, reviewRequests } from '../schema';
import { queueEmail } from './email-notifications';
import {
  claimEngagementStep,
  claimOrRollBack,
  hasEngagementBudget,
  inEngagementQuietHours,
  lockPerson,
  reviewRequestsOn,
  setEngagementChannels,
  SWEEP_BUDGET_MS,
} from './engagement';
import { ConflictError } from './errors';
import { recordServerEvent } from './events';
import { localized } from './localized';
import { queueNotice, resolveNotices } from './notices';
import type { Locale } from './notify';
import type { Tx } from './orders';
import type { ReviewPurchase } from './reviews';
import { globalFlagSetting, globalIntSetting } from './settings-admin';
import { rowsOf } from './sql-rows';
import { isTestUserSql } from './test-accounts';

/**
 * The one review request of a delivered order or a paid workshop booking (growth item 10, founder 2026-12-21; spec 10 "Review request"):
 * 1. the bell (and, with a device and push on, a push) the day after;
 * 2. at most ONE email to a verified address about five days after the delivery, only when no review was written and the bell was
 *    ignored (not opened, not removed). Then never again for that order.
 * No backfill: a row exists only for a delivery that happened with this code live (`openReviewRequestFor…`, in the transaction of the
 * delivery or payment). Everything that forbids asking is read again right before each message (`reviewRequestDecision`): a refund, a
 * wrong or damaged item, an open support request, a part that was not delivered, a test account, the person's own switch, everything
 * already reviewed. Never between 21:00 and 09:00 IST; it counts against the shared weekly budget (`engagement.ts`), and a person is
 * asked about one order at a time (`REVIEW_REQUEST_REST_DAYS`), so somebody who buys often keeps room for the alerts they asked for; a
 * request held back too long is closed, not sent late. Once under retries and two workers: the person's row lock, the row's version, the unique
 * step key and the outbox, all in one transaction. Neutral words, no reward.
 */
const HOUR_MS = 3_600_000;
/** The budget is full: look again after this long (still the same day; the request's own end bounds it). */
const BUDGET_RETRY_MS = 6 * HOUR_MS;
/** No channel took the message (the admin switched the bell text off): look again the next day. */
const NO_CHANNEL_RETRY_MS = 24 * HOUR_MS;
const EMAIL_ITEMS_MAX = 8;

async function rulesOf(tx: Tx): Promise<ReviewRequestRules> {
  const [bellOn, emailOn, bellDays, emailDays] = await Promise.all([
    globalFlagSetting(tx, 'notifications.review_request_bell_enabled'),
    globalFlagSetting(tx, 'notifications.review_request_email_enabled'),
    globalIntSetting(tx, 'notifications.review_request_bell_days'),
    globalIntSetting(tx, 'notifications.review_request_email_days'),
  ]);
  return { bellOn, emailOn, bellDays, emailDays };
}

// ── Opening a request (the delivery's or payment's own transaction) ──────────────────────────────────────────────

/**
 * Never lets a problem here undo a delivery, a payment or a review: a savepoint, and one audit row when nothing could be written. Null
 * = it failed.
 */
async function safely<T>(
  tx: Tx,
  about: { entity: 'order_group' | 'order' | 'service_request'; entityId: string; action: string },
  work: (sp: Tx) => Promise<T>,
): Promise<T | null> {
  try {
    return await tx.transaction(work);
  } catch {
    await tx.insert(auditLog).values({ actorUserId: null, actorRole: 'system', ...about });
    return null;
  }
}
const NOT_WRITTEN = 'review_request.not_written';

/**
 * A part of a checkout was delivered: once EVERY part is, one request for the whole checkout. A checkout with a cancelled, rejected or
 * returned part never gets one. Call it after the group row is locked (`settleGroupPayment`), so of two parts delivered at the same
 * moment the second sees the first.
 */
export async function openReviewRequestForOrder(tx: Tx, groupId: string, now = new Date()): Promise<void> {
  await safely(tx, { entity: 'order_group', entityId: groupId, action: NOT_WRITTEN }, async (sp) => {
    const parts = await sp
      .select({ status: orders.status, userId: orders.userId, cityId: orders.cityId })
      .from(orders)
      .where(eq(orders.groupId, groupId));
    const first = parts[0];
    if (!first || parts.some((p) => p.status !== 'delivered')) return;
    await insertRequest(
      sp,
      { kind: 'order', orderGroupId: groupId, userId: first.userId, cityId: first.cityId },
      now,
    );
  });
}

/** A workshop booking was paid (or completed): one request, whichever of the two comes first. */
export async function openReviewRequestForService(
  tx: Tx,
  request: { id: string; userId: string; cityId: string },
  now = new Date(),
): Promise<void> {
  await safely(tx, { entity: 'service_request', entityId: request.id, action: NOT_WRITTEN }, (sp) =>
    insertRequest(
      sp,
      { kind: 'service', serviceRequestId: request.id, userId: request.userId, cityId: request.cityId },
      now,
    ),
  );
}

async function insertRequest(
  tx: Tx,
  row: {
    kind: ReviewRequestKind;
    orderGroupId?: string;
    serviceRequestId?: string;
    userId: string;
    cityId: string;
  },
  now: Date,
): Promise<void> {
  const rules = await rulesOf(tx);
  // Both steps off: nothing is noted, so switching them on later never asks about older orders.
  if (!rules.bellOn && !rules.emailOn) return;
  await tx
    .insert(reviewRequests)
    .values({
      ...row,
      completedAt: now,
      dueAt: askDueAt(now, rules.bellOn ? rules.bellDays : rules.emailDays),
    })
    .onConflictDoNothing();
}

// ── The sweep ────────────────────────────────────────────────────────────────────────────────────────────────────

export interface ReviewRequestSweepResult {
  skipped: 'quiet' | null;
  looked: number;
  bells: number;
  emails: number;
  waiting: number;
  capped: number;
  closed: number;
  failed: number;
  stoppedEarly: boolean;
}

type Row = typeof reviewRequests.$inferSelect;

/** What there is to review and what was reviewed, with the words the messages use. */
interface Subject {
  facts: Omit<ReviewRequestFacts, 'optedOut'>;
  /** The public code of the order or booking. */
  code: string;
  names: (locale: Locale) => string[];
}

const inCodes = (codes: readonly string[]) =>
  sql.join(
    codes.map((c) => sql`${c}`),
    sql`, `,
  );

const OPEN_TICKET = sql`t.status in ('open', 'in_review', 'awaiting_customer')`;
const FAULT_TICKET = sql`(t.issue_code in (${inCodes(REVIEW_REQUEST_FAULT_CODES)}) or t.kind in (${inCodes(REVIEW_REQUEST_FAULT_KINDS)})
  or (t.issue_code is null and t.kind in (${inCodes(REVIEW_REQUEST_UNCODED_FAULT_KINDS)})))`;
/**
 * Any open request of the person that names no order and no booking (alias `u`): WhatsApp requests never do, the forms may not. It
 * could be about this very order, so nothing is asked until it is settled. A guest request belongs to them by its phone number. Only
 * with a message written since the order or booking was made: an old request nobody closed must not silence every later order.
 */
const looseTicket = (madeAt: SQL): SQL => sql`exists (select 1 from support_tickets t
  where t.order_id is null and t.service_request_id is null and ${OPEN_TICKET}
    and (t.user_id = u.id or (t.user_id is null and t.guest_phone = u.phone))
    and exists (select 1 from ticket_messages m where m.ticket_id = t.id and m.created_at >= ${madeAt}))`;

interface FactRow {
  code: string;
  test_account: boolean;
  email_ready: boolean;
  changed: boolean;
  refund: boolean;
  faulty: boolean;
  open_ticket: boolean;
  dismissed: boolean;
}

async function subjectOf(tx: Tx, r: Row): Promise<Subject | null> {
  const person = sql`${isTestUserSql('u')} as test_account,
    (u.email is not null and u.email_verified_at is not null) as email_ready`;
  // The person removed the bell notice: that is an answer.
  const dismissed = (kind: string, entityId: string) => sql`exists (select 1 from notifications n
    where n.user_id = u.id and n.kind = ${kind} and n.entity_id = ${entityId} and n.dismissed_at is not null) as dismissed`;

  let fact: FactRow | undefined;
  let targets: { name: string; name_hi: string | null; reviewed: boolean }[];
  if (r.orderGroupId !== null) {
    const parts = sql`select id from orders where group_id = ${r.orderGroupId}::uuid`;
    [fact] = rowsOf<FactRow>(
      await tx.execute(sql`
        select g.code, ${person},
          exists (select 1 from orders o where o.group_id = g.id and o.status <> 'delivered') as changed,
          exists (select 1 from refunds f where f.group_id = g.id or f.order_id in (${parts})) as refund,
          exists (select 1 from support_tickets t where t.order_id in (${parts}) and ${FAULT_TICKET}) as faulty,
          (exists (select 1 from support_tickets t where t.order_id in (${parts}) and ${OPEN_TICKET}) or ${looseTicket(sql`g.created_at`)}) as open_ticket,
          ${dismissed('review.order', r.orderGroupId)}
        from order_groups g join users u on u.id = g.user_id where g.id = ${r.orderGroupId}::uuid`),
    );
    targets = rowsOf(
      await tx.execute(sql`
        select distinct on (v.product_id) i.title as name, i.title_hi as name_hi,
          exists (select 1 from reviews w where w.user_id = ${r.userId}::uuid and w.target_type = 'product'
                  and w.target_id = v.product_id and w.order_id in (${parts})) as reviewed
        from order_items i join product_variants v on v.id = i.variant_id
        where i.order_id in (${parts}) order by v.product_id, i.id`),
    );
  } else {
    const requestId = r.serviceRequestId ?? '';
    [fact] = rowsOf<FactRow>(
      await tx.execute(sql`
        select s.code, ${person},
          s.status not in (${inCodes(REVIEWABLE_SERVICE_STATES)}) as changed,
          exists (select 1 from refunds f join service_bills b on b.id = f.bill_id where b.request_id = s.id) as refund,
          exists (select 1 from support_tickets t where t.service_request_id = s.id and ${FAULT_TICKET}) as faulty,
          (exists (select 1 from support_tickets t where t.service_request_id = s.id and ${OPEN_TICKET}) or ${looseTicket(sql`s.created_at`)}) as open_ticket,
          ${dismissed('review.service', requestId)}
        from service_requests s join users u on u.id = s.user_id where s.id = ${requestId}::uuid`),
    );
    targets = rowsOf(
      await tx.execute(sql`
        select w.name, w.name_hi, exists (select 1 from reviews v where v.user_id = s.user_id
          and v.target_type = 'workshop' and v.service_request_id = s.id) as reviewed
        from service_requests s join workshops w on w.id = s.workshop_id where s.id = ${requestId}::uuid`),
    );
  }
  if (!fact) return null;
  const left = targets.filter((t) => !t.reviewed);
  return {
    code: fact.code,
    names: (locale) => left.map((t) => localized(t.name, t.name_hi, locale)),
    facts: {
      testAccount: fact.test_account,
      emailReady: fact.email_ready,
      changed: fact.changed,
      refund: fact.refund,
      faultyItem: fact.faulty,
      openTicket: fact.open_ticket,
      dismissed: fact.dismissed,
      opened: r.openedAt !== null,
      unreviewed: left.length,
      anyReview: left.length < targets.length,
    },
  };
}

/** Compare-and-set on the version, checked by the state machine; the row is locked, so a miss is a bug, never a race. */
async function move(
  tx: Tx,
  r: Pick<Row, 'id' | 'status' | 'version'>,
  to: ReviewRequestStatus,
  actor: Actor,
  patch: Partial<Pick<Row, 'dueAt' | 'bellSentAt' | 'emailSentAt' | 'closedAt' | 'closeReason'>>,
): Promise<void> {
  reviewRequestMachine.assert(r.status as ReviewRequestStatus, to, actor);
  const done = await tx
    .update(reviewRequests)
    .set({ status: to, ...patch })
    .where(
      and(
        eq(reviewRequests.id, r.id),
        eq(reviewRequests.status, r.status),
        eq(reviewRequests.version, r.version),
      ),
    )
    .returning({ id: reviewRequests.id });
  if (done.length !== 1) throw new ConflictError('This review request changed meanwhile', 'STALE_REQUEST');
}

/** Closed for one of these, a bell that already went must stop asking too (a refund, a broken part, the person switched it off). */
const TAKES_BELL_BACK: readonly ReviewRequestCloseReason[] = [
  'reviewed',
  'refund',
  'faulty_item',
  'order_changed',
  'opted_out',
];

const clearBell = (tx: Tx, r: Pick<Row, 'id' | 'orderGroupId' | 'serviceRequestId'>) =>
  resolveNotices(tx, {
    kinds: ['review.order', 'review.service'],
    entityIds: [r.orderGroupId ?? r.serviceRequestId ?? r.id],
  });

async function closeRequest(
  tx: Tx,
  r: Row,
  reason: ReviewRequestCloseReason,
  actor: Actor,
  now: Date,
): Promise<void> {
  await move(tx, r, 'closed', actor, { closedAt: now, closeReason: reason });
  if (r.bellSentAt !== null && TAKES_BELL_BACK.includes(reason)) await clearBell(tx, r);
}

/** When the person may next be asked about another order, or null when nothing holds this one. The order's own email never waits for its bell. */
async function restsUntil(tx: Tx, r: Row, now: Date): Promise<Date | null> {
  const rest = REVIEW_REQUEST_REST_DAYS * 24 * HOUR_MS;
  const [row] = rowsOf<{ at: Date | string | null }>(
    await tx.execute(sql`
      select max(sent_at) as at from engagement_sends
      where user_id = ${r.userId}::uuid and kind = 'review_request' and ref_id <> ${r.id}::uuid and cardinality(channels) > 0
        and sent_at > ${new Date(now.getTime() - rest).toISOString()}::timestamptz`),
  );
  return row?.at ? new Date(new Date(row.at).getTime() + rest) : null;
}

const lookAgain = (tx: Tx, id: string, at: Date) =>
  tx.update(reviewRequests).set({ dueAt: at }).where(eq(reviewRequests.id, id));

/** Queues one step and says where it went; false = no channel took it (the caller's savepoint undoes the claim). */
async function send(
  tx: Tx,
  r: Row,
  step: 1 | 2,
  subject: Subject,
  now: Date,
  rules: ReviewRequestRules,
): Promise<boolean> {
  const dedupeKey = `review_request:${r.id}:${String(step)}`;
  if (
    !(await claimEngagementStep(tx, {
      dedupeKey,
      userId: r.userId,
      kind: 'review_request',
      refId: r.id,
      step,
    }))
  )
    return false;
  const entityId = r.orderGroupId ?? r.serviceRequestId ?? r.id;
  const order = r.kind === 'order';
  const code: Record<string, string> = order ? { orderCode: subject.code } : { requestCode: subject.code };
  // What the words name: the items (one line in the bell, a list in the email) or the workshop.
  const about = (l: Locale, list: boolean): Record<string, string> => {
    const names = subject.names(l);
    if (!order) return { workshopName: names[0] ?? '' };
    return list ? { items: itemLines(names, l) } : { names: reviewItemsPhrase(l, names) };
  };
  let channel: 'in_app' | 'email';
  if (step === 1) {
    channel = 'in_app';
    const wrote = await queueNotice(tx, {
      kind: order ? 'review.order' : 'review.service',
      userId: r.userId,
      entityId,
      version: 1,
      params: (l) => about(l, false),
      linkParams: code,
    });
    if (!wrote) return false;
  } else {
    channel = 'email';
    const mailed = await queueEmail(tx, {
      template: order ? 'review_request_order' : 'review_request_service',
      entityId,
      version: 1,
      userId: r.userId,
      payload: (l) => ({ ...code, ...about(l, true) }),
    });
    if (!mailed) return false;
  }
  await setEngagementChannels(tx, dedupeKey, [channel]);
  if (step === 1)
    await move(tx, r, 'asked', 'system', {
      bellSentAt: now,
      dueAt: askDueAt(now, Math.max(1, rules.emailDays - rules.bellDays)),
    });
  else await move(tx, r, 'reminded', 'system', { emailSentAt: now });
  await recordServerEvent(tx, 'review_request_sent', {
    userId: r.userId,
    cityId: r.cityId,
    props: {
      requestId: r.id,
      kind: r.kind as ReviewRequestKind,
      step,
      channels: [channel],
      items: subject.facts.unreviewed,
    },
  });
  return true;
}

function itemLines(names: string[], locale: Locale): string {
  const shown = names.slice(0, EMAIL_ITEMS_MAX).map((n) => `• ${n}`);
  const rest = names.length - shown.length;
  if (rest > 0) shown.push(locale === 'hi' ? `… और ${String(rest)} चीज़ें` : `… and ${String(rest)} more`);
  return shown.join('\n');
}

/** One request, in the caller's transaction: decide on fresh facts, then send, wait or close. */
async function handle(
  tx: Tx,
  id: string,
  userId: string,
  now: Date,
  result: ReviewRequestSweepResult,
): Promise<void> {
  const active = await lockPerson(tx, userId);
  const [r] = await tx
    .select()
    .from(reviewRequests)
    .where(
      and(
        eq(reviewRequests.id, id),
        inArray(reviewRequests.status, ['waiting', 'asked']),
        sql`${reviewRequests.dueAt} <= ${now.toISOString()}::timestamptz`,
      ),
    )
    .for('update');
  // Another worker handled it while this one waited for the person's row.
  if (!r) return;
  result.looked += 1;
  if (!active) {
    await closeRequest(tx, r, 'account_inactive', 'system', now);
    result.closed += 1;
    return;
  }
  const [rules, optedIn, subject] = await Promise.all([
    rulesOf(tx),
    reviewRequestsOn(tx, userId),
    subjectOf(tx, r),
  ]);
  const decision = subject
    ? reviewRequestDecision({
        now,
        status: r.status === 'asked' ? 'asked' : 'waiting',
        completedAt: r.completedAt,
        firstSentAt: r.bellSentAt,
        rules,
        facts: { ...subject.facts, optedOut: !optedIn },
      })
    : ({ do: 'close', reason: 'order_changed' } as const);
  if (decision.do === 'close') {
    await closeRequest(tx, r, decision.reason, 'system', now);
    result.closed += 1;
    return;
  }
  if (decision.do === 'wait') {
    await lookAgain(tx, r.id, decision.until);
    result.waiting += 1;
    return;
  }
  if (!subject) return;
  const rest = await restsUntil(tx, r, now);
  if (rest !== null) {
    await lookAgain(tx, r.id, rest);
    result.capped += 1;
    return;
  }
  if (!(await hasEngagementBudget(tx, userId, now))) {
    await lookAgain(tx, r.id, new Date(now.getTime() + BUDGET_RETRY_MS));
    result.capped += 1;
    return;
  }
  const step = decision.do === 'bell' ? 1 : 2;
  const sent = await claimOrRollBack(tx, (sp) => send(sp, r, step, subject, now, rules));
  if (!sent) {
    await lookAgain(tx, r.id, new Date(now.getTime() + NO_CHANNEL_RETRY_MS));
    result.waiting += 1;
    return;
  }
  if (step === 1) result.bells += 1;
  else result.emails += 1;
}

/**
 * One bounded pass over the requests that are due (the worker calls it every 10 minutes; each request is its own transaction). It does
 * nothing at night. A request that throws is reported and skipped, so it never holds back the ones behind it.
 */
export async function runReviewRequestSweep(
  db: Tx,
  opts: {
    now?: Date;
    batch?: number;
    maxBatches?: number;
    budgetMs?: number;
    clock?: () => number;
    onError?: (requestId: string, err: unknown) => void;
  } = {},
): Promise<ReviewRequestSweepResult> {
  const now = opts.now ?? new Date();
  const clock = opts.clock ?? Date.now;
  const deadline = clock() + (opts.budgetMs ?? SWEEP_BUDGET_MS);
  const result: ReviewRequestSweepResult = {
    skipped: null,
    looked: 0,
    bells: 0,
    emails: 0,
    waiting: 0,
    capped: 0,
    closed: 0,
    failed: 0,
    stoppedEarly: false,
  };
  if (inEngagementQuietHours(now)) return { ...result, skipped: 'quiet' };
  const batch = opts.batch ?? 100;
  let after: { at: string; id: string } | null = null;
  for (let i = 0; i < (opts.maxBatches ?? 10); i += 1) {
    const page: { id: string; user_id: string; at: string }[] = rowsOf(
      await db.execute(sql`
        select id, user_id, due_at::text as at from review_requests
        where status in ('waiting','asked') and due_at <= ${now.toISOString()}::timestamptz
          ${after ? sql`and (due_at, id) > (${after.at}::timestamptz, ${after.id}::uuid)` : sql``}
        order by due_at, id limit ${batch}`),
    );
    for (const row of page) {
      if (clock() >= deadline) return { ...result, stoppedEarly: true };
      try {
        await db.transaction((tx) => handle(tx, row.id, row.user_id, now, result));
      } catch (err) {
        result.failed += 1;
        opts.onError?.(row.id, err);
      }
      after = { at: row.at, id: row.id };
    }
    if (page.length < batch) break;
  }
  return result;
}

// ── What the person did ──────────────────────────────────────────────────────────────────────────────────────────

/**
 * The person opened the form from the bell or the email. Recorded once per request, on the server (not as an analytics event only),
 * because an opened bell means no email. False when there is nothing to record: no request, not theirs, never sent, or already noted
 * (the same answer for all, so it says nothing about other people's orders).
 */
export async function recordReviewRequestOpened(
  db: Tx,
  input: { userId: string; purchase: ReviewPurchase; from: ReviewRequestSource },
): Promise<boolean> {
  const { purchase } = input;
  const mine =
    'orderCode' in purchase
      ? sql`${reviewRequests.orderGroupId} = (select g.id from order_groups g where g.code = ${purchase.orderCode} and g.user_id = ${input.userId}::uuid)`
      : sql`${reviewRequests.serviceRequestId} = (select q.id from service_requests q where q.code = ${purchase.serviceCode} and q.user_id = ${input.userId}::uuid)`;
  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(reviewRequests)
      .set({ openedAt: sql`now()`, openedFrom: input.from })
      .where(
        and(
          eq(reviewRequests.userId, input.userId),
          mine,
          sql`${reviewRequests.openedAt} is null`,
          sql`(${reviewRequests.bellSentAt} is not null or ${reviewRequests.emailSentAt} is not null)`,
        ),
      )
      .returning({ id: reviewRequests.id, kind: reviewRequests.kind, cityId: reviewRequests.cityId });
    if (!row) return false;
    await recordServerEvent(tx, 'review_request_opened', {
      userId: input.userId,
      cityId: row.cityId,
      props: { requestId: row.id, kind: row.kind as ReviewRequestKind, from: input.from },
    });
    return true;
  });
}

/**
 * A review was written (`submitReview`, same transaction). After the bell any review is the answer: the request closes and its bell
 * notice is done. Before the bell it closes only when nothing is left to review. Says whether the form was opened from the request.
 * A problem here never loses the review: it runs in a savepoint and then answers "no".
 */
export async function settleReviewRequest(
  tx: Tx,
  input: { userId: string; orderId: string | null; serviceRequestId: string | null },
): Promise<{ fromRequest: boolean }> {
  const settled = await safely(
    tx,
    {
      entity: input.orderId !== null ? 'order' : 'service_request',
      entityId: input.orderId ?? input.serviceRequestId ?? '',
      action: 'review_request.not_settled',
    },
    (sp) => settle(sp, input),
  );
  return settled ?? { fromRequest: false };
}

async function settle(
  tx: Tx,
  input: { userId: string; orderId: string | null; serviceRequestId: string | null },
): Promise<{ fromRequest: boolean }> {
  const [r] = await tx
    .select()
    .from(reviewRequests)
    .where(
      and(
        eq(reviewRequests.userId, input.userId),
        input.orderId !== null
          ? sql`${reviewRequests.orderGroupId} = (select o.group_id from orders o where o.id = ${input.orderId}::uuid)`
          : eq(reviewRequests.serviceRequestId, input.serviceRequestId ?? ''),
      ),
    )
    .for('update');
  if (!r) return { fromRequest: false };
  if (r.status !== 'closed') {
    const asked = r.status !== 'waiting';
    if (asked || (await subjectOf(tx, r))?.facts.unreviewed === 0)
      await closeRequest(tx, r, 'reviewed', 'customer', new Date());
  } else if (r.bellSentAt !== null) await clearBell(tx, r);
  return { fromRequest: r.openedAt !== null };
}
