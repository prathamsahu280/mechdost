import { SEND_UNKNOWN } from '@mechdost/shared/whatsapp-campaign';
import { and, desc, eq, gt, inArray, isNotNull, isNull, or, sql } from 'drizzle-orm';
import { notificationOutbox, users, waCampaignRecipients } from '../schema';
import { recordServerEvent } from './events';
import { setMarketingOff } from './marketing-optout';
import type { Tx } from './orders';
import { rowsOf } from './sql-rows';

/**
 * A STOP and the campaigns (spec 10 "STOP"). What keeps the promise is the number's own entry (`marketing-optout.ts`), read before every
 * message; this keeps the lists honest: who still waits leaves them now, and the campaign that reached the person counts the STOP.
 */
const ANSWER_DAYS = 30;

export async function markCampaignStop(
  tx: Tx,
  input: { phone: string; at: Date; reason: string },
): Promise<void> {
  const optedOut = { status: 'opted_out', reason: input.reason, optedOutAt: input.at };
  const waiting = await tx
    .update(waCampaignRecipients)
    .set(optedOut)
    .where(
      and(
        eq(waCampaignRecipients.phone, input.phone),
        inArray(waCampaignRecipients.status, ['pending', 'queued']),
      ),
    )
    .returning({ outboxId: waCampaignRecipients.outboxId });
  const messages = waiting.flatMap((r) => (r.outboxId ? [r.outboxId] : []));
  // A message a sender already holds stays: the check right before the send finds the STOP.
  if (messages.length > 0)
    await tx
      .delete(notificationOutbox)
      .where(
        and(
          inArray(notificationOutbox.id, messages),
          eq(notificationOutbox.status, 'pending'),
          isNull(notificationOutbox.claimedAt),
        ),
      );
  // The answer to the last campaign message this number got.
  await tx.execute(sql`
    update wa_campaign_recipients set status = 'opted_out', reason = ${input.reason}, opted_out_at = ${input.at.toISOString()}::timestamptz
    where id = (
      select id from wa_campaign_recipients
      where phone = ${input.phone} and status in ('sent', 'delivered', 'read')
        and sent_at > ${new Date(input.at.getTime() - ANSWER_DAYS * 86_400_000).toISOString()}::timestamptz
      order by sent_at desc limit 1)`);
}

/** The language of the last campaign message this number got in the last 30 days, also one that went out a minute ago; null = none. */
export async function lastCampaignMessage(
  db: Tx,
  input: { phone: string; now: Date },
): Promise<'en' | 'hi' | null> {
  const since = new Date(input.now.getTime() - ANSWER_DAYS * 86_400_000);
  const [last] = await db
    .select({ language: waCampaignRecipients.language })
    .from(waCampaignRecipients)
    .where(
      and(
        eq(waCampaignRecipients.phone, input.phone),
        isNotNull(waCampaignRecipients.outboxId),
        gt(waCampaignRecipients.queuedAt, since),
        or(
          inArray(waCampaignRecipients.status, ['queued', 'sent', 'delivered', 'read', 'opted_out']),
          // Nobody knows whether they got it, so they may be answering it.
          and(eq(waCampaignRecipients.status, 'failed'), eq(waCampaignRecipients.reason, SEND_UNKNOWN)),
        ),
      ),
    )
    .orderBy(desc(waCampaignRecipients.queuedAt))
    .limit(1);
  return last ? (last.language === 'hi' ? 'hi' : 'en') : null;
}

async function hasAccount(tx: Tx, phone: string): Promise<boolean> {
  const [u] = await tx
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.phone, phone), isNull(users.deletedAt)))
    .limit(1);
  return u !== undefined;
}

export async function recordMarketingStop(
  tx: Tx,
  phone: string,
  source: 'reply' | 'meta_switch' | 'meta_error',
): Promise<void> {
  await recordServerEvent(tx, 'wa_marketing_stopped', {
    props: { source, known: await hasAccount(tx, phone) },
  });
}

/**
 * WhatsApp's own switch "stop offers from this business" (Meta's `user_preferences` webhook): the same as a STOP. Switched on again there
 * is not read: a yes to us is given on our site, where the consent is recorded.
 */
export async function stopMarketingFromMeta(db: Tx, input: { phone: string; at: Date }): Promise<void> {
  await db.transaction(async (tx) => {
    await setMarketingOff(tx, input.phone, input.at);
    await markCampaignStop(tx, { ...input, reason: 'stopped_in_whatsapp' });
    await recordMarketingStop(tx, input.phone, 'meta_switch');
  });
}

/** Numbers that blocked us or stopped our marketing, as Meta's error codes say. */
export async function stopMarketingAfterErrors(tx: Tx, phones: readonly string[], at: Date): Promise<void> {
  for (const phone of phones) {
    await setMarketingOff(tx, phone, at);
    await recordMarketingStop(tx, phone, 'meta_error');
  }
}

/** Which of these numbers are known: an account, or an application of any kind. */
export async function knownNumbers(
  tx: Tx,
  phones: readonly string[],
): Promise<{ accounts: Map<string, string>; applicants: Set<string> }> {
  if (phones.length === 0) return { accounts: new Map(), applicants: new Set() };
  const list = sql.join(
    phones.map((p) => sql`${p}`),
    sql`, `,
  );
  const accounts = rowsOf<{ phone: string; id: string }>(
    await tx.execute(sql`select phone, id from users where phone in (${list}) and deleted_at is null`),
  );
  const applicants = rowsOf<{ phone: string }>(
    await tx.execute(sql`select distinct phone from partner_applications where phone in (${list})`),
  );
  return {
    accounts: new Map(accounts.map((a) => [a.phone, a.id])),
    applicants: new Set(applicants.map((a) => a.phone)),
  };
}
