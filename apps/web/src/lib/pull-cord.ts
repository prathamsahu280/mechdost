/**
 * A pull cord on a button (founder pick 8A, 2026-12-04; first used by the My Garage bay lamp). Drag the handle down:
 * the cord follows the finger for 40 px, then stiffens (0.3 per px, at most 90 px); past 28 px it is armed and pulls
 * when let go; a shorter one springs back and counts as a tap (shaky hands still switch). A press without movement
 * gives a 120 ms tug. Pointer presses pull on release; a click with no pointer press (Enter, Space, a screen reader's
 * activation) tugs too, and the click that follows a pointer press is not counted twice. The cord springs back in
 * 420 ms with follow-through. WAAPI on transform only; reduced motion = no motion, the pull is instant.
 *
 * Kept free of the garage on purpose: the parked light/dark theme switch on a cord could reuse it as it is.
 */
export const CORD_ARM_PX = 28;
export const CORD_TAP_PX = 26;
export const CORD_TAP_MS = 120;
export const CORD_SPRING_MS = 420;
/** The tube flicker before a lamp is lit (the demo's timing; used by the caller). */
export const LAMP_WARM_MS = 500;
/** Less movement than this between press and release is a tap, which the click handles. */
const TAP_MOVE_PX = 4;
/** How long after a pointer release its click is treated as the same press (a touch click can come a task later). */
const CLICK_AFTER_PRESS_MS = 700;
const EASE_OUT = 'cubic-bezier(0.22, 1, 0.36, 1)';

/** How far the cord stretches for a finger `dy` px below where it pressed. */
export function cordPull(dy: number): number {
  const d = Math.max(0, dy);
  return d <= 40 ? d : Math.min(90, 40 + (d - 40) * 0.3);
}

/** The spring back from `from` px: past the rest point, then settled. */
export function springFrames(from: number): number[] {
  return [from, -6, 3, -1, 0];
}

export type PullVia = 'tap' | 'drag';

export function attachPullCord({
  handle,
  line,
  knob,
  restPx,
  reduced,
  onPull,
}: {
  /** The button that is pulled (it keeps its own role, name and `aria-pressed`). */
  handle: HTMLElement;
  /** The cord drawing: stretched with scaleY from its top. */
  line: HTMLElement;
  /** The knob at the end of the cord: moved with translateY, never stretched. */
  knob: HTMLElement;
  /** The cord's drawn length at rest. */
  restPx: number;
  reduced: () => boolean;
  /** Called on the press with how long the tug takes before the pull should show (0 for a drag or reduced motion). */
  onPull: (via: PullVia, delayMs: number) => void;
}): () => void {
  let drag: { y0: number; moved: number; armed: boolean } | null = null;
  let pull = 0;
  /** A pointer press pulls on release; the click the browser may send after it is not counted again. */
  let swallowUntil = 0;

  const lineAt = (p: number) => `scaleY(${String((restPx + p) / restPx)})`;
  const knobAt = (p: number) => `translateY(${String(p)}px)`;
  const draw = (p: number) => {
    pull = p;
    line.style.transform = lineAt(p);
    knob.style.transform = knobAt(p);
  };
  const stop = () => {
    for (const el of [line, knob]) for (const a of el.getAnimations()) a.cancel();
  };
  const springBack = () => {
    const from = pull;
    draw(0);
    if (reduced() || from === 0) return;
    const k = springFrames(from);
    line.animate(
      k.map((p) => ({ transform: lineAt(p) })),
      { duration: CORD_SPRING_MS, easing: EASE_OUT },
    );
    knob.animate(
      k.map((p) => ({ transform: knobAt(p) })),
      { duration: CORD_SPRING_MS, easing: EASE_OUT },
    );
  };
  const tug = () => {
    if (reduced()) {
      draw(0);
      onPull('tap', 0);
      return;
    }
    stop();
    const down = [0, CORD_TAP_PX];
    line.animate(
      down.map((p) => ({ transform: lineAt(p) })),
      { duration: CORD_TAP_MS, easing: EASE_OUT },
    );
    knob
      .animate(
        down.map((p) => ({ transform: knobAt(p) })),
        { duration: CORD_TAP_MS, easing: EASE_OUT },
      )
      .finished.then(() => {
        pull = CORD_TAP_PX;
        springBack();
      })
      .catch(() => undefined);
    onPull('tap', CORD_TAP_MS);
  };

  const onDown = (e: PointerEvent) => {
    if (drag || e.button !== 0) return;
    drag = { y0: e.clientY, moved: 0, armed: false };
    stop();
    try {
      handle.setPointerCapture(e.pointerId);
    } catch {
      // A pointer that is already gone: the drag still works without capture.
    }
    e.stopPropagation();
  };
  const onMove = (e: PointerEvent) => {
    if (!drag) return;
    e.stopPropagation(); // the bay under the lamp must not tilt or swipe while the cord is held
    const dy = e.clientY - drag.y0;
    drag.moved = Math.max(drag.moved, Math.abs(dy));
    const p = cordPull(dy);
    if (!reduced()) draw(p);
    if (p > CORD_ARM_PX) drag.armed = true;
  };
  const onUp = (e: PointerEvent) => {
    const d = drag;
    if (!d) return;
    drag = null;
    e.stopPropagation();
    // Every pointer press pulls on release, never on the click: a touch browser sends no click after a slide past
    // its tap slop (about 10-15 px), and a press that wobbles must still work (WCAG 2.5.7, review 2026-12-05).
    swallowUntil = Date.now() + CLICK_AFTER_PRESS_MS;
    if (d.armed) {
      springBack();
      onPull('drag', 0);
    } else if (d.moved >= TAP_MOVE_PX) {
      springBack(); // a short or shaky slide: a tap, the cord already moved
      onPull('tap', 0);
    } else tug();
  };
  const onCancel = () => {
    if (!drag) return;
    drag = null;
    springBack();
  };
  const onClick = () => {
    if (Date.now() < swallowUntil) {
      swallowUntil = 0;
      return;
    }
    tug(); // Enter, Space, a screen reader's activation, or a click with no pointer events
  };

  const on: [string, EventListener][] = [
    ['pointerdown', onDown as EventListener],
    ['pointermove', onMove as EventListener],
    ['pointerup', onUp as EventListener],
    ['pointercancel', onCancel],
    ['click', onClick],
  ];
  for (const [type, fn] of on) handle.addEventListener(type, fn);
  return () => {
    for (const [type, fn] of on) handle.removeEventListener(type, fn);
    stop();
  };
}
