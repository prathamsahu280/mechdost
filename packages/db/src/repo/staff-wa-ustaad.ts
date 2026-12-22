import { eq, sql } from 'drizzle-orm';
import type { Permission } from '@mechdost/shared/rbac';
import {
  STAFF_WA_HELD_ALERTS_MAX,
  STAFF_WA_HELD_PHOTO_EVENT,
  STAFF_WA_REALERT_MINUTES,
  STAFF_WA_USTAAD_EVENT,
  STAFF_WA_USTAAD_SETTING,
  type StaffWaActionName,
  type StaffWaUstaadKind,
} from '@mechdost/shared/staff-wa';
import {
  cleanParam,
  istWhen,
  ustaadExcerptWord,
  ustaadLevelWord,
  ustaadNameWord,
  ustaadProofsWord,
  ustaadReasonWord,
} from '@mechdost/shared/staff-wa-words';
import type { UstaadReportTarget } from '@mechdost/shared/ustaad/codes';
import type { WhatsAppLocale } from '@mechdost/shared/whatsapp';
import { cities, ustaadMembers, ustaadReports, ustaadVerifications } from '../schema';
import { recordServerEvent } from './events';
import { whatsAppApprovedFor, whatsAppEnabledFor } from './notification-admin';
import type { Tx } from './orders';
import { staffRecipients } from './notices';
import { globalFlagSetting } from './settings-admin';
import { staffWhatsAppRecipients } from './staff-wa-alerts';
import { heldPostFiles, heldPostPhoto } from './staff-wa-photo';
import { issueStaffAction, logStaffWaEvent, senderHashOf, withdrawStaffAction } from './staff-wa-tokens';
import { rowsOf } from './sql-rows';
import { notifyUstaad } from './ustaad/notify';
import { loadUstaadTarget } from './ustaad/targets';
import { activeUstaadScreenLists, heldPostQuote } from './ustaad/word-lists';
import { queueWhatsApp } from './whatsapp-send';

/**
 * Mechanic Network staff alerts on WhatsApp (founder 2026-12-22: "Verification requests, Appeals, Held posts"; reported posts
 * stay bell-only). Called inside the transaction of the change that raised them (a member asked for verification, filed an
 * appeal, or the word filter held a post), so a rolled-back change sends nothing.
 *
 * Recipients: the same rule as the bell (`STAFF_WITH`): active staff holding `ustaad:verify` (verification) or
 * `ustaad:moderate` (appeal, held post) for the member's city (all-city grants and that city's managers), with a verified phone
 * and their own staff alert switch on (`users.staff_wa_alerts`). The member themselves is never told about their own item.
 * Gates, in order: the admin switch for the kind (`notifications.staff_wa_ustaad_*`, default on), the event switch in Admin ->
 * Notifications and Meta's approval per language (`queueWhatsApp`), the person's WhatsApp switch and the number's opt-out.
 * One outbox row per (event, item, version, person); a retry is a no-op and its unused tokens are withdrawn.
 *
 * What it carries: the member's display name, the city, words from fixed lists (level, proof kinds, reason) and a time; a held
 * post also gets at most 60 characters of its text (phone numbers, e-mail addresses, UPI ids and number plates masked, in the
 * name too) and, when it may be shown, its first photo (`staff-wa-photo.ts`); an appeal its report code.
 * Never a phone number, an ID or certificate number, a document, or the appeal note. Verification and appeal alerts open the
 * console (photos and IDs need it); a held post has Publish / Remove buttons (one-time tokens, `staff-wa-actions.ts`).
 */

interface UstaadAlert {
  cityId: string | null;
  /** The member the item is about: never a recipient of its alert. */
  memberUserId: string | null;
  version: number;
  params: (locale: WhatsAppLocale) => Record<string, string>;
  /** Held post only: Publish then Remove. */
  actions: readonly StaffWaActionName[];
  /** Held post only: it has a photo that may be shown, so the photo template goes where Meta approved it. */
  photo?: boolean;
}

const PERMISSION: Record<StaffWaUstaadKind, Permission> = {
  held_post: 'ustaad:moderate',
  verification: 'ustaad:verify',
  appeal: 'ustaad:moderate',
};

/** The outbox key of one person's alert about one version of an item (the tap reads back what that alert said). */
const staffAlertKey = (event: string, a: { entityId: string; version: number; staffId: string }): string =>
  `${event}:${a.entityId}:v${String(a.version)}:${a.staffId}:whatsapp`;

/** The words of the post this person's alert quoted, or null when there is no such alert. */
export async function heldAlertExcerpt(
  tx: Tx,
  a: { reportId: string; version: number; staffId: string },
): Promise<string | null> {
  const key = staffAlertKey(STAFF_WA_USTAAD_EVENT.held_post, { ...a, entityId: a.reportId });
  const [row] = rowsOf<{ excerpt: string | null }>(
    await tx.execute(
      sql`select payload ->> 'excerpt' as excerpt from notification_outbox where dedupe_key = ${key}`,
    ),
  );
  return row?.excerpt ?? null;
}

export async function queueStaffUstaadWhatsApp(
  tx: Tx,
  input: { kind: StaffWaUstaadKind; entityId: string },
): Promise<number> {
  if (!(await globalFlagSetting(tx, STAFF_WA_USTAAD_SETTING[input.kind]))) return 0;
  const event = STAFF_WA_USTAAD_EVENT[input.kind];
  const on: Record<WhatsAppLocale, boolean> = {
    en: await whatsAppEnabledFor(tx, event, 'en'),
    hi: await whatsAppEnabledFor(tx, event, 'hi'),
  };
  // Nothing is read or built while the message cannot go out in either language (before Meta approves it, for one).
  if (!on.en && !on.hi) return 0;
  const alert =
    input.kind === 'held_post'
      ? await heldPostAlert(tx, input.entityId)
      : input.kind === 'verification'
        ? await verificationAlert(tx, input.entityId)
        : await appealAlert(tx, input.entityId);
  if (!alert) return 0;

  const recipients = (await staffWhatsAppRecipients(tx, PERMISSION[input.kind], alert.cityId)).filter(
    (p) => p.id !== alert.memberUserId,
  );
  const built = new Map<WhatsAppLocale, Record<string, string>>();
  // The photo version stays asleep until Meta's approval of its own template is on record (never on "not synced yet").
  const photoOn: Record<WhatsAppLocale, boolean> = {
    en: alert.photo === true && (await whatsAppApprovedFor(tx, STAFF_WA_HELD_PHOTO_EVENT, 'en')),
    hi: alert.photo === true && (await whatsAppApprovedFor(tx, STAFF_WA_HELD_PHOTO_EVENT, 'hi')),
  };
  let queued = 0;
  for (const person of recipients) {
    if (!on[person.locale]) continue;
    const notBefore =
      input.kind === 'held_post'
        ? await heldAlertTime(tx, { reportId: input.entityId, version: alert.version, staffId: person.id })
        : undefined;
    if (notBefore === null) continue;
    let params = built.get(person.locale);
    if (!params) {
      params = alert.params(person.locale);
      built.set(person.locale, params);
    }
    const tokens = [];
    for (const action of alert.actions)
      tokens.push(
        await issueStaffAction(tx, {
          staffId: person.id,
          action,
          entityId: input.entityId,
          entityVersion: alert.version,
          shopId: null,
        }),
      );
    const [first, second] = tokens;
    const ok = await queueWhatsApp(tx, {
      // Same key for both versions, so a person never gets the alert twice.
      event: photoOn[person.locale] ? STAFF_WA_HELD_PHOTO_EVENT : event,
      dedupeKey: staffAlertKey(event, {
        entityId: input.entityId,
        version: alert.version,
        staffId: person.id,
      }),
      to: { userId: person.id, phone: person.phone, locale: person.locale },
      ...(notBefore ? { notBefore } : {}),
      payload: {
        ...params,
        ...(first
          ? {
              actionNonce: first.nonce,
              actionExp: first.expSeconds,
              actionEntity: input.entityId,
              actionVersion: alert.version,
              actionShop: '-',
            }
          : {}),
        ...(second ? { actionNonce2: second.nonce, actionExp2: second.expSeconds } : {}),
      },
    });
    if (!ok) {
      for (const token of tokens) await withdrawStaffAction(tx, token.id);
      continue;
    }
    queued += 1;
    const senderHash = senderHashOf(person.phone.replace(/\D/g, ''));
    for (const token of tokens)
      await logStaffWaEvent(tx, {
        senderHash,
        kind: 'issued',
        actionId: token.id,
        staffId: person.id,
        props: { event },
      });
    await recordServerEvent(tx, 'staff_wa_alert_sent', {
      userId: person.id,
      cityId: alert.cityId,
      props: { event, action: alert.actions[0] ?? 'open_link', hasShop: false },
    });
  }
  return queued;
}

/**
 * When this person may get the alert of this version of a held post (undefined = now), or null for never again: at most
 * `STAFF_WA_HELD_ALERTS_MAX` alerts per post and person, never two within `STAFF_WA_REALERT_MINUTES`. A waiting alert of an
 * older version is dropped first, so an author who keeps editing leaves one waiting alert, with the last words, at the time the
 * first of them was due (a later edit never pushes it back). The waiting alert of this same version is left alone (a retry).
 *
 * An older row a worker holds right now counts for the spacing but not for the maximum: the worker re-reads the version just
 * before it sends and drops it, and then the last words would never go. If it was already past that check, a person gets one more.
 */
async function heldAlertTime(
  tx: Tx,
  input: { reportId: string; version: number; staffId: string },
): Promise<Date | null | undefined> {
  const event = STAFF_WA_USTAAD_EVENT.held_post;
  const current = staffAlertKey(event, { ...input, entityId: input.reportId });
  const mine = sql`channel = 'whatsapp' and recipient_user_id = ${input.staffId}
    and dedupe_key like ${`${event}:${input.reportId}:v%`}`;
  await tx.execute(sql`update notification_outbox set status = 'failed', last_error = 'alert_out_of_date'
    where id in (select id from notification_outbox
      where ${mine} and dedupe_key <> ${current} and status = 'pending' and claimed_at is null for update skip locked)`);
  const [past] = rowsOf<{ n: number | string; wait: number | string | null }>(
    await tx.execute(sql`select count(*) filter (where status <> 'pending' or dedupe_key = ${current}) as n,
        extract(epoch from max(coalesce(sent_at, claimed_at, created_at))
          + make_interval(mins => ${STAFF_WA_REALERT_MINUTES}) - now()) as wait
      from notification_outbox
      where ${mine} and not (status = 'failed' and coalesce(last_error, '') = 'alert_out_of_date')`),
  );
  if (Number(past?.n ?? 0) >= STAFF_WA_HELD_ALERTS_MAX) return null;
  const wait = Number(past?.wait ?? 0);
  return wait > 0 ? new Date(Date.now() + wait * 1000) : undefined;
}

/**
 * The bell for the staff who decide a verification request or an appeal (one row each, deduped by version), then the WhatsApp
 * alert for the same people. Held posts already ring the bell through the report queue (`notifyUstaadModerators`).
 */
export async function alertUstaadStaffQueue(
  tx: Tx,
  input: {
    kind: 'verification' | 'appeal';
    entityId: string;
    cityId: string | null;
    version: number;
    /** The member it is about: when they are staff themselves they get no bell for their own item. */
    memberUserId: string;
    /** The appeal's report code (the bell text names it). */
    reportCode?: string;
  },
): Promise<void> {
  for (const userId of await staffRecipients(tx, PERMISSION[input.kind], input.cityId)) {
    if (userId === input.memberUserId) continue;
    await notifyUstaad(
      tx,
      input.kind === 'verification' ? 'staff.ustaad_verification' : 'staff.ustaad_appeal',
      {
        userId,
        entityId: input.entityId,
        version: input.version,
        params: input.reportCode ? { reportCode: input.reportCode } : {},
      },
    );
  }
  await queueStaffUstaadWhatsApp(tx, { kind: input.kind, entityId: input.entityId });
}

// ── Facts per kind ─────────────────────────────────────────────────────────────────────────────────────────────

async function cityWords(tx: Tx, cityId: string | null) {
  if (!cityId) return { en: '-', hi: '-' };
  const [c] = await tx
    .select({ name: cities.name, nameHi: cities.nameHi })
    .from(cities)
    .where(eq(cities.id, cityId))
    .limit(1);
  return { en: c?.name ?? '-', hi: c?.nameHi ?? c?.name ?? '-' };
}

async function memberOf(tx: Tx, memberId: string) {
  const [m] = await tx
    .select({ userId: ustaadMembers.userId, displayName: ustaadMembers.displayName })
    .from(ustaadMembers)
    .where(eq(ustaadMembers.id, memberId))
    .limit(1);
  return m ?? null;
}

/** A post the word filter held (`auto_word` / `auto_scam`), still held and still waiting in the queue. Entity = its report. */
async function heldPostAlert(tx: Tx, reportId: string): Promise<UstaadAlert | null> {
  const [r] = await tx.select().from(ustaadReports).where(eq(ustaadReports.id, reportId)).limit(1);
  if (
    r?.targetType !== 'post' ||
    r.reporterId !== null ||
    (r.source !== 'auto_word' && r.source !== 'auto_scam') ||
    (r.status !== 'open' && r.status !== 'in_review')
  )
    return null;
  const [p] = rowsOf<{
    author_id: string;
    status: string;
    body: string | null;
    body_original: string | null;
    fix_symptom: string | null;
    created_at: string | Date;
  }>(
    await tx.execute(sql`select p.author_id, p.status, p.body, p.body_original, p.fix_symptom, p.created_at
      from ustaad_posts p where p.id = ${r.targetId}`),
  );
  if (p?.status !== 'held') return null;
  const m = await memberOf(tx, p.author_id);
  const city = await cityWords(tx, r.cityId);
  const files = await heldPostFiles(tx, r.targetId);
  const count = (kind: string) => files.filter((f) => f.kind === kind).length;
  const [photos, videos, audio] = [count('image'), count('video'), count('audio')];
  const media = { photos, videos, audio, other: files.length - photos - videos - audio };
  const photo = await heldPostPhoto(tx, { postId: r.targetId, authorId: p.author_id, files });
  const posted = new Date(p.created_at);
  const lists = await activeUstaadScreenLists(tx);
  const quote = heldPostQuote(lists, p.body ?? p.fix_symptom, p.body_original);
  return {
    cityId: r.cityId,
    memberUserId: m?.userId ?? null,
    version: r.version,
    actions: ['publish_held_post', 'remove_held_post'],
    photo: photo !== null,
    params: (locale) => ({
      name: ustaadNameWord(m?.displayName),
      city: cleanParam(city[locale]),
      why: cleanParam(ustaadReasonWord(locale, r.reasonCode)),
      excerpt: ustaadExcerptWord(locale, quote, media, lists),
      when: cleanParam(istWhen(locale, posted)),
    }),
  };
}

async function verificationAlert(tx: Tx, verificationId: string): Promise<UstaadAlert | null> {
  const [row] = await tx
    .select({ v: ustaadVerifications, cityId: ustaadMembers.cityId })
    .from(ustaadVerifications)
    .innerJoin(ustaadMembers, eq(ustaadMembers.id, ustaadVerifications.memberId))
    .where(eq(ustaadVerifications.id, verificationId))
    .limit(1);
  if (!row || (row.v.status !== 'requested' && row.v.status !== 'in_review')) return null;
  const { v } = row;
  const m = await memberOf(tx, v.memberId);
  const city = await cityWords(tx, row.cityId);
  return {
    cityId: row.cityId,
    memberUserId: m?.userId ?? null,
    version: v.version,
    actions: [],
    params: (locale) => ({
      name: ustaadNameWord(m?.displayName),
      city: cleanParam(city[locale]),
      level: cleanParam(ustaadLevelWord(locale, v.requestedLevel)),
      proofs: cleanParam(ustaadProofsWord(locale, v.proofKinds)),
      when: cleanParam(istWhen(locale, v.createdAt)),
    }),
  };
}

/** A member appealed a decision (report `appealed`). The name is the appellant's; the note is never read here. */
async function appealAlert(tx: Tx, reportId: string): Promise<UstaadAlert | null> {
  const [r] = await tx.select().from(ustaadReports).where(eq(ustaadReports.id, reportId)).limit(1);
  if (r?.status !== 'appealed') return null;
  const target = await loadUstaadTarget(tx, r.targetType as UstaadReportTarget, r.targetId);
  const m = target ? await memberOf(tx, target.authorMemberId) : null;
  const city = await cityWords(tx, r.cityId);
  const filed = new Date();
  return {
    cityId: r.cityId,
    memberUserId: m?.userId ?? null,
    version: r.version,
    actions: [],
    params: (locale) => ({
      name: ustaadNameWord(m?.displayName),
      city: cleanParam(city[locale]),
      reportCode: r.code,
      why: cleanParam(ustaadReasonWord(locale, r.reasonCode)),
      when: cleanParam(istWhen(locale, filed)),
    }),
  };
}
