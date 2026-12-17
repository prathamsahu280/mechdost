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
  /**
   * Customer-facing contents that replace the printed ones: SKF's "F&R brake shoe set" is read as "front and rear" and
   * a front-only model was told it takes both. The printed text stays in the private `spec.printedApplication`.
   */
  contents?: { en: string; hi: string };
}

export const FITTING_ENDS: Readonly<Record<string, FittingEnds>> = {
  VKAD4022: {
    source: 'SKF India public price list, read 2026-12-17',
    front: ['Splendor+', 'Splendor iSmart'],
    rear: ['Karizma', 'Hunk', 'Achiever'],
    both: ['Glamour', 'Passion X Pro', 'Pleasure'],
    contents: { en: '1 set of brake shoes (2 pieces)', hi: '1 ब्रेक शू सेट (2 नग)' },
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

/** One line for the short summary (the bot reads it): "Front on A, B; rear on C; front and rear on D". */
export function fittingEndsSummary(ends: FittingEnds, hi: boolean): string {
  const parts: [string, readonly string[]][] = hi
    ? [
        ['आगे में', ends.front],
        ['पीछे में', ends.rear],
        ['आगे और पीछे में', ends.both],
      ]
    : [
        ['Front on', ends.front],
        ['rear on', ends.rear],
        ['front and rear on', ends.both],
      ];
  return parts
    .filter(([, models]) => models.length > 0)
    .map(([label, models]) => (hi ? `${label}: ${list(models, true)}` : `${label} ${list(models, false)}`))
    .join('; ');
}
