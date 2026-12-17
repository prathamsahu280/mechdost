import { vehicleHi } from './hindi';

/**
 * Which end of the vehicle a part fits, where SKF's own price list says so and a wrong-end fitting is a brake safety
 * matter (founder and lead, 2026-12-17). Data for the listed parts only, limited to the models of the founder's list,
 * keyed by the letters and digits of the part number. Never derived from anything else.
 */
export interface FittingEnds {
  source: string;
  front: string[];
  rear: string[];
  both: string[];
}

export const FITTING_ENDS: Readonly<Record<string, FittingEnds>> = {
  VKAD4022: {
    source: 'SKF India public price list, read 2026-12-17',
    front: ['Splendor+', 'Splendor iSmart'],
    rear: ['Karizma', 'Hunk', 'Achiever'],
    both: ['Glamour', 'Passion X Pro', 'Pleasure'],
  },
};

const list = (models: readonly string[], hi: boolean) =>
  models.map((m) => (hi ? vehicleHi(m) : m)).join(', ');

/** "Front: A, B. Rear: C. Front and rear: D" (no closing full stop; the caller adds it) in English or Hindi. */
export function fittingEndsText(ends: FittingEnds, hi: boolean): string {
  const parts: [string, readonly string[]][] = hi
    ? [
        ['आगे', ends.front],
        ['पीछे', ends.rear],
        ['आगे और पीछे', ends.both],
      ]
    : [
        ['Front', ends.front],
        ['Rear', ends.rear],
        ['Front and rear', ends.both],
      ];
  return parts
    .filter(([, models]) => models.length > 0)
    .map(([label, models]) => `${label}: ${list(models, hi)}`)
    .join(hi ? '। ' : '. ');
}
