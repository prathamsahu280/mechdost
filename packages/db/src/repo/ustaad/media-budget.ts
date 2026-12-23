/**
 * "Media space is filling up" for staff (spec 23 § 10 step 5; setting `ustaad.media.budget_warn_pct`; founder 2026-12-24).
 * At 100 % new videos are refused, so staff hear it before: one notice per calendar month (IST) from the percentage on, while
 * the budget and the percentage stay as they are. Raising the budget (or moving the percentage) is a new situation and may ring
 * once more in the same month. Falling below and crossing again in the same month does not.
 *
 * The month is remembered in `ustaad_events` (append-only), not by the bell row: a removed notice is deleted after a week and
 * would ring again. The worker calls this hourly; two workers are serialised by an advisory lock.
 */
import { sql } from 'drizzle-orm';
import { istDateString } from '@mechdost/shared/time';
import { queueStaffNotice } from '../notices';
import type { Tx } from '../orders';
import { num, rowsOf } from '../sql-rows';
import { recordUstaadEvent } from './events';
import { readUstaadSettingValues } from './settings';

const GB = 1024 ** 3;
/** The network's media as one thing: events and the notice need an id, and no single file is meant. */
const NETWORK_MEDIA = '00000000-0000-0000-0000-000000000000';

/** The percentage staff were told now, or null when there was nothing new to tell. */
export async function warnUstaadMediaBudget(
  db: Tx,
  now = new Date(),
): Promise<{ percent: number; staff: number } | null> {
  const s = await readUstaadSettingValues(db, [
    'ustaad.media.network_budget_gb',
    'ustaad.media.budget_warn_pct',
  ]);
  const budgetGb = Number(s['ustaad.media.network_budget_gb']);
  const warnPct = Number(s['ustaad.media.budget_warn_pct']);
  const [total] = rowsOf<{ bytes: unknown }>(
    await db.execute(sql`select coalesce(sum(bytes), 0) as bytes from ustaad_media_totals`),
  );
  const percent = Math.floor((num(total?.bytes ?? 0) * 100) / (budgetGb * GB));
  if (percent < warnPct) return null;
  const month = istDateString(now).slice(0, 7);
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('ustaad_media_budget'))`);
    const told = rowsOf<{ id: string }>(
      await tx.execute(sql`select id from ustaad_events
        where entity_type = 'media' and entity_id = ${NETWORK_MEDIA}::uuid and kind = 'budget_warned'
          and props ->> 'month' = ${month} and props ->> 'budget_gb' = ${String(budgetGb)}
          and props ->> 'warn_pct' = ${String(warnPct)} limit 1`),
    );
    if (told.length > 0) return null;
    const staff = await queueStaffNotice(tx, {
      kind: 'staff.ustaad_media_budget',
      cityId: null,
      entityId: NETWORK_MEDIA,
      version: `${month}:${String(budgetGb)}gb:${String(warnPct)}`,
      params: { count: percent },
    });
    await recordUstaadEvent(
      tx,
      {
        entityType: 'media',
        entityId: NETWORK_MEDIA,
        kind: 'budget_warned',
        actorId: null,
        actorRole: 'system',
        props: { month, budget_gb: budgetGb, warn_pct: warnPct, percent },
      },
      {
        name: 'ustaad_media_budget_warned',
        memberId: null,
        userId: null,
        props: { percent, budgetGb, warnPct },
      },
    );
    return { percent, staff };
  });
}
