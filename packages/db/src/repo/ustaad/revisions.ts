/**
 * Earlier versions of an edited post, question or answer (founder 2026-12-01, Q-U-MINE1): read-only, for staff (the
 * moderation report detail, `GET /admin/ustaad/moderation/reports/{code}`). Kept apart from `edit.ts` so moderation can
 * import it without a cycle.
 */
import { and, asc, eq } from 'drizzle-orm';
import type { ContentRevision, UstaadEditableKind } from '@mechdost/shared/ustaad/dto/edit';
import { ustaadContentRevisions } from '../../schema';
import type { Tx } from '../orders';

/** Every earlier version of an item, oldest first, for staff (the API route is staff-only). */
export async function listUstaadContentRevisions(
  db: Tx,
  kind: UstaadEditableKind,
  id: string,
): Promise<ContentRevision[]> {
  const rows = await db
    .select()
    .from(ustaadContentRevisions)
    .where(and(eq(ustaadContentRevisions.entityType, kind), eq(ustaadContentRevisions.entityId, id)))
    .orderBy(asc(ustaadContentRevisions.revisionNo));
  return rows.map((r) => ({
    revisionNo: r.revisionNo,
    editedAt: r.createdAt.toISOString(),
    title: r.title,
    body: r.body,
    bodyOriginal: r.bodyOriginal,
    fixSymptom: r.fixSymptom,
    fixCause: r.fixCause,
    fixFix: r.fixFix,
    pollOptions: r.pollOptions,
    screen: r.screen === 'hold' ? 'hold' : 'ok',
  }));
}
