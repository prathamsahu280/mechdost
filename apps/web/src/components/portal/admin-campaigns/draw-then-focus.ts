import { flushSync } from 'react-dom';

/**
 * Draws a change now and then moves the focus into what it drew. Waiting for the next frame is not enough: after a save React may draw later
 * than that on a busy phone, the button is not there yet, and the focus is lost (2026-12-26, one run in three on the phone). It also puts
 * the reason of a wrong field into the page before a screen reader is sent there.
 */
export function drawThenFocus(change: () => void, elementId: string): void {
  flushSync(change);
  document.getElementById(elementId)?.focus();
}
