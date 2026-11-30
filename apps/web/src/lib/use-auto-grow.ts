import { useLayoutEffect, type RefObject } from 'react';

/**
 * A one-line message box's tallest size: five 24 px lines + padding + border (founder video 2026-11-30: fixed
 * one-row boxes clipped their text and placeholder). Past this the box scrolls inside.
 */
export const AUTO_GROW_MAX_PX = 142;

/** The part of a textarea the fit reads and writes (a real element or a test double). */
export interface GrowField {
  offsetHeight: number;
  clientHeight: number;
  scrollHeight: number;
  style: { height: string };
}

/** Grows the field to fit its text, between its CSS minimum height and `max`. */
export function fitToText(el: GrowField | null, max: number = AUTO_GROW_MAX_PX): void {
  if (!el) return;
  el.style.height = 'auto';
  const border = el.offsetHeight - el.clientHeight;
  el.style.height = `${String(Math.min(el.scrollHeight + border, max))}px`;
}

/**
 * Auto-growing textarea: give it `rows={1}`, a 44 px minimum (`min-h-11`), `resize-none overflow-y-auto`, and call
 * this with its value. It grows line by line up to about five lines, then scrolls. `shown` is whatever decides
 * whether the box is on screen (a mode or panel), so a box that comes back with text in it is fitted again.
 */
export function useAutoGrow(
  ref: RefObject<HTMLTextAreaElement | null>,
  value: string,
  shown?: string | boolean,
): void {
  useLayoutEffect(() => {
    fitToText(ref.current);
  }, [ref, value, shown]);
}
