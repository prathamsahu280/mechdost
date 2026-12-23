import type { ClientEvents } from '@mechdost/shared/analytics';
import { track } from './analytics';

/**
 * "An honest count was on screen" (`proof_line_shown`, spec 12; growth item 10). The lines are plain server-rendered text marked
 * `data-proof`; this runs with the engagement timer, which every page loads after itself, so no page's first load grows. Once per page
 * view and line, when at least half of it is visible. Which line, never the number.
 */
const SURFACE = { orders_month: 'home', bought_by: 'product' } as const satisfies Record<
  ClientEvents['proof_line_shown']['line'],
  ClientEvents['proof_line_shown']['surface']
>;
/** A page's content can arrive after its address changed (in-site navigation): look a second time. */
const SECOND_LOOK_MS = 1500;

let current: IntersectionObserver | null = null;

const isLine = (v: string | null): v is keyof typeof SURFACE => v !== null && Object.hasOwn(SURFACE, v);

export function watchProofLines(): void {
  if (typeof document === 'undefined' || typeof IntersectionObserver === 'undefined') return;
  current?.disconnect();
  const met = new WeakSet<Element>();
  const io = new IntersectionObserver(
    (entries) => {
      for (const { isIntersecting, target } of entries) {
        const line = target.getAttribute('data-proof');
        if (!isIntersecting || !isLine(line)) continue;
        io.unobserve(target);
        track('proof_line_shown', { line, surface: SURFACE[line] });
      }
    },
    { threshold: 0.5 },
  );
  current = io;
  const look = () => {
    if (current !== io) return;
    for (const el of document.querySelectorAll('[data-proof]')) {
      if (met.has(el)) continue;
      met.add(el);
      io.observe(el);
    }
  };
  look();
  window.setTimeout(look, SECOND_LOOK_MS);
}
