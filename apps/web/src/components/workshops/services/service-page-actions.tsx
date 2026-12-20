'use client';

import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import type { PublicServiceType } from '@mechdost/shared/service-types';
import { PRIMARY_SHINE } from '@/components/ui/button-link';
import { track } from '@/lib/analytics';
import { localePath } from '@/lib/locale-path';
import { inspectNoteKey, ServiceFacts } from './service-facts';
import { useServiceVehicle, VehicleSwitch } from './vehicle-switch';

/** The service page's side card: the bike / car switch, the estimate and time, and the one primary action. */
export function ServicePageActions({ service, shine }: { service: PublicServiceType; shine: boolean }) {
  const t = useTranslations('serviceGrid');
  const locale = useLocale();
  const router = useRouter();
  const [vehicle, choose] = useServiceVehicle();
  const eligible = service.vehicleTypes.includes(vehicle) ? vehicle : (service.vehicleTypes[0] ?? vehicle);
  return (
    <div data-shine={shine ? 'on' : 'off'} className="grid gap-4">
      {service.vehicleTypes.length > 1 ? (
        <VehicleSwitch
          value={eligible}
          onChange={(v) => {
            track('service_vehicle_selected', { vehicleType: v });
            choose(v);
          }}
        />
      ) : null}
      <ServiceFacts service={service} vehicle={eligible} />
      <p className="text-sm text-muted">{t(inspectNoteKey(service, [eligible]))}</p>
      <button
        type="button"
        onClick={() => {
          track('service_find_workshops', { serviceKey: service.key, vehicleType: eligible, via: 'page' });
          router.push(
            `${localePath('/workshops', locale)}?service=${service.key}&vehicle=${eligible}#finder`,
          );
        }}
        className={`${PRIMARY_SHINE} w-full`}
      >
        {t('find')}
      </button>
    </div>
  );
}
