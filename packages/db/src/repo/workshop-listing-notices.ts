import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import { inEngagementQuietHours } from '@mechdost/shared/engagement';
import { listingNeedsOwner, type WorkshopListing } from '@mechdost/shared/workshop-listing';
import { auditLog, partnerApplications, roles, userRoles, users, workshops } from '../schema';
import { queueEmail } from './email-notifications';
import { resolveNotices } from './notices';
import type { Tx } from './orders';
import { globalFlagSetting } from './settings-admin';
import { rowsOf } from './sql-rows';
import { queueWhatsApp } from './whatsapp-send';
import { workshopListingFacts } from './workshop-listing';

/**
 * Tells the owners of an approved workshop that customers cannot see it, because its address or its place on the map is
 * missing (founder 2026-12-25: "we need to somehow notify those workshop owners"; spec 10 "Workshop without its location").
 * At most three times in all: at once, 3 days after the first and 10 days after the first. Each step is one row in the audit
 * log, written under the workshop's row lock together with the messages, so a retry or a second worker sends nothing twice.
 * It stops by itself: `listingNeedsOwner` is asked again before every step (a place was sent, or the workshop is paused,
 * suspended or live). Bell and email follow the admin switch, WhatsApp its own (template approval, event switch, opt-out).
 */
const DAY_MS = 86_400_000;
const REMINDER_DAYS = [0, 3, 10] as const;
/** A worker that stood still for two weeks does not send the missed steps one after the other. */
const REST_DAYS = 3;
const NOTICED = 'workshop.listing_notice';
const LISTED = 'workshop.listed';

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

/** Bell and email of one template to every owner; `reason` is the staff's sentence about a place they turned down. */
export async function tellWorkshopOwners(
  tx: Tx,
  input: {
    template: 'workshop_listing_incomplete' | 'workshop_place_declined' | 'workshop_listed';
    workshopId: string;
    /** One message per version and owner. */
    version: number | string;
    reason?: string;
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

/**
 * One workshop, inside a transaction: the step that is due now, if its owners still have to act. Returns whether anything was
 * said. A workshop without an owner's account says nothing and spends no step.
 */
export async function notifyListingIncomplete(
  tx: Tx,
  input: { workshopId: string; now: Date },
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
  const earlier = await tx
    .select({ at: auditLog.createdAt })
    .from(auditLog)
    .where(and(eq(auditLog.entity, 'workshop'), eq(auditLog.entityId, w.id), eq(auditLog.action, NOTICED)))
    .orderBy(asc(auditLog.createdAt));
  const step = listingStepDue(
    earlier.map((e) => e.at),
    input.now,
  );
  if (step === null) return false;
  const byBell = await globalFlagSetting(tx, 'notifications.workshop_listing_enabled');
  const owners = byBell
    ? await tellWorkshopOwners(tx, {
        template: 'workshop_listing_incomplete',
        workshopId: w.id,
        version: step + 1,
      })
    : await workshopOwners(tx, w.id);
  if (owners.length === 0) return false;
  const [app] = await tx
    .select({ code: partnerApplications.code })
    .from(partnerApplications)
    .where(eq(partnerApplications.convertedWorkshopId, w.id))
    .limit(1);
  // The template speaks of "your application PA-…": a workshop staff added by hand has none, and gets the other two.
  let byWhatsApp = 0;
  if (app)
    for (const o of owners)
      if (
        o.phone &&
        (await queueWhatsApp(tx, {
          event: 'workshop.listing_incomplete',
          dedupeKey: `workshop.listing_incomplete:${w.id}:${o.userId}:v${String(step + 1)}:whatsapp`,
          to: { userId: o.userId, phone: o.phone, locale: o.locale },
          payload: { code: app.code },
        }))
      )
        byWhatsApp += 1;
  if (!byBell && byWhatsApp === 0) return false;
  await tx.insert(auditLog).values({
    actorRole: 'system',
    action: NOTICED,
    entity: 'workshop',
    entityId: w.id,
    after: { step: step + 1, owners: owners.length, bell: byBell, whatsapp: byWhatsApp },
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

/** The worker's pass: daytime in India only, each workshop in its own transaction. */
export async function runWorkshopListingSweep(
  db: Tx,
  now = new Date(),
): Promise<{ waiting: number; sent: number }> {
  if (inEngagementQuietHours(now)) return { waiting: 0, sent: 0 };
  const rows = rowsOf<{ id: string }>(
    await db.execute(sql`select w.id from workshops w
      where w.status = 'approved' and not (w.published and w.location_verified)
      order by w.created_at, w.id limit 200`),
  );
  let sent = 0;
  for (const { id } of rows)
    if (await db.transaction((tx) => notifyListingIncomplete(tx, { workshopId: id, now }))) sent += 1;
  return { waiting: rows.length, sent };
}
