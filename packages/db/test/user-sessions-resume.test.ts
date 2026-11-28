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
  sessionStateByKey,
  startUserSession,
  type Tx,
} from '../src/repo';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';

/**
 * Password change and device resume (decision 2026-11-29, migrations 0119 and 0121). A change either keeps the other
 * devices (their rows are stamped with Firebase's `tokensValidAfterTime` of that change and may resume once) or ends
 * them. Security review 2026-11-29: (1) only rows that were still valid in Firebase just before the change are stamped,
 * (2) the token claim is a public session id, the resume secret never travels in a token.
 */
let db: TestDb;
const t = () => db as unknown as Tx;
let n = 0;
const device = { deviceKind: 'mobile', browser: 'chrome', os: 'android' } as const;
/** Firebase's boundary before the change under test: every row made now is newer than it. */
const PREV = new Date('2026-11-01T00:00:00.000Z');
const CHANGE = new Date('2026-11-29T10:00:00.000Z');
const change = (userId: string, currentSessionId: string | null, signOutOthers = false) =>
  recordPasswordChange(t(), {
    userId,
    currentSessionId,
    validAfter: CHANGE,
    prevValidAfter: PREV,
    signOutOthers,
  });

async function user() {
  n += 1;
  const [u] = await db
    .insert(s.users)
    .values({ firebaseUid: `res-${String(n)}`, phone: `+9198444000${String(n).padStart(2, '0')}` })
    .returning();
  return u!;
}
async function signIn(userId: string) {
  const { publicId, resumeKey } = await startUserSession(t(), { userId, device, place: null });
  const [r] = await db
    .select()
    .from(s.userSessions)
    .where(eq(s.userSessions.keyHash, hashSessionKey(resumeKey)));
  return { key: resumeKey, publicId, id: r!.id };
}
async function row(id: string) {
  const [r] = await db.select().from(s.userSessions).where(eq(s.userSessions.id, id));
  return r!;
}
const setRow = (id: string, v: Partial<typeof s.userSessions.$inferInsert>) =>
  db.update(s.userSessions).set(v).where(eq(s.userSessions.id, id));

beforeAll(async () => {
  ({ db } = await createTestDb());
});

describe('the public session id and the resume secret are different things (finding 2)', () => {
  it('a new row has a public id for the token claim and a hash of a separate secret; neither equals the other', async () => {
    const u = await user();
    const a = await signIn(u.id);
    const r = await row(a.id);
    expect(r.publicId).toBe(a.publicId);
    expect(r.keyHash).toBe(hashSessionKey(a.key));
    expect(a.publicId).not.toBe(a.key);
    expect(a.publicId).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(JSON.stringify(r)).not.toContain(a.key);
  });

  it('the claim finds the row by public id; the secret presented as a claim finds nothing', async () => {
    const u = await user();
    const a = await signIn(u.id);
    expect(await sessionStateByKey(t(), a.publicId)).toMatchObject({ id: a.id, userId: u.id });
    expect(await sessionStateByKey(t(), a.key)).toBeNull();
  });

  it('a legacy row (no public id, claim = the old raw key) keeps working as a claim but can never resume', async () => {
    const u = await user();
    const raw = 'L'.repeat(43);
    const [r] = await db
      .insert(s.userSessions)
      .values({
        userId: u.id,
        keyHash: hashSessionKey(raw),
        deviceKind: 'mobile',
        browser: 'chrome',
        os: 'android',
        survivesChangeAt: CHANGE,
      })
      .returning();
    expect(r!.publicId).toBeNull();
    expect(await sessionStateByKey(t(), raw)).toMatchObject({ id: r!.id });
    expect((await findSessionForResume(t(), raw)).kind).toBe('legacy');
    expect(await resumeSession(t(), { sessionId: r!.id, oldKey: raw, survivesChangeAt: CHANGE })).toBeNull();
  });
});

describe('recordPasswordChange', () => {
  it('keep: every live row that was valid before the change is stamped, nothing is revoked, one audit row and one event', async () => {
    const u = await user();
    const here = await signIn(u.id);
    const other = await signIn(u.id);
    const r = await change(u.id, here.id);
    expect(r).toEqual({ revokedOthers: 0, endedStale: 0 });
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

  it('a live row that Firebase already ended before the change (older than its boundary, never rotated or stamped) is NOT stamped: it is ended', async () => {
    const u = await user();
    const here = await signIn(u.id);
    const stale = await signIn(u.id); // e.g. survived a reset whose notice hook never ran
    await setRow(stale.id, { createdAt: new Date(PREV.getTime() - 3_600_000) });
    const r = await change(u.id, here.id);
    expect(r.endedStale).toBe(1);
    const x = await row(stale.id);
    expect(x.revokedReason).toBe('password_changed');
    expect(x.survivesChangeAt).toBeNull();
    expect(
      await resumeSession(t(), { sessionId: stale.id, oldKey: stale.key, survivesChangeAt: CHANGE }),
    ).toBeNull();
    expect((await findSessionForResume(t(), stale.key)).kind).toBe('revoked');
  });

  it("the caller's own row is stamped even when it predates the boundary (its token was just verified live)", async () => {
    const u = await user();
    const here = await signIn(u.id);
    await setRow(here.id, { createdAt: new Date(PREV.getTime() - 86_400_000) });
    await change(u.id, here.id);
    const x = await row(here.id);
    expect(x.revokedAt).toBeNull();
    expect(x.survivesChangeAt?.toISOString()).toBe(CHANGE.toISOString());
  });

  it('rows that survived the previous change (stamp equals the boundary) or resumed since (rotated at or after it) are stamped again', async () => {
    const u = await user();
    const here = await signIn(u.id);
    const kept = await signIn(u.id);
    const resumed = await signIn(u.id);
    const old = new Date(PREV.getTime() - 86_400_000);
    await setRow(kept.id, { createdAt: old, survivesChangeAt: PREV });
    await setRow(resumed.id, {
      createdAt: old,
      prevKeyHash: 'a'.repeat(64),
      rotatedAt: new Date(PREV.getTime() + 5_000),
    });
    const r = await change(u.id, here.id);
    expect(r.endedStale).toBe(0);
    for (const id of [kept.id, resumed.id]) {
      const x = await row(id);
      expect(x.revokedAt).toBeNull();
      expect(x.survivesChangeAt?.toISOString()).toBe(CHANGE.toISOString());
    }
  });

  it('sign out others: every other live row is revoked (password_changed), this device keeps its row and is stamped', async () => {
    const u = await user();
    const here = await signIn(u.id);
    const a = await signIn(u.id);
    const b = await signIn(u.id);
    const r = await change(u.id, here.id, true);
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
    await setRow(theirs.id, { createdAt: new Date(PREV.getTime() - 3_600_000) });
    await change(u.id, mine.id, true);
    const x = await row(theirs.id);
    expect(x.revokedAt).toBeNull();
    expect(x.survivesChangeAt).toBeNull();
  });
});

describe('resume', () => {
  it('a stamped row resumes once: the secret rotates (the public id does not), the stamp is spent, the old secret is remembered', async () => {
    const u = await user();
    const here = await signIn(u.id);
    const other = await signIn(u.id);
    await change(u.id, here.id);
    const found = await findSessionForResume(t(), other.key);
    expect(found).toMatchObject({
      kind: 'live',
      session: { id: other.id, userId: u.id, firebaseUid: u.firebaseUid, publicId: other.publicId },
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
    expect(next?.resumeKey).not.toBe(other.key);
    expect(next?.publicId).toBe(other.publicId);
    const x = await row(other.id);
    expect(x.keyHash).toBe(hashSessionKey(next!.resumeKey));
    expect(x.prevKeyHash).toBe(hashSessionKey(other.key));
    expect(x.publicId).toBe(other.publicId);
    expect(x.survivesChangeAt).toBeNull();
    expect(x.revokedAt).toBeNull();
    expect(
      await resumeSession(t(), { sessionId: other.id, oldKey: other.key, survivesChangeAt: CHANGE }),
    ).toBeNull();
    expect(
      await resumeSession(t(), { sessionId: other.id, oldKey: next!.resumeKey, survivesChangeAt: CHANGE }),
    ).toBeNull();
  });

  it('two resumes racing with one key have exactly one winner', async () => {
    const u = await user();
    const here = await signIn(u.id);
    const other = await signIn(u.id);
    await change(u.id, here.id);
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
    await change(u.id, here.id);
    const later = new Date(CHANGE.getTime() + 3_600_000);
    expect(
      await resumeSession(t(), { sessionId: other.id, oldKey: other.key, survivesChangeAt: later }),
    ).toBeNull();
  });

  it('a revoked row never resumes, and the lookup says unknown for a key that was never issued', async () => {
    const u = await user();
    const here = await signIn(u.id);
    const other = await signIn(u.id);
    await change(u.id, here.id);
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
    await change(u.id, here.id);
    const at = new Date('2026-11-29T10:05:00.000Z');
    await resumeSession(t(), { sessionId: other.id, oldKey: other.key, survivesChangeAt: CHANGE, now: at });
    const found = await findSessionForResume(t(), other.key);
    expect(found).toMatchObject({ kind: 'rotated', sessionId: other.id, userId: u.id });
    if (found.kind !== 'rotated') throw new Error('unreachable');
    expect(found.rotatedAt.toISOString()).toBe(at.toISOString());
  });

  it("rotateSessionKey gives this device a fresh secret and keeps its row and public id; a foreign user's id is not rotated", async () => {
    const u = await user();
    const v = await user();
    const mine = await signIn(u.id);
    const next = await rotateSessionKey(t(), { sessionId: mine.id, userId: u.id });
    expect(next).not.toBeNull();
    expect(next?.publicId).toBe(mine.publicId);
    expect((await row(mine.id)).keyHash).toBe(hashSessionKey(next!.resumeKey));
    expect(await rotateSessionKey(t(), { sessionId: mine.id, userId: v.id })).toBeNull();
  });

  it('rotating a legacy row upgrades it: it gets a public id and a secret', async () => {
    const u = await user();
    const raw = 'M'.repeat(43);
    const [r] = await db
      .insert(s.userSessions)
      .values({
        userId: u.id,
        keyHash: hashSessionKey(raw),
        deviceKind: 'mobile',
        browser: 'chrome',
        os: 'android',
      })
      .returning();
    const next = await rotateSessionKey(t(), { sessionId: r!.id, userId: u.id });
    expect(next?.publicId).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(await sessionStateByKey(t(), next!.publicId)).toMatchObject({ id: r!.id });
    expect(await sessionStateByKey(t(), raw)).toBeNull();
  });
});

describe('revokeSessionsPredatingChange (a reset that did not come through the change endpoint)', () => {
  it('ends live rows older than the change whose stamp is not that change; keeps stamped rows and rows made after it', async () => {
    const u = await user();
    const stamped = await signIn(u.id);
    const stale = await signIn(u.id);
    const fresh = await signIn(u.id);
    await setRow(stamped.id, { createdAt: new Date('2026-11-29T09:00:00Z'), survivesChangeAt: CHANGE });
    await setRow(stale.id, { createdAt: new Date('2026-11-29T09:00:00Z') });
    await setRow(fresh.id, { createdAt: new Date('2026-11-29T10:30:00Z') });
    const ended = await revokeSessionsPredatingChange(t(), u.id, CHANGE);
    expect(ended).toBe(1);
    expect((await row(stale.id)).revokedReason).toBe('password_changed');
    expect((await row(stamped.id)).revokedAt).toBeNull();
    expect((await row(fresh.id)).revokedAt).toBeNull();
  });
});
