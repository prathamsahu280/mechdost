'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { track } from '@/lib/analytics';
import { isServiceChip, type ServiceChip } from '@/lib/service-picker';
import { chooseIsOpen, openChoose } from '@/lib/workshop-choose';

const KEY = 'md_service_vehicle';
type Vehicle = '2W' | '4W';

/**
 * The only client code of the service picker (option E): one set of listeners on the server-rendered section. A tile opens
 * its sheet; the vehicle switch and the chips (tabs: arrow keys, Home, End) set the section's `data-vehicle` and
 * `data-group`, and CSS shows the right tiles and estimates; the chip stands in the address (`?group=`), so a link and Back
 * keep it. The sheet's action writes `?service=&vehicle=` into the address and moves to the finder's PIN field. "Describe
 * the problem" opens the pop-up of `choose-dialog.tsx` where the visitor is. A Home tile arrives with `?open=<key>`.
 * Renders nothing.
 */
export function ServiceGridController() {
  const router = useRouter();
  useEffect(() => {
    const root = document.getElementById('services');
    if (!root) return;
    const vehicle = (): Vehicle => (root.dataset.vehicle === '4W' ? '4W' : '2W');
    const chips = () =>
      [...root.querySelectorAll<HTMLElement>('[data-service-group]')].filter(
        (c) => !c.dataset.only || c.dataset.only === vehicle(),
      );
    /** Shows a chip's tiles; false when this vehicle class has no such chip. */
    const setGroup = (group: ServiceChip): boolean => {
      const chosen = chips().find((c) => c.dataset.serviceGroup === group);
      if (!chosen) return false;
      root.dataset.group = group;
      root.querySelectorAll<HTMLElement>('[data-service-group]').forEach((c) => {
        c.setAttribute('aria-selected', String(c === chosen));
        c.tabIndex = c === chosen ? 0 : -1;
      });
      document.getElementById('services-panel')?.setAttribute('aria-labelledby', chosen.id);
      // Sideways only: the page itself never moves.
      const row = chosen.parentElement;
      if (row) row.scrollLeft = chosen.offsetLeft - (row.clientWidth - chosen.offsetWidth) / 2;
      return true;
    };
    const address = (group: ServiceChip | null) => {
      const url = new URL(window.location.href);
      if (group === null || group === chips()[0]?.dataset.serviceGroup) url.searchParams.delete('group');
      else url.searchParams.set('group', group);
      window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
    };
    const chooseGroup = (group: ServiceChip) => {
      if (root.dataset.group === group || !setGroup(group)) return;
      track('service_group_selected', { group });
      address(group);
    };
    const setVehicle = (v: Vehicle) => {
      root.dataset.vehicle = v;
      root.querySelectorAll<HTMLElement>('[data-service-vehicle]').forEach((b) => {
        b.setAttribute('aria-pressed', String(b.dataset.serviceVehicle === v));
      });
      // The chosen chip has nothing for this vehicle: back to the first one, never an empty grid.
      const group = root.dataset.group ?? null;
      const first = chips()[0]?.dataset.serviceGroup ?? null;
      if (isServiceChip(group) && isServiceChip(first) && !setGroup(group) && setGroup(first)) address(null);
    };
    try {
      const saved = window.localStorage.getItem(KEY);
      if (saved === '2W' || saved === '4W') setVehicle(saved);
    } catch {
      // Private mode: the choice is not remembered.
    }
    const open = (key: string) => {
      const d = document.getElementById(`sheet-${key}`);
      if (!(d instanceof HTMLDialogElement) || d.open) return;
      // A car-only service named in a link while "Bike" is on: its sheet would open unseen and block the page.
      const only = d.dataset.only;
      if ((only === '2W' || only === '4W') && only !== vehicle()) setVehicle(only);
      d.showModal();
    };
    const find = (key: string) => {
      track('service_find_workshops', { serviceKey: key, vehicleType: vehicle(), via: 'sheet' });
      root.querySelectorAll<HTMLDialogElement>('dialog[open]').forEach((d) => {
        d.close();
      });
      const url = new URL(window.location.href);
      url.searchParams.set('service', key);
      url.searchParams.set('vehicle', vehicle());
      url.searchParams.delete('open');
      router.replace(`${url.pathname}${url.search}`, { scroll: false });
      window.requestAnimationFrame(() => {
        const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        document
          .getElementById('finder')
          ?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
        window.setTimeout(() => {
          // With "At my home" chosen the PIN field is not there: the finder's title then.
          const pin = document.getElementById('finder-pin');
          (pin?.offsetParent ? pin : document.getElementById('finder-title'))?.focus({ preventScroll: true });
        }, 350);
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
        const group = root.dataset.group ?? null;
        track('service_tile_clicked', {
          serviceKey: key,
          surface: 'workshops',
          position: [...root.querySelectorAll<HTMLElement>('[data-service-open]')]
            .filter((x) => x.offsetParent !== null)
            .indexOf(tile),
          popular: tile.dataset.popular === '1',
          ...(isServiceChip(group) ? { group } : {}),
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
        find(findBtn.dataset.serviceFind);
        return;
      }
      const details = target.closest<HTMLElement>('[data-service-details]');
      if (details?.dataset.serviceDetails) {
        track('service_full_details_opened', { serviceKey: details.dataset.serviceDetails });
        return;
      }
      const describe = target.closest<HTMLElement>('[data-service-describe]');
      if (describe) {
        describe.focus(); // Safari does not focus a pressed button, and the focus has to come back here
        openChoose('not_sure', vehicle());
        return;
      }
      const veh = target.closest<HTMLElement>('[data-service-vehicle]');
      if (veh) {
        const v: Vehicle = veh.dataset.serviceVehicle === '4W' ? '4W' : '2W';
        track('service_vehicle_selected', { vehicleType: v });
        const before = root.dataset.group;
        setVehicle(v);
        const said = root.querySelector('[data-service-said]');
        const now = chips().find((c) => c.dataset.serviceGroup === root.dataset.group);
        if (said) said.textContent = before === root.dataset.group ? '' : (now?.textContent ?? '');
        try {
          window.localStorage.setItem(KEY, v);
        } catch {
          // Not remembered; fine.
        }
        return;
      }
      const chip = target.closest<HTMLElement>('[data-service-group]')?.dataset.serviceGroup ?? null;
      if (isServiceChip(chip)) chooseGroup(chip);
    };
    const onKey = (e: KeyboardEvent) => {
      if (!(e.target instanceof HTMLElement) || !e.target.dataset.serviceGroup) return;
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return; // Alt + Left is the browser's Back
      const all = chips();
      const at = all.indexOf(e.target);
      const to =
        e.key === 'ArrowRight'
          ? (at + 1) % all.length
          : e.key === 'ArrowLeft'
            ? (at - 1 + all.length) % all.length
            : e.key === 'Home'
              ? 0
              : e.key === 'End'
                ? all.length - 1
                : -1;
      const next = all[to];
      const group = next?.dataset.serviceGroup ?? null;
      if (!next || !isServiceChip(group)) return;
      e.preventDefault();
      chooseGroup(group);
      next.focus({ preventScroll: true });
    };
    root.addEventListener('click', onClick);
    root.addEventListener('keydown', onKey);
    const query = new URLSearchParams(window.location.search);
    const group = query.get('group');
    if (isServiceChip(group)) setGroup(group);
    const wanted = query.get('open');
    if (wanted && !chooseIsOpen(query)) open(wanted); // one dialog at a time
    return () => {
      root.removeEventListener('click', onClick);
      root.removeEventListener('keydown', onKey);
    };
  }, [router]);
  return null;
}
