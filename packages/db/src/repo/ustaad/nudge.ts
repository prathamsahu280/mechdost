/**
 * The pop-up that comes by itself about the Mechanic Network (founder 2026-12-26; spec 23 § 4a-sexies): which one, if
 * any, this account may see now. Decided here only; the browser learns the kind and nothing else. Each showing is one
 * `audit_log` row (no table of its own, as for the workshop listing steps, 2026-12-25), counted under a lock so two
 * tabs cannot make three showings four.
 */
import { and, desc, eq, sql } from 'drizzle-orm';
import { nudgeDue, type MechanicNudgeKind } from '@mechdost/shared/ustaad/nudge';
import { auditLog } from '../../schema';
import { mechanicFormPerson } from '../mechanic-form';
import type { Tx } from '../orders';
import { ustaadVisitorOf } from './visitor';

const ENTITY = 'mechanic_nudge';
const actionOf = (kind: MechanicNudgeKind) => `${ENTITY}.${kind}`;

async function shownAt(tx: Tx, userId: string, kind: MechanicNudgeKind): Promise<Date[]> {
  const rows = await tx
    .select({ at: auditLog.createdAt })
    .from(auditLog)
    .where(
      and(eq(auditLog.entity, ENTITY), eq(auditLog.entityId, userId), eq(auditLog.action, actionOf(kind))),
    )
    .orderBy(desc(auditLog.createdAt))
    .limit(10);
  return rows.map((r) => r.at);
}

export async function mechanicNudgeFor(
  tx: Tx,
  actor: { userId: string },
  now: Date = new Date(),
): Promise<MechanicNudgeKind | null> {
  if (await ustaadVisitorOf(tx, actor.userId))
    return nudgeDue(await shownAt(tx, actor.userId, 'visitor_join'), now) ? 'visitor_join' : null;
  if (await mechanicFormPerson(tx, actor.userId))
    return nudgeDue(await shownAt(tx, actor.userId, 'mechanic_form'), now) ? 'mechanic_form' : null;
  return null;
}

/** Records a showing, only when that pop-up is still due (a second tab or a replayed call adds nothing). */
export async function recordMechanicNudgeShown(
  db: Tx,
  actor: { userId: string },
  kind: MechanicNudgeKind,
  now: Date = new Date(),
): Promise<boolean> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`${ENTITY}:${actor.userId}`}, 0))`);
    if ((await mechanicNudgeFor(tx, actor, now)) !== kind) return false;
    await tx.insert(auditLog).values({
      actorUserId: actor.userId,
      actorRole: 'user',
      action: actionOf(kind),
      entity: ENTITY,
      entityId: actor.userId,
      after: { kind },
      createdAt: now,
    });
    return true;
  });
}
