import {
  getCompany,
  assistantSpendToday,
  photoSpendToday,
  assistantUserFacts,
  globalFlagSetting,
  globalIntSetting,
  globalPincodesSetting,
  insertQuestions,
  listActiveFaqs,
  type AssistantUserFacts,
  type FaqRow,
  type QuestionRow,
  type Tx,
} from '@mechdost/db/repo';
import { MICRO_PER_PAISE } from '@mechdost/shared/ai-usage';
import { EMAIL_SUPPORT_PHONE } from '@mechdost/shared/email-layout';
import { istDateString } from '@mechdost/shared/time';
import { BufferedWriter } from '../ai-usage/buffered-writer';
import { createAiMeter, type AiMeter } from '../ai-usage/meter';
import { log, safeError } from '../logger';
import { TtlCache } from '../ttl-cache';
import { buildSystemPrompt } from './knowledge';

/**
 * Process-local state of the assistant (founder 2026-12-01: "make sure u don't slow the api down or increase any usage
 * cost"). Nothing here touches the database on the reply path except the cache refreshes: the FAQ list, notes and
 * settings are read at most once a minute (FAQ every 5 minutes or on an admin change), the day's spend once a minute,
 * a person's facts once per 2 minutes. Logs go through buffered writers after the reply.
 */
export interface AssistantSettings {
  dailyCostCapPaise: number;
  dailyMessages: number;
  userDailyMessages: number;
  maxTurns: number;
  /** `whatsapp.ai_sales_mode` (founder 2026-12-14): product suggestions and the sign-up invite on WhatsApp. */
  salesMode: boolean;
  /** `whatsapp.ai_signup_invites_max` (founder 2026-12-15): most sign-up invites in one 24-hour conversation. */
  signupInvitesMax: number;
  /** `delivery.one_day_pincodes`: PIN codes with 1-day delivery; used to answer, never printed. */
  oneDayPincodes: string[];
  /** The company details' support phone (admin-editable), else the built-in number: the way to reach a person. */
  supportPhone: string;
}

export interface FaqSnapshot {
  faqs: FaqRow[];
  system: string;
}

/** Runs at most `limit` model conversations at once per process; beyond that the caller hands off at once. */
export class Semaphore {
  private active = 0;
  constructor(readonly limit: number) {}
  tryAcquire(): (() => void) | null {
    if (this.active >= this.limit) return null;
    this.active++;
    let released = false;
    return () => {
      if (!released) {
        released = true;
        this.active--;
      }
    };
  }
  get inUse(): number {
    return this.active;
  }
}

/**
 * Site-wide spend per IST day without a Redis round trip: the day's total from `ai_usage_events` (refreshed once a
 * minute) plus what this process spent since. Fails closed: with no successful read yet, nothing is spent.
 */
export class SpendGuard {
  private base: number | null = null;
  private local = 0;
  private loadedAt = 0;
  private day = '';
  private loading: Promise<void> | null = null;

  constructor(
    private readonly load: () => Promise<number>,
    private readonly now: () => Date = () => new Date(),
    private readonly refreshMs = 60_000,
  ) {}

  private async refresh(): Promise<void> {
    const today = istDateString(this.now());
    if (this.base !== null && today === this.day && this.now().getTime() - this.loadedAt < this.refreshMs)
      return;
    this.loading ??= this.load()
      .then((v) => {
        this.base = v;
        this.local = 0;
        this.loadedAt = this.now().getTime();
        this.day = today;
      })
      .catch((err: unknown) => {
        log('warn', 'assistant_spend_read_failed', safeError(err));
        if (today !== this.day) this.base = null;
      })
      .finally(() => {
        this.loading = null;
      });
    await this.loading;
  }

  async allows(capMicroPaise: number): Promise<boolean> {
    if (capMicroPaise <= 0) return false;
    await this.refresh();
    return this.base !== null && this.base + this.local < capMicroPaise;
  }

  add(micro: number): void {
    this.local += micro;
  }
}

export interface AssistantRuntime {
  meter: AiMeter;
  questions: BufferedWriter<QuestionRow>;
  spend: SpendGuard;
  /** The WhatsApp photo lookup's own day of spend (`ai_usage_events` feature `assistant_photo`), separate from the text budget. */
  photoSpend: SpendGuard;
  slots: Semaphore;
  faqs(): Promise<FaqSnapshot>;
  invalidateFaqs(): void;
  settings(): Promise<AssistantSettings>;
  userFacts(userId: string): Promise<AssistantUserFacts>;
  flush(): Promise<void>;
}

/** At most this many model conversations at once per API process (a burst of chats cannot starve other routes). */
export const ASSISTANT_CONCURRENCY = 8;

export function createAssistantRuntime(
  db: Tx,
  opts: { meter?: AiMeter; concurrency?: number } = {},
): AssistantRuntime {
  const own = opts.meter ? null : createAiMeter(db);
  const meter: AiMeter = opts.meter ?? own?.meter ?? (() => 0);
  const questions = new BufferedWriter<QuestionRow>('assistant_questions', (rows) =>
    insertQuestions(db, rows),
  );
  const faqCache = new TtlCache<FaqSnapshot>(5 * 60_000, 1);
  const settingsCache = new TtlCache<AssistantSettings>(60_000, 1);
  const facts = new TtlCache<AssistantUserFacts>(2 * 60_000, 5_000);
  return {
    meter,
    questions,
    spend: new SpendGuard(() => assistantSpendToday(db, new Date())),
    photoSpend: new SpendGuard(() => photoSpendToday(db, new Date())),
    slots: new Semaphore(opts.concurrency ?? ASSISTANT_CONCURRENCY),
    faqs: () =>
      faqCache.getOrLoad('all', async () => {
        const rows = await listActiveFaqs(db);
        return {
          faqs: rows.filter((r) => r.kind === 'faq'),
          system: buildSystemPrompt(rows.filter((r) => r.kind === 'note').map((r) => r.answer.en)),
        };
      }),
    invalidateFaqs: () => {
      faqCache.delete('all');
    },
    settings: () =>
      settingsCache.getOrLoad('all', async () => ({
        dailyCostCapPaise: await globalIntSetting(db, 'assistant.daily_cost_cap_paise'),
        dailyMessages: await globalIntSetting(db, 'assistant.daily_messages'),
        userDailyMessages: await globalIntSetting(db, 'assistant.user_daily_messages'),
        maxTurns: await globalIntSetting(db, 'assistant.max_turns'),
        salesMode: await globalFlagSetting(db, 'whatsapp.ai_sales_mode'),
        signupInvitesMax: await globalIntSetting(db, 'whatsapp.ai_signup_invites_max'),
        oneDayPincodes: await globalPincodesSetting(db, 'delivery.one_day_pincodes'),
        supportPhone: supportPhoneOf((await getCompany(db)).details.supportPhone),
      })),
    userFacts: (userId) => facts.getOrLoad(userId, () => assistantUserFacts(db, userId)),
    flush: async () => {
      await Promise.all([questions.flush(), own?.writer.flush()]);
    },
  };
}

/** The admin's support phone when it looks like a number (7 to 15 digits, a leading + and spaces allowed), else the built-in one. */
export function supportPhoneOf(entered: string): string {
  const phone = entered.trim();
  return /^\+?[\d\s-]{7,20}$/u.test(phone) ? phone : EMAIL_SUPPORT_PHONE;
}

export const paiseToMicro = (paise: number) => paise * MICRO_PER_PAISE;
