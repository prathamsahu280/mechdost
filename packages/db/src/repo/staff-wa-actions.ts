import { and, eq, gt, sql } from 'drizzle-orm';
import {
  STAFF_WA_ACTIONS,
  STAFF_WA_TAPS_PER_MINUTE,
  isHeldPostAction,
  replyKeyFor,
  type StaffWaActionName,
  type StaffWaReplyKey,
  type StaffWaResult,
  type StaffWaViewReason,
} from '@mechdost/shared/staff-wa';
import { excerptShowsTriggers, istWhen } from '@mechdost/shared/staff-wa-words';
import { IllegalTransitionError } from '@mechdost/shared/state';
import { holdSignalsOf } from '@mechdost/shared/ustaad/moderation';
import type { Keyring } from '../crypto';
import {
  staffWhatsappActionEvents,
  staffWhatsappActions,
  ustaadPosts,
  ustaadReports,
  users,
} from '../schema';
import { heldPostShowsMore } from './staff-wa-held-fields';
import { heldPostFiles } from './staff-wa-photo';
import { heldAlertExcerpt } from './staff-wa-ustaad';
import { activeUstaadScreenLists } from './ustaad/word-lists';
import { logStaffWaEvent, senderHashOf } from './staff-wa-tokens';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from './errors';
import { recordServerEvent } from './events';
import {
  approveApplication,
  approveMechanicApplication,
  defaultCoverage,
  getApplication,
} from './partner-applications';
import { loadGrants } from './rbac';
import { cityScopeFrom, routeOrder, type CityScope } from './routing';
import type { Tx } from './orders';
import { APPLICATION_CITY_SQL } from './mechanic-region';
import { rowsOf } from './sql-rows';
import { actOnUstaadReport, type MediaRelocation } from './ustaad/moderation';

/**
 * One-time tokens behind the Approve / Route buttons of the staff WhatsApp alerts, and the tap handler (founder 2026-12-10;
 * docs/decisions.md 2026-12-10; spec 13 "Actions from WhatsApp"). Security model:
 * - A token is issued when the alert is queued (`issueStaffAction`): a random nonce bound to one staff member, one entity at
 *   the version the alert showed, the suggested shop (route) and a 24 h expiry. The signed token on the button carries the
 *   same values (the API signs and verifies it); this table is the authority.
 * - A tap claims the nonce with ONE conditional UPDATE (`issued` to `used`, same staff member, not expired), so two taps or a
 *   Meta retry act once. Whatever the outcome, the token is spent; a second tap replays the first outcome.
 * - The permission and city scope are read NOW (`loadGrants`), never at send time. The action then calls the same function
 *   as the admin console button (`approveApplication`, `approveMechanicApplication`, `routeOrder`) with the staff member as
 *   actor and `channel: 'whatsapp'`, so the version check, state machine, audit and events are the same code.
 * - If the screen would ask for something a button cannot give (the PIN codes to deliver to, a duplicate GST number), nothing
 *   is done and the reply says to open View.
 */

export interface StaffTapInput {
  /** The sender's WhatsApp number as Meta sends it (digits, no plus). */
  senderDigits: string;
  /** The fields of the token, already authenticated (signature and expiry) by the API. */
  nonce: string;
  action: StaffWaActionName;
  entityId: string;
  version: number;
  shopId: string | null;
  keyring: Keyring;
}

export interface StaffReply {
  key: StaffWaReplyKey;
  vars: Record<string, string | number>;
  reason?: StaffWaViewReason;
}

export interface StaffTapOutcome {
  result: StaffWaResult;
  /** What to tell the sender; null = stay silent (an unknown number is never answered). */
  reply: StaffReply | null;
  /** The sender's E.164 number and language, when they are a staff member (for the reply). */
  to: { phone: string; locale: 'en' | 'hi' } | null;
  /** A removed held post: the media files the API moves out of the live bucket (as the console's Remove does). */
  media?: MediaRelocation[];
}

const refuse = (
  result: StaffWaResult,
  to: StaffTapOutcome['to'],
  reply: StaffReply | null = null,
): StaffTapOutcome => {
  const key = replyKeyFor(result);
  return { result, to, reply: reply ?? (key ? { key, vars: {} } : null) };
};

/** Maps a domain error from the shared action functions to the tap result. */
function resultOfError(error: unknown): { result: StaffWaResult; reason?: StaffWaViewReason } | null {
  if (error instanceof NotFoundError) return { result: 'out_of_scope' };
  // SELF_MODERATION: a staff member never decides on their own post (another one must).
  if (error instanceof ForbiddenError) return { result: 'no_permission' };
  if (error instanceof ValidationError) return { result: 'needs_view', reason: 'coverage' };
  // The item moved on between the alert and the tap.
  if (error instanceof IllegalTransitionError) return { result: 'changed' };
  if (!(error instanceof ConflictError)) return null;
  switch (error.code) {
    case 'STALE_APPLICATION':
    case 'STALE_ORDER':
    case 'STALE_REPORT':
      return { result: 'changed' };
    case 'NOT_ROUTABLE':
      return { result: 'already_handled' };
    case 'SHOP_NOT_ELIGIBLE':
    case 'OUT_OF_STOCK':
      return { result: 'shop_not_eligible', reason: 'shop' };
    case 'AWAITING_PAYMENT':
      return { result: 'needs_view', reason: 'other' };
    case 'NOT_A_SELLER':
    case 'NOT_A_MECHANIC':
      return { result: 'needs_view', reason: 'kind' };
    default:
      return { result: 'changed' };
  }
}

/** The active user with this verified WhatsApp number (digits, no plus), or null. `users.phone` is unique among active accounts. */
export async function findStaffSender(
  db: Tx,
  senderDigits: string,
): Promise<{ id: string; phone: string; locale: 'en' | 'hi'; name: string | null } | null> {
  const [row] = await db
    .select({ id: users.id, phone: users.phone, language: users.language, name: users.name })
    .from(users)
    .where(
      and(
        eq(users.phone, `+${senderDigits}`),
        eq(users.status, 'active'),
        sql`${users.phoneVerifiedAt} is not null`,
      ),
    )
    .limit(1);
  if (!row?.phone) return null;
  return { id: row.id, phone: row.phone, locale: row.language === 'hi' ? 'hi' : 'en', name: row.name };
}

/** More than `STAFF_WA_TAPS_PER_MINUTE` taps from this number in the last minute (every tap, good or refused, is counted). */
export async function isStaffTapRateLimited(db: Tx, senderDigits: string): Promise<boolean> {
  const recent = await db.$count(
    staffWhatsappActionEvents,
    and(
      eq(staffWhatsappActionEvents.senderHash, senderHashOf(senderDigits)),
      eq(staffWhatsappActionEvents.kind, 'tap'),
      gt(staffWhatsappActionEvents.createdAt, sql`now() - interval '1 minute'`),
    ),
  );
  return recent >= STAFF_WA_TAPS_PER_MINUTE;
}

/**
 * Handles one tap of a staff alert button. The caller (the API webhook) has already checked the signature and expiry of the
 * token; everything else is decided here, in one transaction, against the database as it is now.
 */
export async function handleStaffTap(db: Tx, input: StaffTapInput): Promise<StaffTapOutcome> {
  const senderHash = senderHashOf(input.senderDigits);
  const log = (result: StaffWaResult, extra: { staffId?: string | null; actionId?: string | null } = {}) =>
    logStaffWaEvent(db, { senderHash, kind: 'tap', result, ...extra, props: { action: input.action } });

  // 1. Rate limit per phone, counted in the append-only history (no Redis needed, survives restarts).
  if (await isStaffTapRateLimited(db, input.senderDigits)) {
    await log('rate_limited');
    return refuse('rate_limited', null);
  }

  // 2. The sender must be exactly one active staff member with this verified phone (users.phone is unique among active).
  const staff = await findStaffSender(db, input.senderDigits);
  if (!staff) {
    await log('unknown_sender');
    return refuse('unknown_sender', null);
  }
  const to = { phone: staff.phone, locale: staff.locale };
  const grants = await loadGrants(db, staff.id);
  const permission = isHeldPostAction(input.action)
    ? 'ustaad:moderate'
    : input.action === 'approve_application'
      ? 'partners:approve'
      : 'orders:route';
  const scope = cityScopeFrom(grants, permission);
  if (!scope.all && scope.cityIds.length === 0) {
    await log('no_permission', { staffId: staff.id });
    return refuse('no_permission', to);
  }

  // 3. Claim the token and act, in one transaction: any refusal after the claim still spends the token.
  return db.transaction(async (tx) => {
    const claimed = await tx
      .update(staffWhatsappActions)
      .set({ status: 'used', usedAt: sql`now()` })
      .where(
        and(
          eq(staffWhatsappActions.nonce, input.nonce),
          eq(staffWhatsappActions.staffId, staff.id),
          eq(staffWhatsappActions.status, 'issued'),
          gt(staffWhatsappActions.expiresAt, sql`now()`),
        ),
      )
      .returning();
    const row = claimed[0];
    if (!row) {
      const [seen] = await tx
        .select()
        .from(staffWhatsappActions)
        .where(eq(staffWhatsappActions.nonce, input.nonce))
        .limit(1);
      if (!seen) {
        await logStaffWaEvent(tx, { senderHash, kind: 'tap', result: 'bad_token', staffId: staff.id });
        return refuse('bad_token', to);
      }
      if (seen.staffId !== staff.id) {
        await logStaffWaEvent(tx, {
          senderHash,
          kind: 'tap',
          result: 'wrong_sender',
          staffId: staff.id,
          actionId: seen.id,
        });
        return refuse('wrong_sender', to);
      }
      // A spent token replays its first outcome; an unspent one that did not claim has expired.
      const replay: StaffWaResult =
        seen.status === 'issued'
          ? 'expired'
          : seen.resultCode === 'done'
            ? 'already_used'
            : ((seen.resultCode as StaffWaResult | null) ?? 'already_used');
      await logStaffWaEvent(tx, {
        senderHash,
        kind: 'tap',
        result: replay,
        staffId: staff.id,
        actionId: seen.id,
      });
      return refuse(
        replay,
        to,
        replay === 'already_used' ? handledReply(to.locale, staff.name, seen.usedAt) : null,
      );
    }
    // The signed fields must equal what was issued (defence in depth: the row is the authority).
    if (
      row.action !== input.action ||
      row.entityId !== input.entityId ||
      row.entityVersion !== input.version ||
      (row.shopId ?? null) !== (input.shopId ?? null) ||
      !(STAFF_WA_ACTIONS as readonly string[]).includes(row.action)
    ) {
      return finish(tx, row.id, staff.id, senderHash, input.action, 'bad_token', to, null);
    }

    const done = await act(tx, {
      action: input.action,
      entityId: row.entityId,
      version: row.entityVersion,
      shopId: row.shopId,
      shownMediaId: row.shownMediaId,
      scope,
      staffId: staff.id,
      locale: to.locale,
      keyring: input.keyring,
    });
    const outcome = await finish(
      tx,
      row.id,
      staff.id,
      senderHash,
      input.action,
      done.result,
      to,
      done.reply,
      done.cityId,
    );
    return done.media?.length ? { ...outcome, media: done.media } : outcome;
  });
}

const handledReply = (locale: 'en' | 'hi', name: string | null, at: Date | null): StaffReply => ({
  key: 'handled',
  vars: { name: name ?? '-', time: at ? istWhen(locale, at) : '-' },
});

async function finish(
  tx: Tx,
  actionId: string,
  staffId: string,
  senderHash: string,
  action: StaffWaActionName,
  result: StaffWaResult,
  to: StaffTapOutcome['to'],
  reply: StaffReply | null,
  cityId: string | null = null,
): Promise<StaffTapOutcome> {
  await tx
    .update(staffWhatsappActions)
    .set({ resultCode: result, status: result === 'done' ? 'used' : 'rejected' })
    .where(eq(staffWhatsappActions.id, actionId));
  await logStaffWaEvent(tx, { senderHash, kind: 'tap', result, staffId, actionId, props: { action } });
  await recordServerEvent(tx, 'staff_wa_action', { userId: staffId, cityId, props: { action, result } });
  return refuse(result, to, reply);
}

interface ActResult {
  result: StaffWaResult;
  reply: StaffReply | null;
  cityId: string | null;
  media?: MediaRelocation[];
}

/** Who handled an entity and when, for the "Already handled by" reply. */
async function handledBy(
  tx: Tx,
  entity: 'application' | 'order' | 'report',
  id: string,
  locale: 'en' | 'hi',
): Promise<StaffReply> {
  const [row] =
    entity === 'report'
      ? rowsOf<{ name: string | null; at: string | Date | null }>(
          await tx.execute(sql`select u.name, r.decided_at as at from ustaad_reports r
            left join users u on u.id = r.decided_by where r.id = ${id}`),
        )
      : entity === 'application'
        ? rowsOf<{ name: string | null; at: string | Date | null }>(
            await tx.execute(sql`select u.name, a.updated_at as at from partner_applications a
            left join users u on u.id = a.reviewed_by where a.id = ${id}`),
          )
        : rowsOf<{ name: string | null; at: string | Date | null }>(
            await tx.execute(sql`select u.name, l.created_at as at from audit_log l
            left join users u on u.id = l.actor_user_id
            where l.entity = 'order' and l.entity_id = ${id}
              and l.action in ('order.routed', 'order.rerouted', 'order.rejected')
            order by l.created_at desc limit 1`),
          );
  return handledReply(locale, row?.name ?? null, row?.at ? new Date(row.at) : null);
}

async function act(
  tx: Tx,
  a: {
    action: StaffWaActionName;
    entityId: string;
    version: number;
    shopId: string | null;
    shownMediaId: string | null;
    scope: CityScope;
    staffId: string;
    locale: 'en' | 'hi';
    keyring: Keyring;
  },
): Promise<ActResult> {
  const inScope = (cityId: string | null) =>
    a.scope.all || (cityId !== null && a.scope.cityIds.includes(cityId));
  const refusal = (result: StaffWaResult, cityId: string | null, reason?: StaffWaViewReason): ActResult => ({
    result,
    cityId,
    reply: reason ? { key: 'needs_view', vars: {}, reason } : null,
  });

  if (isHeldPostAction(a.action)) return actOnHeldPost(tx, a, inScope, refusal);

  if (a.action === 'approve_application') {
    const [app] = rowsOf<{
      code: string;
      status: string;
      version: unknown;
      kind: string;
      pincode: string;
      city_id: string;
    }>(
      await tx.execute(sql`select a.code, a.status, a.version, a.kind, a.pincode, ${APPLICATION_CITY_SQL} as city_id
        from partner_applications a left join pincodes p on p.pincode = a.pincode where a.id = ${a.entityId}`),
    );
    if (!app) return refusal('not_found', null);
    if (!inScope(app.city_id)) return refusal('out_of_scope', app.city_id);
    if (app.status !== 'new' && app.status !== 'in_review')
      return {
        result: 'already_handled',
        cityId: app.city_id,
        reply: await handledBy(tx, 'application', a.entityId, a.locale),
      };
    if (Number(app.version) !== a.version) return refusal('changed', app.city_id);
    try {
      if (app.kind === 'mechanic') {
        await approveMechanicApplication(tx, {
          scope: a.scope,
          code: app.code,
          expectedVersion: a.version,
          staffUserId: a.staffId,
          channel: 'whatsapp',
        });
      } else if (app.kind === 'seller') {
        const detail = await getApplication(tx, a.scope, app.code, a.keyring);
        if (detail.duplicateGstin) return refusal('needs_view', app.city_id, 'duplicate_gstin');
        const coverage = await defaultCoverage(tx, app.pincode);
        if (coverage.length === 0) return refusal('needs_view', app.city_id, 'coverage');
        await approveApplication(tx, {
          scope: a.scope,
          code: app.code,
          expectedVersion: a.version,
          staffUserId: a.staffId,
          coverage,
          keyring: a.keyring,
          channel: 'whatsapp',
        });
      } else {
        return refusal('needs_view', app.city_id, 'kind');
      }
    } catch (error) {
      const mapped = resultOfError(error);
      if (!mapped) throw error;
      return refusal(mapped.result, app.city_id, mapped.reason);
    }
    return { result: 'done', cityId: app.city_id, reply: { key: 'approved', vars: {} } };
  }

  // route_order
  const [order] = rowsOf<{ code: string; status: string; version: unknown; city_id: string }>(
    await tx.execute(sql`select code, status, version, city_id from orders where id = ${a.entityId}`),
  );
  if (!order) return refusal('not_found', null);
  if (!inScope(order.city_id)) return refusal('out_of_scope', order.city_id);
  if (order.status !== 'placed' && order.status !== 'needs_rerouting')
    return {
      result: 'already_handled',
      cityId: order.city_id,
      reply: await handledBy(tx, 'order', a.entityId, a.locale),
    };
  if (Number(order.version) !== a.version) return refusal('changed', order.city_id);
  if (!a.shopId) return refusal('needs_view', order.city_id, 'shop');
  try {
    const routed = await routeOrder(tx, {
      scope: a.scope,
      code: order.code,
      shopId: a.shopId,
      expectedVersion: a.version,
      staffUserId: a.staffId,
      channel: 'whatsapp',
    });
    const [shop] = rowsOf<{ name: string; name_hi: string | null }>(
      await tx.execute(sql`select name, name_hi from shops where id = ${a.shopId}`),
    );
    const minutes = Math.max(1, Math.ceil((new Date(routed.expiresAt).getTime() - Date.now()) / 60_000));
    const name = a.locale === 'hi' ? (shop?.name_hi ?? shop?.name ?? '') : (shop?.name ?? '');
    return {
      result: 'done',
      cityId: order.city_id,
      reply: { key: 'routed', vars: { shop: name, minutes } },
    };
  } catch (error) {
    const mapped = resultOfError(error);
    if (!mapped) throw error;
    return refusal(mapped.result, order.city_id, mapped.reason);
  }
}

/**
 * Why Publish has to be done in the console, or null when the alert showed everything readers would see: another open report on
 * the post, anything outside the allow-list of `staff-wa-held-fields.ts`, or files other than the one photo this person was
 * really shown (`shown_media_id`, set when Meta accepted the photo message). Read now, from the post as it is.
 */
async function publishNeedsView(
  tx: Tx,
  input: {
    postId: string;
    report: typeof ustaadReports.$inferSelect;
    staffId: string;
    shownMediaId: string | null;
  },
): Promise<StaffWaViewReason | null> {
  const [other] = rowsOf<{ yes: boolean }>(
    await tx.execute(sql`select exists (select 1 from ustaad_reports r where r.target_type = 'post'
      and r.target_id = ${input.postId} and r.id <> ${input.report.id} and r.status in ('open', 'in_review')) as yes`),
  );
  if (other?.yes !== false) return 'reports';
  const files = await heldPostFiles(tx, input.postId);
  if (await heldPostShowsMore(tx, input.postId, files)) return 'content';
  const shown = input.shownMediaId === null ? [] : [input.shownMediaId];
  const same = files.length === shown.length && files.every((f) => f.kind === 'image' && f.id === shown[0]);
  if (!same) return 'media';
  // Cut at 60 characters is fine only while what the filter caught is readable in the words this person was really sent.
  const [post] = await tx
    .select({ body: ustaadPosts.body, fixSymptom: ustaadPosts.fixSymptom })
    .from(ustaadPosts)
    .where(eq(ustaadPosts.id, input.postId))
    .limit(1);
  const readable = excerptShowsTriggers({
    text: post?.body ?? post?.fixSymptom ?? null,
    excerpt:
      (await heldAlertExcerpt(tx, {
        reportId: input.report.id,
        version: input.report.version,
        staffId: input.staffId,
      })) ?? '',
    hasMedia: files.length > 0,
    signals: holdSignalsOf(input.report.note),
    lists: await activeUstaadScreenLists(tx),
  });
  return readable ? null : 'content';
}

/**
 * Publish (the console's Keep) or Remove a held Mechanic Network post through `actOnUstaadReport`, the console's own decision:
 * scope, version, self-moderation, the post's move, audit, events and the member's notice are that code. Publish is refused when
 * the alert did not show everything (`publishNeedsView`); Remove works for every held post.
 */
async function actOnHeldPost(
  tx: Tx,
  a: {
    action: StaffWaActionName;
    entityId: string;
    version: number;
    shownMediaId: string | null;
    scope: CityScope;
    staffId: string;
    locale: 'en' | 'hi';
  },
  inScope: (cityId: string | null) => boolean,
  refusal: (result: StaffWaResult, cityId: string | null, reason?: StaffWaViewReason) => ActResult,
): Promise<ActResult> {
  const [r] = await tx.select().from(ustaadReports).where(eq(ustaadReports.id, a.entityId)).limit(1);
  if (r?.targetType !== 'post') return refusal('not_found', null);
  if (!inScope(r.cityId)) return refusal('out_of_scope', r.cityId);
  if (r.status !== 'open' && r.status !== 'in_review')
    // Closed with nobody's name on it: the author deleted the post, so no colleague handled it.
    return r.decidedBy === null
      ? refusal('changed', r.cityId)
      : {
          result: 'already_handled',
          cityId: r.cityId,
          reply: await handledBy(tx, 'report', r.id, a.locale),
        };
  if (r.version !== a.version) return refusal('changed', r.cityId);
  // The post itself may have moved without this report (its author hid it, another report's decision took it down).
  const [post] = await tx
    .select({ status: ustaadPosts.status })
    .from(ustaadPosts)
    .where(eq(ustaadPosts.id, r.targetId))
    .limit(1);
  if (post?.status !== 'held') return refusal('changed', r.cityId);
  const publish = a.action === 'publish_held_post';
  if (publish) {
    const why = await publishNeedsView(tx, {
      postId: r.targetId,
      report: r,
      staffId: a.staffId,
      shownMediaId: a.shownMediaId,
    });
    if (why) return refusal('needs_view', r.cityId, why);
  }
  try {
    const done = await actOnUstaadReport(tx, { userId: a.staffId, scope: a.scope }, r.code, {
      action: publish ? 'keep' : 'remove',
      reasonCode: r.reasonCode,
      version: a.version,
    });
    return {
      result: 'done',
      cityId: r.cityId,
      reply: { key: publish ? 'published' : 'removed', vars: {} },
      media: done.media,
    };
  } catch (error) {
    const mapped = resultOfError(error);
    if (!mapped) throw error;
    return refusal(mapped.result, r.cityId, mapped.reason);
  }
}
