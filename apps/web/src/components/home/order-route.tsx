import { CircleCheck, Compass, ShoppingCart, Truck } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { ButtonLink } from '../ui/button-link';
import { LocalLink } from '../ui/local-link';
import { Container } from '../ui/page-intro';
import { PublishedSetting } from '../site/published-setting';
import { QUOTES_AVAILABLE } from '@/lib/data-mode';

/** Rich-text tags for admin settings inside copy: the server prints the saved value (the demo: its island fills it in). */
const liveMinutes = (chunks: ReactNode) => <PublishedSetting setting="acceptMinutes" fallback={chunks} />;
const liveUnits = (chunks: ReactNode) => <PublishedSetting setting="bulkMinUnits" fallback={chunks} />;

const STOPS = [
  { n: 1, Icon: ShoppingCart },
  { n: 2, Icon: Compass },
  { n: 3, Icon: CircleCheck },
  { n: 4, Icon: Truck },
] as const;

/**
 * "How your order reaches you" (decision 2026-11-01, home polish): the routing flow that sets MechDost apart —
 * customer → MechDost checks availability → MechDost confirms within the timer → delivery (no shop shown, user 2026-11-22) — drawn as a dashed road
 * across a blueprint band. Server-only: no client JS.
 */
export function OrderRoute() {
  const t = useTranslations('home.route');
  return (
    <section aria-labelledby="route-title" className="pt-16">
      <Container>
        <div className="blueprint-grid overflow-hidden rounded-hero px-6 py-10 text-white tab:px-12 tab:py-14">
          <p className="eyebrow text-accent-light">{t('eyebrow')}</p>
          <h2
            id="route-title"
            className="mt-4 max-w-3xl font-heading text-[28px] tab:text-[36px] nav:text-[44px] leading-[1.08] font-extrabold tracking-[-0.03em]"
          >
            {t('title')}
          </h2>
          <p className="mt-4 max-w-2xl text-[15px] leading-relaxed text-hero-copy">{t('lead')}</p>

          <ol
            aria-label={t('stopsLabel')}
            className="card-rows relative mt-10 grid gap-8 [--card-gap:2rem] [--card-rows:4] nav:grid-cols-4 nav:gap-6 nav:[--card-gap:0px]"
          >
            {/* The road: vertical on phones, horizontal from 1024px, through the centre of each stop. */}
            <span
              aria-hidden="true"
              className="absolute top-7 bottom-7 left-7 border-l-2 border-dashed border-white/30 nav:right-[12%] nav:bottom-auto nav:left-[12%] nav:border-t-2 nav:border-l-0"
            />
            {STOPS.map(({ n, Icon }) => (
              <li
                key={n}
                className="relative grid grid-cols-[3.5rem_minmax(0,1fr)] gap-x-4 nav:grid-cols-1 nav:justify-items-center nav:text-center"
              >
                <span
                  aria-hidden="true"
                  className="row-span-4 grid size-14 place-items-center self-start rounded-full nav:row-span-1 bg-navy text-white ring-2 ring-white/30"
                >
                  <Icon className="size-6" strokeWidth={1.9} />
                </span>
                <span className="block text-xs font-extrabold text-accent-light tabular-nums nav:mt-4">
                  {String(n).padStart(2, '0')}
                </span>
                <h3 className="mt-1 font-heading text-lg font-bold">{t(`step${n}Title`)}</h3>
                <p className="mt-1 text-sm leading-relaxed text-hero-copy">
                  {t.rich(`step${n}Body`, { min: liveMinutes })}
                </p>
              </li>
            ))}
          </ol>

          <div className="mt-10 flex flex-wrap items-center gap-x-6 gap-y-3">
            <ButtonLink href="/shop" data-track="home_route_shop" className="min-h-12 px-6">
              {t('cta')}
            </ButtonLink>
            {QUOTES_AVAILABLE ? (
              <LocalLink
                href="/quotes/new"
                data-track="home_route_bulk"
                className="inline-flex min-h-11 items-center text-sm font-bold text-white underline-offset-4 hover:underline"
              >
                {t.rich('bulk', { min: liveUnits })}
              </LocalLink>
            ) : null}
          </div>
        </div>
      </Container>
    </section>
  );
}
