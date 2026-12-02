/**
 * Touch rules of the "Ask MechDost" sheet (founder 2026-12-03, spec 18). Pure functions, imported by the lazily loaded
 * panel only, so the launcher on every page does not grow.
 */

/** A drag down on the handle or header further than this closes the sheet. */
export const DRAG_CLOSE_PX = 80;
/** A shorter, fast flick down closes it too (px per ms) once it has moved at least FLICK_MIN_PX. */
export const FLICK_PX_PER_MS = 0.5;
export const FLICK_MIN_PX = 24;

/** Whether a drag that ended `dy` px lower after `ms` milliseconds closes the sheet (otherwise it springs back). */
export function dragCloses(dy: number, ms: number): boolean {
  if (dy > DRAG_CLOSE_PX) return true;
  return dy >= FLICK_MIN_PX && ms > 0 && dy / ms >= FLICK_PX_PER_MS;
}

/** How far the sheet follows the finger: down only, never above its resting place. */
export function dragOffset(dy: number): number {
  return Math.max(0, dy);
}

/**
 * Where focus rests after a send, an answer, a vote or a pressed control that disappears, while focus is in the panel.
 * Touch screens (pointer: coarse) never get the input programmatically: the keyboard would rise over the answer
 * (founder 2026-12-03, "it keeps opening the input box repeatedly"); after a send the input is left, so the keyboard
 * closes. A field the person tapped themselves keeps focus while an answer arrives. Mouse and keyboard keep the input
 * (fast follow-up typing).
 */
export function restingFocus(args: {
  touch: boolean;
  /** True right after the person sent a message (Send, Enter, a starter or a chip). */
  sent: boolean;
  /** What has focus now inside the panel: the input, the conversation log, or something else (or nothing). */
  active: 'input' | 'log' | 'other';
}): 'input' | 'log' | 'keep' {
  if (!args.touch) return args.active === 'input' ? 'keep' : 'input';
  if (args.active === 'input') return args.sent ? 'log' : 'keep';
  if (args.active === 'log') return 'keep';
  return 'log';
}
