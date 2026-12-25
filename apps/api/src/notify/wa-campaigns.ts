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
const Preferences = z.object({
  user_preferences: z
    .array(
      z.object({
        // Left out for somebody whose number is hidden from us.
        wa_id: z
          .string()
          .regex(/^[1-9]\d{7,14}$/u)
          .optional(),
        category: Code,
        value: Code,
        timestamp: z.coerce.number().int().positive(),
      }),
    )
    .max(1000),
});

/** One news item. A shape we do not know is no error: Meta adds events, and most are none of our business. */
export async function handleMetaNews(
  db: Tx,
  news: { field: CampaignWebhookField; value: unknown; time: number | undefined; now: Date },
): Promise<void> {
  const { field, value, now } = news;
  if (field === 'user_preferences') {
    const parsed = Preferences.safeParse(value);
    for (const p of parsed.success ? parsed.data.user_preferences : [])
      if (p.wa_id !== undefined && p.category === 'marketing_messages' && p.value === 'stop') {
        const at = new Date(Math.min(p.timestamp * 1000, now.getTime()));
        await stopMarketingFromMeta(db, { phone: `+${p.wa_id}`, at });
      }
    return;
  }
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
