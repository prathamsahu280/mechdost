import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import { inEngagementQuietHours } from '@mechdost/shared/engagement';
import { WHATSAPP_BUTTON_ORIGIN } from '@mechdost/shared/whatsapp-meta';
import { listingNeedsOwner, type WorkshopListing } from '@mechdost/shared/workshop-listing';
import { auditLog, partnerApplications, roles, userRoles, users, workshops } from '../schema';
import { queueEmail } from './email-notifications';
import { resolveNotices } from './notices';
import { whatsAppEnabledFor } from './notification-admin';
import type { Tx } from './orders';
import { globalFlagSetting } from './settings-admin';
import { rowsOf } from './sql-rows';
import { queueWhatsApp } from './whatsapp-send';
import { OWNER_HAS_TO_ACT, workshopListingFacts } from './workshop-listing';

/**
 * Tells the owners of an approved workshop that customers cannot see it, because its address or its place on the map is
 * missing (founder 2026-12-25: "we need to somehow notify those workshop owners"; spec 10 "Workshop without its location").
 * Off until staff switch it on. Then at most three times on each channel: at once, 3 days after the first and 10 days after the
 * first; bell with email is one channel, WhatsApp the other, so one that is switched on later still starts at its beginning.
 * What went out is one row in the audit log, written under the workshop's row lock together with the messages, so a retry or a
 * second worker sends nothing twice. It stops by itself: `listingNeedsOwner` is asked again before every step (a place was
 * sent, or the workshop is paused, suspended or live).
 */
const DAY_MS = 86_400_000;
const REMINDER_DAYS = [0, 3, 10] as const;
/** A worker that stood still for two weeks does not send the missed steps one after the other. */
const REST_DAYS = 3;
const NOTICED = 'workshop.listing_notice';
const LISTED = 'workshop.listed';
/** Bell and email. Its default is off: a release writes to nobody. */
const SWITCH = 'notifications.workshop_listing_enabled';

interface Owner {
  userId: string;
  name: string | null;
  phone: string | null;
  locale: 'en' | 'hi';
}

/** Whoever holds the owner role of exactly this workshop, with a live account. */
export async function workshopOwners(tx: Tx, workshopId: string): Promise<Owner[]> {
  const rows = await tx
    .selectDistinct({ userId: users.id, name: users.name, phone: users.phone, language: users.language })
    .from(userRoles)
    .innerJoin(roles, eq(roles.id, userRoles.roleId))
    .innerJoin(users, eq(users.id, userRoles.userId))
    .where(
      and(
        eq(userRoles.workshopId, workshopId),
        eq(roles.key, 'workshop_owner'),
        eq(users.status, 'active'),
        isNull(users.deletedAt),
      ),
    );
  return rows.map((r) => ({
    userId: r.userId,
    name: r.name,
    phone: r.phone,
    locale: r.language === 'hi' ? 'hi' : 'en',
  }));
}

/** Where "send it on WhatsApp" leads when the number of our chat is not known: the page that has both ways. */
const PORTAL_LISTING = `${WHATSAPP_BUTTON_ORIGIN}/partner/workshop?listing=finish`;

/** Bell and email of one template to every owner; `reason` is the staff's sentence about a place they turned down. */
export async function tellWorkshopOwners(
  tx: Tx,
  input: {
    template: 'workshop_listing_incomplete' | 'workshop_place_declined' | 'workshop_listed';
    workshopId: string;
    /** One message per version and owner. */
    version: number | string;
    reason?: string;
    /** `https://wa.me/<our number>`, for the texts that offer the chat. */
    chatLink?: string | null;
  },
): Promise<Owner[]> {
  const [w] = await tx
    .select({ name: workshops.name, nameHi: workshops.nameHi })
    .from(workshops)
    .where(eq(workshops.id, input.workshopId));
  if (!w) return [];
  const owners = await workshopOwners(tx, input.workshopId);
  for (const o of owners)
    await queueEmail(tx, {
      template: input.template,
      entityId: `${input.workshopId}:${o.userId}`,
      version: input.version,
      audience: 'partner',
      userId: o.userId,
      payload: (locale) => ({
        name: o.name ?? (locale === 'hi' ? 'साथी' : 'partner'),
        workshop: locale === 'hi' && w.nameHi ? w.nameHi : w.name,
        ...(input.reason === undefined ? {} : { reason: input.reason }),
        chat:
          input.chatLink ??
          (locale === 'hi' ? PORTAL_LISTING.replace('/partner', '/hi/partner') : PORTAL_LISTING),
      }),
    });
  return owners;
}

/** The step that is due, or null. `sentAt`: when the earlier steps went out, oldest first. */
export function listingStepDue(sentAt: readonly Date[], now: Date): number | null {
  const step = sentAt.length;
  const days = REMINDER_DAYS[step];
  const first = sentAt[0];
  const last = sentAt.at(-1);
  if (days === undefined) return null;
  if (!first || !last) return step;
  const due = now.getTime() >= first.getTime() + days * DAY_MS;
  return due && now.getTime() >= last.getTime() + REST_DAYS * DAY_MS ? step : null;
}

/** What went out earlier, per channel: a WhatsApp switched on later has its own three steps. */
async function stepsSent(tx: Tx, workshopId: string): Promise<{ bell: Date[]; whatsapp: Date[] }> {
  const rows = await tx
    .select({ at: auditLog.createdAt, after: auditLog.after })
    .from(auditLog)
    .where(
      and(eq(auditLog.entity, 'workshop'), eq(auditLog.entityId, workshopId), eq(auditLog.action, NOTICED)),
    )
    .orderBy(asc(auditLog.createdAt));
  const said = rows.map((r) => ({ at: r.at, by: r.after as { bell?: unknown; whatsapp?: unknown } | null }));
  return {
    bell: said.filter((r) => r.by?.bell === true).map((r) => r.at),
    whatsapp: said.filter((r) => typeof r.by?.whatsapp === 'number' && r.by.whatsapp > 0).map((r) => r.at),
  };
}

/**
 * One workshop, inside a transaction: the step that is due now on each channel, if its owners still have to act. Returns
 * whether anything was said. A workshop without an owner's account says nothing and spends no step.
 */
export async function notifyListingIncomplete(
  tx: Tx,
  input: { workshopId: string; now: Date; chatLink?: string | null },
): Promise<boolean> {
  const [w] = await tx
    .select({
      id: workshops.id,
      locationVerified: workshops.locationVerified,
      published: workshops.published,
      status: workshops.status,
    })
    .from(workshops)
    .where(eq(workshops.id, input.workshopId))
    .for('update');
  const facts = (await workshopListingFacts(tx, [input.workshopId])).get(input.workshopId);
  if (!w || !facts) return false;
  if (!listingNeedsOwner({ ...facts, ...w, status: w.status as WorkshopListing['status'] })) return false;
  const earlier = await stepsSent(tx, w.id);
  const bellStep = (await globalFlagSetting(tx, SWITCH)) ? listingStepDue(earlier.bell, input.now) : null;
  const chatStep = listingStepDue(earlier.whatsapp, input.now);
  if (bellStep === null && chatStep === null) return false;
  const byBell =
    bellStep === null
      ? []
      : await tellWorkshopOwners(tx, {
          template: 'workshop_listing_incomplete',
          workshopId: w.id,
          version: bellStep + 1,
          chatLink: input.chatLink ?? null,
        });
  let byWhatsApp = 0;
  // The template speaks of "your application PA-…": a workshop staff added by hand has none, and gets the other two.
  const [app] =
    chatStep === null
      ? []
      : await tx
          .select({ code: partnerApplications.code })
          .from(partnerApplications)
          .where(eq(partnerApplications.convertedWorkshopId, w.id))
          .limit(1);
  if (app && chatStep !== null)
    for (const o of await workshopOwners(tx, w.id))
      if (
        o.phone &&
        (await queueWhatsApp(tx, {
          event: 'workshop.listing_incomplete',
          dedupeKey: `workshop.listing_incomplete:${w.id}:${o.userId}:v${String(chatStep + 1)}:whatsapp`,
          to: { userId: o.userId, phone: o.phone, locale: o.locale },
          payload: { code: app.code },
        }))
      )
        byWhatsApp += 1;
  if (byBell.length === 0 && byWhatsApp === 0) return false;
  await tx.insert(auditLog).values({
    actorRole: 'system',
    action: NOTICED,
    entity: 'workshop',
    entityId: w.id,
    after: {
      bell: byBell.length > 0,
      ...(byBell.length > 0 && bellStep !== null ? { bellStep: bellStep + 1 } : {}),
      whatsapp: byWhatsApp,
      ...(byWhatsApp > 0 && chatStep !== null ? { whatsappStep: chatStep + 1 } : {}),
    },
    createdAt: input.now,
  });
  return true;
}

/** Customers see the workshop for the first time: its owners hear it once, however often staff switch it later. */
export async function announceWorkshopListed(tx: Tx, workshopId: string): Promise<void> {
  await resolveListingNotices(tx, workshopId);
  const [before] = await tx
    .select({ id: auditLog.id })
    .from(auditLog)
    .where(
      and(eq(auditLog.entity, 'workshop'), eq(auditLog.entityId, workshopId), eq(auditLog.action, LISTED)),
    )
    .limit(1);
  if (before) return;
  const owners = await tellWorkshopOwners(tx, { template: 'workshop_listed', workshopId, version: 1 });
  await tx.insert(auditLog).values({
    actorRole: 'system',
    action: LISTED,
    entity: 'workshop',
    entityId: workshopId,
    after: { owners: owners.length },
  });
}

/** The place was sent, or the workshop is stopped or live: the open bell notices ask for nothing any more. */
export async function resolveListingNotices(tx: Tx, workshopId: string): Promise<void> {
  await resolveNotices(tx, {
    kinds: ['workshop.listing_incomplete', 'workshop.place_declined'],
    entityIds: [workshopId],
    prefixed: true,
  });
}

/**
 * The worker's pass: daytime in India only, each workshop in its own transaction. Only workshops whose owner has to act and that
 * still have a step left on a channel that is on, so finished ones never fill the list; whoever waited longest comes first.
 * One that fails is counted and told to `onError`, and the others still get theirs.
 */
export async function runWorkshopListingSweep(
  db: Tx,
  opts: { now?: Date; chatLink?: string | null; onError?: (err: unknown) => void } = {},
): Promise<{ waiting: number; sent: number; failed: number }> {
  const now = opts.now ?? new Date();
  const out = { waiting: 0, sent: 0, failed: 0 };
  if (inEngagementQuietHours(now)) return out;
  const bell = await globalFlagSetting(db, SWITCH);
  const chat =
    (await whatsAppEnabledFor(db, 'workshop.listing_incomplete', 'en')) ||
    (await whatsAppEnabledFor(db, 'workshop.listing_incomplete', 'hi'));
  if (!bell && !chat) return out;
  const last = REMINDER_DAYS.length;
  const rows = rowsOf<{ id: string }>(
    await db.execute(sql`select w.id from workshops w
      left join lateral (select max(a.created_at) as at,
          count(*) filter (where a.after ->> 'bell' = 'true') as bell,
          count(*) filter (where (a.after ->> 'whatsapp')::int > 0) as chat
        from audit_log a where a.entity = 'workshop' and a.entity_id = w.id::text and a.action = ${NOTICED}) said on true
      where ${OWNER_HAS_TO_ACT}
        and ((${bell}::boolean and said.bell < ${last}) or (${chat}::boolean and said.chat < ${last}))
      order by said.at asc nulls first, w.id limit 200`),
  );
  out.waiting = rows.length;
  for (const { id } of rows)
    try {
      const said = await db.transaction((tx) =>
        notifyListingIncomplete(tx, { workshopId: id, now, chatLink: opts.chatLink ?? null }),
      );
      if (said) out.sent += 1;
    } catch (err) {
      out.failed += 1;
      opts.onError?.(err);
    }
  return out;
}
