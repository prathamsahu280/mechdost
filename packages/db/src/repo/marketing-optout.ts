import { and, desc, eq, gt, inArray, lte, sql } from 'drizzle-orm';
import { PRICE_ALERTS_CONSENT_PURPOSE } from '@mechdost/shared/engagement';
import { campaignTemplate } from '@mechdost/shared/whatsapp-campaign';
import { isWhatsAppTemplateKey, WHATSAPP_TEMPLATES, type WhatsAppLocale } from '@mechdost/shared/whatsapp';
import { whatsAppTemplateCategory } from '@mechdost/shared/whatsapp-meta';
import { consents, whatsappOptouts } from '../schema';
import { getWhatsAppTemplateStatuses } from './notification-admin';
import { numberIndex } from './optout-key';
import type { Tx } from './orders';

/**
 * No more offers and invites on WhatsApp for a number (2026-12-25; spec 10 "STOP"). Kept in the number's own entry of `whatsapp_optouts`
 * (a keyed index, never the number), so it holds for somebody without an account and for every campaign to come.
 *
 * Two answers in one entry: `off` is "STOP NOTIFICATIONS", which silences everything, and `marketing_off_at` is since when the person
 * wants no marketing. A bare STOP sets only the second: updates about their own order go on (founder 2026-12-15).
 *
 * The two gates that ask are `queueWhatsApp` (when a message is queued) and `whatsAppRowStillWanted` (right before Meta is called). Without
 * the index key both throw `NumberIndexKeyMissing` and nothing goes out.
 */
export interface NumberStance {
  off: boolean;
  marketingOffAt: Date | null;
}

export async function numberStance(tx: Tx, phone: string): Promise<NumberStance> {
  const [row] = await tx
    .select({ off: whatsappOptouts.off, marketingOffAt: whatsappOptouts.marketingOffAt })
    .from(whatsappOptouts)
    .where(eq(whatsappOptouts.numberIndex, numberIndex(phone)))
    .limit(1);
  return row ?? { off: false, marketingOffAt: null };
}

/** The same for many numbers with one read; a number that never said anything is not in the map. */
export async function numberStances(tx: Tx, phones: readonly string[]): Promise<Map<string, NumberStance>> {
  if (phones.length === 0) return new Map();
  const phoneOf = new Map(phones.map((p) => [numberIndex(p), p]));
  const rows = await tx
    .select({
      index: whatsappOptouts.numberIndex,
      off: whatsappOptouts.off,
      marketingOffAt: whatsappOptouts.marketingOffAt,
    })
    .from(whatsappOptouts)
    .where(inArray(whatsappOptouts.numberIndex, [...phoneOf.keys()]));
  return new Map(
    rows.flatMap(({ index, ...stance }) => {
      const phone = phoneOf.get(index);
      return phone === undefined ? [] : [[phone, stance] as const];
    }),
  );
}

/**
 * Since `at` this number wants no marketing. The later time wins, so a message delivered late cannot move it back. A new entry says nothing
 * about updates: `off` false, decided "never", so that any real choice about them, however old, still counts.
 */
export async function setMarketingOff(tx: Tx, phone: string, at: Date): Promise<void> {
  await tx
    .insert(whatsappOptouts)
    .values({ numberIndex: numberIndex(phone), off: false, decidedAt: new Date(0), marketingOffAt: at })
    .onConflictDoUpdate({
      target: whatsappOptouts.numberIndex,
      // greatest() leaves out a missing value.
      set: { marketingOffAt: sql`greatest(${whatsappOptouts.marketingOffAt}, excluded.marketing_off_at)` },
    });
}

/** "START OFFERS" at `at`: offers again, unless a later STOP stands. Nothing changes about updates. True = there was a STOP to lift. */
export async function liftMarketingOff(tx: Tx, phone: string, at: Date): Promise<boolean> {
  const lifted = await tx
    .update(whatsappOptouts)
    .set({ marketingOffAt: null })
    .where(and(eq(whatsappOptouts.numberIndex, numberIndex(phone)), lte(whatsappOptouts.marketingOffAt, at)))
    .returning({ id: whatsappOptouts.numberIndex });
  return lifted.length > 0;
}

/** Marketing by our list or by what Meta bills it as (Meta changed the welcomes, 2026-12-16). An unknown template counts as marketing. */
async function isMarketing(tx: Tx, templateKey: string, locale: WhatsAppLocale): Promise<boolean> {
  if (!isWhatsAppTemplateKey(templateKey)) return true;
  if (WHATSAPP_TEMPLATES[templateKey].category === 'marketing' || campaignTemplate(templateKey)) return true;
  const live = await getWhatsAppTemplateStatuses(tx);
  return whatsAppTemplateCategory(live?.categories, templateKey, locale) === 'marketing';
}

/** Said yes after the STOP: to offers, or, for a price or stock alert, to those alerts. The newest answer counts. */
async function agreedAfter(tx: Tx, userId: string, templateKey: string, since: Date): Promise<boolean> {
  const purpose = templateKey.startsWith('alert.') ? PRICE_ALERTS_CONSENT_PURPOSE : 'marketing';
  const [row] = await tx
    .select({ granted: consents.granted })
    .from(consents)
    .where(and(eq(consents.userId, userId), eq(consents.purpose, purpose), gt(consents.createdAt, since)))
    .orderBy(desc(consents.createdAt), desc(consents.id))
    .limit(1);
  return row?.granted === true;
}

/** Must this message stay home because the number said STOP? Costs nothing for the numbers that never did. */
export async function marketingRefused(
  tx: Tx,
  stance: NumberStance,
  message: { templateKey: string; locale: WhatsAppLocale; userId: string | null },
): Promise<boolean> {
  if (stance.marketingOffAt === null) return false;
  if (!(await isMarketing(tx, message.templateKey, message.locale))) return false;
  return (
    message.userId === null ||
    !(await agreedAfter(tx, message.userId, message.templateKey, stance.marketingOffAt))
  );
}

/** Does this number want no marketing? */
export async function marketingOptedOut(tx: Tx, phone: string): Promise<boolean> {
  const { off, marketingOffAt } = await numberStance(tx, phone);
  return off || marketingOffAt !== null;
}
