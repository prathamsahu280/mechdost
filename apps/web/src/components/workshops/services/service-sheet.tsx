'use client';

import { X } from 'lucide-react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useRef } from 'react';
import type { PublicServiceType } from '@mechdost/shared/service-types';
import { PRIMARY_SHINE } from '@/components/ui/button-link';
import { IconTile } from '@/components/ui/icon-tile';
import { track } from '@/lib/analytics';
import { localePath } from '@/lib/locale-path';
import { SERVICE_ICONS } from './service-icon';
import { ServiceFacts, ServiceIncluded, type ServiceVehicle } from './service-facts';

/**
 * One service's sheet (option E): a bottom sheet on phones, a side panel from 1024 px. A native dialog, so focus is
 * trapped, Escape and the backdrop close it and focus returns to the tile. One primary action: find workshops near me.
 */
export function ServiceSheet({
  service,
  vehicle,
  onClose,
  onFind,
}: {
  service: PublicServiceType | null;
  vehicle: ServiceVehicle;
  onClose: () => void;
  onFind: (key: string) => void;
}) {
  const t = useTranslations('serviceGrid');
  const locale = useLocale();
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (service && !d.open) d.showModal();
    if (!service && d.open) d.close();
  }, [service]);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      className="service-sheet fixed inset-x-0 bottom-0 overflow-y-auto rounded-t-hero border-0 bg-surface p-0 text-ink shadow-float nav:inset-y-0 nav:right-0 nav:left-auto nav:rounded-t-none nav:rounded-l-hero"
    >
      {service ? (
        <div className="px-5 pt-3 pb-6 nav:px-7 nav:pt-6">
          <div aria-hidden="true" className="mx-auto mb-3 h-1.5 w-11 rounded-full bg-line-card nav:hidden" />
          <div className="flex items-center gap-3.5">
            <IconTile glyph={SERVICE_ICONS[service.icon]} tone={service.tone} size="lg" />
            <h2 id={titleId} className="min-w-0 font-heading text-xl font-extrabold break-words text-ink">
              {service.name}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label={t('close')}
              className="press ml-auto grid size-11 shrink-0 place-items-center rounded-full bg-pill text-ink hover:bg-line-card"
            >
              <X aria-hidden="true" className="size-5" />
            </button>
          </div>
          <p className="mt-4 text-[15px] text-ink">{service.description}</p>
          <ServiceFacts service={service} vehicle={vehicle} className="mt-4" />
          <h3 className="mt-5 mb-3 font-heading text-sm font-extrabold text-ink">{t('included')}</h3>
          <ServiceIncluded items={service.included} />
          <p className="mt-5 text-sm text-muted">{t('inspectNote')}</p>
          <button
            type="button"
            onClick={() => {
              onFind(service.key);
            }}
            className={`${PRIMARY_SHINE} mt-4 w-full`}
          >
            {t('find')}
          </button>
          <div className="mt-1 text-center">
            <Link
              href={localePath(`/workshops/services/${service.key}`, locale)}
              onClick={() => {
                track('service_full_details_opened', { serviceKey: service.key });
              }}
              className="inline-flex min-h-11 items-center text-sm font-bold text-accent-soft-text underline underline-offset-4"
            >
              {t('details')}
            </Link>
          </div>
        </div>
      ) : null}
    </dialog>
  );
}
