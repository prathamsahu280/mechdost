import { isAreaQuery } from '@mechdost/shared/locality';
import type { LocalityResultDto } from '@mechdost/shared/geo-api';

/**
 * The pure rules of the PIN-or-area field (`components/ui/pin-area-input.tsx`, decision 2026-12-13): what a keystroke
 * means, how the highlight moves, and how a suggestion reads. Kept apart so they are unit tested without a browser.
 */
export const AREA_TEXT_MAX = 40;

export type PinFieldInput = { mode: 'pin'; pin: string } | { mode: 'area'; text: string };

/** Digits stay a PIN exactly as before (non-digits dropped, six at most); anything with a letter is an area name, when search is on. */
export function readPinField(raw: string, areaSearch: boolean): PinFieldInput {
  if (areaSearch && isAreaQuery(raw)) return { mode: 'area', text: raw.slice(0, AREA_TEXT_MAX) };
  return { mode: 'pin', pin: raw.replace(/\D/g, '').slice(0, 6) };
}

/** Next highlighted index for ArrowDown / ArrowUp over `count` options (-1 = none); wraps around. */
export function moveHighlight(current: number, key: 'ArrowDown' | 'ArrowUp', count: number): number {
  if (count <= 0) return -1;
  if (key === 'ArrowDown') return (current + 1) % count;
  return current <= 0 ? count - 1 : current - 1;
}

/** "Mowa · 492014 (Saddu)": the place is left out when it only repeats the name. */
export function optionParts(r: Pick<LocalityResultDto, 'name' | 'pincode' | 'place'>) {
  return {
    name: r.name,
    pin: r.pincode,
    place: r.place && r.place !== r.name ? r.place : null,
  };
}
