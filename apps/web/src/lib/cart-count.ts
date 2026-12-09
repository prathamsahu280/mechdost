/**
 * The number on the header cart badge and the number of units the cart page lists are the same sum over the same lines
 * (live bug 2026-12-09: the badge said 13 while the page said "empty"). One function, used by both.
 */
export const cartUnitCount = (lines: readonly { qty: number }[]): number =>
  lines.reduce((n, l) => n + l.qty, 0);
