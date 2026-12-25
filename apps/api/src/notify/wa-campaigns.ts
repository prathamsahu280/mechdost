import { z } from 'zod';
import {
  onMetaTemplateStatus,
  pauseAllCampaigns,
  recordWebhookEvent,
  stopMarketingFromMeta,
  type CampaignHealth,
  type Tx,
} from '@mechdost/db/repo';
import { campaignAlarm } from '@mechdost/shared/whatsapp-campaign';
import { log } from '../logger';
import { cachedProbe, whatsAppHealth } from '../ops/probes';
import type { WhatsAppConfig } from './whatsapp';

/**
 * WhatsApp campaigns and Meta (spec 10 "Campaigns"): the rating and daily limit of our number, asked before a batch, and what Meta tells
 * the webhook about the account, the number, a template and a person's own switch for offers. Codes only: a number is read, never kept.
 */
type Graph = Pick<WhatsAppConfig, 'phoneNumberId' | 'accessToken' | 'apiVersion'>;

/** At most one look every five minutes; asked only while a campaign sends. */
const HEALTH_TTL_MS = 5 * 60_000;

export function campaignHealth(cfg: Graph, fetchImpl?: typeof fetch): () => Promise<CampaignHealth | null> {
  return cachedProbe<CampaignHealth>(HEALTH_TTL_MS, async () => {
    const { quality, tierLimit } = await whatsAppHealth(cfg, new Date(), fetchImpl);
    return { quality, tierLimit };
  });
}

/** The webhook fields a campaign listens to. They arrive only once they are ticked in the Meta app (runbook whatsapp-campaigns.md). */
const CAMPAIGN_WEBHOOK_FIELDS = [
  'account_update',
  'phone_number_quality_update',
  'message_template_status_update',
  'user_preferences',
] as const;
type CampaignWebhookField = (typeof CAMPAIGN_WEBHOOK_FIELDS)[number];
export const isCampaignField = (field: string): field is CampaignWebhookField =>
  (CAMPAIGN_WEBHOOK_FIELDS as readonly string[]).includes(field);

const Code = z.string().max(80);
const AccountNews = z.object({
  event: Code,
  ban_info: z.object({ waba_ban_state: Code.optional() }).optional(),
  old_limit: Code.optional(),
  current_limit: Code.optional(),
  max_daily_conversations_per_business: Code.optional(),
});
const TemplateNews = z.object({
  event: z.enum(['PAUSED', 'DISABLED']),
  message_template_name: z.string().max(512),
  message_template_language: z.enum(['en', 'hi']),
});
/**
 * The people of one delivery, each read alone (security review 2026-12-25): an entry we cannot read must not cost the others their stop.
 * No limit of our own: Meta puts at most 1,000 in one delivery, and the body limit of the API (1 MB) stands before this.
 */
const Preferences = z.object({ user_preferences: z.array(z.unknown()) });
const Preference = z.object({
  // Left out or empty for somebody whose number is hidden from us.
  wa_id: z
    .string()
    .regex(/^([1-9]\d{7,14})?$/u)
    .nullish(),
  category: Code,
  value: Code,
  // A stop with a date we cannot read is still a stop: it counts from now.
  timestamp: z.coerce.number().int().positive().optional().catch(undefined),
});

/** Everybody who switched our offers off in WhatsApp. One failure does not hold up the rest; it is thrown at the end, so Meta sends them again. */
async function stopFromMeta(db: Tx, value: unknown, now: Date): Promise<void> {
  const list = Preferences.safeParse(value);
  const entries = (list.data?.user_preferences ?? []).map((entry) => Preference.safeParse(entry).data);
  const unread = list.success ? entries.filter((p) => p === undefined).length : 1;
  // A stop may have been among them. The count only: an entry holds a person's number.
  if (unread > 0) log('warn', 'wa_preferences_unread', { count: unread });
  const failures: unknown[] = [];
  for (const p of entries) {
    if (!p?.wa_id || p.category !== 'marketing_messages' || p.value !== 'stop') continue;
    const at = new Date(Math.min((p.timestamp ?? Infinity) * 1000, now.getTime()));
    await stopMarketingFromMeta(db, { phone: `+${p.wa_id}`, at }).catch((e: unknown) => failures.push(e));
  }
  if (failures.length > 0) throw failures[0];
}

/** One news item. A shape we do not know is no error: Meta adds events, and most are none of our business. */
export async function handleMetaNews(
  db: Tx,
  news: { field: CampaignWebhookField; value: unknown; time: number | undefined; now: Date },
): Promise<void> {
  const { field, value, now } = news;
  if (field === 'user_preferences') return stopFromMeta(db, value, now);
  // Meta delivers again what it thinks we missed: once handled, an old item must not undo what a person did since.
  const once = (event: string, act: (tx: Tx) => Promise<unknown>) =>
    db.transaction(async (tx) => {
      const first = await recordWebhookEvent(tx, {
        id: `wa:news:${field}:${event}:${String(news.time ?? now.getTime())}`,
        provider: 'whatsapp',
        type: 'account_news',
        payload: { field, event },
      });
      if (first) await act(tx);
    });
  if (field === 'message_template_status_update') {
    const parsed = TemplateNews.safeParse(value);
    if (!parsed.success) return;
    const { message_template_name: name, message_template_language: language } = parsed.data;
    const event = parsed.data.event === 'PAUSED' ? 'paused' : 'disabled';
    await once(`${name}:${language}:${event}`, (tx) =>
      onMetaTemplateStatus(tx, { name, language, event, now }),
    );
    return;
  }
  const parsed = AccountNews.safeParse(value);
  if (!parsed.success) return;
  const n = parsed.data;
  const alarm = campaignAlarm(field, {
    event: n.event,
    banState: n.ban_info?.waba_ban_state,
    oldLimit: n.old_limit,
    currentLimit: n.max_daily_conversations_per_business ?? n.current_limit,
  });
  if (alarm) await once(alarm.code, (tx) => pauseAllCampaigns(tx, { ...alarm, now }));
}
