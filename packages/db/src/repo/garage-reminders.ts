import { and, eq, gte, sql } from 'drizzle-orm';
import {
  KM_UPDATE_DAYS,
  REMINDER_DEFAULT_CHANNELS,
  REMINDER_WEEKLY_CAP,
  type ReminderChannel,
  type ReminderDto,
} from '@mechdost/shared/garage';
import { emailDate } from '@mechdost/shared/email-phrases';
import { paperWhen, paperWord } from '@mechdost/shared/garage/notice-words';
import { istDateString } from '@mechdost/shared/time';
import { queueEmail } from './email-notifications';
import { garageReminderPrefs, garageReminderSends, settings, users } from '../schema';
import { recordServerEvent } from './events';
import { getGarage } from './garage-read';
import { notificationChannelEnabled, whatsAppEnabledFor } from './notification-admin';
import { queueNotice, type NoticeParams } from './notices';
import type { Tx } from './orders';
import { queueWhatsApp } from './whatsapp-send';
import { rowsOf } from './sql-rows';

/**
 * The daily garage reminder sweep (design 2026-11-29, spec 01 "My Garage"): rules only, no model. For each vehicle that
 * has garage data, the reminders its owner has not ticked off or snoozed are sent through the notice system (the bell
 * and, if the owner has a device and push on, push; plus an email when the owner opted in to email), once per step: the unique `dedupe_key`
 * `garage:<vehicle>:<kind>:<ref>:<lead>` claims a step before anything is sent, so a re-run, a second worker or a
 * retry never sends twice. At most one message per vehicle per week (`REMINDER_WEEKLY_CAP`), except a paper on or
 * after its expiry day. Channels follow the owner's opt-in: the bell and push when `in_app` or `push` is chosen, an email (templates
 * `garage_paper_due|part_due|service_due`, en + hi, through the email outbox) when `email` is chosen, and the email
 * counts inside the same weekly cap because it belongs to the same step. WhatsApp (founder 2026-11-30, Q-GAR-2) when
 * `whatsapp` is chosen, for papers, dated services and the monthly km update: templates `garage_paper_due`,
 * `garage_service_due`, `garage_km_update` (never the vehicle's name; the button opens the vehicle), only while staff
 * switched the event on and Meta approved the owner's language; same step, same cap. SMS stays off. Progress (day and cursor) lives in one `settings` row so a run that is cut short
 * resumes where it stopped, and a finished day is not run twice.
 */
const STATE_KEY = 'garage.reminders_sweep';
/** Reminders go out from this IST hour on (not at night). */
export const GARAGE_REMINDER_FROM_HOUR_IST = 9;
const DEFAULT_BATCH = 100;

interface SweepState {
  day: string;
  cursor: string | null;
  done: boolean;
}

const EMAIL_OF = {
  paper: 'garage_paper_due',
  part: 'garage_part_due',
  service: 'garage_service_due',
  km: 'garage_km_update',
} as const;

/** WhatsApp events per reminder kind (parts have no WhatsApp template). */
const WHATSAPP_OF = {
  paper: 'garage.paper_due',
  service: 'garage.service_due',
  km: 'garage.km_update',
} as const;

const KIND_OF = {
  paper: 'garage.paper_due',
  part: 'garage.part_due',
  service: 'garage.service_due',
  km: 'garage.km_update',
} as const;

async function readState(tx: Tx): Promise<SweepState | null> {
  const [row] = await tx
    .select({ value: settings.value })
    .from(settings)
    .where(sql`${settings.key} = ${STATE_KEY} and ${settings.cityId} is null`)
    .limit(1);
  const v = row?.value as Partial<SweepState> | undefined;
  return v && typeof v.day === 'string'
    ? { day: v.day, cursor: v.cursor ?? null, done: v.done === true }
    : null;
}

async function writeState(tx: Tx, state: SweepState): Promise<void> {
  await tx
    .insert(settings)
    .values({ cityId: null, key: STATE_KEY, value: state })
    .onConflictDoUpdate({ target: [settings.cityId, settings.key], set: { value: state } });
}

export interface GarageSweepResult {
  skipped: 'early' | 'done_today' | null;
  vehicles: number;
  sent: number;
  /** Emails queued (a subset of the steps sent). */
  emails: number;
  /** WhatsApp messages queued (a subset of the steps sent). */
  whatsapps: number;
  duplicates: number;
  capped: number;
  noChannel: number;
  finished: boolean;
}

const EMPTY: GarageSweepResult = {
  skipped: null,
  vehicles: 0,
  sent: 0,
  emails: 0,
  whatsapps: 0,
  duplicates: 0,
  capped: 0,
  noChannel: 0,
  finished: false,
};

/** Vehicles with something to remind about, after `cursor`, in id order. */
async function nextVehicles(
  tx: Tx,
  today: string,
  cursor: string | null,
  batch: number,
): Promise<{ id: string; userId: string; name: string; language: string }[]> {
  const rows = rowsOf<{ id: string; user_id: string; make: string; model: string; language: string }>(
    await tx.execute(sql`
      select v.id, v.user_id, v.make, v.model, u.language
      from vehicles v
      join users u on u.id = v.user_id and u.status = 'active'
      where v.deleted_at is null
        and (${cursor}::uuid is null or v.id > ${cursor}::uuid)
        and (
          exists (select 1 from vehicle_papers p where p.vehicle_id = v.id and p.deleted_at is null
                  and p.valid_until is not null and p.valid_until <= ${today}::date + 120)
          or exists (select 1 from vehicle_part_checks c where c.vehicle_id = v.id)
          or exists (select 1 from vehicle_service_logs l where l.vehicle_id = v.id and l.deleted_at is null)
          or v.last_service_at is not null
          or exists (select 1 from vehicle_odometer_log o where o.vehicle_id = v.id
                     and o.read_on <= ${today}::date - ${KM_UPDATE_DAYS}::int)
          or exists (select 1 from service_requests r where r.vehicle_id = v.id
                     and r.status in ('billed','paid','completed'))
        )
      order by v.id
      limit ${batch}`),
  );
  return rows.map((r) => ({
    id: r.id,
    userId: r.user_id,
    name: `${r.make} ${r.model}`,
    language: r.language,
  }));
}

/** One vehicle: send what is due and not yet sent. Runs in the caller's transaction. */
async function sweepVehicle(
  tx: Tx,
  v: { id: string; userId: string; name: string },
  today: string,
  result: GarageSweepResult,
): Promise<void> {
  const [prefs] = await tx
    .select({ channels: garageReminderPrefs.channels })
    .from(garageReminderPrefs)
    .where(eq(garageReminderPrefs.userId, v.userId))
    .limit(1);
  const channels = (prefs?.channels ?? [...REMINDER_DEFAULT_CHANNELS]) as ReminderChannel[];
  const wantsBell = channels.some((c) => c === 'in_app' || c === 'push');
  const wantsEmail = channels.includes('email');
  const wantsWhatsApp = channels.includes('whatsapp');
  const garage = await getGarage(tx, v.userId, v.id, today);
  const open = garage.reminders.filter((r) => r.doneAt === null && r.snoozedUntil === null);
  if (open.length === 0) return;
  if (!wantsBell && !wantsEmail && !wantsWhatsApp) {
    result.noChannel += open.length;
    return;
  }

  const expiryDay = (r: ReminderDto) => r.kind === 'paper' && Number(r.why.daysLeft) <= 0;
  const weekAgo = new Date(Date.now() - 7 * 86_400_000);
  const [sent] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(garageReminderSends)
    .where(
      and(
        eq(garageReminderSends.vehicleId, v.id),
        eq(garageReminderSends.expiryDay, false),
        gte(garageReminderSends.sentAt, weekAgo),
      ),
    );
  let room = Math.max(0, REMINDER_WEEKLY_CAP - (sent?.n ?? 0));
  // Expiry-day papers first, then overdue before due.
  const order = (r: ReminderDto) => (expiryDay(r) ? 0 : r.status === 'overdue' ? 1 : 2);
  for (const r of [...open].sort((a, b) => order(a) - order(b))) {
    const exempt = expiryDay(r);
    if (!exempt && room === 0) {
      result.capped += 1;
      continue;
    }
    const step = r.lead === null ? r.status : String(r.lead);
    const dedupeKey = `garage:${v.id}:${r.kind}:${r.refCode}:${step}`;
    const claimed = await tx
      .insert(garageReminderSends)
      .values({
        dedupeKey,
        vehicleId: v.id,
        userId: v.userId,
        kind: r.kind,
        refCode: r.refCode,
        lead: r.lead,
        expiryDay: exempt,
      })
      .onConflictDoNothing()
      .returning({ id: garageReminderSends.id });
    if (claimed.length === 0) {
      result.duplicates += 1;
      continue;
    }
    const part = r.kind === 'part' ? garage.parts.find((p) => p.code === r.refCode) : undefined;
    const params = (locale: 'en' | 'hi'): NoticeParams => {
      const base: NoticeParams = { vehicle: v.name, vehicleId: v.id };
      if (
        r.kind === 'paper' &&
        ['insurance_tp', 'insurance_od', 'puc', 'rc', 'road_tax', 'licence', 'fitness', 'permit'].includes(
          r.refCode,
        )
      )
        return {
          ...base,
          item: paperWord(locale, r.refCode as Parameters<typeof paperWord>[1]),
          when: paperWhen(locale, Number(r.why.daysLeft)),
        };
      if (r.kind === 'part')
        return { ...base, item: locale === 'hi' ? (part?.nameHi ?? r.refCode) : (part?.nameEn ?? r.refCode) };
      return base;
    };
    const version = `${r.refCode}:${step}`;
    const wrote = wantsBell
      ? await queueNotice(tx, {
          kind: KIND_OF[r.kind],
          userId: v.userId,
          entityId: v.id,
          version,
          params,
        })
      : false;
    // The email carries the same words as the bell, in the owner's language; its own dedupe key is per step.
    const mailed = wantsEmail
      ? await queueEmail(tx, {
          template: EMAIL_OF[r.kind],
          entityId: v.id,
          version,
          userId: v.userId,
          payload: (locale) => params(locale),
        })
      : false;
    const whatsapped = wantsWhatsApp
      ? await queueGarageWhatsApp(tx, { reminder: r, userId: v.userId, vehicleId: v.id, version, params })
      : false;
    if (!wrote && !mailed && !whatsapped) continue;
    if (!exempt) room -= 1;
    result.sent += 1;
    if (mailed) result.emails += 1;
    if (whatsapped) result.whatsapps += 1;
    await recordServerEvent(tx, 'garage_reminder_sent', {
      userId: v.userId,
      props: {
        vehicleId: v.id,
        kind: r.kind,
        refCode: r.refCode,
        lead: r.lead,
        channels: [
          ...(wrote ? ['in_app'] : []),
          ...(mailed ? ['email'] : []),
          ...(whatsapped ? ['whatsapp'] : []),
        ],
      },
    });
  }
}

/**
 * One reminder step on WhatsApp (Q-GAR-2). Parts and undated services have no template, so they never go here. The
 * text names the paper (from the fixed list, in the owner's language) and a date, never the vehicle (free text); the
 * button opens the vehicle. One message per step (the dedupe key carries the step).
 */
async function queueGarageWhatsApp(
  tx: Tx,
  input: {
    reminder: ReminderDto;
    userId: string;
    vehicleId: string;
    version: string;
    params: (locale: 'en' | 'hi') => NoticeParams;
  },
): Promise<boolean> {
  const r = input.reminder;
  if (r.kind === 'part') return false;
  const event = WHATSAPP_OF[r.kind];
  if (!(await notificationChannelEnabled(tx, event, 'whatsapp'))) return false;
  const [owner] = await tx
    .select({ phone: users.phone, language: users.language })
    .from(users)
    .where(eq(users.id, input.userId))
    .limit(1);
  if (!owner?.phone) return false;
  const locale = owner.language === 'hi' ? 'hi' : 'en';
  if (!(await whatsAppEnabledFor(tx, event, locale))) return false;
  let payload: Record<string, string>;
  if (r.kind === 'paper') {
    const item = input.params(locale).item;
    if (typeof item !== 'string' || r.dueDate === null) return false;
    payload = { paper: item, when: emailDate(r.dueDate, locale), vehicleId: input.vehicleId };
  } else if (r.kind === 'service') {
    if (r.dueDate === null) return false;
    payload = { when: emailDate(r.dueDate, locale), vehicleId: input.vehicleId };
  } else {
    const last = r.why.lastReadOn;
    if (typeof last !== 'string') return false;
    payload = { when: emailDate(last, locale), vehicleId: input.vehicleId };
  }
  // `queueWhatsApp` re-checks the language gate and honours the owner's WhatsApp switch (a saved "off" wins over the
  // reminder's channel choice).
  return queueWhatsApp(tx, {
    event,
    dedupeKey: `${event}:${input.vehicleId}:${input.version}:whatsapp`,
    to: { userId: input.userId, phone: owner.phone, locale },
    payload,
  });
}

/**
 * One bounded pass of the daily sweep (call it hourly from the worker; it does real work once a day, from the
 * morning IST hour on, and resumes after `batch`-sized slices until it has covered every vehicle).
 */
export async function runGarageReminderSweep(
  db: Tx,
  opts: { now?: Date; batch?: number; maxBatches?: number; fromHourIst?: number } = {},
): Promise<GarageSweepResult> {
  const now = opts.now ?? new Date();
  const today = istDateString(now);
  const istHour = new Date(now.getTime() + 330 * 60_000).getUTCHours();
  const result: GarageSweepResult = { ...EMPTY };
  if (istHour < (opts.fromHourIst ?? GARAGE_REMINDER_FROM_HOUR_IST)) return { ...result, skipped: 'early' };
  let state = await readState(db);
  if (state?.day === today && state.done) return { ...result, skipped: 'done_today' };
  if (state?.day !== today) state = { day: today, cursor: null, done: false };

  const batch = opts.batch ?? DEFAULT_BATCH;
  for (let i = 0; i < (opts.maxBatches ?? 20); i += 1) {
    const vehicles = await nextVehicles(db, today, state.cursor, batch);
    for (const v of vehicles) {
      await db.transaction((tx) => sweepVehicle(tx, v, today, result));
      result.vehicles += 1;
      state = { ...state, cursor: v.id };
    }
    if (vehicles.length < batch) {
      state = { ...state, done: true };
      result.finished = true;
      break;
    }
    await writeState(db, state);
  }
  await writeState(db, state);
  return result;
}
