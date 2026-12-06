/**
 * Customer assistant and AI cost (founder 2026-12-01; spec 18; research docs/research/assistant-chatbot.md; migration
 * 0138). `ai_usage_events` is the one append-only log of every model call in the product (no user, no text).
 * `assistant_faqs` are the free answers the admin controls (hard rule 8); `assistant_questions` is the masked,
 * unlinked question log the nightly job learns from (deleted after `assistant.log_retention_days`);
 * `assistant_feedback` holds thumbs up/down; `assistant_faq_suggestions` are what the admin approves or dismisses.
 */
import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  smallint,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { AI_FEATURES } from '@mechdost/shared/ai-usage';
import { ASSISTANT_TOOLS, FAQ_TOPICS, REPLY_STYLES } from '@mechdost/shared/assistant';
import { createdAt, id, ts, updatedAt, version } from './_common';
import { users } from './identity';
import { oneOf } from './ustaad-common';

const big = () => bigint({ mode: 'number' });

/** One row per model call (append-only): feature code, model, token counts, estimated cost. No user, no prompt. */
export const aiUsageEvents = pgTable(
  'ai_usage_events',
  {
    id: id(),
    feature: text().notNull(),
    model: text().notNull(),
    inputTokens: integer().notNull(),
    cacheWriteTokens: integer().notNull(),
    cacheReadTokens: integer().notNull(),
    outputTokens: integer().notNull(),
    /** Estimated from the price table at write time (`@mechdost/shared/ai-usage`), micro-paise. */
    costMicroPaise: big().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index('ai_usage_events_created_idx').on(t.createdAt),
    index('ai_usage_events_feature_created_idx').on(t.feature, t.createdAt),
    check('ai_usage_events_feature_valid', oneOf(t.feature, AI_FEATURES)),
    check(
      'ai_usage_events_counts',
      sql`${t.inputTokens} >= 0 and ${t.cacheWriteTokens} >= 0 and ${t.cacheReadTokens} >= 0 and ${t.outputTokens} >= 0 and ${t.costMicroPaise} >= 0`,
    ),
    check('ai_usage_events_model_len', sql`char_length(${t.model}) between 1 and 80`),
  ],
);

export const FAQ_KINDS = ['faq', 'note'] as const;
export const FAQ_SOURCES = ['seed', 'admin', 'suggestion', 'auto'] as const;

/**
 * Free answers (`kind` faq: phrasings + answer per style + optional site link) and the admin's notes for the model
 * (`kind` note: `answer.en` is appended to the cached context). `key` is stable (seed key or generated); the seed
 * script never overwrites a row whose `adminEdited` is true.
 */
export const assistantFaqs = pgTable(
  'assistant_faqs',
  {
    id: id(),
    key: text().notNull(),
    kind: text().notNull().default('faq'),
    topic: text().notNull(),
    /** `{ en: string[], hi: string[], hinglish: string[] }` */
    phrasings: jsonb().notNull(),
    /** `{ en, hi, hinglish }` */
    answer: jsonb().notNull(),
    /** `{ href, label: { en, hi, hinglish } }` or null */
    link: jsonb(),
    active: boolean().notNull().default(true),
    source: text().notNull(),
    /** Where the seed text came from (file and key), or the suggestion id it was approved from. */
    sourceRef: text(),
    adminEdited: boolean().notNull().default(false),
    version: version(),
    createdBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    updatedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('assistant_faqs_key_uq').on(t.key),
    index('assistant_faqs_active_idx').on(t.kind, t.active),
    index().on(t.createdBy),
    index().on(t.updatedBy),
    check('assistant_faqs_kind_valid', oneOf(t.kind, FAQ_KINDS)),
    check('assistant_faqs_topic_valid', oneOf(t.topic, FAQ_TOPICS)),
    check('assistant_faqs_source_valid', oneOf(t.source, FAQ_SOURCES)),
    check('assistant_faqs_key_shape', sql`${t.key} ~ '^[a-z0-9][a-z0-9-]{1,79}$'`),
  ],
);

export const QUESTION_KINDS = ['faq', 'answer'] as const;

/**
 * Masked, unlinked question log (no user, session, IP or device): one row per answered message. Free FAQ answers
 * store only the FAQ id; model answers store the masked question and answer, the tools used and the cost.
 */
export const assistantQuestions = pgTable(
  'assistant_questions',
  {
    id: id(),
    kind: text().notNull(),
    style: text().notNull(),
    faqId: uuid().references(() => assistantFaqs.id, { onDelete: 'set null' }),
    questionMasked: text().notNull(),
    answerMasked: text(),
    tools: text()
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    /** The live-data guard fired or a live-data tool ran: never learned as a fixed answer. */
    liveData: boolean().notNull(),
    costMicroPaise: big().notNull().default(0),
    model: text(),
    /** Where the question was asked: the website chat or WhatsApp (2026-12-06, migration 0145). */
    channel: text().notNull().default('web'),
    createdAt: createdAt(),
  },
  (t) => [
    check('assistant_questions_channel_valid', sql`${t.channel} in ('web','whatsapp')`),
    index('assistant_questions_created_idx').on(t.createdAt),
    index('assistant_questions_learn_idx').on(t.kind, t.liveData, t.createdAt),
    index().on(t.faqId),
    check('assistant_questions_kind_valid', oneOf(t.kind, QUESTION_KINDS)),
    check('assistant_questions_style_valid', oneOf(t.style, REPLY_STYLES)),
    check(
      'assistant_questions_tools_valid',
      sql`${t.tools} <@ array[${sql.raw(ASSISTANT_TOOLS.map((x) => `'${x}'`).join(','))}]::text[]`,
    ),
    check(
      'assistant_questions_text_len',
      sql`char_length(${t.questionMasked}) <= 600 and (${t.answerMasked} is null or char_length(${t.answerMasked}) <= 2000)`,
    ),
    check('assistant_questions_cost', sql`${t.costMicroPaise} >= 0`),
  ],
);

/** One thumbs up (1) or down (-1) per answered question (append-only; the unique key makes a second vote a no-op). */
export const assistantFeedback = pgTable(
  'assistant_feedback',
  {
    id: id(),
    questionId: uuid()
      .notNull()
      .references(() => assistantQuestions.id, { onDelete: 'cascade' }),
    vote: smallint().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('assistant_feedback_question_uq').on(t.questionId),
    check('assistant_feedback_vote_valid', sql`${t.vote} in (-1, 1)`),
  ],
);

export const SUGGESTION_STATUSES = ['pending', 'approved', 'dismissed', 'auto_published'] as const;
export const SUGGESTION_ANSWER_SOURCES = ['model_common', 'consolidated'] as const;

/** A cluster of similar model-answered questions the nightly job proposes as a free FAQ answer. */
export const assistantFaqSuggestions = pgTable(
  'assistant_faq_suggestions',
  {
    id: id(),
    clusterKey: text().notNull(),
    status: text().notNull().default('pending'),
    canonicalQuestion: text().notNull(),
    /** `{ en: string[], hi: string[], hinglish: string[] }` masked variants seen. */
    variants: jsonb().notNull(),
    /** `{ en, hi, hinglish }` */
    answer: jsonb().notNull(),
    answerSource: text().notNull(),
    occurrences: integer().notNull(),
    avgCostMicroPaise: big().notNull(),
    /** The model's answers in the cluster agreed with each other (auto-publish needs it). */
    consistent: boolean().notNull(),
    downVotes: integer().notNull().default(0),
    faqId: uuid().references(() => assistantFaqs.id, { onDelete: 'set null' }),
    version: version(),
    decidedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    decidedAt: ts(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('assistant_faq_suggestions_pending_uq')
      .on(t.clusterKey)
      .where(sql`${t.status} = 'pending'`),
    index('assistant_faq_suggestions_status_idx').on(t.status, t.createdAt),
    index().on(t.faqId),
    index().on(t.decidedBy),
    check('assistant_faq_suggestions_status_valid', oneOf(t.status, SUGGESTION_STATUSES)),
    check('assistant_faq_suggestions_source_valid', oneOf(t.answerSource, SUGGESTION_ANSWER_SOURCES)),
    check(
      'assistant_faq_suggestions_counts',
      sql`${t.occurrences} >= 1 and ${t.avgCostMicroPaise} >= 0 and ${t.downVotes} >= 0`,
    ),
  ],
);
