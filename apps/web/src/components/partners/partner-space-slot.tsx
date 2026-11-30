import { getLocale, getMessages } from 'next-intl/server';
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
  const [messages, locale] = await Promise.all([getMessages(), getLocale()]);
  // The whole `home.partnerSpace` group (plain strings; `title` keeps its {name}, the island fills in the name).
  const copy = messages.home.partnerSpace;
  return (
    <div className={`pp-in ${className}`}>
      <PartnerSpace copy={copy} locale={locale} surface={surface} heading={heading} />
    </div>
  );
}
