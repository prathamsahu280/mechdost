/**
 * Who is "an invited mechanic whose form is still to fill" (founder 2026-12-26; spec 23 § 4a-sexies). ONE rule, used by
 * the website pop-up and by the WhatsApp reminder job: an active account with a verified phone that is on a mechanic
 * invite list, with no mechanic application of any status (by account or by number), not in the network, not staff.
 */
import { and, eq, isNull, sql } from 'drizzle-orm';
import { STAFF_ROLE_KEYS } from '@mechdost/shared/staff-account';
import { whatsAppTemplateLanguageFor } from '@mechdost/shared/whatsapp';
import {
  campaignWindowOpen,
  isUnknownOutcome,
  metaActionFor,
  roomUnderLimit,
} from '@mechdost/shared/whatsapp-campaign';
import { notificationOutbox, settings } from '../schema';
import { numberStances } from './marketing-optout';
import { opsWhatsAppRecipients24h } from './ops-alerts';
import type { Tx } from './orders';
import { globalIntSetting } from './settings-admin';
import { rowsOf } from './sql-rows';
import { claimNumber } from './wa-campaign-reached';
import { stopMarketingAfterErrors } from './wa-campaign-stop';
import { queueWhatsApp } from './whatsapp-send';

/** `CampaignTemplate.once` of every mechanic invite. */
export const MECHANIC_INVITE_GROUP = 'mechanic_invite';

export interface MechanicFormPerson {
  userId: string;
  phone: string;
  language: 'en' | 'hi';
}

/** The SQL of the rule, over `users u`. */
export const mechanicFormRule = sql`
  u.status = 'active' and u.phone is not null and u.phone_verified_at is not null
  and exists (select 1 from wa_campaign_recipients r join wa_campaigns c on c.id = r.campaign_id
              where r.phone = u.phone and c.once_group = ${MECHANIC_INVITE_GROUP})
  and not exists (select 1 from partner_applications a
                  where a.kind = 'mechanic' and (a.applicant_user_id = u.id or a.phone = u.phone))
  and not exists (select 1 from ustaad_members m where m.user_id = u.id)
  and not exists (select 1 from user_roles ur join roles ro on ro.id = ur.role_id
                  where ur.user_id = u.id and ro.key in (${sql.join(
                    STAFF_ROLE_KEYS.map((k) => sql`${k}`),
                    sql`, `,
                  )}))`;

export async function mechanicFormPerson(tx: Tx, userId: string): Promise<MechanicFormPerson | null> {
  const [row] = rowsOf<{ phone: string; language: string }>(
    await tx.execute(
      sql`select u.phone, u.language from users u where u.id = ${userId} and ${mechanicFormRule}`,
    ),
  );
  return row ? { userId, phone: row.phone, language: row.language === 'en' ? 'en' : 'hi' } : null;
}

// ── The one WhatsApp reminder (spec 10 "Form reminder") ──────────────────────────────────────────────────────────────

export const MECHANIC_FORM_EVENT = 'outreach.mechanic_form_left';
const ONCE_GROUP = 'mechanic_form';
const SWITCH = 'notifications.mechanic_form_reminder';
/** The founder's hours: 09:00 to 21:00 IST. */
const HOURS = { fromHour: 9, toHour: 21, skipDates: [] as string[] };
const MIN_AGE_MS = 3 * 3_600_000;
const MAX_AGE_MS = 7 * 86_400_000;
/** At most this many in one run of the sweep (a minute), so a large list never leaves in one burst. */
const PER_RUN = 20;

/** A number that got a follow-up of the assistant in the last 24 hours waits (spec 18 "Follow-ups"). */
const followedUpSince = (now: Date) => sql`exists (select 1 from wa_follow_ups f where f.phone = u.phone
  and f.status in ('sending','sent') and f.claimed_at > ${new Date(now.getTime() - 86_400_000).toISOString()}::timestamptz)`;

const dedupeKeyOf = (userId: string) => `mechanic_form_left:${userId}`;

export type MechanicFormHold =
  'off' | 'outside_hours' | 'meta_silent' | 'quality_drop' | 'meta_refused' | 'daily_limit';

export interface MechanicFormSweep {
  queued: number;
  held: MechanicFormHold | null;
}

async function switchedOn(tx: Tx): Promise<boolean> {
  const [row] = await tx
    .select({ value: settings.value })
    .from(settings)
    .where(and(eq(settings.key, SWITCH), isNull(settings.cityId)))
    .limit(1);
  return row?.value === true;
}

/**
 * The receipts of the last week's reminders: a number that blocked us or stopped our marketing is written down as it is
 * for a campaign. True = in the last day Meta refused one for a reason that is about us, so nothing more goes out.
 */
async function readReceipts(tx: Tx, now: Date): Promise<boolean> {
  const rows = rowsOf<{ phone: string; error: string; recent: boolean }>(
    await tx.execute(sql`
      select recipient as phone, last_error as error,
        (created_at > ${new Date(now.getTime() - 86_400_000).toISOString()}::timestamptz
          or (status = 'pending' and next_attempt_at > ${now.toISOString()}::timestamptz)) as recent
      from notification_outbox
      where template_key = ${MECHANIC_FORM_EVENT} and channel = 'whatsapp' and last_error is not null
        and created_at > ${new Date(now.getTime() - MAX_AGE_MS).toISOString()}::timestamptz`),
  );
  const optedOut: string[] = [];
  let refusedUs = false;
  for (const r of rows) {
    const action = metaActionFor(r.error);
    if (action?.kind === 'opted_out') optedOut.push(r.phone);
    else if (action && r.recent) refusedUs = true;
  }
  if (optedOut.length > 0) {
    const stances = await numberStances(tx, optedOut);
    await stopMarketingAfterErrors(
      tx,
      optedOut.filter((p) => !stances.get(p)?.marketingOffAt && !stances.get(p)?.off),
      now,
    );
  }
  return refusedUs;
}

/**
 * Sends the reminder to the invited mechanics whose account is 3 hours to 7 days old and who still have not applied:
 * once ever per number (`wa_campaign_reached`), inside the hours, within the same 24 hour allowance as the campaigns,
 * through the one WhatsApp gate (STOP, marketing off, template approval). Off unless an admin switched it on.
 */
export async function runMechanicFormReminder(
  db: Tx,
  opts: { now: Date; health: () => Promise<{ quality: number | null; tierLimit: number } | null> },
): Promise<MechanicFormSweep> {
  const { now } = opts;
  if (!(await switchedOn(db))) return { queued: 0, held: 'off' };
  const refusedUs = await db.transaction((tx) => readReceipts(tx, now));
  if (!campaignWindowOpen(now, HOURS)) return { queued: 0, held: 'outside_hours' };
  const due = rowsOf<{ id: string }>(
    await db.execute(sql`
      select u.id from users u
      where u.created_at <= ${new Date(now.getTime() - MIN_AGE_MS).toISOString()}::timestamptz
        and u.created_at >= ${new Date(now.getTime() - MAX_AGE_MS).toISOString()}::timestamptz
        and ${mechanicFormRule}
        and not ${followedUpSince(now)}
        and not exists (select 1 from notification_outbox o where o.dedupe_key = 'mechanic_form_left:' || u.id)
      order by u.created_at limit 500`),
  );
  if (due.length === 0) return { queued: 0, held: null };
  const health = await opts.health();
  if (!health) return { queued: 0, held: 'meta_silent' };
  if (health.quality !== null && health.quality > 0) return { queued: 0, held: 'quality_drop' };
  if (refusedUs) return { queued: 0, held: 'meta_refused' };
  return db.transaction(async (tx): Promise<MechanicFormSweep> => {
    // The campaigns' own lock: the two never count the same room twice.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended('wa-campaign-batch', 0))`);
    const room = roomUnderLimit({
      tierLimit: health.tierLimit,
      percent: await globalIntSetting(tx, 'notifications.campaign_limit_percent'),
      recipients24h: await opsWhatsAppRecipients24h(tx, now),
    });
    const size = Math.min(PER_RUN, room);
    if (size <= 0) return { queued: 0, held: 'daily_limit' };
    let queued = 0;
    for (const { id } of due) {
      if (queued >= size) break;
      // Right before queueing, again: they may have applied since the list was read.
      const person = await mechanicFormPerson(tx, id);
      if (!person) continue;
      const [recent] = rowsOf(
        await tx.execute(sql`select 1 as x from users u where u.id = ${id} and ${followedUpSince(now)}`),
      );
      if (recent) continue;
      const sent = await oneReminder(tx, person, now);
      if (sent) queued += 1;
    }
    return { queued, held: null };
  });
}

const NOT_QUEUED = new Error('not queued');

/** The number's one entry and the message, together or neither (a savepoint): a refusal at the gate uses nothing up. */
async function oneReminder(tx: Tx, p: MechanicFormPerson, now: Date): Promise<boolean> {
  try {
    await tx.transaction(async (sp) => {
      if (!(await claimNumber(sp, ONCE_GROUP, p.phone, null))) throw NOT_QUEUED;
      const ok = await queueWhatsApp(sp, {
        event: MECHANIC_FORM_EVENT,
        dedupeKey: dedupeKeyOf(p.userId),
        to: {
          userId: p.userId,
          phone: p.phone,
          locale: whatsAppTemplateLanguageFor(MECHANIC_FORM_EVENT, p.language),
        },
        payload: {},
        notBefore: now,
      });
      if (!ok) throw NOT_QUEUED;
    });
    return true;
  } catch (err) {
    if (err === NOT_QUEUED) return false;
    throw err;
  }
}

export type MechanicFormVerdict = { kind: 'send' } | { kind: 'later' } | { kind: 'skip'; code: string };

/** Asked by the sender right before Meta is called: hours, switch, an earlier try nobody knows about, and the rule again. */
export async function mechanicFormVerdict(
  tx: Tx,
  row: { id: string },
  now: Date,
): Promise<MechanicFormVerdict> {
  const [found] = await tx
    .select({ userId: notificationOutbox.recipientUserId, lastError: notificationOutbox.lastError })
    .from(notificationOutbox)
    .where(eq(notificationOutbox.id, row.id))
    .limit(1);
  if (found?.lastError && isUnknownOutcome(found.lastError)) return { kind: 'skip', code: 'send_unknown' };
  if (!(await switchedOn(tx))) return { kind: 'skip', code: 'reminder_off' };
  if (!campaignWindowOpen(now, HOURS)) return { kind: 'later' };
  if (!found?.userId || !(await mechanicFormPerson(tx, found.userId)))
    return { kind: 'skip', code: 'reminder_not_needed' };
  const [followedUp] = rowsOf(
    await tx.execute(
      sql`select 1 as x from users u where u.id = ${found.userId} and ${followedUpSince(now)}`,
    ),
  );
  if (followedUp) return { kind: 'later' };
  return { kind: 'send' };
}
