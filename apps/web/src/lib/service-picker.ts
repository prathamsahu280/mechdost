import { SERVICE_TYPE_GROUPS, type ServiceTypeGroup } from '@mechdost/shared/service-types-core';
import type { PublicServiceType } from '@mechdost/shared/service-types';

/**
 * The one service picker of the Workshops tab (founder 2026-12-25): a chip chooses which tiles are seen, and every service
 * has exactly one tile. The most asked services come first in the page, so in every group too: reading order, tab order and
 * what is seen agree without moving anything.
 */
export type ServiceChip = 'popular' | ServiceTypeGroup;
type VehicleClass = '2W' | '4W';

export const isServiceChip = (v: string | null): v is ServiceChip =>
  v === 'popular' || SERVICE_TYPE_GROUPS.some((g) => g === v);

export interface ServicePicker {
  /** `only`: the vehicle class that has something behind the chip, when it is not both. */
  chips: { id: ServiceChip; only?: VehicleClass | undefined }[];
  tiles: { service: PublicServiceType; chips: ServiceChip[] }[];
}

export function servicePicker(services: readonly PublicServiceType[]): ServicePicker {
  const last = Number.MAX_SAFE_INTEGER;
  const tiles = [...services]
    .sort((a, b) => (a.popularOrder ?? last) - (b.popularOrder ?? last)) // stable: the rest keep the admin's order
    .map((service) => ({
      service,
      chips: [...(service.popularOrder === null ? [] : (['popular'] as const)), service.group],
    }));
  const chips = (['popular', ...SERVICE_TYPE_GROUPS] as const).flatMap((id) => {
    const classes = (['2W', '4W'] as const).filter((v) =>
      tiles.some((t) => t.chips.includes(id) && t.service.vehicleTypes.includes(v)),
    );
    if (classes.length === 0) return [];
    return [{ id, only: classes.length === 1 ? classes[0] : undefined }];
  });
  return { chips, tiles };
}
