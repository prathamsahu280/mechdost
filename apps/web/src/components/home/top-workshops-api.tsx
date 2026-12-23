import { getLocale, getTranslations } from 'next-intl/server';
import { formatPrice } from '@/lib/format';
import { fromPaise } from '@/lib/service-views';
import { fetchTopWorkshops } from '@/lib/workshops-api-source';
import { StarRating } from '../reviews/star-rating';
import { ButtonLink } from '../ui/button-link';
import { LocalLink } from '../ui/local-link';
import { Container, Eyebrow } from '../ui/page-intro';
import { MapPin, Van, Zap } from 'lucide-react';
import { vehicleKind } from '@/lib/picture-frame';
import { IconTile } from '../ui/icon-tile';

/**
 * Top-rated workshops of the region from the API (data mode `api`, Stream E): the region's bookable workshops ranked by
 * rating and review count. No workshops yet → one next action ("Find a workshop"); API unreachable → the section
 * is left out (the rest of the home page still renders). Server-only, no client JS.
 */
export async function TopWorkshopsApi({ region }: { region: string }) {
  const locale = await getLocale();
  const [top, t, finder, w] = await Promise.all([
    fetchTopWorkshops(locale),
    getTranslations('home.workshops'),
    getTranslations('finder'),
    getTranslations('workshop'),
  ]);
  if (top === null) return null;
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
          {top.length > 0 ? (
            <ButtonLink href="/workshops" variant="quiet" data-track="home_workshops_all">
              {t('viewAll')}
            </ButtonLink>
          ) : null}
        </div>
        {top.length === 0 ? (
          <div className="mt-6 rounded-card border border-line-card bg-surface p-6 shadow-card">
            <p className="text-ink">{w('api_homeEmpty', { region })}</p>
            <ButtonLink href="/workshops" data-track="home_workshops_empty" className="mt-4">
              {w('api_homeEmptyCta')}
            </ButtonLink>
          </div>
        ) : (
          <ul className="card-rows mt-6 grid gap-4 [--card-rows:5] tab:grid-cols-3">
            {top.map((ws) => {
              const from = fromPaise(ws.services);
              const rating = ws.ratingAvg;
              return (
                <li key={ws.slug}>
                  <article className="card-rows-item grid-cols-[auto_minmax(0,1fr)] gap-x-3 rounded-card border border-line-card bg-surface p-5 shadow-card">
                    <span className="row-span-2 self-start">
                      <IconTile
                        glyph={vehicleKind(
                          ws.vehicleTypes.includes('4W') ? '4W' : (ws.vehicleTypes[0] ?? '2W'),
                        )}
                        size="md"
                      />
                    </span>
                    <h3
                      data-row="title"
                      className="min-w-0 font-heading text-lg leading-snug font-extrabold text-ink"
                    >
                      <LocalLink href={`/workshops/${ws.slug}`} className="hover:underline">
                        {ws.name}
                      </LocalLink>
                    </h3>
                    <p data-row="body" className="col-start-2 flex items-center gap-1 text-sm text-muted">
                      <MapPin aria-hidden="true" className="size-3.5 shrink-0" />
                      {ws.area} · {ws.pincode}
                    </p>
                    {rating !== null && ws.ratingCount > 0 ? (
                      <p className="col-span-2 mt-4 flex items-center gap-2 text-sm">
                        <StarRating
                          rating={rating}
                          label={finder('rating', { rating: rating.toFixed(1), count: ws.ratingCount })}
                        />
                        <span aria-hidden="true" className="font-bold text-ink">
                          {rating.toFixed(1)}
                        </span>
                        <span aria-hidden="true" className="text-muted">
                          {t('reviews', { count: ws.ratingCount })}
                        </span>
                      </p>
                    ) : (
                      <p className="col-span-2 mt-4 text-sm font-bold text-success">
                        {ws.ratingCount > 0
                          ? finder('reviewsOnly', { count: ws.ratingCount })
                          : w('api_newOnMechdost')}
                      </p>
                    )}
                    <ul className="col-span-2 mt-3 flex flex-wrap content-start gap-2 text-[11px] font-bold">
                      <li className="rounded-lg bg-pill px-2 py-1 text-ink">{ws.vehicleTypes.join(' · ')}</li>
                      {ws.pickup ? (
                        <li className="rounded-lg bg-pill px-2 py-1 text-ink">
                          <Van aria-hidden="true" className="mr-1 inline size-3.5 align-[-0.2em]" />
                          {t('pickup')}
                        </li>
                      ) : null}
                      {ws.evBasic ? (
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
                      {from !== null ? (
                        <p className="text-sm font-bold text-ink">
                          {t('from', { price: formatPrice(from) })}
                        </p>
                      ) : (
                        <span />
                      )}
                      <ButtonLink
                        href={`/workshops/${ws.slug}`}
                        data-track={`home_workshop_${ws.slug}`}
                        className="min-h-11 px-4"
                      >
                        {finder('view')}
                      </ButtonLink>
                    </div>
                  </article>
                </li>
              );
            })}
          </ul>
        )}
      </Container>
    </section>
  );
}
