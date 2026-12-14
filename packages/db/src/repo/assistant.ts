/**
 * Customer assistant and AI cost (founder 2026-12-01; spec 18; migration 0138). Writes are batched by the API's
 * buffered writer (never on the reply path); the FAQ list is read into an in-process cache, never per message.
 */
import { and, asc, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import {
  AI_FEATURES,
  MICRO_PER_PAISE,
  type AiFeature,
  type AiUsageTotals,
  type AiUsageView,
} from '@mechdost/shared/ai-usage';
import type { AssistantTool, FaqEntryInput, FaqTopic, ReplyStyle } from '@mechdost/shared/assistant';
import { istDateString, istStartOfDay } from '@mechdost/shared/time';
import {
  aiUsageEvents,
  assistantFaqs,
  assistantFaqSuggestions,
  assistantFeedback,
  assistantQuestions,
  auditLog,
} from '../schema';
import type { ActorContext } from './actor';
import { ConflictError, NotFoundError, ValidationError } from './errors';
import type { Tx } from './orders';
import { globalIntSetting } from './settings-admin';
import { num, rowsOf } from './sql-rows';

// ---------------------------------------------------------------------------------------------------------------
// AI usage

export interface AiUsageRow {
  feature: AiFeature;
  model: string;
  inputTokens: number;
  cacheWriteTokens: number;
  cacheReadTokens: number;
  outputTokens: number;
  costMicroPaise: number;
  createdAt?: Date;
}

/** One multi-row insert (the API's buffered writer flushes every few seconds). */
export async function insertAiUsage(db: Tx, rows: readonly AiUsageRow[]): Promise<void> {
  if (rows.length === 0) return;
  await db.insert(aiUsageEvents).values(rows.map((r) => ({ ...r, model: r.model.slice(0, 80) })));
}

/** Assistant spend today (IST), micro-paise: the cost cap's starting point after a restart. */
export async function assistantSpendToday(db: Tx, now: Date): Promise<number> {
  const from = istStartOfDay(istDateString(now));
  const [r] = await db
    .select({ cost: sql<string>`coalesce(sum(${aiUsageEvents.costMicroPaise}), 0)::text` })
    .from(aiUsageEvents)
    .where(
      and(
        inArray(aiUsageEvents.feature, ['assistant', 'assistant_learning']),
        gte(aiUsageEvents.createdAt, from),
      ),
    );
  return num(r?.cost ?? 0);
}

/** The photo lookup's spend today (IST), micro-paise: its own budget, separate from the text assistant's (2026-12-14). */
export async function photoSpendToday(db: Tx, now: Date): Promise<number> {
  const from = istStartOfDay(istDateString(now));
  const [r] = await db
    .select({ cost: sql<string>`coalesce(sum(${aiUsageEvents.costMicroPaise}), 0)::text` })
    .from(aiUsageEvents)
    .where(and(eq(aiUsageEvents.feature, 'assistant_photo'), gte(aiUsageEvents.createdAt, from)));
  return num(r?.cost ?? 0);
}

const DAY_MS = 86_400_000;
const zero = (): AiUsageTotals => ({
  calls: 0,
  inputTokens: 0,
  cacheWriteTokens: 0,
  cacheReadTokens: 0,
  outputTokens: 0,
  costPaise: 0,
});

/** Monday of the IST week holding `day` (YYYY-MM-DD). */
function istMonday(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  const back = (d.getUTCDay() + 6) % 7;
  return new Date(d.getTime() - back * DAY_MS).toISOString().slice(0, 10);
}

/**
 * Admin → AI usage & cost: today, this week (from Monday) and this month, IST, per feature; the last 31 days. One
 * grouped query over the month-or-31-days window (index `ai_usage_events_created_idx`).
 */
export async function aiUsageView(db: Tx, now = new Date()): Promise<AiUsageView> {
  const today = istDateString(now);
  const week = istMonday(today);
  const month = `${today.slice(0, 8)}01`;
  const dailyFrom = new Date(istStartOfDay(today).getTime() - 30 * DAY_MS);
  const monthFrom = istStartOfDay(month);
  const from = dailyFrom < monthFrom ? dailyFrom : monthFrom;
  const rows = rowsOf<{
    day: string;
    feature: AiFeature;
    calls: unknown;
    input: unknown;
    cw: unknown;
    cr: unknown;
    output: unknown;
    cost: unknown;
  }>(
    await db.execute(sql`
      select to_char(${aiUsageEvents.createdAt} at time zone 'Asia/Kolkata', 'YYYY-MM-DD') as day,
        ${aiUsageEvents.feature} as feature, count(*)::int as calls,
        sum(${aiUsageEvents.inputTokens})::bigint as input, sum(${aiUsageEvents.cacheWriteTokens})::bigint as cw,
        sum(${aiUsageEvents.cacheReadTokens})::bigint as cr, sum(${aiUsageEvents.outputTokens})::bigint as output,
        sum(${aiUsageEvents.costMicroPaise})::bigint as cost
      from ${aiUsageEvents}
      where ${aiUsageEvents.createdAt} >= ${from.toISOString()}::timestamptz
      group by 1, 2`),
  );
  const period = (start: string) => {
    const byFeature = new Map<AiFeature, AiUsageTotals & { micro: number }>();
    const total = { ...zero(), micro: 0 };
    for (const r of rows) {
      if (r.day < start) continue;
      const f = byFeature.get(r.feature) ?? { ...zero(), micro: 0 };
      for (const t of [f, total]) {
        t.calls += num(r.calls);
        t.inputTokens += num(r.input);
        t.cacheWriteTokens += num(r.cw);
        t.cacheReadTokens += num(r.cr);
        t.outputTokens += num(r.output);
        t.micro += num(r.cost);
      }
      byFeature.set(r.feature, f);
    }
    const out = ({ micro, ...t }: AiUsageTotals & { micro: number }): AiUsageTotals => ({
      ...t,
      costPaise: Math.round(micro / MICRO_PER_PAISE),
    });
    return {
      from: start,
      total: out(total),
      byFeature: AI_FEATURES.flatMap((feature) => {
        const f = byFeature.get(feature);
        return f ? [{ feature, ...out(f) }] : [];
      }),
    };
  };
  const daily = Array.from({ length: 31 }, (_, i) => {
    const day = istDateString(new Date(now.getTime() - (30 - i) * DAY_MS));
    let micro = 0;
    let calls = 0;
    for (const r of rows)
      if (r.day === day) {
        micro += num(r.cost);
        calls += num(r.calls);
      }
    return { day, costPaise: Math.round(micro / MICRO_PER_PAISE), calls };
  });
  return {
    today: period(today),
    week: period(week),
    month: period(month),
    daily,
    caps: {
      assistantDailyCostCapPaise: await globalIntSetting(db, 'assistant.daily_cost_cap_paise'),
      assistantDailyMessages: await globalIntSetting(db, 'assistant.daily_messages'),
    },
    inrPerUsd: 90,
  };
}

// ---------------------------------------------------------------------------------------------------------------
// FAQ

export interface PerStyle {
  en: string;
  hi: string;
  hinglish: string;
}
export interface FaqRow {
  id: string;
  key: string;
  kind: 'faq' | 'note';
  topic: FaqTopic;
  phrasings: { en: string[]; hi: string[]; hinglish: string[] };
  answer: PerStyle;
  link: { href: string; label: PerStyle } | null;
  active: boolean;
  source: 'seed' | 'admin' | 'suggestion' | 'auto';
  sourceRef: string | null;
  adminEdited: boolean;
  version: number;
  updatedAt: Date;
}

const asStrings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
const asRecord = (v: unknown): Record<string, unknown> =>
  typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {};
const asStyle = (v: unknown): PerStyle => {
  const r = asRecord(v);
  const s = (k: string) => (typeof r[k] === 'string' ? r[k] : '');
  return { en: s('en'), hi: s('hi'), hinglish: s('hinglish') };
};

function toFaq(r: typeof assistantFaqs.$inferSelect): FaqRow {
  const p = asRecord(r.phrasings);
  const link = r.link === null ? null : asRecord(r.link);
  return {
    id: r.id,
    key: r.key,
    kind: r.kind === 'note' ? 'note' : 'faq',
    topic: r.topic as FaqTopic,
    phrasings: { en: asStrings(p.en), hi: asStrings(p.hi), hinglish: asStrings(p.hinglish) },
    answer: asStyle(r.answer),
    link: link && typeof link.href === 'string' ? { href: link.href, label: asStyle(link.label) } : null,
    active: r.active,
    source: r.source as FaqRow['source'],
    sourceRef: r.sourceRef,
    adminEdited: r.adminEdited,
    version: r.version,
    updatedAt: r.updatedAt,
  };
}

/** Active FAQ answers and notes, for the API's in-process cache (refreshed every few minutes and on admin change). */
export async function listActiveFaqs(db: Tx): Promise<FaqRow[]> {
  const rows = await db
    .select()
    .from(assistantFaqs)
    .where(eq(assistantFaqs.active, true))
    .orderBy(asc(assistantFaqs.key))
    .limit(1000);
  return rows.map(toFaq);
}

export async function listFaqsForAdmin(db: Tx): Promise<FaqRow[]> {
  const rows = await db
    .select()
    .from(assistantFaqs)
    .orderBy(asc(assistantFaqs.kind), asc(assistantFaqs.key))
    .limit(1000);
  return rows.map(toFaq);
}

const slug = (text: string) =>
  text
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'faq';

function faqValues(input: FaqEntryInput) {
  return {
    topic: input.topic,
    phrasings: input.phrasings,
    answer: input.answer,
    link: input.link,
    active: input.active,
  };
}

/** A new FAQ answer (or note) by staff. */
export async function createFaq(
  db: Tx,
  input: { entry: FaqEntryInput; kind: 'faq' | 'note'; actor: ActorContext },
): Promise<FaqRow> {
  if (
    input.kind === 'faq' &&
    input.entry.phrasings.en.length +
      input.entry.phrasings.hi.length +
      input.entry.phrasings.hinglish.length ===
      0
  )
    throw new ValidationError('Add at least one way people ask this', 'FAQ_PHRASINGS');
  return db.transaction(async (tx) => {
    const base = slug(input.entry.phrasings.en[0] ?? input.entry.answer.en);
    const key = `${input.kind === 'note' ? 'note' : 'admin'}-${base}-${Date.now().toString(36)}`.slice(0, 80);
    const [row] = await tx
      .insert(assistantFaqs)
      .values({
        key,
        kind: input.kind,
        ...faqValues(input.entry),
        source: 'admin',
        adminEdited: true,
        createdBy: input.actor.userId ?? null,
        updatedBy: input.actor.userId ?? null,
      })
      .returning();
    if (!row) throw new ConflictError('Could not save', 'FAQ_SAVE');
    await tx.insert(auditLog).values({
      actorUserId: input.actor.userId ?? null,
      actorRole: 'staff',
      action: 'assistant.faq_created',
      entity: 'assistant_faq',
      entityId: row.id,
      before: null,
      after: { key, kind: input.kind, topic: input.entry.topic, active: input.entry.active },
    });
    return toFaq(row);
  });
}

/** Edit an FAQ answer (compare-and-set on `version`); marks it admin-edited so the seed never overwrites it. */
export async function updateFaq(
  db: Tx,
  input: { id: string; entry: FaqEntryInput; expectedVersion: number; actor: ActorContext },
): Promise<FaqRow> {
  return db.transaction(async (tx) => {
    const [before] = await tx.select().from(assistantFaqs).where(eq(assistantFaqs.id, input.id));
    if (!before) throw new NotFoundError('FAQ not found');
    const [row] = await tx
      .update(assistantFaqs)
      .set({ ...faqValues(input.entry), adminEdited: true, updatedBy: input.actor.userId ?? null })
      .where(and(eq(assistantFaqs.id, input.id), eq(assistantFaqs.version, input.expectedVersion)))
      .returning();
    if (!row) throw new ConflictError('Someone else changed this answer; reload and try again', 'STALE_FAQ');
    await tx.insert(auditLog).values({
      actorUserId: input.actor.userId ?? null,
      actorRole: 'staff',
      action: 'assistant.faq_saved',
      entity: 'assistant_faq',
      entityId: row.id,
      before: { version: before.version, active: before.active, answer: before.answer },
      after: { version: row.version, active: row.active, answer: row.answer },
    });
    return toFaq(row);
  });
}

export interface FaqSeedEntry {
  key: string;
  topic: FaqTopic;
  phrasings: { en: string[]; hi: string[]; hinglish: string[] };
  answer: PerStyle;
  link: { href: string; label: PerStyle } | null;
  source: string;
}

/**
 * Add-only seed (`pnpm db:seed:assistant-faqs`): inserts missing keys; with `update`, refreshes seed rows no admin
 * edited. Never touches admin-edited rows. Returns the counts.
 */
export async function seedFaqs(
  db: Tx,
  entries: readonly FaqSeedEntry[],
  opts: { update: boolean; dryRun: boolean },
): Promise<{ added: number; updated: number; keptAdminEdits: number; unchanged: number }> {
  const existing = await db
    .select({ key: assistantFaqs.key, adminEdited: assistantFaqs.adminEdited, source: assistantFaqs.source })
    .from(assistantFaqs)
    .where(
      inArray(
        assistantFaqs.key,
        entries.map((e) => e.key),
      ),
    );
  const byKey = new Map(existing.map((r) => [r.key, r]));
  let added = 0;
  let updated = 0;
  let keptAdminEdits = 0;
  let unchanged = 0;
  for (const e of entries) {
    const row = byKey.get(e.key);
    const values = {
      topic: e.topic,
      phrasings: e.phrasings,
      answer: e.answer,
      link: e.link,
      sourceRef: e.source.slice(0, 500),
    };
    if (!row) {
      added++;
      if (!opts.dryRun)
        await db
          .insert(assistantFaqs)
          .values({ key: e.key, kind: 'faq', ...values, source: 'seed', active: true })
          .onConflictDoNothing();
    } else if (row.adminEdited || row.source !== 'seed') keptAdminEdits++;
    else if (opts.update) {
      updated++;
      if (!opts.dryRun)
        await db
          .update(assistantFaqs)
          .set(values)
          .where(and(eq(assistantFaqs.key, e.key), eq(assistantFaqs.adminEdited, false)));
    } else unchanged++;
  }
  return { added, updated, keptAdminEdits, unchanged };
}

// ---------------------------------------------------------------------------------------------------------------
// Question log, feedback

export interface QuestionRow {
  id: string;
  kind: 'faq' | 'answer';
  style: ReplyStyle;
  faqId: string | null;
  questionMasked: string;
  answerMasked: string | null;
  tools: AssistantTool[];
  liveData: boolean;
  costMicroPaise: number;
  model: string | null;
  /** Website chat or WhatsApp (2026-12-06); the website when omitted. */
  channel?: 'web' | 'whatsapp';
  createdAt?: Date;
}

export async function insertQuestions(db: Tx, rows: readonly QuestionRow[]): Promise<void> {
  if (rows.length === 0) return;
  await db.insert(assistantQuestions).values(
    rows.map((r) => ({
      ...r,
      questionMasked: r.questionMasked.slice(0, 600),
      answerMasked: r.answerMasked?.slice(0, 2000) ?? null,
    })),
  );
}

/**
 * One vote per answered question (a second vote is ignored). The question may still sit in the API's write buffer:
 * then nothing is found and the vote is dropped (returns false); the panel only offers the vote after the reply.
 */
export async function recordFeedback(db: Tx, questionId: string, vote: 1 | -1): Promise<boolean> {
  const [q] = await db
    .select({ id: assistantQuestions.id })
    .from(assistantQuestions)
    .where(eq(assistantQuestions.id, questionId));
  if (!q) return false;
  await db.insert(assistantFeedback).values({ questionId, vote }).onConflictDoNothing();
  return true;
}

/** Retention sweep (worker): deletes question rows older than the setting, in bounded batches. */
export async function purgeOldQuestions(db: Tx, now = new Date(), batch = 5000): Promise<number> {
  const days = await globalIntSetting(db, 'assistant.log_retention_days');
  const before = new Date(now.getTime() - days * DAY_MS);
  const res = rowsOf<{ n: unknown }>(
    await db.execute(sql`
      with gone as (
        delete from ${assistantQuestions} where id in (
          select id from ${assistantQuestions} where ${assistantQuestions.createdAt} < ${before.toISOString()}::timestamptz limit ${batch})
        returning 1)
      select count(*)::int as n from gone`),
  );
  return num(res[0]?.n ?? 0);
}

// ---------------------------------------------------------------------------------------------------------------
// Learning

export interface LearnableQuestion {
  id: string;
  style: ReplyStyle;
  questionMasked: string;
  answerMasked: string;
  costMicroPaise: number;
  downVoted: boolean;
}

/**
 * Model answers of the last `days` days that used no live-data tool, newest first, bounded; one read under a 60 s
 * statement timeout (worker job, never the request path).
 */
export async function learnableQuestions(
  db: Tx,
  input: { now?: Date; days?: number; limit?: number },
): Promise<LearnableQuestion[]> {
  const since = new Date((input.now ?? new Date()).getTime() - (input.days ?? 30) * DAY_MS);
  const rows = await db.transaction(async (tx) => {
    await tx.execute(sql`set local statement_timeout = 60000`);
    return readLearnable(tx, since, input.limit ?? 20_000);
  });
  return rows.flatMap((r) =>
    r.answerMasked
      ? [
          {
            id: r.id,
            style: r.style as ReplyStyle,
            questionMasked: r.questionMasked,
            answerMasked: r.answerMasked,
            costMicroPaise: r.costMicroPaise,
            downVoted: r.vote === -1,
          },
        ]
      : [],
  );
}

function readLearnable(db: Tx, since: Date, limit: number) {
  return db
    .select({
      id: assistantQuestions.id,
      style: assistantQuestions.style,
      questionMasked: assistantQuestions.questionMasked,
      answerMasked: assistantQuestions.answerMasked,
      costMicroPaise: assistantQuestions.costMicroPaise,
      vote: assistantFeedback.vote,
    })
    .from(assistantQuestions)
    .leftJoin(assistantFeedback, eq(assistantFeedback.questionId, assistantQuestions.id))
    .where(
      and(
        eq(assistantQuestions.kind, 'answer'),
        eq(assistantQuestions.liveData, false),
        gte(assistantQuestions.createdAt, since),
      ),
    )
    .orderBy(desc(assistantQuestions.createdAt))
    .limit(limit);
}

export interface SuggestionInput {
  clusterKey: string;
  canonicalQuestion: string;
  variants: { en: string[]; hi: string[]; hinglish: string[] };
  answer: PerStyle;
  answerSource: 'model_common' | 'consolidated';
  occurrences: number;
  avgCostMicroPaise: number;
  consistent: boolean;
  downVotes: number;
}

/** Cluster keys already decided or pending (the job never re-suggests a dismissed or approved cluster). */
export async function knownClusterKeys(db: Tx): Promise<Set<string>> {
  const rows = await db
    .select({ k: assistantFaqSuggestions.clusterKey })
    .from(assistantFaqSuggestions)
    .limit(50_000);
  return new Set(rows.map((r) => r.k));
}

export async function insertSuggestion(db: Tx, s: SuggestionInput): Promise<string | null> {
  const [row] = await db
    .insert(assistantFaqSuggestions)
    .values({ ...s, status: 'pending' })
    .onConflictDoNothing()
    .returning({ id: assistantFaqSuggestions.id });
  return row?.id ?? null;
}

export interface SuggestionRow extends SuggestionInput {
  id: string;
  status: 'pending' | 'approved' | 'dismissed' | 'auto_published';
  faqId: string | null;
  version: number;
  createdAt: Date;
}

export async function listSuggestions(
  db: Tx,
  status: SuggestionRow['status'] | 'all',
): Promise<SuggestionRow[]> {
  const rows = await db
    .select()
    .from(assistantFaqSuggestions)
    .where(status === 'all' ? undefined : eq(assistantFaqSuggestions.status, status))
    .orderBy(desc(assistantFaqSuggestions.occurrences), desc(assistantFaqSuggestions.createdAt))
    .limit(200);
  return rows.map((r) => {
    const v = asRecord(r.variants);
    return {
      id: r.id,
      clusterKey: r.clusterKey,
      canonicalQuestion: r.canonicalQuestion,
      variants: { en: asStrings(v.en), hi: asStrings(v.hi), hinglish: asStrings(v.hinglish) },
      answer: asStyle(r.answer),
      answerSource: r.answerSource as SuggestionRow['answerSource'],
      occurrences: r.occurrences,
      avgCostMicroPaise: r.avgCostMicroPaise,
      consistent: r.consistent,
      downVotes: r.downVotes,
      status: r.status as SuggestionRow['status'],
      faqId: r.faqId,
      version: r.version,
      createdAt: r.createdAt,
    };
  });
}

/**
 * Approve (with the admin's edited entry) or dismiss a pending suggestion, compare-and-set. Approving creates an FAQ
 * row (source `suggestion`, or `auto` from the job's auto-publish) in the same transaction.
 */
export async function decideSuggestion(
  db: Tx,
  input:
    | { id: string; decision: 'dismiss'; expectedVersion: number; actor: ActorContext }
    | {
        id: string;
        decision: 'approve' | 'auto';
        entry: FaqEntryInput;
        expectedVersion: number;
        actor: ActorContext;
      },
): Promise<{ faqId: string | null }> {
  return db.transaction(async (tx) => {
    const status =
      input.decision === 'dismiss' ? 'dismissed' : input.decision === 'auto' ? 'auto_published' : 'approved';
    let faqId: string | null = null;
    if (input.decision !== 'dismiss') {
      const [faq] = await tx
        .insert(assistantFaqs)
        .values({
          key: `learned-${input.id.slice(-12)}`,
          kind: 'faq',
          ...faqValues(input.entry),
          source: input.decision === 'auto' ? 'auto' : 'suggestion',
          sourceRef: `suggestion:${input.id}`,
          adminEdited: input.decision === 'approve',
          createdBy: input.actor.userId ?? null,
          updatedBy: input.actor.userId ?? null,
        })
        .returning({ id: assistantFaqs.id });
      faqId = faq?.id ?? null;
    }
    const [row] = await tx
      .update(assistantFaqSuggestions)
      .set({ status, faqId, decidedBy: input.actor.userId ?? null, decidedAt: new Date() })
      .where(
        and(
          eq(assistantFaqSuggestions.id, input.id),
          eq(assistantFaqSuggestions.status, 'pending'),
          eq(assistantFaqSuggestions.version, input.expectedVersion),
        ),
      )
      .returning({ id: assistantFaqSuggestions.id });
    if (!row)
      throw new ConflictError('This suggestion was already decided or changed; reload', 'STALE_SUGGESTION');
    await tx.insert(auditLog).values({
      actorUserId: input.actor.userId ?? null,
      actorRole: input.actor.userId ? 'staff' : 'system',
      action: `assistant.suggestion_${status}`,
      entity: 'assistant_faq_suggestion',
      entityId: input.id,
      before: { status: 'pending', version: input.expectedVersion },
      after: { status, faqId },
    });
    return { faqId };
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Stats (Admin → Chatbot tiles)

export interface ChatbotStats {
  days: number;
  freeAnswers: number;
  aiAnswers: number;
  aiCostPaise: number;
  /** Free answers × the average AI cost per answered message. */
  savedPaise: number;
  pendingSuggestions: number;
  votesUp: number;
  votesDown: number;
  /** FAQ entries with at least 10 votes and 20 % or more thumbs-down. */
  flaggedFaqIds: string[];
}

export async function chatbotStats(db: Tx, now = new Date(), days = 30): Promise<ChatbotStats> {
  const since = new Date(now.getTime() - days * DAY_MS);
  const [c] = rowsOf<{ free: unknown; ai: unknown; cost: unknown; up: unknown; down: unknown }>(
    await db.execute(sql`
      select count(*) filter (where q.kind = 'faq')::int as free,
        count(*) filter (where q.kind = 'answer')::int as ai,
        coalesce(sum(q.cost_micro_paise), 0)::bigint as cost,
        count(f.id) filter (where f.vote = 1)::int as up,
        count(f.id) filter (where f.vote = -1)::int as down
      from ${assistantQuestions} q left join ${assistantFeedback} f on f.question_id = q.id
      where q.created_at >= ${since.toISOString()}::timestamptz`),
  );
  const flagged = rowsOf<{ faq_id: string }>(
    await db.execute(sql`
      select q.faq_id from ${assistantQuestions} q join ${assistantFeedback} f on f.question_id = q.id
      where q.created_at >= ${since.toISOString()}::timestamptz and q.faq_id is not null
      group by q.faq_id
      having count(*) >= 10 and count(*) filter (where f.vote = -1) * 5 >= count(*)`),
  );
  const [p] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(assistantFaqSuggestions)
    .where(eq(assistantFaqSuggestions.status, 'pending'));
  const free = num(c?.free ?? 0);
  const ai = num(c?.ai ?? 0);
  const cost = num(c?.cost ?? 0);
  const avg = ai > 0 ? cost / ai : 0;
  return {
    days,
    freeAnswers: free,
    aiAnswers: ai,
    aiCostPaise: Math.round(cost / MICRO_PER_PAISE),
    savedPaise: Math.round((free * avg) / MICRO_PER_PAISE),
    pendingSuggestions: num(p?.n ?? 0),
    votesUp: num(c?.up ?? 0),
    votesDown: num(c?.down ?? 0),
    flaggedFaqIds: flagged.map((r) => r.faq_id),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// User context (founder 2026-12-01: "the chatbot needs to have proper context of the user too")

export interface AssistantUserFacts {
  firstName: string | null;
  language: string;
  /** Default shipping address's PIN and area (never the street, phone or contact name). */
  pincode: string | null;
  area: string | null;
  city: string | null;
  vehicles: { type: string; make: string; model: string; year: number | null; fuel: string }[];
  openOrders: number;
  openBookings: number;
}

/**
 * The few facts the assistant may know about the caller, read only for the caller's own id (four small indexed
 * queries, run together). No phone, e-mail, street address, registration number or payment detail is selected.
 */
export async function assistantUserFacts(db: Tx, userId: string): Promise<AssistantUserFacts> {
  const [user, addr, cars, counts] = await Promise.all([
    db.execute(sql`select name, language from users where id = ${userId}`),
    db.execute(sql`
      select a.pincode, p.locality, c.name as city
      from addresses a left join pincodes p on p.pincode = a.pincode left join cities c on c.id = a.city_id
      where a.user_id = ${userId} and a.deleted_at is null
      order by a.is_default_shipping desc, a.updated_at desc limit 1`),
    db.execute(sql`
      select type, make, model, year, fuel from vehicles
      where user_id = ${userId} and deleted_at is null
      order by is_primary desc, created_at desc limit 3`),
    db.execute(sql`
      select
        (select count(*) from orders o join order_groups g on g.id = o.group_id
          where g.user_id = ${userId}
            and o.status not in ('delivered','cancelled','rejected','returned'))::int as orders,
        (select count(*) from service_requests r where r.user_id = ${userId}
          and r.status not in ('completed','cancelled','rejected','paid','no_work_approved'))::int as bookings`),
  ]);
  const u = rowsOf<{ name: string | null; language: string }>(user)[0];
  const a = rowsOf<{ pincode: string; locality: string | null; city: string | null }>(addr)[0];
  const n = rowsOf<{ orders: unknown; bookings: unknown }>(counts)[0];
  const first = u?.name?.trim().split(/\s+/u)[0] ?? null;
  return {
    firstName: first ? first.slice(0, 30) : null,
    language: u?.language ?? 'en',
    pincode: a?.pincode ?? null,
    area: a?.locality ?? null,
    city: a?.city ?? null,
    vehicles: rowsOf<{ type: string; make: string; model: string; year: number | null; fuel: string }>(
      cars,
    ).map((v) => ({
      type: v.type,
      make: v.make,
      model: v.model,
      year: v.year,
      fuel: v.fuel,
    })),
    openOrders: num(n?.orders ?? 0),
    openBookings: num(n?.bookings ?? 0),
  };
}
