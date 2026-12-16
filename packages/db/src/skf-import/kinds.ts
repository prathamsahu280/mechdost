import type { PlannedCategory } from '../battery-import/types';

/**
 * What an SKF part is, from its `Type` column (founder 2026-12-17: only the 22 two-wheeler parts of the Splendor list
 * for now): category, HSN and the readable type name. A Type that matches no rule is NOT imported and is listed in the
 * report (never guessed). Categories sit under the top-level `spare-parts` and `bearings`; the importer creates what is
 * missing (data rows only, no migration).
 */
export const SPARE_PARTS: PlannedCategory = {
  slug: 'spare-parts',
  parent: null,
  name: 'Spare parts',
  nameHi: 'स्पेयर पार्ट्स',
};
export const BEARINGS: PlannedCategory = {
  slug: 'bearings',
  parent: null,
  name: 'Bearings',
  nameHi: 'बेयरिंग',
};

const sub = (parent: PlannedCategory, slug: string, name: string, nameHi: string): PlannedCategory => ({
  slug,
  parent: parent.slug,
  parentPlan: parent,
  name,
  nameHi,
});

export const SKF_CATEGORIES = {
  brakes: sub(SPARE_PARTS, 'brake-pads-shoes', 'Brake pads & shoes', 'ब्रेक पैड और ब्रेक शू'),
  clutch: sub(SPARE_PARTS, 'clutch-plates', 'Clutch & pressure plates', 'क्लच प्लेट और प्रेशर प्लेट'),
  chain: sub(SPARE_PARTS, 'chain-sprocket-kits', 'Chain & sprocket kits', 'चेन और स्प्रोकेट किट'),
  cables: sub(SPARE_PARTS, 'control-cables', 'Control cables', 'कंट्रोल केबल'),
  steering: sub(SPARE_PARTS, 'steering-race-kits', 'Steering race kits', 'स्टीयरिंग रेस किट'),
  wheelBearings: sub(BEARINGS, 'wheel-hub-bearings', 'Wheel & hub bearings', 'व्हील और हब बेयरिंग'),
  engineBearings: sub(
    BEARINGS,
    'engine-gearbox-bearings',
    'Engine & gearbox bearings',
    'इंजन और गियरबॉक्स बेयरिंग',
  ),
} as const;

export type SkfKind = keyof typeof SKF_CATEGORIES;

/** First rule that matches wins. */
const RULES: readonly [RegExp, SkfKind][] = [
  [/wheel bearing/i, 'wheelBearings'],
  [/engine bearing/i, 'engineBearings'],
  [/steering race/i, 'steering'],
  [/chain|sprocket/i, 'chain'],
  [/cable/i, 'cables'],
  [/clutch plate|pressure plate/i, 'clutch'],
  [/brake (?:pad|shoe)/i, 'brakes'],
];

export function kindOf(type: string): SkfKind | null {
  return RULES.find(([re]) => re.test(type))?.[1] ?? null;
}

/**
 * Proposed HSN (needs the founder's / accountant's confirmation): bearings 8482; other parts 8714 (parts of
 * motorcycles) when every segment of the part is two-wheeler, else 8708 (parts of motor vehicles). GST 18 % on all.
 */
export function hsnOf(kind: SkfKind, segments: ReadonlySet<string>): string {
  if (kind === 'wheelBearings' || kind === 'engineBearings') return '8482';
  return segments.size > 0 && [...segments].every((s) => s === '2W') ? '8714' : '8708';
}

/** "Bearing – Wheel Bearing Kit" → "Wheel Bearing Kit"; "Cables – Accelerator" → "Accelerator Cable". */
export function typeLabel(type: string): string {
  const parts = type
    .split(/\s*[\u2013\u2014]\s*|\s+-\s+/)
    .map((p) => p.trim())
    .filter((p) => p !== '');
  const first = parts[0] ?? type.trim();
  const last = parts[parts.length - 1] ?? first;
  if (parts.length < 2) return first;
  const stem = first.toLowerCase().replace(/s$/, '');
  if (last.toLowerCase().includes(stem)) return last;
  return `${last} ${first.replace(/s$/i, '')}`;
}
