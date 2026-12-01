'use client';

import { useEffect, useState } from 'react';
import type { SavedVehicleChip } from '@/components/vehicles/vehicle-picker';

/**
 * The signed-in customer's My Garage vehicles as one-tap picker chips (founder 2026-12-01). The account client is
 * imported only when `enabled` (real sign-in), so signed-out visitors download nothing extra.
 */
export function useSavedVehicleChips(enabled: boolean, locale: string): SavedVehicleChip[] {
  const [list, setList] = useState<SavedVehicleChip[]>([]);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    void import('@/lib/account-api').then(({ fetchVehicles }) =>
      fetchVehicles(locale).then((res) => {
        if (!live || !res.ok) return;
        setList(
          res.data.map((v) => ({
            id: v.id,
            type: v.type,
            make: v.make,
            model: v.model,
            fuel: v.fuel,
            year: v.year,
            registration: v.registration,
          })),
        );
      }),
    );
    return () => {
      live = false;
    };
  }, [enabled, locale]);
  return list;
}
