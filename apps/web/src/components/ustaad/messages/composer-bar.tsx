'use client';

import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { useKeyboardLift } from '@/lib/use-keyboard-lift';

/** Page side gutter: 16 px on a phone, 24 px from the tablet breakpoint (`tab`, 768 px). */
const gutterFor = (viewportWidth: number): number => (viewportWidth >= 768 ? 24 : 16);

/**
 * Where the fixed bar sits: the thread column plus the page gutter on each side (so it lines up with the column on a
 * wide screen and spans the whole width on a phone), never outside the screen.
 */
export function barBox(
  column: { left: number; width: number },
  viewportWidth: number,
): { left: number; width: number } {
  const g = gutterFor(viewportWidth);
  const left = Math.max(0, column.left - g);
  const right = Math.min(viewportWidth, column.left + column.width + g);
  return { left: Math.round(left), width: Math.round(right - left) };
}

/**
 * The bottom bar of an open conversation (founder 2026-12-01: "i can still scroll the type a message, photo, voice
 * up"). It is `fixed` to the bottom of the visible area, so dragging the page never moves it; the phone keyboard lifts
 * it (Android Chrome shrinks only the visual viewport); its measured height is published on the thread as
 * `--composer-h`, which the message list uses as bottom padding so the newest message always ends above the bar.
 */
export function ComposerBar({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useKeyboardLift(ref, '--u-kb', '--u-vvh');
  useLayoutEffect(() => {
    const bar = ref.current;
    const root = bar?.closest<HTMLElement>('[data-ustaad-thread]');
    if (!bar || !root) return;
    const fit = () => {
      const box = barBox(root.getBoundingClientRect(), window.innerWidth);
      bar.style.setProperty('--bar-left', `${String(box.left)}px`);
      bar.style.setProperty('--bar-w', `${String(box.width)}px`);
      root.style.setProperty('--composer-h', `${String(Math.ceil(bar.getBoundingClientRect().height))}px`);
    };
    fit();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(fit);
    ro.observe(bar);
    ro.observe(root);
    return () => {
      ro.disconnect();
      root.style.removeProperty('--composer-h');
    };
  }, []);
  return (
    <div
      ref={ref}
      data-ustaad-composer-bar
      // Placed with inline styles on the variables (not arbitrary Tailwind values) so the keyboard lift cannot be lost.
      style={{ bottom: 'var(--u-kb, 0px)', left: 'var(--bar-left, 0px)', width: 'var(--bar-w, 100%)' }}
      className="fixed z-30 border-t border-line-card bg-surface-raised px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] tab:px-6"
    >
      {children}
    </div>
  );
}
