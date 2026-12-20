import { useTranslations } from 'next-intl';
import { estimateFor } from '@mechdost/shared/service-types-core';
import type { PublicServiceType } from '@mechdost/shared/service-types';
import { formatPrice } from '@/lib/format';

export type ServiceVehicle = '2W' | '4W';

/** "Estimated cost" and "Usual time" boxes: no price, a typical range; none declared is labelled "Cost" and reads "Cost after inspection". */
export function ServiceFacts({
  service,
  vehicle,
  className = '',
}: {
  service: PublicServiceType;
  vehicle: ServiceVehicle;
  className?: string;
}) {
  const t = useTranslations('serviceGrid');
  const est = estimateFor(service, vehicle);
  const { minutesLow: lo, minutesHigh: hi } = service;
  const time =
    hi < 120
      ? t('durMin', { low: lo, high: hi })
      : hi < 2880
        ? t('durHour', { low: Number((lo / 60).toFixed(1)), high: Number((hi / 60).toFixed(1)) })
        : t('durDay', { low: Math.max(1, Math.round(lo / 1440)), high: Math.round(hi / 1440) });
  return (
    <dl className={`grid grid-cols-2 gap-3 ${className}`}>
      <div className="min-w-0 rounded-inset bg-surface-alt px-3 py-2.5">
        <dt className="text-xs text-muted">{t(est ? 'estCost' : 'costLabel')}</dt>
        <dd className="mt-0.5 font-heading text-base font-extrabold text-ink tabular-nums">
          {est
            ? t('range', { low: formatPrice(est.minPaise), high: formatPrice(est.maxPaise) })
            : t('costAfter')}
        </dd>
      </div>
      <div className="min-w-0 rounded-inset bg-surface-alt px-3 py-2.5">
        <dt className="text-xs text-muted">{t('usualTime')}</dt>
        <dd className="mt-0.5 font-heading text-base font-extrabold text-ink tabular-nums">{time}</dd>
      </div>
    </dl>
  );
}

/**
 * The same boxes for the server-rendered sheet: one block per vehicle class the service covers, the section's
 * `data-vehicle` (globals.css `[data-only]`) shows the chosen one. No client code.
 */
export function ServiceFactsBoth({
  service,
  className = '',
}: {
  service: PublicServiceType;
  className?: string;
}) {
  return (
    <>
      {service.vehicleTypes.map((v) => (
        <div key={v} data-only={v}>
          <ServiceFacts service={service} vehicle={v} className={className} />
        </div>
      ))}
    </>
  );
}

/** The line under the facts: "This is an estimate…" only when some vehicle has a figure, else the inspect-first line. */
export function inspectNoteKey(
  service: Pick<PublicServiceType, 'est2w' | 'est4w'>,
  vehicles: readonly ServiceVehicle[],
) {
  return vehicles.some((v) => estimateFor(service, v)) ? 'inspectNote' : 'inspectNoteNone';
}

/** What is included: a dotted list (never ticks). */
export function ServiceIncluded({ items }: { items: readonly string[] }) {
  return (
    <ul className="space-y-2">
      {items.map((x) => (
        <li key={x} className="flex gap-3 text-sm text-ink">
          <span aria-hidden="true" className="mt-2 size-1.5 shrink-0 rounded-full bg-accent-button" />
          <span className="min-w-0">{x}</span>
        </li>
      ))}
    </ul>
  );
}
