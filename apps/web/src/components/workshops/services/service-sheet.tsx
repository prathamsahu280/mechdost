import { X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { PublicServiceType } from '@mechdost/shared/service-types';
import { PRIMARY_SHINE } from '@/components/ui/button-link';
import { IconTile } from '@/components/ui/icon-tile';
import { LocalLink } from '@/components/ui/local-link';
import { SERVICE_ICONS } from './service-icon';
import { inspectNoteKey, ServiceFactsBoth, ServiceIncluded } from './service-facts';

/**
 * One service's sheet (option E), rendered on the server as a closed native dialog (no client code per service): a
 * bottom sheet on phones, a side panel from 1024 px. The grid's controller opens it (`showModal`: focus trapped, Escape
 * closes, focus returns to the tile) and closes it from `[data-sheet-close]` or a click on the backdrop. The estimate
 * for each vehicle is in the markup; the section's `data-vehicle` shows the right one. One primary action.
 */
export function ServiceSheet({ service }: { service: PublicServiceType }) {
  const t = useTranslations('serviceGrid');
  const titleId = `sheet-title-${service.key}`;
  return (
    <dialog
      id={`sheet-${service.key}`}
      aria-labelledby={titleId}
      data-service-sheet={service.key}
      data-only={service.vehicleTypes.length === 1 ? service.vehicleTypes[0] : undefined}
      className="service-sheet fixed inset-x-0 bottom-0 overflow-y-auto rounded-t-hero border-0 bg-surface p-0 text-ink shadow-float nav:inset-y-0 nav:right-0 nav:left-auto nav:rounded-t-none nav:rounded-l-hero"
    >
      <div className="px-5 pt-3 pb-6 nav:px-7 nav:pt-6">
        <div aria-hidden="true" className="mx-auto mb-3 h-1.5 w-11 rounded-full bg-line-card nav:hidden" />
        <div className="flex items-center gap-3.5">
          <IconTile glyph={SERVICE_ICONS[service.icon]} tone={service.tone} size="lg" />
          <h2 id={titleId} className="min-w-0 font-heading text-xl font-extrabold break-words text-ink">
            {service.name}
          </h2>
          <button
            type="button"
            data-sheet-close
            aria-label={t('close')}
            className="press ml-auto grid size-11 shrink-0 place-items-center rounded-full bg-pill text-ink hover:bg-line-card"
          >
            <X aria-hidden="true" className="size-5 shrink-0" />
          </button>
        </div>
        <p className="mt-4 text-[15px] text-ink">{service.description}</p>
        <ServiceFactsBoth service={service} className="mt-4" />
        <h3 className="mt-5 mb-3 font-heading text-sm font-extrabold text-ink">{t('included')}</h3>
        <ServiceIncluded items={service.included} />
        <p className="mt-5 text-sm text-muted">{t(inspectNoteKey(service, service.vehicleTypes))}</p>
        <button type="button" data-service-find={service.key} className={`${PRIMARY_SHINE} mt-4 w-full`}>
          {t('find')}
        </button>
        <div className="mt-1 text-center">
          <LocalLink
            href={`/workshops/services/${service.key}`}
            data-service-details={service.key}
            className="inline-flex min-h-11 items-center text-sm font-bold text-accent-soft-text underline underline-offset-4"
          >
            {t('details')}
          </LocalLink>
        </div>
      </div>
    </dialog>
  );
}
