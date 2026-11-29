/**
 * What an estimated saving is made of, when free delivery is part of it (simulation B12, 2026-11-29): the cart's
 * "vs the maker's printed MRP" figure also counted the waived delivery, so it read more than MRP minus price.
 * `template` holds `{mrp}` and `{delivery}`; null when the saving is all below MRP (nothing to explain).
 */
export function savingsSplitText(
  template: string,
  parts: { mrpPaise: number; deliveryPaise: number },
  format: (paise: number) => string,
): string | null {
  if (parts.deliveryPaise <= 0) return null;
  return template.replace('{mrp}', format(parts.mrpPaise)).replace('{delivery}', format(parts.deliveryPaise));
}
