import { SERVICE_PINCODES_MAX } from '@mechdost/shared/partners';

/**
 * The "Areas you serve" chips of a partner application (founder 2026-12-21: "allow them to do multiple entries
 * easily"). Pure helpers so adding, pasting, deduping and the Chhattisgarh rule are unit-tested without rendering.
 * The API re-checks every rule; this only keeps a wrong PIN out of the list with a message next to the field.
 */
export const SERVICE_PINS_MAX = SERVICE_PINCODES_MAX;

/** Chhattisgarh PIN codes run 490xxx to 497xxx (same rule as the API, `cleanServicePincodes`). */
export const isChhattisgarhPin = (pin: string): boolean => /^49[0-7]\d{3}$/.test(pin);

/** What a typed or pasted text holds: the 6-digit PINs in order, and the pieces that are not PINs. */
export function splitPins(text: string): { pins: string[]; bad: string[] } {
  const pins: string[] = [];
  const bad: string[] = [];
  for (const token of text.split(/[\s,;|]+/)) {
    if (token === '') continue;
    if (/^[1-9]\d{5}$/.test(token)) pins.push(token);
    else bad.push(token);
  }
  return { pins, bad };
}

export interface AddResult {
  list: string[];
  /** PINs added this time. */
  added: string[];
  /** Valid PINs outside Chhattisgarh (not added). */
  outside: string[];
  /** Pieces that are not 6-digit PINs (not added). */
  invalid: string[];
  /** The list reached its maximum and some PINs were left out. */
  full: boolean;
}

/** Adds PINs to the list: duplicates ignored, non-Chhattisgarh PINs refused, at most `SERVICE_PINS_MAX`. */
export function addPins(list: readonly string[], text: string): AddResult {
  const { pins, bad } = splitPins(text);
  const next = [...list];
  const added: string[] = [];
  const outside: string[] = [];
  let full = false;
  for (const pin of pins) {
    if (next.includes(pin)) continue;
    if (!isChhattisgarhPin(pin)) {
      if (!outside.includes(pin)) outside.push(pin);
      continue;
    }
    if (next.length >= SERVICE_PINS_MAX) {
      full = true;
      continue;
    }
    next.push(pin);
    added.push(pin);
  }
  return { list: next, added, outside, invalid: bad, full };
}

export const removePin = (list: readonly string[], pin: string): string[] => list.filter((p) => p !== pin);

/** True when pasted text is more than one PIN (so the paste is split instead of typed into the field). */
export const isPinListPaste = (text: string): boolean => /[\s,;|]/.test(text.trim()) && /\d{6}/.test(text);
