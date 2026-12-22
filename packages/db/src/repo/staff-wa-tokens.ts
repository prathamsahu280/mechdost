import { createHash, randomBytes } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import {
  STAFF_WA_TOKEN_TTL_HOURS,
  type StaffWaActionName,
  type StaffWaResult,
} from '@mechdost/shared/staff-wa';
import { staffWhatsappActionEvents, staffWhatsappActions } from '../schema';
import type { Tx } from './orders';

/**
 * Issuing and logging staff WhatsApp action tokens (the tap handler is `staff-wa-actions.ts`; kept apart so the alert
 * fan-out does not pull in the routing and application code). See that file for the security model.
 */

/** Sender hash: the first 16 hex of SHA-256 of the WhatsApp number (rate limit per phone without keeping the number). */
export const senderHashOf = (digits: string): string =>
  createHash('sha256').update(digits).digest('hex').slice(0, 16);

export interface IssuedStaffAction {
  id: string;
  nonce: string;
  /** Epoch seconds the token expires at (also the signed `exp`). */
  expSeconds: number;
}

/** Issues one token row for a staff alert, in the transaction that queues the alert. */
export async function issueStaffAction(
  tx: Tx,
  input: {
    staffId: string;
    action: StaffWaActionName;
    entityId: string;
    entityVersion: number;
    shopId: string | null;
  },
): Promise<IssuedStaffAction> {
  const nonce = randomBytes(12).toString('base64url');
  const expiresAt = new Date(Date.now() + STAFF_WA_TOKEN_TTL_HOURS * 3_600_000);
  const [row] = await tx
    .insert(staffWhatsappActions)
    .values({
      nonce,
      staffId: input.staffId,
      action: input.action,
      entityId: input.entityId,
      entityVersion: input.entityVersion,
      shopId: input.shopId,
      expiresAt,
    })
    .returning({ id: staffWhatsappActions.id });
  if (!row) throw new Error('staff action insert returned no row');
  return { id: row.id, nonce, expSeconds: Math.floor(expiresAt.getTime() / 1000) };
}

/** Removes a token that was issued but whose alert was not queued (a gate said no, or the dedupe key was already queued). */
export async function withdrawStaffAction(tx: Tx, id: string): Promise<void> {
  await tx
    .delete(staffWhatsappActions)
    .where(and(eq(staffWhatsappActions.id, id), eq(staffWhatsappActions.status, 'issued')));
}

/**
 * Closes every unused button of an item because the alert no longer matches it (a held post was edited or deleted by its
 * author): a later tap answers "changed". A button being tapped at this moment is skipped, never waited for: that tap reads the
 * item's version itself, and waiting here could deadlock with it.
 */
export async function closeStaffActions(tx: Tx, entityId: string): Promise<void> {
  await tx
    .update(staffWhatsappActions)
    .set({ status: 'rejected', resultCode: 'changed', usedAt: sql`now()` })
    .where(
      sql`${staffWhatsappActions.id} in (select a.id from staff_whatsapp_actions a
        where a.entity_id = ${entityId} and a.status = 'issued' for update skip locked)`,
    );
}

/** Appends one row to the history (an issued token, or a tap with its result). */
export async function logStaffWaEvent(
  tx: Tx,
  input: {
    senderHash: string;
    kind: 'issued' | 'tap';
    result?: StaffWaResult;
    actionId?: string | null;
    staffId?: string | null;
    props?: Record<string, unknown>;
  },
): Promise<void> {
  await tx.insert(staffWhatsappActionEvents).values({
    senderHash: input.senderHash,
    kind: input.kind,
    result: input.result ?? null,
    actionId: input.actionId ?? null,
    staffId: input.staffId ?? null,
    props: input.props ?? {},
  });
}
