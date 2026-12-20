import { getTranslations } from 'next-intl/server';
import { SERVICE_TYPE_GROUPS } from '@mechdost/shared/service-types-core';
import type { PublicServiceType } from '@mechdost/shared/service-types';
import { IconTile } from '@/components/ui/icon-tile';
import { ServiceGridController } from './service-grid-controller';
import { SERVICE_ICONS } from './service-icon';
import { ServiceSheet } from './service-sheet';

/** The vehicle class a tile is limited to (`data-only`), or none when it covers both. */
const only = (s: Pick<PublicServiceType, 'vehicleTypes'>) =>
  s.vehicleTypes.length === 1 ? s.vehicleTypes[0] : undefined;

/**
 * The services block of the Workshops tab (founder 2026-12-20, option E), rendered on the server: the bike / car switch,
 * six big popular tiles, the "Not sure what is wrong?" strip, then "All services" as four group chips over a compact tile
 * set. Everything for both vehicle classes is in the markup and CSS (`data-vehicle`, `[data-only]`) shows the chosen one,
 * so the only client code is `ServiceGridController` (clicks, the remembered choice, the address): the JS budget of the
 * Workshops tab (spec 16) holds. A tile opens its sheet; the sheet's one action narrows the finder below to that service
 * and vehicle through `?service=&vehicle=`. No prices on a tile.
 */
export async function ServiceGrid({
  services,
  shine,
  locale,
}: {
  services: readonly PublicServiceType[];
  shine: boolean;
  locale: string;
}) {
  const t = await getTranslations({ locale: locale === 'hi' ? 'hi' : 'en', namespace: 'serviceGrid' });
  const popular = services
    .filter((s) => s.popularOrder !== null)
    .sort((a, b) => (a.popularOrder ?? 0) - (b.popularOrder ?? 0));
  // A group chip is shown for the vehicle classes that have a service in it; it is hidden for the others.
  const groups = SERVICE_TYPE_GROUPS.map((g) => {
    const list = services.filter((s) => s.group === g);
    const classes = (['2W', '4W'] as const).filter((v) => list.some((s) => s.vehicleTypes.includes(v)));
    return { g, list, only: classes.length === 1 ? classes[0] : undefined, any: classes.length > 0 };
  }).filter((x) => x.any);
  return (
    <section
      id="services"
      aria-labelledby="services-title"
      data-shine={shine ? 'on' : 'off'}
      data-vehicle="2W"
      className="scroll-mt-28"
    >
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h2 id="services-title" className="font-heading text-2xl font-extrabold text-ink">
            {t('title')}
          </h2>
          <p className="mt-1 text-sm text-muted">{t('lead')}</p>
        </div>
        <div role="group" aria-label={t('vehicleLabel')} className="inline-flex rounded-pill bg-pill p-1">
          {(['2W', '4W'] as const).map((v) => (
            <button
              key={v}
              type="button"
              data-service-vehicle={v}
              aria-pressed={v === '2W'}
              className="press min-h-11 rounded-pill px-5 text-sm font-bold text-ink transition-colors hover:bg-surface aria-pressed:bg-navy aria-pressed:text-white"
            >
              {t(v === '2W' ? 'vehicle2W' : 'vehicle4W')}
            </button>
          ))}
        </div>
      </div>

      <ul aria-label={t('popularLabel')} className="mt-5 grid grid-cols-2 gap-3 tab:grid-cols-3 tab:gap-4">
        {popular.map((s, i) => (
          <li key={s.key} data-only={only(s)} className="min-w-0">
            <Tile service={s} big position={i} surface="workshops" />
          </li>
        ))}
      </ul>

      <div className="mt-4 flex items-center gap-3 rounded-card bg-navy p-4 text-white">
        <div className="min-w-0 flex-1">
          <p className="font-heading text-base font-extrabold">{t('notSureTitle')}</p>
          <p className="mt-0.5 text-sm text-white/80">{t('notSureBody')}</p>
        </div>
        <button
          type="button"
          data-service-describe
          data-track="services_not_sure"
          className="press inline-flex min-h-11 shrink-0 items-center rounded-button bg-accent-button px-4 text-sm font-bold text-white hover:bg-accent-button-hover"
        >
          {t('notSureCta')}
        </button>
      </div>

      <div className="mt-8">
        <h3 className="font-heading text-lg font-extrabold text-ink">{t('allTitle')}</h3>
        <div
          role="group"
          aria-label={t('groupsLabel')}
          className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] tab:mx-0 tab:flex-wrap tab:px-0"
        >
          {groups.map(({ g, only: o }, i) => (
            <button
              key={g}
              type="button"
              data-service-group={g}
              data-only={o}
              aria-pressed={i === 0}
              className="press min-h-11 shrink-0 rounded-pill border border-input-border bg-surface px-4 text-sm font-bold whitespace-nowrap text-ink transition-colors hover:bg-pill aria-pressed:border-navy aria-pressed:bg-navy aria-pressed:text-white"
            >
              {t(`group_${g}`)}
            </button>
          ))}
        </div>
        {groups.map(({ g, list }, gi) => (
          <ul
            key={g}
            data-service-panel={g}
            hidden={gi !== 0}
            className="mt-3 grid grid-cols-3 gap-2.5 tab:grid-cols-4 nav:grid-cols-5"
          >
            {list.map((s, i) => (
              <li key={s.key} data-only={only(s)} className="min-w-0">
                <Tile service={s} position={i} surface="workshops_all" />
              </li>
            ))}
          </ul>
        ))}
      </div>

      {services.map((s) => (
        <ServiceSheet key={s.key} service={s} />
      ))}
      <ServiceGridController />
    </section>
  );
}

function Tile({
  service,
  big = false,
  position,
  surface,
}: {
  service: PublicServiceType;
  big?: boolean;
  position: number;
  surface: 'workshops' | 'workshops_all';
}) {
  return (
    <button
      type="button"
      data-service-open={service.key}
      data-position={position}
      data-surface={surface}
      data-popular={service.popularOrder !== null ? '1' : '0'}
      aria-haspopup="dialog"
      className={`press group grid h-full w-full content-start justify-items-center rounded-tile border border-line-card bg-surface text-center transition-shadow hover:shadow-card-hover ${
        big ? 'min-h-[124px] gap-2.5 px-2 pt-4 pb-3.5 shadow-card' : 'min-h-[104px] gap-2 px-1 pt-3 pb-2.5'
      }`}
    >
      <IconTile glyph={SERVICE_ICONS[service.icon]} tone={service.tone} size={big ? 'lg' : 'md'} />
      <span
        className={`min-w-0 break-words hyphens-auto text-ink ${
          big
            ? 'font-heading text-[14.5px] leading-snug font-bold'
            : 'text-[12.5px] leading-tight font-semibold'
        }`}
      >
        {service.name}
      </span>
    </button>
  );
}
