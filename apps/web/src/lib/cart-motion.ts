/**
 * Cart motion timing (founder picks 2026-12-04, small touches 1B and 2B; decision 2026-12-05): the landing clock that
 * lets the cart badge pop as an added product's photo lands, and the badge rule. The admin switches and reduced motion
 * are read with `motionOn('addToCartFlight' | 'cartCountBump')` (`lib/motion.ts`, the shared motion-switch registry).
 * Tiny and dependency-free: it rides in the add-to-cart island and the header cart pill (spec 16 budget).
 */

/** Press (90 ms, `--duration-tap`) + flight (500 ms): when a photo that leaves now lands in the cart. */
export const FLIGHT_LANDS_MS = 590;
let landsAt = 0;
const waiting = new Set<() => void>();

/** The add-to-cart island announces a flight at the tap, before the cart re-renders. */
export function expectLanding(): void {
  landsAt = performance.now() + FLIGHT_LANDS_MS;
}

/** The flight ended: landed, or did not fly (nothing on screen, failed to load). Releases whatever waits for it. */
export function clearLanding(): void {
  landsAt = 0;
  for (const run of [...waiting]) run();
}

/** Milliseconds until the photo in the air lands at the latest; 0 when nothing is flying. */
export function landingIn(): number {
  return Math.max(0, landsAt - performance.now());
}

/**
 * Runs `fn` when the photo in the air lands or is dropped (at once when nothing flies), at the latest after
 * `landingIn()`. Returns a cancel function (an effect cleanup).
 */
export function afterLanding(fn: () => void): () => void {
  let done = false;
  const run = () => {
    if (done) return;
    done = true;
    clearTimeout(timer);
    waiting.delete(run);
    fn();
  };
  const wait = landingIn();
  const timer = setTimeout(run, wait);
  if (wait > 0) waiting.add(run);
  return () => {
    done = true;
    clearTimeout(timer);
    waiting.delete(run);
  };
}

/** What the badge does when the cart count goes from `prev` to `next` (motion 2B). */
export function badgeMotion(prev: number, next: number): 'pop' | 'bump' | null {
  if (next === prev || next === 0) return null;
  return prev === 0 ? 'pop' : 'bump';
}
