import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { NotFoundView } from '@/components/site/not-found-view';

/** Its own tab title (audit 2026-12-02: it showed the home page's title); Next adds noindex to every 404. */
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations({ locale: await getLocale(), namespace: 'pages.notFound' });
  return { title: t('title'), description: t('body') };
}

export default function NotFound() {
  return <NotFoundView />;
}
