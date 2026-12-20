import { getTranslations } from 'next-intl/server';
import { ButtonLink } from '@/components/ui/button-link';
import { IconTile } from '@/components/ui/icon-tile';
import { LocalLink } from '@/components/ui/local-link';
import { Container } from '@/components/ui/page-intro';
import type { Locale } from '@/i18n/routing';
import { popularServices, publishedServiceTypes } from '@/lib/service-types';
import { SERVICE_ICONS } from './service-icon';

/**
 * Home: the six popular services as plain links into the Workshops tab (no client code). Nothing when the list cannot be
 * read, so there is never an empty heading. The admin's popular order and on/off decide what shows.
 */
export async function PopularServicesRow({ locale }: { locale: Locale }) {
  const list = await publishedServiceTypes(locale);
  const popular = list ? popularServices(list.services) : [];
  if (popular.length === 0) return null;
  const t = await getTranslations({ locale, namespace: 'serviceGrid' });
  return (
    <section aria-labelledby="home-services-title" className="mt-16">
      <Container>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2
              id="home-services-title"
              className="font-heading text-2xl font-extrabold text-ink tab:text-3xl"
            >
              {t('homeTitle')}
            </h2>
            <p className="mt-1 text-sm text-muted">{t('homeLead')}</p>
          </div>
          <ButtonLink href="/workshops" variant="quiet" arrow={false} data-track="home_services_view_all">
            {t('viewAll')}
          </ButtonLink>
        </div>
        <ul className="mt-5 grid grid-cols-3 gap-2.5 tab:grid-cols-6 tab:gap-3">
          {popular.map((s) => (
            <li key={s.key} className="min-w-0">
              <LocalLink
                href="/workshops"
                query={{ open: s.key }}
                data-track={`home_service_${s.key}`}
                className="press grid h-full min-h-[104px] content-start justify-items-center gap-2 rounded-tile border border-line-card bg-surface px-1 pt-3 pb-2.5 text-center shadow-card transition-shadow hover:shadow-card-hover"
              >
                <IconTile glyph={SERVICE_ICONS[s.icon]} tone={s.tone} size="md" />
                <span className="min-w-0 break-words hyphens-auto text-[12.5px] leading-tight font-semibold text-ink">
                  {s.name}
                </span>
              </LocalLink>
            </li>
          ))}
        </ul>
      </Container>
    </section>
  );
}
