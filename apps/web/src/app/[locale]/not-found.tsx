import type { Metadata } from 'next';
import { useTranslations } from 'next-intl';
import { getLocale, getTranslations } from 'next-intl/server';
import { ButtonLink } from '@/components/ui/button-link';
import { Container, EmptyState } from '@/components/ui/page-intro';

/** Its own tab title (audit 2026-12-02: it showed the home page's title); Next adds noindex to every 404. */
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations({ locale: await getLocale(), namespace: 'pages.notFound' });
  return { title: t('title'), description: t('body') };
}

export default function NotFound() {
  const t = useTranslations('pages.notFound');
  return (
    <Container className="py-16">
      <h1 className="font-heading text-[clamp(30px,3.4vw,44px)] font-extrabold tracking-[-0.03em] text-ink">
        {t('title')}
      </h1>
      <div className="mt-8">
        <EmptyState
          body={t('body')}
          action={
            <ButtonLink href="/" data-track="not_found_home">
              {t('action')}
            </ButtonLink>
          }
        />
      </div>
    </Container>
  );
}
