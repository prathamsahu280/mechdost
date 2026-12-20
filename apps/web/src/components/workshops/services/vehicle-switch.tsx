'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import type { ServiceVehicle } from './service-facts';

const KEY = 'md_service_vehicle';

/** The bike / car choice, remembered on this device (read after hydration so the server markup never differs). */
export function useServiceVehicle(): [ServiceVehicle, (v: ServiceVehicle) => void] {
  const [vehicle, setVehicle] = useState<ServiceVehicle>('2W');
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(KEY);
      if (saved === '2W' || saved === '4W') setVehicle(saved);
    } catch {
      // Private mode: the choice just is not remembered.
    }
  }, []);
  const choose = (v: ServiceVehicle) => {
    setVehicle(v);
    try {
      window.localStorage.setItem(KEY, v);
    } catch {
      // Not remembered; fine.
    }
  };
  return [vehicle, choose];
}

/** Two buttons, the chosen one in colour (never a tick). */
export function VehicleSwitch({
  value,
  onChange,
}: {
  value: ServiceVehicle;
  onChange: (v: ServiceVehicle) => void;
}) {
  const t = useTranslations('serviceGrid');
  return (
    <div role="group" aria-label={t('vehicleLabel')} className="inline-flex rounded-pill bg-pill p-1">
      {(['2W', '4W'] as const).map((v) => (
        <button
          key={v}
          type="button"
          aria-pressed={value === v}
          onClick={() => {
            onChange(v);
          }}
          className={`press min-h-11 rounded-pill px-5 text-sm font-bold transition-colors ${
            value === v ? 'bg-navy text-white' : 'text-ink hover:bg-surface'
          }`}
        >
          {t(v === '2W' ? 'vehicle2W' : 'vehicle4W')}
        </button>
      ))}
    </div>
  );
}
