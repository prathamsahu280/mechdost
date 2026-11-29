import { and, desc, eq } from 'drizzle-orm';
import {
  GARAGE_AI_CONSENT_PURPOSE,
  GARAGE_AI_NOTICE_VERSION,
  type GarageAiConsentDto,
} from '@mechdost/shared/garage';
import { consents } from '../schema';
import { recordServerEvent } from './events';
import type { Tx } from './orders';

/**
 * The separate "use AI on my vehicle records" consent (DPDP, decision 2026-11-29, purpose `garage_ai`). It reuses the
 * append-only `consents` log of Account -> Privacy: one row per change of answer (a repeated answer writes nothing),
 * the newest row is the answer, and never having been asked is "not granted" (opt-in). Withdrawal is effective at
 * once: `hasGarageAiConsent` is what every AI route asks before anything leaves for the model. The person's id comes
 * from the session, never from the request.
 */
async function latest(tx: Tx, userId: string) {
  const [row] = await tx
    .select({ granted: consents.granted, at: consents.createdAt, noticeVersion: consents.noticeVersion })
    .from(consents)
    .where(and(eq(consents.userId, userId), eq(consents.purpose, GARAGE_AI_CONSENT_PURPOSE)))
    .orderBy(desc(consents.createdAt), desc(consents.id))
    .limit(1);
  return row;
}

export async function getGarageAiConsent(db: Tx, userId: string): Promise<GarageAiConsentDto> {
  const row = await latest(db, userId);
  return {
    granted: row?.granted ?? false,
    at: row ? row.at.toISOString() : null,
    noticeVersion: row?.noticeVersion ?? null,
  };
}

/** Whether AI may read this person's vehicle records right now. */
export async function hasGarageAiConsent(db: Tx, userId: string): Promise<boolean> {
  return (await latest(db, userId))?.granted ?? false;
}

/** Give or withdraw the consent; answers the choice as it is now. */
export async function setGarageAiConsent(
  db: Tx,
  userId: string,
  granted: boolean,
): Promise<GarageAiConsentDto> {
  await db.transaction(async (tx) => {
    const current = await latest(tx, userId);
    if ((current?.granted ?? false) === granted && current !== undefined) return;
    // Withdrawing something never given is a no-op too (nothing to record).
    if (current === undefined && !granted) return;
    await tx.insert(consents).values({
      userId,
      purpose: GARAGE_AI_CONSENT_PURPOSE,
      granted,
      noticeVersion: GARAGE_AI_NOTICE_VERSION,
      source: 'garage_ask_tab',
    });
    await recordServerEvent(tx, 'consent_changed', {
      userId,
      props: { purpose: GARAGE_AI_CONSENT_PURPOSE, granted, noticeVersion: GARAGE_AI_NOTICE_VERSION },
    });
  });
  return getGarageAiConsent(db, userId);
}
