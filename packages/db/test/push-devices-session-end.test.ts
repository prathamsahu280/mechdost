/**
 * Push stops with the sign-in (bug 2026-12-25: a staff notice arrived on a signed-out browser). The rows of
 * `push_devices` are not linked to a sign-in, so the server ends them only where no browser of the person stays signed
 * in: sign out of all devices, a removed staff role, a password reset. Where some browser stays signed in, it would keep
 * showing "on" without getting anything; there the browser that lost its sign-in stops push itself.
 */
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  blockCustomer,
  grantRole,
  hashSessionKey,
  livePushTokens,
  recordPasswordChange,
  registerPushDevice,
  revokeAllUserSessions,
  revokeOtherUserSessions,
  revokeSessionsPredatingChange,
  revokeStaffRole,
  revokeUserSession,
  startUserSession,
  syncRbacCatalogue,
  type Tx,
} from '../src/repo';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
const t = () => db as unknown as Tx;
let n = 0;
const CHANGE = new Date('2026-12-20T10:00:00.000Z');
const BEFORE = new Date('2026-12-20T09:00:00.000Z');
const AFTER = new Date('2026-12-20T10:05:00.000Z');

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  await syncRbacCatalogue(t());
});
afterAll(async () => {
  await client.close();
});

async function person(): Promise<string> {
  n += 1;
  const [u] = await db
    .insert(s.users)
    .values({ firebaseUid: `push-end-${String(n)}`, phone: `+9198222000${String(n).padStart(2, '0')}` })
    .returning();
  return u!.id;
}
/** Turns push on in one browser; `seen` is when that was. */
async function pushOn(userId: string, seen?: Date): Promise<string> {
  n += 1;
  const token = `token-session-end-${String(n).padStart(8, '0')}`;
  const { id } = await registerPushDevice(t(), userId, { token, locale: 'en', uaFamily: 'chrome' }, 10);
  if (seen) await db.update(s.pushDevices).set({ lastSeenAt: seen }).where(eq(s.pushDevices.id, id));
  return token;
}
async function signIn(userId: string, at: Date = BEFORE): Promise<string> {
  const { resumeKey } = await startUserSession(t(), {
    userId,
    device: { deviceKind: 'mobile', browser: 'chrome', os: 'android' },
    place: null,
  });
  const [r] = await db
    .update(s.userSessions)
    .set({ createdAt: at })
    .where(eq(s.userSessions.keyHash, hashSessionKey(resumeKey)))
    .returning();
  return r!.id;
}
const live = async (userId: string) => (await livePushTokens(t(), userId)).map((d) => d.token);

describe('no browser stays signed in: every push device of the person ends', () => {
  it('sign out of all devices, and nobody else’s', async () => {
    const me = await person();
    const other = await person();
    await signIn(me);
    await pushOn(me);
    await pushOn(me);
    const theirs = await pushOn(other);
    expect(await revokeAllUserSessions(t(), me, 'self_all')).toBe(1);
    expect(await live(me)).toEqual([]);
    expect(await live(other)).toEqual([theirs]);
  });

  it('also for a person whose sign-ins are older than the device list (no session rows)', async () => {
    const me = await person();
    await pushOn(me);
    expect(await revokeAllUserSessions(t(), me, 'self_all')).toBe(0);
    expect(await live(me)).toEqual([]);
  });

  it('both or neither: a change that is rolled back leaves the sign-ins and push as they were', async () => {
    const me = await person();
    const session = await signIn(me);
    const token = await pushOn(me);
    await expect(
      db.transaction(async (tx) => {
        await revokeAllUserSessions(tx, me, 'self_all');
        throw new Error('later step failed');
      }),
    ).rejects.toThrow('later step failed');
    expect(await live(me)).toEqual([token]);
    const [row] = await db.select().from(s.userSessions).where(eq(s.userSessions.id, session));
    expect(row?.revokedAt).toBeNull();
  });

  it('a removed staff role', async () => {
    const boss = await person();
    const staff = await person();
    await grantRole(t(), { userId: boss, role: 'super_admin', grantedBy: null });
    await grantRole(t(), { userId: staff, role: 'support_agent', grantedBy: boss });
    const [grant] = await db.select().from(s.userRoles).where(eq(s.userRoles.userId, staff));
    await pushOn(staff);
    const bossToken = await pushOn(boss);
    await revokeStaffRole(t(), { actorUserId: boss, grantId: grant!.id, reason: 'left the team' });
    expect(await live(staff)).toEqual([]);
    expect(await live(boss)).toEqual([bossToken]);
  });

  it('a password reset: what was turned on before it ends, what was turned on after it stays', async () => {
    const me = await person();
    await signIn(me);
    await pushOn(me, BEFORE);
    const again = await pushOn(me, AFTER);
    expect(await revokeSessionsPredatingChange(t(), me, CHANGE)).toBe(1);
    expect(await live(me)).toEqual([again]);
  });

  it('a password reset after which the person has signed in again', async () => {
    const me = await person();
    await signIn(me);
    await signIn(me, AFTER);
    await pushOn(me, BEFORE);
    await revokeSessionsPredatingChange(t(), me, CHANGE);
    expect(await live(me)).toEqual([]);
  });
});

describe('some browser stays signed in: push is left to the browsers', () => {
  it('a password changed inside the account, also when the "password changed" call follows it', async () => {
    for (const signOutOthers of [false, true]) {
      const me = await person();
      const current = await signIn(me);
      await signIn(me);
      const token = await pushOn(me, BEFORE);
      await recordPasswordChange(t(), {
        userId: me,
        currentSessionId: current,
        validAfter: CHANGE,
        prevValidAfter: new Date('2026-12-01T00:00:00.000Z'),
        signOutOthers,
      });
      await revokeSessionsPredatingChange(t(), me, CHANGE);
      expect(await live(me)).toEqual([token]);
    }
  });

  it('one other device or all the others signed out from the device list', async () => {
    const me = await person();
    const current = await signIn(me);
    const other = await signIn(me);
    await signIn(me);
    const token = await pushOn(me);
    await revokeUserSession(t(), { userId: me, sessionId: other, currentSessionId: current });
    await revokeOtherUserSessions(t(), { userId: me, currentSessionId: current });
    expect(await live(me)).toEqual([token]);
  });

  it('a full block: it ends no sign-in, and it can be lifted or run out by itself', async () => {
    const staff = await person();
    const me = await person();
    const token = await pushOn(me);
    await blockCustomer(t(), {
      userId: me,
      level: 'full',
      reasonCode: 'cod_refused',
      note: null,
      endsAt: null,
      staffUserId: staff,
    });
    expect(await live(me)).toEqual([token]);
  });
});

describe('turning push on needs a sign-in that is still live', () => {
  const token = 'token-session-end-late-registration';
  const register = (userId: string, sessionId: string | null) =>
    registerPushDevice(t(), userId, { token, locale: 'en', uaFamily: 'chrome' }, 10, sessionId);

  it('an ended sign-in and somebody else’s write nothing; a live one does', async () => {
    const me = await person();
    const other = await person();
    const ended = await signIn(me);
    await revokeUserSession(t(), { userId: me, sessionId: ended, currentSessionId: null });
    await expect(register(me, ended)).rejects.toMatchObject({ status: 401, code: 'SESSION_ENDED' });
    await expect(register(me, await signIn(other))).rejects.toMatchObject({ code: 'SESSION_ENDED' });
    expect(await live(me)).toEqual([]);
    await register(me, await signIn(me));
    expect(await live(me)).toEqual([token]);
  });

  /**
   * Whoever ends the sign-in at the same moment has to wait for the registration, and then ends the new device with it. The test
   * database has one connection, so it cannot show the waiting; it can show the lock that causes it: Postgres writes the
   * transaction that locked a row last into the row's `xmax`; only reading the row does not change it.
   */
  it('holds a lock on the sign-in until the registration is written', async () => {
    const me = await person();
    const session = await signIn(me);
    const lockedBy = async (tx: Pick<TestDb, 'select'>) => {
      const [row] = await tx
        .select({ xmax: sql<string>`${s.userSessions}.xmax::text` })
        .from(s.userSessions)
        .where(eq(s.userSessions.id, session));
      return row?.xmax;
    };
    await db.transaction(async (tx) => {
      const before = await lockedBy(tx);
      expect(await lockedBy(tx)).toBe(before);
      await registerPushDevice(tx, me, { token, locale: 'en', uaFamily: 'chrome' }, 10, session);
      expect(await lockedBy(tx)).not.toBe(before);
    });
  });
});
