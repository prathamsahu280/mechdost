import { useEffect, type RefObject } from 'react';

/** What the lift reads from the browser (a real `window` + `visualViewport`, or a test double). */
export interface LiftViewport {
  innerHeight: number;
  visualViewport: { height: number; offsetTop: number } | null;
}

/**
 * The phone keyboard's height and the visible height, in whole pixels. Android Chrome shrinks only the visual viewport
 * when the keyboard opens, so a sheet pinned to the bottom of the layout viewport sits under the keyboard; both
 * numbers are 0 / the full height on a desktop.
 */
export function keyboardLift(w: LiftViewport): { kb: number; vvh: number } | null {
  const vv = w.visualViewport;
  if (!vv) return null;
  return {
    kb: Math.round(Math.max(0, w.innerHeight - vv.height - vv.offsetTop)),
    vvh: Math.round(vv.height),
  };
}

/**
 * Keeps two CSS variables on `ref` up to date while it is mounted: `kbVar` (the keyboard's height, used as the bottom
 * margin of a phone bottom sheet) and `vvhVar` (the visible height, used to cap the sheet). Shared by every bottom
 * sheet that holds a text field (founder video 2026-11-30; sweep 2026-12-01).
 */
export function useKeyboardLift(ref: RefObject<HTMLElement | null>, kbVar: string, vvhVar: string): void {
  useEffect(() => {
    const el = ref.current;
    const vv = window.visualViewport;
    if (!el || !vv) return;
    const fit = () => {
      const lift = keyboardLift(window);
      if (!lift) return;
      el.style.setProperty(kbVar, `${String(lift.kb)}px`);
      el.style.setProperty(vvhVar, `${String(lift.vvh)}px`);
    };
    fit();
    vv.addEventListener('resize', fit);
    vv.addEventListener('scroll', fit);
    return () => {
      vv.removeEventListener('resize', fit);
      vv.removeEventListener('scroll', fit);
    };
  }, [ref, kbVar, vvhVar]);
}
