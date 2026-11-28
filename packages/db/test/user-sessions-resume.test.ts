import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  events,
  findSessionForResume,
  hashSessionKey,
  recordPasswordChange,
  resumeSession,
  revokeSessionById,
  revokeSessionsPredatingChange,
  rotateSessionKey,
  startUserSession,
  type Tx,
} from '../src/repo';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';

/**
 * Password change and device resume (decision 2026-11-29, migration 0119). A change either keeps the other devices
 * (their rows are stamped with Firebase's `tokensValidAfterTime` of that change and may resume once) or ends them.
 */
let db: TestDb;
const t = () => db as unknown as Tx;
let n = 0;
const device = { deviceKind: 'mobile', browser: 'chrome', os: 'android' } as const;
const CHANGE = new Date('2026-11-29T10:00:00.000Z');

async function user() {
  n += 1;
  const [u] = await db
    .insert(s.users)
    .values({ firebaseUid: `res-${String(n)}`, phone: `+9198444000${String(n).padStart(2, '0')}` })
    .returning();
  return u!;
}
async function signIn(userId: string) {
  const key = await startUserSession(t(), { userId, device, place: null });
  const [r] = await db
    .select()
    .from(s.userSessions)
    .where(eq(s.userSessions.keyHash, hashSessionKey(key)));
  return { key, id: r!.id };
}
async function row(id: string) {
  const [r] = await db.select().from(s.userSessions).where(eq(s.userSessions.id, id));
  return r!;
}

beforeAll(async () => {
  ({ db } = await createTestDb());
});

describe('recordPasswordChange', () => {
  it('keep: every live row is stamped with the change, nothing is revoked, and one audit row and one event are written', async () => {
    const u = await user();
    const here = await signIn(u.id);
    const other = await signIn(u.id);
    const r = await recordPasswordChange(t(), {
      userId: u.id,
      currentSessionId: here.id,
      validAfter: CHANGE,
      signOutOthers: false,
    });
    expect(r).toEqual({ revokedOthers: 0 });
    for (const id of [here.id, other.id]) {
      const x = await row(id);
      expect(x.revokedAt).toBeNull();
      expect(x.survivesChangeAt?.toISOString()).toBe(CHANGE.toISOString());
    }
    const audits = await db.select().from(s.auditLog).where(eq(s.auditLog.action, 'auth.password_changed'));
    expect(audits.filter((a) => a.entityId === u.id)).toHaveLength(1);
    expect(JSON.stringify(audits)).not.toMatch(/password"/i);
    const logged = await db.select().from(events).where(eq(events.event, 'account_password_changed'));
    expect(logged.filter((e) => e.userId === u.id)).toHaveLength(1);
    expect(logged.find((e) => e.userId === u.id)?.props).toEqual({ signOutOthers: false });
  });

  it('sign out others: every other live row is revoked (password_changed), this device keeps its row and is stamped', async () => {
    const u = await user();
    const here = await signIn(u.id);
    const a = await signIn(u.id);
    const b = await signIn(u.id);
    const r = await recordPasswordChange(t(), {
      userId: u.id,
      currentSessionId: here.id,
      validAfter: CHANGE,
      signOutOthers: true,
    });
    expect(r.revokedOthers).toBe(2);
    for (const id of [a.id, b.id]) {
      const x = await row(id);
      expect(x.revokedReason).toBe('password_changed');
      expect(x.survivesChangeAt).toBeNull();
    }
    expect((await row(here.id)).revokedAt).toBeNull();
    expect((await row(here.id)).survivesChangeAt?.toISOString()).toBe(CHANGE.toISOString());
  });

  it("never touches another person's rows", async () => {
    const u = await user();
    const v = await user();
    const mine = await signIn(u.id);
    const theirs = await signIn(v.id);
    await recordPasswordChange(t(), {
      userId: u.id,
      currentSessionId: mine.id,
      validAfter: CHANGE,
      signOutOthers: true,
    });
    const x = await row(theirs.id);
    expect(x.revokedAt).toBeNull();
    expect(x.survivesChangeAt).toBeNull();
  });
});

describe('resume', () => {
  it('a stamped row resumes once: the key rotates, the stamp is spent, the old key is remembered', async () => {
    const u = await user();
    const here = await signIn(u.id);
    const other = await signIn(u.id);
    await recordPasswordChange(t(), {
      userId: u.id,
      currentSessionId: here.id,
      validAfter: CHANGE,
      signOutOthers: false,
    });
    const found = await findSessionForResume(t(), other.key);
    expect(found).toMatchObject({
      kind: 'live',
      session: { id: other.id, userId: u.id, firebaseUid: u.firebaseUid },
    });
    if (found.kind !== 'live') throw new Error('unreachable');
    expect(found.session.survivesChangeAt?.toISOString()).toBe(CHANGE.toISOString());
    const next = await resumeSession(t(), {
      sessionId: other.id,
      oldKey: other.key,
      survivesChangeAt: CHANGE,
      now: new Date('2026-11-29T10:05:00.000Z'),
    });
    expect(next).not.toBeNull();
    expect(next).not.toBe(other.key);
    const x = await row(other.id);
    expect(x.keyHash).toBe(hashSessionKey(next!));
    expect(x.prevKeyHash).toBe(hashSessionKey(other.key));
    expect(x.survivesChangeAt).toBeNull();
    expect(x.revokedAt).toBeNull();
    // The same key cannot be used twice, and the spent stamp stops a second resume with the new key.
    expect(
      await resumeSession(t(), { sessionId: other.id, oldKey: other.key, survivesChangeAt: CHANGE }),
    ).toBeNull();
    expect(
      await resumeSession(t(), { sessionId: other.id, oldKey: next!, survivesChangeAt: CHANGE }),
    ).toBeNull();
  });

  it('two resumes racing with one key have exactly one winner', async () => {
    const u = await user();
    const here = await signIn(u.id);
    const other = await signIn(u.id);
    await recordPasswordChange(t(), {
      userId: u.id,
      currentSessionId: here.id,
      validAfter: CHANGE,
      signOutOthers: false,
    });
    const results = await Promise.all([
      resumeSession(t(), { sessionId: other.id, oldKey: other.key, survivesChangeAt: CHANGE }),
      resumeSession(t(), { sessionId: other.id, oldKey: other.key, survivesChangeAt: CHANGE }),
    ]);
    expect(results.filter((r) => r !== null)).toHaveLength(1);
  });

  it('a stamp that no longer matches Firebase (a later change or revoke) does not resume', async () => {
    const u = await user();
    const here = await signIn(u.id);
    const other = await signIn(u.id);
    await recordPasswordChange(t(), {
      userId: u.id,
      currentSessionId: here.id,
      validAfter: CHANGE,
      signOutOthers: false,
    });
    const later = new Date(CHANGE.getTime() + 3_600_000);
    expect(
      await resumeSession(t(), { sessionId: other.id, oldKey: other.key, survivesChangeAt: later }),
    ).toBeNull();
  });

  it('a revoked row never resumes, and the lookup says unknown for a key that was never issued', async () => {
    const u = await user();
    const here = await signIn(u.id);
    const other = await signIn(u.id);
    await recordPasswordChange(t(), {
      userId: u.id,
      currentSessionId: here.id,
      validAfter: CHANGE,
      signOutOthers: false,
    });
    expect(await revokeSessionById(t(), other.id, 'password_changed')).toBe(true);
    expect(await revokeSessionById(t(), other.id, 'password_changed')).toBe(false);
    expect(
      await resumeSession(t(), { sessionId: other.id, oldKey: other.key, survivesChangeAt: CHANGE }),
    ).toBeNull();
    expect((await findSessionForResume(t(), other.key)).kind).toBe('revoked');
    expect((await findSessionForResume(t(), 'x'.repeat(43))).kind).toBe('unknown');
  });

  it('an old key shows up as rotated, with when (replay detection)', async () => {
    const u = await user();
    const here = await signIn(u.id);
    const other = await signIn(u.id);
    await recordPasswordChange(t(), {
      userId: u.id,
      currentSessionId: here.id,
      validAfter: CHANGE,
      signOutOthers: false,
    });
    const at = new Date('2026-11-29T10:05:00.000Z');
    await resumeSession(t(), { sessionId: other.id, oldKey: other.key, survivesChangeAt: CHANGE, now: at });
    const found = await findSessionForResume(t(), other.key);
    expect(found).toMatchObject({ kind: 'rotated', sessionId: other.id, userId: u.id });
    if (found.kind !== 'rotated') throw new Error('unreachable');
    expect(found.rotatedAt.toISOString()).toBe(at.toISOString());
  });

  it("rotateSessionKey gives this device a fresh key and keeps its row; a foreign user's id is not rotated", async () => {
    const u = await user();
    const v = await user();
    const mine = await signIn(u.id);
    const next = await rotateSessionKey(t(), { sessionId: mine.id, userId: u.id });
    expect(next).not.toBeNull();
    expect((await row(mine.id)).keyHash).toBe(hashSessionKey(next!));
    expect(await rotateSessionKey(t(), { sessionId: mine.id, userId: v.id })).toBeNull();
  });
});

describe('revokeSessionsPredatingChange (a reset that did not come through the change endpoint)', () => {
  it('ends live rows older than the change whose stamp is not that change; keeps stamped rows and rows made after it', async () => {
    const u = await user();
    const stamped = await signIn(u.id);
    const stale = await signIn(u.id);
    const fresh = await signIn(u.id);
    await db
      .update(s.userSessions)
      .set({ createdAt: new Date('2026-11-29T09:00:00Z') })
      .where(eq(s.userSessions.id, stamped.id));
    await db
      .update(s.userSessions)
      .set({ createdAt: new Date('2026-11-29T09:00:00Z') })
      .where(eq(s.userSessions.id, stale.id));
    await db
      .update(s.userSessions)
      .set({ createdAt: new Date('2026-11-29T10:30:00Z') })
      .where(eq(s.userSessions.id, fresh.id));
    await db
      .update(s.userSessions)
      .set({ survivesChangeAt: CHANGE })
      .where(eq(s.userSessions.id, stamped.id));
    const ended = await revokeSessionsPredatingChange(t(), u.id, CHANGE);
    expect(ended).toBe(1);
    expect((await row(stale.id)).revokedReason).toBe('password_changed');
    expect((await row(stamped.id)).revokedAt).toBeNull();
    expect((await row(fresh.id)).revokedAt).toBeNull();
  });
});
