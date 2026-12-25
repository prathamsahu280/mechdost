import { NOT_ON_WHATSAPP } from '@mechdost/shared/whatsapp-campaign';
import { sql } from 'drizzle-orm';
import type { CampaignCounts } from '@mechdost/shared/admin-campaigns-api';
import type { Tx } from './orders';
import { num, rowsOf } from './sql-rows';

export const NO_COUNTS: CampaignCounts = {
  total: 0,
  pending: 0,
  queued: 0,
  sent: 0,
  delivered: 0,
  read: 0,
  failed: 0,
  notOnWhatsApp: 0,
  optedOut: 0,
  skipped: 0,
};

/**
 * People per campaign. Sent, delivered and read count what happened (by their times), so a STOP written after reading takes nothing away;
 * a message Meta first took and then could not deliver is failed, not sent.
 */
export async function campaignCounts(
  db: Tx,
  campaignIds: readonly string[],
): Promise<Map<string, CampaignCounts>> {
  if (campaignIds.length === 0) return new Map();
  const rows = rowsOf<Record<string, unknown> & { id: string }>(
    await db.execute(sql`
      select campaign_id as id, count(*) as total,
        count(*) filter (where status = 'pending') as pending,
        count(*) filter (where status = 'queued') as queued,
        count(*) filter (where sent_at is not null and failed_at is null) as sent,
        count(*) filter (where delivered_at is not null) as delivered,
        count(*) filter (where read_at is not null) as read,
        count(*) filter (where status = 'failed' and reason is distinct from ${NOT_ON_WHATSAPP}) as failed,
        count(*) filter (where status = 'failed' and reason = ${NOT_ON_WHATSAPP}) as not_on_whatsapp,
        count(*) filter (where status = 'opted_out') as opted_out,
        count(*) filter (where status = 'skipped') as skipped
      from wa_campaign_recipients
      where campaign_id in (${sql.join(
        campaignIds.map((id) => sql`${id}::uuid`),
        sql`, `,
      )})
      group by campaign_id`),
  );
  return new Map(
    rows.map((r) => [
      r.id,
      {
        total: num(r.total),
        pending: num(r.pending),
        queued: num(r.queued),
        sent: num(r.sent),
        delivered: num(r.delivered),
        read: num(r.read),
        failed: num(r.failed),
        notOnWhatsApp: num(r.not_on_whatsapp),
        optedOut: num(r.opted_out),
        skipped: num(r.skipped),
      },
    ]),
  );
}
