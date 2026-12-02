/**
 * "Ask MechDost" never sits over a control or a price (audit 2026-12-02: at 390 px it covered the shop Search button,
 * a product card's Save heart and the "At my home" toggle; decisions 2026-12-02). The launcher probes what lies under
 * its own box and steps aside (hidden) while that is a control or a price. Pure, so it is unit-tested; the launcher
 * passes `document.elementsFromPoint`.
 */

/**
 * What the button must never cover (labels included: tapping one toggles its control), plus anything a page marks
 * `data-launcher-clear` (the home hero's photo card, whose corner it sat on at 1440 px).
 */
export const LAUNCHER_AVOID =
  '[data-launcher-clear], a[href], button, input:not([type="hidden"]), select, textarea, summary, label, [role="button"], [role="link"], [role="tab"], [role="checkbox"], [role="radio"], [role="switch"], [tabindex]:not([tabindex="-1"])';

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** The centre, the middle of the top edge and the four corners, 2 px inside the button's box. */
export function probePoints(r: Box): [number, number][] {
  const i = 2;
  const cx = (r.left + r.right) / 2;
  return [
    [cx, (r.top + r.bottom) / 2],
    [cx, r.top + i],
    [r.left + i, r.top + i],
    [r.right - i, r.top + i],
    [r.left + i, r.bottom - i],
    [r.right - i, r.bottom - i],
  ];
}

/** A short text with a rupee sign: a price (a long block that merely contains one is plain text). */
const isPrice = (el: Element) => {
  const text = el.textContent;
  return text.length <= 40 && text.includes('₹');
};

/** True when a control or a price lies under any probe point of the launcher. */
export function coversControl(
  launcher: Element,
  box: Box,
  stackAt: (x: number, y: number) => readonly Element[],
): boolean {
  for (const [x, y] of probePoints(box)) {
    const under = stackAt(x, y).find((el) => el !== launcher && !launcher.contains(el));
    if (!under) continue;
    if (under.closest(LAUNCHER_AVOID) !== null || isPrice(under)) return true;
  }
  return false;
}
