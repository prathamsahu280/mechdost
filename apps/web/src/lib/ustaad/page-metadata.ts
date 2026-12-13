import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import type { Locale } from '@/i18n/routing';
import { publishedUstaadAccess } from '@/lib/site-config-content';

/** Keys of `ustaad.pageTitles` in the locale files. */
export type UstaadPageTitleKey =
  | 'ask'
  | 'askNew'
  | 'create'
  | 'area'
  | 'discover'
  | 'jobs'
  | 'jobsNew'
  | 'job'
  | 'leaderboard'
  | 'learn'
  | 'myLocation'
  | 'me'
  | 'myPosts'
  | 'myReactions'
  | 'standing'
  | 'workshop'
  | 'messages'
  | 'conversation'
  | 'month'
  | 'network'
  | 'orders'
  | 'post'
  | 'question'
  | 'saved'
  | 'services'
  | 'tag'
  | 'profile'
  | 'welcome';

const ROBOTS = { index: false, follow: false } as const;

/**
 * Tab title of a network page: "<page> · <network name>" in the viewer's language (the site template adds
 * "· MechDost"). Founder 2026-12-13: these pages used to show the homepage title. While the network is only in the
 * staff preview the network's name is left out of the title, because the gate shows "page not found" to people who may
 * not see it (same rule as the network home).
 */
export function ustaadPageMetadata(key: UstaadPageTitleKey) {
  return async function generateMetadata({
    params,
  }: {
    params: Promise<{ locale: Locale }>;
  }): Promise<Metadata> {
    const { locale } = await params;
    const [access, titles, shell] = await Promise.all([
      publishedUstaadAccess(),
      getTranslations({ locale, namespace: 'ustaad.pageTitles' }),
      getTranslations({ locale, namespace: 'ustaad.shell' }),
    ]);
    // Staff preview: the page word alone, no network name (it is not public yet, but staff still need distinct tabs).
    const title = access === 'open' ? `${titles(key)} · ${shell('brand')}` : titles(key);
    return { title, robots: ROBOTS };
  };
}
