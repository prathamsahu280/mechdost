'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { track } from '@/lib/analytics';

const KEY = 'md_service_vehicle';
const INSPECTION_KEY = 'inspection_diagnosis';
type Vehicle = '2W' | '4W';

/**
 * The only client code of the services block (option E): one set of listeners on the server-rendered section. A tile opens
 * its sheet, the vehicle switch and group chips change `aria-pressed` and the section's `data-vehicle` (CSS shows the
 * right tiles and estimates), the sheet's action writes `?service=&vehicle=` into the address and moves to the finder's PIN
 * field, "Describe the problem" does the same for Inspection and diagnosis with the describe form open. A Home tile arrives
 * with `?open=<key>`. Renders nothing.
 */
export function ServiceGridController() {
  const router = useRouter();
  useEffect(() => {
    const root = document.getElementById('services');
    if (!root) return;
    const vehicle = (): Vehicle => (root.dataset.vehicle === '4W' ? '4W' : '2W');
    const setVehicle = (v: Vehicle) => {
      root.dataset.vehicle = v;
      root.querySelectorAll<HTMLElement>('[data-service-vehicle]').forEach((b) => {
        b.setAttribute('aria-pressed', String(b.dataset.serviceVehicle === v));
      });
    };
    try {
      const saved = window.localStorage.getItem(KEY);
      if (saved === '2W' || saved === '4W') setVehicle(saved);
    } catch {
      // Private mode: the choice is not remembered.
    }
    const open = (key: string) => {
      const d = document.getElementById(`sheet-${key}`);
      if (d instanceof HTMLDialogElement && !d.open) d.showModal();
    };
    const find = (key: string, describe: boolean) => {
      track('service_find_workshops', { serviceKey: key, vehicleType: vehicle(), via: 'sheet' });
      root.querySelectorAll<HTMLDialogElement>('dialog[open]').forEach((d) => {
        d.close();
      });
      const url = new URL(window.location.href);
      url.searchParams.set('service', key);
      url.searchParams.set('vehicle', vehicle());
      url.searchParams.delete('open');
      if (describe) url.searchParams.set('describe', '1');
      else url.searchParams.delete('describe');
      router.replace(`${url.pathname}${url.search}`, { scroll: false });
      window.requestAnimationFrame(() => {
        document.getElementById('finder')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        window.setTimeout(() => document.getElementById('finder-pin')?.focus({ preventScroll: true }), 350);
      });
    };
    const onClick = (e: MouseEvent) => {
      const target = e.target;
      if (!(target instanceof Element)) return;
      if (target instanceof HTMLDialogElement && target.dataset.serviceSheet) {
        target.close(); // a click on the backdrop
        return;
      }
      const tile = target.closest<HTMLElement>('[data-service-open]');
      if (tile?.dataset.serviceOpen) {
        const key = tile.dataset.serviceOpen;
        track('service_tile_clicked', {
          serviceKey: key,
          surface: tile.dataset.surface === 'workshops_all' ? 'workshops_all' : 'workshops',
          position: Number(tile.dataset.position ?? 0),
          popular: tile.dataset.popular === '1',
        });
        track('service_sheet_opened', { serviceKey: key, vehicleType: vehicle() });
        open(key);
        return;
      }
      if (target.closest('[data-sheet-close]')) {
        target.closest('dialog')?.close();
        return;
      }
      const findBtn = target.closest<HTMLElement>('[data-service-find]');
      if (findBtn?.dataset.serviceFind) {
        find(findBtn.dataset.serviceFind, false);
        return;
      }
      const details = target.closest<HTMLElement>('[data-service-details]');
      if (details?.dataset.serviceDetails) {
        track('service_full_details_opened', { serviceKey: details.dataset.serviceDetails });
        return;
      }
      if (target.closest('[data-service-describe]')) {
        find(INSPECTION_KEY, true);
        return;
      }
      const veh = target.closest<HTMLElement>('[data-service-vehicle]');
      if (veh) {
        const v: Vehicle = veh.dataset.serviceVehicle === '4W' ? '4W' : '2W';
        track('service_vehicle_selected', { vehicleType: v });
        setVehicle(v);
        try {
          window.localStorage.setItem(KEY, v);
        } catch {
          // Not remembered; fine.
        }
        return;
      }
      const chip = target.closest<HTMLElement>('[data-service-group]');
      if (chip?.dataset.serviceGroup) {
        const g = chip.dataset.serviceGroup;
        if (g === 'care' || g === 'fix' || g === 'tyrebat' || g === 'comfort')
          track('service_group_selected', { group: g });
        root.querySelectorAll<HTMLElement>('[data-service-group]').forEach((b) => {
          b.setAttribute('aria-pressed', String(b === chip));
        });
        root.querySelectorAll<HTMLElement>('[data-service-panel]').forEach((p) => {
          p.hidden = p.dataset.servicePanel !== g;
        });
      }
    };
    root.addEventListener('click', onClick);
    const wanted = new URLSearchParams(window.location.search).get('open');
    if (wanted) open(wanted);
    return () => {
      root.removeEventListener('click', onClick);
    };
  }, [router]);
  return null;
}
