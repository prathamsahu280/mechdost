import type { PinChoice, PincodeLookup } from '@/components/workshops/pincode-choices';

/**
 * What "Use my location" does to an address form's PIN field (simulation B11, 2026-11-29): an exact PIN (inside one
 * government boundary, clear of its edges) fills an empty field and stays editable; a PIN the person typed is never
 * overwritten; near a boundary the nearest PINs are offered to pick from, nothing is guessed.
 */
export function pinFromLookup(
  current: string,
  lookup: PincodeLookup | null,
): { fill: string | null; choices: PinChoice[] } {
  if (!lookup) return { fill: null, choices: [] };
  if (lookup.pincode) return { fill: current.trim() === '' ? lookup.pincode : null, choices: [] };
  return { fill: null, choices: current.trim() === '' ? lookup.candidates : [] };
}
