import { useLocale, useTranslations } from 'next-intl';
import { localizeWorkshop } from '@/demo/i18n/localize';
import { DEMO_WORKSHOPS, fromPricePaise } from '@/demo/workshops';
import { formatPrice } from '@/lib/format';
import { StarRating } from '../reviews/star-rating';
import { HideIfSuspended } from '../site/hide-if-suspended';
import { ButtonLink } from '../ui/button-link';
import { LocalLink } from '../ui/local-link';
import { Container, Eyebrow } from '../ui/page-intro';
import { DATA_MODE } from '@/lib/data-mode';
import { TopWorkshopsApi } from './top-workshops-api';
import { MapPin, Van, Zap } from 'lucide-react';
import { vehicleKind } from '@/lib/picture-frame';
import { IconTile } from '../ui/icon-tile';

/** Top-rated workshops: from the API in real data mode (Stream E), else the demo data. Server-only. */
export function TopWorkshops({ region }: { region: string }) {
  return DATA_MODE === 'api' ? <TopWorkshopsApi region={region} /> : <DemoTopWorkshops region={region} />;
}

/** Top-rated workshops (demo data; the API ranks by rating × review count per region). Server-only. */
function DemoTopWorkshops({ region }: { region: string }) {
  const t = useTranslations('home.workshops');
  const finder = useTranslations('finder');
  const locale = useLocale();
  const top = DEMO_WORKSHOPS.toSorted((a, b) => b.rating - a.rating || b.reviews - a.reviews)
    .slice(0, 3)
    .map((w) => localizeWorkshop(w, locale));
  return (
    <section aria-labelledby="top-workshops" className="pt-16">
      <Container>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <Eyebrow>{t('eyebrow', { region })}</Eyebrow>
            <h2
              id="top-workshops"
              className="mt-4 font-heading text-[26px] tab:text-[30px] nav:text-[36px] font-extrabold tracking-[-0.03em] text-ink"
            >
              {t('title')}
            </h2>
          </div>
          <ButtonLink href="/workshops" variant="quiet" data-track="home_workshops_all">
            {t('viewAll')}
          </ButtonLink>
        </div>
        <ul className="card-rows mt-6 grid gap-4 [--card-rows:5] tab:grid-cols-3">
          {top.map((w) => (
            <HideIfSuspended key={w.slug} kind="workshop" slug={w.slug}>
              <li>
                <article className="card-rows-item grid-cols-[auto_minmax(0,1fr)] gap-x-3 rounded-card border border-line-card bg-surface p-5 shadow-card">
                  <span className="row-span-2 self-start">
                    <IconTile
                      glyph={vehicleKind(w.vehicles.includes('4W') ? '4W' : (w.vehicles[0] ?? '2W'))}
                      size="md"
                    />
                  </span>
                  <h3
                    data-row="title"
                    className="min-w-0 font-heading text-lg leading-snug font-extrabold text-ink"
                  >
                    <LocalLink href={`/workshops/${w.slug}`} className="hover:underline">
                      {w.name}
                    </LocalLink>
                  </h3>
                  <p data-row="body" className="col-start-2 flex items-center gap-1 text-sm text-muted">
                    <MapPin aria-hidden="true" className="size-3.5 shrink-0" />
                    {w.area} · {w.pincode}
                  </p>
                  <p className="col-span-2 mt-4 flex items-center gap-2 text-sm">
                    <StarRating
                      rating={w.rating}
                      label={finder('rating', { rating: w.rating.toFixed(1), count: w.reviews })}
                    />
                    <span aria-hidden="true" className="font-bold text-ink">
                      {w.rating.toFixed(1)}
                    </span>
                    <span aria-hidden="true" className="text-muted">
                      {t('reviews', { count: w.reviews })}
                    </span>
                  </p>
                  <ul className="col-span-2 mt-3 flex flex-wrap content-start gap-2 text-[11px] font-bold">
                    <li className="rounded-lg bg-pill px-2 py-1 text-ink">{w.vehicles.join(' · ')}</li>
                    {w.pickup ? (
                      <li className="rounded-lg bg-pill px-2 py-1 text-ink">
                        <Van aria-hidden="true" className="mr-1 inline size-3.5 align-[-0.2em]" />
                        {t('pickup')}
                      </li>
                    ) : null}
                    {w.ev ? (
                      <li className="rounded-lg bg-pill px-2 py-1 text-ink">
                        <Zap aria-hidden="true" className="mr-1 inline size-3.5 align-[-0.2em]" />
                        {t('ev')}
                      </li>
                    ) : null}
                  </ul>
                  <div
                    data-row="foot"
                    className="col-span-2 flex flex-wrap items-center justify-between gap-3 self-end pt-5"
                  >
                    <p className="text-sm font-bold text-ink">
                      {t('from', { price: formatPrice(fromPricePaise(w)) })}
                    </p>
                    <ButtonLink
                      href={`/workshops/${w.slug}`}
                      data-track={`home_workshop_${w.slug}`}
                      className="min-h-11 px-4"
                    >
                      {finder('view')}
                    </ButtonLink>
                  </div>
                </article>
              </li>
            </HideIfSuspended>
          ))}
        </ul>
      </Container>
    </section>
  );
}
