/**
 * The address in parts, the way Indian shops ask for it (founder 2026-12-06, decision 2026-12-06 "Address in
 * parts"): flat / house no. and building, street and area, landmark (optional), PIN code; city and state come from
 * the PIN. Saved addresses keep the parts in their own columns (house → `line1`, street → `line2`); tables with one
 * address line (partner applications, quote requests) store `composeAddressLine(house, street)`, the landmark keeps
 * its own field where the table has one. Pure and dependency-free, so every form and the API share one rule.
 */

/** "42" or "B-12" is a whole house number. */
export const ADDRESS_HOUSE_MIN = 1;
/** Street and area: a real name, not one letter. */
export const ADDRESS_STREET_MIN = 3;
/** One separator between the parts of a composed line; the split looks for it. */
const SEP = ', ';

export interface AddressParts {
  house: string;
  street: string;
}

const tidy = (v: string) => v.trim().replace(/\s+/g, ' ');

/** "house, street" — empty parts dropped, spaces tidied. Never adds anything the person did not type. */
export function composeAddressLine(house: string, street: string): string {
  return [tidy(house), tidy(street)].filter((p) => p !== '').join(SEP);
}

/** "house, street, landmark" for a store with one text line and no landmark field (the browser demo's orders). */
export function composeAddressWithLandmark(house: string, street: string, landmark: string): string {
  return [composeAddressLine(house, street), tidy(landmark)].filter((p) => p !== '').join(SEP);
}

/**
 * A stored single line back into parts for editing: text before the first comma is the house, the rest the street.
 * No comma: everything is the house and the street is empty (an older one-box address). Nothing is ever dropped:
 * `composeAddressLine(...splitAddressLine(x))` gives `x` back with tidied commas and spaces.
 */
export function splitAddressLine(line: string | null | undefined): AddressParts {
  const v = tidy(line ?? '');
  const at = v.indexOf(',');
  if (at < 0) return { house: v, street: '' };
  return {
    house: v.slice(0, at).trim(),
    street: v
      .slice(at + 1)
      .trim()
      .replace(/^,+\s*/, ''),
  };
}

/** A saved address (line1, line2) as parts: both columns as they are, or an older single `line1` split. */
export function partsFromSaved(
  line1: string | null | undefined,
  line2: string | null | undefined,
): AddressParts {
  const second = tidy(line2 ?? '');
  return second !== '' ? { house: tidy(line1 ?? ''), street: second } : splitAddressLine(line1);
}

export type AddressPartError = 'house' | 'street' | 'pincode';

/**
 * Which parts are missing or wrong. `streetOptional` is for editing an older one-box address whose single line has
 * no comma: it saved before, so it still saves (the person may add the street).
 */
export function addressPartErrors(
  parts: AddressParts & { pincode: string },
  opts: { streetOptional?: boolean } = {},
): AddressPartError[] {
  const out: AddressPartError[] = [];
  if (tidy(parts.house).length < ADDRESS_HOUSE_MIN) out.push('house');
  const street = tidy(parts.street);
  if (
    opts.streetOptional
      ? street.length > 0 && street.length < ADDRESS_STREET_MIN
      : street.length < ADDRESS_STREET_MIN
  )
    out.push('street');
  if (!/^[1-9][0-9]{5}$/.test(parts.pincode.trim())) out.push('pincode');
  return out;
}
