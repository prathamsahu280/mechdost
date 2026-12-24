import { createHash, randomBytes } from 'node:crypto';
import { and, desc, eq, isNotNull, isNull, lt, ne, or, sql } from 'drizzle-orm';
import {
  cityMatchKey,
  DEVICE_ACTIVE_REFRESH_MS,
  DEVICE_LIST_CAP,
  gstStateCodeOf,
  type DeviceView,
  type ParsedUserAgent,
  type SessionRevokeReason,
} from '@mechdost/shared/devices';
import { auditLog, cities, userSessions, users } from '../schema';
import { recordServerEvent } from './events';
import { ConflictError, NotFoundError } from './errors';
import { revokeAllPushDevices } from './notices';
import type { Tx } from './orders';
import { rowsOf } from './sql-rows';

/**
 * Password sign-ins as rows (spec 01 § Devices, decision 2026-11-28; table `user_sessions`, migration 0117).
 *
 * - The raw session key (256-bit CSPRNG, base64url) goes into the person's Firebase token only; the row keeps its
 *   SHA-256 hash, so a database read cannot be replayed as a session.
 * - Every function that reads or ends rows takes the signed-in `userId` and scopes by it: another person's row id is
 *   `NotFoundError` (404), never a 403.
 * - Ending a session is a conditional UPDATE guarded by `revoked_at is null` (the state), so two ends race to one
 *   winner. The row's `version` is bumped by the trigger on every update, including the hourly last-active refresh,
 *   so a client-supplied version would conflict spuriously: the state guard is the check.
 * - Never stored: the IP address and the raw User-Agent.
 */

export const hashSessionKey = (key: string) => createHash('sha256').update(key).digest('hex');
/** The resume secret: 256-bit CSPRNG. Goes into response bodies and the browser's storage, never into a token. */
export const newSessionKey = () => randomBytes(32).toString('base64url');
/** The public session id for the token claim `mds`: 128-bit CSPRNG, not a credential. */
export const newPublicId = () => randomBytes(16).toString('base64url');

export interface SessionPlace {
  countryCode: string | null;
  region: string | null;
  city: string | null;
}

/**
 * Records one sign-in. `publicId` goes into the token claim; `resumeKey` is the resume secret, returned once for the
 * response body (never a token claim, never logged; only its hash is stored).
 */
export async function startUserSession(
  db: Tx,
  input: { userId: string; device: ParsedUserAgent; place: SessionPlace | null },
): Promise<{ publicId: string; resumeKey: string }> {
  const resumeKey = newSessionKey();
  const publicId = newPublicId();
  await db.insert(userSessions).values({
    userId: input.userId,
    publicId,
    keyHash: hashSessionKey(resumeKey),
    deviceKind: input.device.deviceKind,
    browser: input.device.browser,
    os: input.device.os,
    countryCode: input.place?.countryCode ?? null,
    region: input.place?.region ?? null,
    city: input.place?.city ?? null,
  });
  return { publicId, resumeKey };
}

/**
 * Removes a row whose key was never handed out (the token could not be minted after the row was written), so no
 * phantom device appears in the list. Not an "end": a key that reached a client is revoked, never deleted.
 */
export async function discardUnissuedSession(db: Tx, publicId: string): Promise<void> {
  await db.delete(userSessions).where(eq(userSessions.publicId, publicId));
}

export interface SessionState {
  id: string;
  userId: string;
  revoked: boolean;
  lastActiveAt: Date;
  /** Why the staff access window of this sign-in ended (stored when first seen), or null. */
  staffEnded: 'idle_expired' | 'max_age_expired' | null;
}

/**
 * The row behind a token's `mds` claim, for the auth middleware's cache-miss path: the public session id. Rows made
 * before migration 0121 have no public id and their claim is the old raw key, so those (and only those) are also found by
 * the hash of the claim; a new row's resume secret presented as a claim finds nothing.
 */
export async function sessionStateByKey(db: Tx, claim: string): Promise<SessionState | null> {
  const [row] = await db
    .select({
      id: userSessions.id,
      userId: userSessions.userId,
      revokedAt: userSessions.revokedAt,
      lastActiveAt: userSessions.lastActiveAt,
      staffEndedReason: userSessions.staffEndedReason,
    })
    .from(userSessions)
    .where(
      or(
        eq(userSessions.publicId, claim),
        and(isNull(userSessions.publicId), eq(userSessions.keyHash, hashSessionKey(claim))),
      ),
    )
    .limit(1);
  return row
    ? {
        id: row.id,
        userId: row.userId,
        revoked: row.revokedAt !== null,
        lastActiveAt: row.lastActiveAt,
        staffEnded:
          row.staffEndedReason === 'idle_expired' || row.staffEndedReason === 'max_age_expired'
            ? row.staffEndedReason
            : null,
      }
    : null;
}

/**
 * Last active, at most once an hour: the conditional UPDATE only matches a live row whose last activity is older than
 * the refresh period, so concurrent requests and instances write at most once. Returns whether it wrote.
 */
export async function touchSessionActive(
  db: Tx,
  sessionId: string,
  now: Date = new Date(),
): Promise<boolean> {
  const rows = await db
    .update(userSessions)
    .set({ lastActiveAt: now })
    .where(
      and(
        eq(userSessions.id, sessionId),
        isNull(userSessions.revokedAt),
        lt(userSessions.lastActiveAt, new Date(now.getTime() - DEVICE_ACTIVE_REFRESH_MS)),
      ),
    )
    .returning({ id: userSessions.id });
  return rows.length > 0;
}

/** Hindi city names the platform already has (cities table), keyed by the matching key of the English name. */
async function hindiCityNames(db: Tx, names: readonly string[]): Promise<Map<string, string>> {
  const wanted = new Set(names.map(cityMatchKey));
  if (wanted.size === 0) return new Map();
  const rows = await db
    .select({ name: cities.name, nameHi: cities.nameHi })
    .from(cities)
    .where(isNotNull(cities.nameHi));
  const out = new Map<string, string>();
  for (const r of rows) {
    const key = cityMatchKey(r.name);
    if (r.nameHi && wanted.has(key)) out.set(key, r.nameHi);
  }
  return out;
}

/** The person's live sign-ins, newest activity first, at most `DEVICE_LIST_CAP`; the current one is flagged. */
export async function listUserSessions(
  db: Tx,
  userId: string,
  currentSessionId: string | null,
): Promise<DeviceView[]> {
  const rows = await db
    .select()
    .from(userSessions)
    .where(and(eq(userSessions.userId, userId), isNull(userSessions.revokedAt)))
    .orderBy(desc(userSessions.lastActiveAt), desc(userSessions.id))
    .limit(DEVICE_LIST_CAP);
  const hi = await hindiCityNames(
    db,
    rows.flatMap((r) => (r.city ? [r.city] : [])),
  );
  return rows.map((r) => ({
    id: r.id,
    deviceKind: r.deviceKind as DeviceView['deviceKind'],
    browser: r.browser as DeviceView['browser'],
    os: r.os as DeviceView['os'],
    place:
      r.region || r.city
        ? {
            region: r.region,
            gstStateCode: gstStateCodeOf(r.region),
            city: r.city,
            cityHi: r.city ? (hi.get(cityMatchKey(r.city)) ?? null) : null,
          }
        : null,
    createdAt: r.createdAt.toISOString(),
    lastActiveAt: r.lastActiveAt.toISOString(),
    current: r.id === currentSessionId,
  }));
}

/** The device making the request cannot be ended through the "other devices" path (409 CURRENT_DEVICE). */
export class CurrentDeviceError extends ConflictError {
  constructor() {
    super('This is the device you are using; use Sign out', 'CURRENT_DEVICE');
    this.name = 'CurrentDeviceError';
  }
}

async function audit(
  db: Tx,
  input: { userId: string; action: string; entity: string; entityId: string; after: unknown },
) {
  await db.insert(auditLog).values({
    actorUserId: input.userId,
    actorRole: 'user',
    action: input.action,
    entity: input.entity,
    entityId: input.entityId,
    after: input.after,
  });
}

/**
 * Ends one other sign-in of the person. 404 when the id is not theirs or already ended; `CurrentDeviceError` (409)
 * when it is the device making the request. The audit row is in the same transaction.
 */
export async function revokeUserSession(
  db: Tx,
  input: { userId: string; sessionId: string; currentSessionId: string | null },
): Promise<void> {
  if (input.sessionId === input.currentSessionId) throw new CurrentDeviceError();
  await db.transaction(async (tx) => {
    const rows = await tx
      .update(userSessions)
      .set({ revokedAt: new Date(), revokedReason: 'self_device' })
      .where(
        and(
          eq(userSessions.id, input.sessionId),
          eq(userSessions.userId, input.userId),
          isNull(userSessions.revokedAt),
        ),
      )
      .returning({ id: userSessions.id });
    if (rows.length === 0) throw new NotFoundError();
    await audit(tx, {
      userId: input.userId,
      action: 'auth.device_signed_out',
      entity: 'user_session',
      entityId: input.sessionId,
      after: { reason: 'self_device' },
    });
  });
}

/** Ends every live sign-in of the person except the current one (all of them when the caller has no row). */
export async function revokeOtherUserSessions(
  db: Tx,
  input: { userId: string; currentSessionId: string | null },
): Promise<number> {
  return db.transaction(async (tx) => {
    const rows = await tx
      .update(userSessions)
      .set({ revokedAt: new Date(), revokedReason: 'self_others' })
      .where(
        and(
          eq(userSessions.userId, input.userId),
          isNull(userSessions.revokedAt),
          input.currentSessionId ? ne(userSessions.id, input.currentSessionId) : undefined,
        ),
      )
      .returning({ id: userSessions.id });
    if (rows.length > 0)
      await audit(tx, {
        userId: input.userId,
        action: 'auth.devices_signed_out_others',
        entity: 'user',
        entityId: input.userId,
        after: { count: rows.length },
      });
    return rows.length;
  });
}

/** This device's normal sign-out: ends its own row (idempotent: nothing to end is fine). */
export async function revokeCurrentUserSession(
  db: Tx,
  input: { userId: string; sessionId: string },
): Promise<boolean> {
  const rows = await db
    .update(userSessions)
    .set({ revokedAt: new Date(), revokedReason: 'self_device' })
    .where(
      and(
        eq(userSessions.id, input.sessionId),
        eq(userSessions.userId, input.userId),
        isNull(userSessions.revokedAt),
      ),
    )
    .returning({ id: userSessions.id });
  return rows.length > 0;
}

/**
 * Ends every live sign-in of a user for a stated reason (sign out of all devices, a removed staff role, a changed
 * password), and push on every device with it, in one transaction: no browser stays signed in to get the notices. The
 * caller audits its own action. Returns how many sign-ins ended.
 */
export async function revokeAllUserSessions(
  db: Tx,
  userId: string,
  reason: SessionRevokeReason,
): Promise<number> {
  return db.transaction(async (tx) => {
    const rows = await tx
      .update(userSessions)
      .set({ revokedAt: new Date(), revokedReason: reason })
      .where(and(eq(userSessions.userId, userId), isNull(userSessions.revokedAt)))
      .returning({ id: userSessions.id });
    await revokeAllPushDevices(tx, userId);
    return rows.length;
  });
}

/**
 * A password change made through `POST /v1/me/password` (decision 2026-11-29). Firebase ends every session on a password
 * change, so a device that stays signed in must be able to come back (`resumeSession`): its row is stamped with
 * `validAfter`, Firebase's `tokensValidAfterTime` of this very change. With `signOutOthers` every other live row ends
 * instead. This device's row is stamped either way (it is handed a new Firebase session at once, and its token was
 * just verified live).
 *
 * Security review 2026-11-29 (finding 1): a row that is live in our table may already be dead in Firebase (a reset whose
 * notice hook never ran, a role removal whose row revoke failed). Stamping it would let an old device resume. So only a row
 * that was still a valid Firebase session just before this change is stamped: made at or after `prevValidAfter` (Firebase's
 * boundary read before the change), or rotated at or after it (a resumed or just-changed device), or stamped with that very
 * boundary (kept through the previous change). Every other live row is ended `password_changed`. Firebase stores the
 * boundary in whole seconds, so the comparison is made with `prevValidAfter` as given (second precision): a row made
 * within the same second as the boundary but before it counts as valid, a window of under one second.
 * One transaction with the audit row and the server event; no password data in either.
 */
export async function recordPasswordChange(
  db: Tx,
  input: {
    userId: string;
    currentSessionId: string | null;
    validAfter: Date;
    prevValidAfter: Date;
    signOutOthers: boolean;
  },
): Promise<{ revokedOthers: number; endedStale: number }> {
  return db.transaction(async (tx) => {
    const now = new Date();
    const others = and(
      eq(userSessions.userId, input.userId),
      isNull(userSessions.revokedAt),
      input.currentSessionId ? ne(userSessions.id, input.currentSessionId) : undefined,
    );
    const wasValid = or(
      sql`${userSessions.createdAt} >= ${input.prevValidAfter}`,
      sql`${userSessions.rotatedAt} >= ${input.prevValidAfter}`,
      eq(userSessions.survivesChangeAt, input.prevValidAfter),
    );
    let revokedOthers = 0;
    let endedStale = 0;
    if (input.signOutOthers) {
      const ended = await tx
        .update(userSessions)
        .set({ revokedAt: now, revokedReason: 'password_changed' })
        .where(others)
        .returning({ id: userSessions.id });
      revokedOthers = ended.length;
    } else {
      const stale = await tx
        .update(userSessions)
        .set({ revokedAt: now, revokedReason: 'password_changed' })
        .where(and(others, sql`not coalesce(${wasValid}, false)`))
        .returning({ id: userSessions.id });
      endedStale = stale.length;
    }
    // Survivors: this device (always), and every other live row (all of them were valid here).
    await tx
      .update(userSessions)
      .set({ survivesChangeAt: input.validAfter })
      .where(and(eq(userSessions.userId, input.userId), isNull(userSessions.revokedAt)));
    await tx.insert(auditLog).values({
      actorUserId: input.userId,
      actorRole: 'user',
      action: 'auth.password_changed',
      entity: 'user',
      entityId: input.userId,
      after: { signOutOthers: input.signOutOthers, revokedOthers, endedStale },
    });
    await recordServerEvent(tx, 'account_password_changed', {
      userId: input.userId,
      props: { signOutOthers: input.signOutOthers },
    });
    return { revokedOthers, endedStale };
  });
}

/**
 * Gives a live row of the person a new resume secret (the old one stops working; remembered for replay detection). The
 * public id stays (a legacy row without one gets it now, so its raw-key claim stops being used).
 */
export async function rotateSessionKey(
  db: Tx,
  input: { sessionId: string; userId: string },
  now: Date = new Date(),
): Promise<{ publicId: string; resumeKey: string } | null> {
  const resumeKey = newSessionKey();
  const fresh = newPublicId();
  const rows = await db
    .update(userSessions)
    .set({
      keyHash: hashSessionKey(resumeKey),
      prevKeyHash: sql`${userSessions.keyHash}`,
      rotatedAt: now,
      publicId: sql`coalesce(${userSessions.publicId}, ${fresh})`,
    })
    .where(
      and(
        eq(userSessions.id, input.sessionId),
        eq(userSessions.userId, input.userId),
        isNull(userSessions.revokedAt),
      ),
    )
    .returning({ publicId: userSessions.publicId });
  const publicId = rows[0]?.publicId;
  return publicId ? { publicId, resumeKey } : null;
}

export type ResumeLookup =
  | {
      kind: 'live';
      session: {
        id: string;
        publicId: string;
        userId: string;
        firebaseUid: string;
        userStatus: string;
        survivesChangeAt: Date | null;
        lastActiveAt: Date;
      };
    }
  | { kind: 'rotated'; sessionId: string; userId: string; rotatedAt: Date }
  | { kind: 'revoked' }
  /** A row made before migration 0121: its key has travelled in tokens, so it can never resume. */
  | { kind: 'legacy' }
  | { kind: 'unknown' };

/** What a presented device key is: the live key of a row, an old (rotated away) key, an ended row's key, or unknown. */
export async function findSessionForResume(db: Tx, key: string): Promise<ResumeLookup> {
  const hash = hashSessionKey(key);
  const [live] = await db
    .select({
      id: userSessions.id,
      publicId: userSessions.publicId,
      userId: userSessions.userId,
      revokedAt: userSessions.revokedAt,
      survivesChangeAt: userSessions.survivesChangeAt,
      lastActiveAt: userSessions.lastActiveAt,
      firebaseUid: users.firebaseUid,
      userStatus: users.status,
    })
    .from(userSessions)
    .innerJoin(users, eq(users.id, userSessions.userId))
    .where(eq(userSessions.keyHash, hash))
    .limit(1);
  if (live) {
    if (live.revokedAt) return { kind: 'revoked' };
    if (!live.publicId) return { kind: 'legacy' };
    return {
      kind: 'live',
      session: {
        id: live.id,
        publicId: live.publicId,
        userId: live.userId,
        firebaseUid: live.firebaseUid,
        userStatus: live.userStatus,
        survivesChangeAt: live.survivesChangeAt,
        lastActiveAt: live.lastActiveAt,
      },
    };
  }
  const [old] = await db
    .select({ id: userSessions.id, userId: userSessions.userId, rotatedAt: userSessions.rotatedAt })
    .from(userSessions)
    .where(eq(userSessions.prevKeyHash, hash))
    .limit(1);
  if (old?.rotatedAt)
    return { kind: 'rotated', sessionId: old.id, userId: old.userId, rotatedAt: old.rotatedAt };
  return { kind: 'unknown' };
}

/**
 * The resume itself, one conditional UPDATE: the row must still hold this key, be live, and carry the stamp the caller
 * just saw matching Firebase's value. It rotates the key and spends the stamp, so two requests racing with one key have
 * exactly one winner. Returns the new raw key, or null when the condition no longer holds.
 */
export async function resumeSession(
  db: Tx,
  input: { sessionId: string; oldKey: string; survivesChangeAt: Date; now?: Date },
): Promise<{ publicId: string; resumeKey: string } | null> {
  const now = input.now ?? new Date();
  const key = newSessionKey();
  const rows = await db
    .update(userSessions)
    .set({
      keyHash: hashSessionKey(key),
      prevKeyHash: sql`${userSessions.keyHash}`,
      rotatedAt: now,
      survivesChangeAt: null,
      lastActiveAt: now,
    })
    .where(
      and(
        eq(userSessions.id, input.sessionId),
        eq(userSessions.keyHash, hashSessionKey(input.oldKey)),
        isNotNull(userSessions.publicId),
        isNull(userSessions.revokedAt),
        eq(userSessions.survivesChangeAt, input.survivesChangeAt),
      ),
    )
    .returning({ publicId: userSessions.publicId });
  const publicId = rows[0]?.publicId;
  return publicId ? { publicId, resumeKey: key } : null;
}

/** Ends one row by id for a stated reason; false when it was already ended (the state guard makes it idempotent). */
export async function revokeSessionById(
  db: Tx,
  sessionId: string,
  reason: SessionRevokeReason,
): Promise<boolean> {
  const rows = await db
    .update(userSessions)
    .set({ revokedAt: new Date(), revokedReason: reason })
    .where(and(eq(userSessions.id, sessionId), isNull(userSessions.revokedAt)))
    .returning({ id: userSessions.id });
  return rows.length > 0;
}

/** Audit row for a session event the person did not click themselves (a resume, a replayed key). Ids only. */
export async function recordSessionAudit(
  db: Tx,
  input: {
    userId: string;
    sessionId: string;
    action: 'auth.session_resumed' | 'auth.session_replay_detected';
  },
): Promise<void> {
  await audit(db, {
    userId: input.userId,
    action: input.action,
    entity: 'user_session',
    entityId: input.sessionId,
    after: {},
  });
}

/**
 * A password change Firebase recorded at `changedAt` that did not come through the change endpoint (a reset by code or
 * email): every live row made before it and not stamped with that very change ended with it, so the list matches
 * Firebase. Rows made after the change are untouched.
 *
 * Push turned on before the change ends too, in the same transaction, unless a stamped row is left: then it was a change
 * made inside the account (the page reports both kinds here), and at least that browser is still signed in.
 */
export async function revokeSessionsPredatingChange(
  db: Tx,
  userId: string,
  changedAt: Date,
): Promise<number> {
  return db.transaction(async (tx) => {
    const live = and(eq(userSessions.userId, userId), isNull(userSessions.revokedAt));
    const rows = await tx
      .update(userSessions)
      .set({ revokedAt: new Date(), revokedReason: 'password_changed' })
      .where(
        and(
          live,
          lt(userSessions.createdAt, changedAt),
          or(isNull(userSessions.survivesChangeAt), ne(userSessions.survivesChangeAt, changedAt)),
        ),
      )
      .returning({ id: userSessions.id });
    const [kept] = await tx
      .select({ id: userSessions.id })
      .from(userSessions)
      .where(and(live, eq(userSessions.survivesChangeAt, changedAt)))
      .limit(1);
    if (!kept) await revokeAllPushDevices(tx, userId, changedAt);
    return rows.length;
  });
}

/** `revokeSessionsPredatingChange` for the Firebase uid the identity provider reports (the notice path knows no user id). */
export async function revokeSessionsPredatingChangeByUid(
  db: Tx,
  firebaseUid: string,
  changedAt: Date,
): Promise<number> {
  const [u] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.firebaseUid, firebaseUid))
    .limit(1);
  return u ? revokeSessionsPredatingChange(db, u.id, changedAt) : 0;
}

/**
 * A staff access window that ended (idle or absolute cap), stored on the session row and audited, in one statement:
 * the row's end is set only while it is still open, and the audit row is written only for that very change (plus the
 * partial unique index on the audit table), so many requests or instances seeing the end write exactly one row. The
 * stored end means raising the admin's days later never brings the window back. Does not end the sign-in: the person
 * stays signed in as a customer and signs in again for staff access. Returns whether this call recorded the end.
 */
export async function recordStaffSessionExpired(
  db: Tx,
  input: { userId: string; sessionId: string; reason: 'idle_expired' | 'max_age_expired' },
): Promise<boolean> {
  const rows = await db.execute(sql`
    with ended as (
      update user_sessions set staff_ended_at = now(), staff_ended_reason = ${input.reason}
      where id = ${input.sessionId}::uuid and staff_ended_at is null
      returning id
    )
    insert into audit_log (actor_user_id, actor_role, action, entity, entity_id, after)
    select ${input.userId}::uuid, 'staff', 'auth.staff_session_expired', 'user_session', ended.id::text,
           ${JSON.stringify({ reason: input.reason })}::jsonb
    from ended
    on conflict (entity_id) where action = 'auth.staff_session_expired' do nothing
    returning id`);
  return rowsOf<{ id: unknown }>(rows).length > 0;
}
