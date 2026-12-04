import { motionOn } from './motion';

/** Pick 5B (founder 2026-12-04, a-micro demo): 0, −10, 10, −6, 6, −3, 0 px in 360 ms, easing out. */
export const SHAKE_OFFSETS_PX = [0, -10, 10, -6, 6, -3, 0] as const;
export const SHAKE_MS = 360;
const SHAKE_ID = 'md-shake';

/**
 * Shakes one element sideways once: the code field after a wrong code, the payment note after a failed payment.
 * Only that element moves (the title, the error text and the button stay still); the error text and its
 * announcement are the caller's and do not change. Nothing happens under reduced motion, when the admin switch
 * `motion.wrong_code_shake` is off, or without WAAPI. A second wrong try restarts the shake. Transform only (WAAPI,
 * composited), no layout shift. Returns whether it shook (tests).
 */
export function shake(el: Element | null): boolean {
  if (!el || typeof el.animate !== 'function' || !motionOn('wrongCodeShake')) return false;
  for (const a of el.getAnimations()) if (a.id === SHAKE_ID) a.cancel();
  const anim = el.animate(
    SHAKE_OFFSETS_PX.map((x) => ({ transform: `translateX(${String(x)}px)` })),
    { duration: SHAKE_MS, easing: 'ease-out' },
  );
  anim.id = SHAKE_ID;
  return true;
}
