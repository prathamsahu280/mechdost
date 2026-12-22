import { and, eq } from 'drizzle-orm';
import { screenTextSignals, type ScreenLists, type ScreenSignal } from '@mechdost/shared/ustaad/moderation';
import { ustaadWordLists } from '../../schema';
import type { Tx } from '../orders';

/** The admin word lists behind the automatic first pass; apart from `moderation.ts` so the staff alerts can read them too. */
async function activeWords(tx: Tx, list: 'banned' | 'scam_phrase' | 'link_domain'): Promise<string[]> {
  const rows = await tx
    .select({ phrase: ustaadWordLists.phrase })
    .from(ustaadWordLists)
    .where(and(eq(ustaadWordLists.list, list), eq(ustaadWordLists.active, true)));
  return rows.map((r) => r.phrase);
}

export async function activeUstaadScreenLists(tx: Tx): Promise<ScreenLists> {
  const [banned, scamPhrases, linkDomains] = await Promise.all([
    activeWords(tx, 'banned'),
    activeWords(tx, 'scam_phrase'),
    activeWords(tx, 'link_domain'),
  ]);
  return { banned, scamPhrases, linkDomains };
}

/**
 * The words of a held post an alert quotes: normally `shown`; the original behind "see original" when it is the original that
 * the filter stopped (it has a signal the shown words lack), so staff read what was caught and not the harmless version.
 */
export async function heldPostQuote(
  tx: Tx,
  shown: string | null,
  original: string | null,
): Promise<string | null> {
  if (!original || original === shown) return shown;
  const lists = await activeUstaadScreenLists(tx);
  const seen = new Set<ScreenSignal>(screenTextSignals(shown ?? '', lists));
  const caught = screenTextSignals(original, lists).some((x) => x !== 'link' && !seen.has(x));
  return caught || !shown ? original : shown;
}
