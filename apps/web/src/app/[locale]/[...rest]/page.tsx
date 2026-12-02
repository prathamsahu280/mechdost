import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import type { Locale } from '@/i18n/routing';

interface Props {
  params: Promise<{ locale: Locale }>;
}

/**
 * The tab title of the not-found page (audit 2026-12-02: it showed the home page's title). A nested `not-found.tsx`
 * cannot export metadata, so the catch-all that renders it names the page; Next adds `noindex` to every 404.
 */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'pages.notFound' });
  return { title: t('title'), description: t('body'), robots: { index: false, follow: false } };
}

/** Unknown paths under a locale render the localised not-found page (next-intl pattern). */
export default function CatchAll() {
  notFound();
}
