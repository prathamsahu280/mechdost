import { and, eq, inArray, isNull } from 'drizzle-orm';
import type { Actor } from '@mechdost/shared/state';
import { waCampaignMachine, type CampaignStatus } from '@mechdost/shared/state/wa-campaign';
import type { CampaignEventKind, CampaignReason } from '@mechdost/shared/whatsapp-campaign';
import { campaignReasonWords } from '@mechdost/shared/whatsapp-meta';
import { auditLog, notificationOutbox, waCampaignEvents, waCampaignRecipients, waCampaigns } from '../schema';
import { ConflictError } from './errors';
import { recordServerEvent } from './events';
import { queueStaffNotice } from './notices';
import type { Tx } from './orders';

/**
 * Every change of a campaign's status (spec 10 "Campaigns"; spec 14). One door: the machine says whether the move is legal, a conditional
 * UPDATE on status and version makes it, and in the same transaction what waits in the outbox comes back, the history, the audit log and
 * the event are written, and the owners hear of it when nobody pressed a button.
 */
export type Campaign = typeof waCampaigns.$inferSelect;

export interface MoveInput {
  to: CampaignStatus;
  now: Date;
  /** Needed for `paused` and `stopped`. */
  reason?: CampaignReason;
  /** The code behind the reason, for example `meta_131048`. */
  code?: string | null;
  /** The staff member who pressed; null = the system. */
  staffUserId: string | null;
}

/** A line of history, codes and counts only. */
export async function recordCampaignEvent(
  tx: Tx,
  campaignId: string,
  e: {
    kind: CampaignEventKind;
    from?: string | null;
    to?: string | null;
    reason?: string | null;
    code?: string | null;
    batch?: number;
    count?: number;
    staffUserId?: string | null;
  },
): Promise<void> {
  await tx.insert(waCampaignEvents).values({
    campaignId,
    kind: e.kind,
    fromStatus: e.from ?? null,
    toStatus: e.to ?? null,
    reason: e.reason ?? null,
    code: e.code ?? null,
    batchNo: e.batch ?? null,
    count: e.count ?? null,
    actorUserId: e.staffUserId ?? null,
  });
}

/** Back on the list: as if it had never been in a batch. */
const BACK_TO_PENDING = {
  status: 'pending',
  reason: null,
  batchNo: null,
  outboxId: null,
  queuedAt: null,
} as const;

/**
 * Takes back every message of the campaign that waits in the outbox and that no sender holds. The outbox row goes, so that the person can be
 * queued again under the same key: it was never sent (a row waits only before its first try or after Meta refused it). The list is locked
 * before the outbox, as a STOP does it (`markCampaignStop`), so the two never wait for each other.
 */
async function releaseWaiting(tx: Tx, campaignId: string): Promise<void> {
  const queued = await tx
    .select({ outboxId: waCampaignRecipients.outboxId })
    .from(waCampaignRecipients)
    .where(and(eq(waCampaignRecipients.campaignId, campaignId), eq(waCampaignRecipients.status, 'queued')))
    .orderBy(waCampaignRecipients.id)
    .for('update');
  const ids = queued.flatMap((r) => (r.outboxId ? [r.outboxId] : []));
  if (ids.length === 0) return;
  const waiting = await tx
    .select({ id: notificationOutbox.id })
    .from(notificationOutbox)
    .where(
      and(
        inArray(notificationOutbox.id, ids),
        eq(notificationOutbox.status, 'pending'),
        isNull(notificationOutbox.claimedAt),
      ),
    )
    .orderBy(notificationOutbox.id)
    .for('update');
  await releaseRows(
    tx,
    waiting.map((r) => r.id),
  );
}

async function releaseRows(tx: Tx, outboxIds: string[]): Promise<void> {
  if (outboxIds.length === 0) return;
  await tx
    .update(waCampaignRecipients)
    .set(BACK_TO_PENDING)
    .where(and(inArray(waCampaignRecipients.outboxId, outboxIds), eq(waCampaignRecipients.status, 'queued')));
  await tx.delete(notificationOutbox).where(inArray(notificationOutbox.id, outboxIds));
}

/** The one row a sender holds goes back on the list; false = somebody else holds it by now. */
export async function releaseClaimed(tx: Tx, row: { id: string; claimToken: string }): Promise<boolean> {
  const mine = await tx
    .select({ id: notificationOutbox.id })
    .from(notificationOutbox)
    .where(
      and(
        eq(notificationOutbox.id, row.id),
        eq(notificationOutbox.claimToken, row.claimToken),
        eq(notificationOutbox.status, 'pending'),
      ),
    )
    .for('update');
  await releaseRows(
    tx,
    mine.map((r) => r.id),
  );
  return mine.length > 0;
}

/** Nobody of an ended campaign is still to go. */
export async function skipPending(tx: Tx, campaignId: string): Promise<void> {
  await tx
    .update(waCampaignRecipients)
    .set({ status: 'skipped', reason: 'campaign_stopped' })
    .where(and(eq(waCampaignRecipients.campaignId, campaignId), eq(waCampaignRecipients.status, 'pending')));
}

/** Moves the campaign as it was read; `STALE_CAMPAIGN` when it changed since. Throws when the machine does not allow it. */
export async function applyMove(tx: Tx, c: Campaign, m: MoveInput): Promise<Campaign> {
  const from = c.status as CampaignStatus;
  const actor: Actor = m.staffUserId === null ? 'system' : 'admin';
  waCampaignMachine.assert(from, m.to, actor);
  const ends = waCampaignMachine.isTerminal(m.to);
  const reason = m.reason ?? null;
  const code = m.code ?? null;
  const [moved] = await tx
    .update(waCampaigns)
    .set({
      status: m.to,
      reason,
      reasonCode: code,
      heldDailyLimit: false,
      ...(from === 'ready' && m.to === 'sending' ? { startedAt: m.now, startedBy: m.staffUserId } : {}),
      // Whoever resumes has seen what failed so far.
      ...(from === 'paused' && m.to === 'sending' ? { resumedAfterBatch: c.batches } : {}),
      ...(ends ? { endedAt: m.now } : {}),
    })
    .where(and(eq(waCampaigns.id, c.id), eq(waCampaigns.status, from), eq(waCampaigns.version, c.version)))
    .returning();
  if (!moved)
    throw new ConflictError('Someone else changed this campaign; reload and try again', 'STALE_CAMPAIGN');
  if (m.to === 'paused' || m.to === 'stopped') await releaseWaiting(tx, c.id);
  if (m.to === 'stopped') await skipPending(tx, c.id);
  await recordCampaignEvent(tx, c.id, {
    kind: 'moved',
    from,
    to: m.to,
    reason,
    code,
    staffUserId: m.staffUserId,
  });
  await tx.insert(auditLog).values({
    actorUserId: m.staffUserId,
    actorRole: m.staffUserId === null ? 'system' : 'staff',
    action: `wa_campaign.${m.to}`,
    entity: 'wa_campaign',
    entityId: c.id,
    before: { status: from },
    after: { status: m.to, reason, code },
  });
  await recordServerEvent(tx, 'wa_campaign_moved', {
    userId: m.staffUserId,
    props: { campaignId: c.id, from, to: m.to, reason, code },
  });
  // It stopped by itself: whoever can start one hears it. A forgotten list that ended is no news.
  if (m.staffUserId === null && reason !== null && reason !== 'idle')
    await queueStaffNotice(tx, {
      kind: 'staff.campaign_paused',
      cityId: null,
      entityId: c.id,
      version: moved.version,
      params: (locale) => ({ campaign: c.title, reason: campaignReasonWords(reason, locale) }),
    });
  return moved;
}

/** The campaign row, locked for this transaction. */
export async function lockCampaign(tx: Tx, id: string): Promise<Campaign | null> {
  const [c] = await tx.select().from(waCampaigns).where(eq(waCampaigns.id, id)).limit(1).for('update');
  return c ?? null;
}

/** Pauses every campaign that sends: Meta said something about the account or the number itself. Returns how many. */
export async function pauseAllCampaigns(
  db: Tx,
  input: { reason: CampaignReason; code: string | null; now: Date },
): Promise<number> {
  return db.transaction(async (tx) => {
    const running = await tx
      .select()
      .from(waCampaigns)
      .where(and(eq(waCampaigns.status, 'sending'), isNull(waCampaigns.endedAt)))
      .orderBy(waCampaigns.id)
      .for('update');
    for (const c of running)
      await applyMove(tx, c, {
        to: 'paused',
        reason: input.reason,
        code: input.code,
        now: input.now,
        staffUserId: null,
      });
    return running.length;
  });
}
