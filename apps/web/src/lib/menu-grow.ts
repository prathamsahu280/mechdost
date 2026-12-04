interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * `transform-origin` that makes a menu grow out of its button (pick 6B, motion rule 2 "Origin"): the button's
 * horizontal centre and its bottom edge, in the menu's own untransformed box. The menu may already be mid-scale
 * around its centre when measured (`@starting-style`), so its untransformed left/top come from the layout size
 * (`offsetWidth/Height`) around the same centre. Works on phones too, where the menu spans the header and the avatar
 * is not at its right edge.
 */
export function originFor(button: Box, menu: Box, layoutWidth: number, layoutHeight: number): string {
  const left = menu.left + menu.width / 2 - layoutWidth / 2;
  const top = menu.top + menu.height / 2 - layoutHeight / 2;
  const x = Math.round(button.left + button.width / 2 - left);
  const y = Math.round(button.top + button.height - top);
  return `${String(x)}px ${String(y)}px`;
}

export function growOrigin(button: Element, menu: HTMLElement): string {
  menu.style.transformOrigin = ''; // measure scaled around the centre (an earlier origin would skew the box)
  return originFor(
    button.getBoundingClientRect(),
    menu.getBoundingClientRect(),
    menu.offsetWidth,
    menu.offsetHeight,
  );
}
