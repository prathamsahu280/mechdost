import { and, eq, inArray } from 'drizzle-orm';
import { waCampaignReached } from '../schema';
import type { Tx } from './orders';
import { numberIndex } from './optout-key';

/**
 * Who got a campaign message, by a keyed code instead of the number (spec 10 "Never twice"; spec 13). The entry is made in the transaction
 * that queues the message, and its primary key (group, number) is what makes a second one impossible: from another campaign, from another
 * version of the message, at the same moment, or a year after the list was deleted. It is taken back only with a message that certainly
 * never went out (`takeBack`).
 */
const PURPOSE = 'wa_campaign';

/** True = this message is the first of its group for the number, and the entry stands. */
export async function claimNumber(
  tx: Tx,
  onceGroup: string,
  phone: string,
  recipientId: string,
): Promise<boolean> {
  const made = await tx
    .insert(waCampaignReached)
    .values({ onceGroup, numberIndex: numberIndex(phone, PURPOSE), recipientId })
    .onConflictDoNothing()
    .returning({ recipientId: waCampaignReached.recipientId });
  return made.length > 0;
}

/** Which of these numbers have an entry in the group. */
export async function reachedBefore(
  tx: Tx,
  onceGroup: string,
  phones: readonly string[],
): Promise<Set<string>> {
  if (phones.length === 0) return new Set();
  const phoneOf = new Map(phones.map((p) => [numberIndex(p, PURPOSE), p]));
  const rows = await tx
    .select({ index: waCampaignReached.numberIndex })
    .from(waCampaignReached)
    .where(
      and(
        eq(waCampaignReached.onceGroup, onceGroup),
        inArray(waCampaignReached.numberIndex, [...phoneOf.keys()]),
      ),
    );
  return new Set(rows.flatMap((r) => phoneOf.get(r.index) ?? []));
}
