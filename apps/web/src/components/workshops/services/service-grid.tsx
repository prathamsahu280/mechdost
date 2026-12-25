import { getTranslations } from 'next-intl/server';
import type { PublicServiceType } from '@mechdost/shared/service-types';
import { IconTile } from '@/components/ui/icon-tile';
import { servicePicker } from '@/lib/service-picker';
import { ServiceGridController } from './service-grid-controller';
import { SERVICE_ICONS } from './service-icon';
import { ServiceSheet } from './service-sheet';

/** The vehicle class a tile is limited to (`data-only`), or none when it covers both. */
const only = (s: Pick<PublicServiceType, 'vehicleTypes'>) =>
  s.vehicleTypes.length === 1 ? s.vehicleTypes[0] : undefined;

/**
 * The service picker of the Workshops tab (founder 2026-12-20, option E; one grid since 2026-12-25), rendered on the server:
 * the bike / car switch, the chips, one set of tiles, then the "Not sure what is wrong?" bar. Every service has one tile;
 * CSS (`data-group`, `data-vehicle`) shows the ones of the chosen chip and vehicle, so the only client code is
 * `ServiceGridController` (clicks, arrow keys, the address, the remembered vehicle): the JS budget of the page (spec 16)
 * holds. A tile opens its sheet; the sheet's one action narrows the finder below to that service and vehicle through
 * `?service=&vehicle=`. No prices on a tile.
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
  const { chips, tiles } = servicePicker(services);
  // The page starts with a bike: the first chip that has something for one.
  const first = (chips.find((c) => c.only !== '4W') ?? chips[0])?.id ?? 'popular';
  return (
    <section
      id="services"
      aria-labelledby="services-title"
      data-shine={shine ? 'on' : 'off'}
      data-vehicle="2W"
      data-group={first}
      className="scroll-mt-28"
    >
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
        <div className="min-w-0">
          <h2 id="services-title" className="font-heading text-2xl font-extrabold text-balance text-ink">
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

      <div
        role="tablist"
        aria-label={t('groupsLabel')}
        className="chip-row -mx-[5vw] mt-3.5 flex gap-2 px-[5vw] py-1.5 tab:mx-0 tab:flex-wrap tab:px-0"
      >
        {chips.map(({ id, only: o }) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`services-tab-${id}`}
            data-service-group={id}
            data-only={o}
            aria-selected={id === first}
            aria-controls="services-panel"
            tabIndex={id === first ? 0 : -1}
            className="press min-h-11 shrink-0 rounded-pill border border-input-border bg-surface px-4 text-sm font-bold whitespace-nowrap text-ink transition-colors hover:bg-pill aria-selected:border-navy aria-selected:bg-navy aria-selected:text-white"
          >
            {t(`group_${id}`)}
          </button>
        ))}
      </div>

      <div id="services-panel" role="tabpanel" aria-labelledby={`services-tab-${first}`}>
        <ul className="mt-3 grid grid-cols-2 gap-3 tab:grid-cols-3 nav:grid-cols-6">
          {tiles.map(({ service, chips: of }) => (
            <li key={service.key} data-only={only(service)} data-chips={of.join(' ')} className="min-w-0">
              <Tile service={service} />
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-4 flex items-center gap-3 rounded-card bg-navy p-4 text-white">
        <div className="min-w-0 flex-1">
          <p className="font-heading text-base font-extrabold">{t('notSureTitle')}</p>
          <p className="mt-0.5 text-sm text-white/80">{t('notSureBody')}</p>
        </div>
        <button
          type="button"
          data-service-describe
          data-track="services_not_sure"
          aria-haspopup="dialog"
          className="press inline-flex min-h-11 shrink-0 items-center rounded-button bg-accent-button px-4 text-sm font-bold text-white hover:bg-accent-button-hover"
        >
          {t('notSureCta')}
        </button>
      </div>

      {/* Said when the vehicle switch takes the chosen group away (the controller writes the new one here). */}
      <p role="status" data-service-said className="sr-only" />
      {services.map((s) => (
        <ServiceSheet key={s.key} service={s} />
      ))}
      <ServiceGridController />
    </section>
  );
}

/** One size in every group: icon on its soft tile over the name. */
function Tile({ service }: { service: PublicServiceType }) {
  return (
    <button
      type="button"
      data-service-open={service.key}
      data-popular={service.popularOrder !== null ? '1' : '0'}
      aria-haspopup="dialog"
      className="press group grid h-full min-h-[124px] w-full content-start justify-items-center gap-2.5 rounded-tile border border-line-card bg-surface px-2 pt-4 pb-3.5 text-center shadow-card transition-shadow hover:shadow-card-hover"
    >
      <IconTile glyph={SERVICE_ICONS[service.icon]} tone={service.tone} size="lg" />
      <span className="min-w-0 font-heading text-[14.5px] leading-snug font-bold break-words hyphens-auto text-ink">
        {service.name}
      </span>
    </button>
  );
}
