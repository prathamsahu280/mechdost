import { getLocale, getTranslations } from 'next-intl/server';
import { partnerSpaceCopy } from '@/lib/partner-space';
import { PartnerSpace } from './partner-space';

/**
 * Server half of "Your partner space" (founder 2026-12-01): reads the copy on the server and renders the client island
 * inside a `.pp-in` slot that only shows for a partner (`html[data-partner]`, set before first paint). The pitch it
 * replaces carries `.pp-out`. `heading="h1"` where the block is the page's main heading (/partners).
 */
export async function PartnerSpaceSlot({
  surface,
  className = '',
  heading = 'h2',
}: {
  surface: string;
  className?: string;
  heading?: 'h1' | 'h2';
}) {
  const [t, locale] = await Promise.all([getTranslations('home.partnerSpace'), getLocale()]);
  // Plain strings through the translator (raw messages are precompiled); `title` keeps its {name} for the island.
  const copy = partnerSpaceCopy((key, values) =>
    // PARTNER_SPACE_KEYS is unit-tested against both locale files.
    t(key as Parameters<typeof t>[0], values),
  );
  return (
    <div className={`pp-in ${className}`}>
      <PartnerSpace copy={copy} locale={locale} surface={surface} heading={heading} />
    </div>
  );
}
