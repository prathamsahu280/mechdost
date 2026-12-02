import type { PhotoPart } from '@/content/vehicle-photos';
import { paperVital, type Tone } from './page-model';
import type { GarageVehicleDto, PartHealthDto, PartStatus } from './types';

/**
 * The bay's check points and lights (demo v2 on real data, 2026-12-02). A point reads the vehicle's own parts and
 * papers; status comes from the garage rules on the server (never from the photo); a part the vehicle does not track
 * draws no point. Pure functions so they are tested without a browser.
 */
export type SpotTone = Tone | 'none';

/** Ring colours: the demo's status colours, readable on the white dot and on the dark (lamp off) dot. */
export const SPOT_COLOURS: Readonly<Record<SpotTone, string>> = {
  ok: '#1f9d5c',
  soon: '#e0a526',
  due: '#e5484d',
  none: '#8b98ab',
};

const CODES: Record<Exclude<PhotoPart, 'papers'>, readonly string[]> = {
  tyre: ['tyre', 'tyre_front', 'tyre_rear', 'tyres'],
  battery: ['battery_12v', 'battery', 'ev_battery_pack'],
  oil: ['engine_oil'],
};

const RANK: Record<SpotTone, number> = { due: 3, soon: 2, ok: 1, none: 0 };
const PART_TONE: Record<PartStatus, SpotTone> = {
  due: 'due',
  watch: 'soon',
  good: 'ok',
  not_checked: 'none',
};

const worst = (tones: readonly SpotTone[]): SpotTone =>
  tones.reduce<SpotTone>((a, b) => (RANK[b] > RANK[a] ? b : a), 'none');

export interface Spot {
  tone: SpotTone;
  /** The vehicle's parts behind the point (empty for papers). */
  parts: PartHealthDto[];
}

/** The point for one part group, or null when the vehicle has no such part. */
export function spotFor(v: GarageVehicleDto, part: PhotoPart): Spot | null {
  if (part === 'papers') {
    const tones = (['insurance', 'puc'] as const).flatMap((g): SpotTone[] => {
      const pv = paperVital(v, g);
      return pv.kind === 'set' ? [pv.tone] : pv.kind === 'add' ? ['none'] : [];
    });
    return { tone: worst(tones), parts: [] };
  }
  const codes = CODES[part];
  const parts = v.parts.filter((p) => codes.includes(p.code));
  if (parts.length === 0) return null;
  // Checked parts decide; "not checked" only when none was checked.
  const checked = parts.filter((p) => p.status !== 'not_checked');
  return { tone: checked.length > 0 ? worst(checked.map((p) => PART_TONE[p.status])) : 'none', parts };
}

/** Which of the photo's points this vehicle shows, in tab order (tyre, battery, oil, papers). */
export function spotParts(v: GarageVehicleDto, placed: Partial<Record<PhotoPart, unknown>>): PhotoPart[] {
  return (['tyre', 'battery', 'oil', 'papers'] as const).filter(
    (k) => placed[k] !== undefined && spotFor(v, k) !== null,
  );
}

const r1 = (n: number) => String(Math.round(n * 10) / 10);

/**
 * The lights layer: a 1600 x 1000 SVG over the 16:10 photo box (x % * 16, y % * 10). Headlights throw a beam in
 * `beam` degrees (180 = left) with a glow; tail lights glow red; a soft pool where the beam meets the floor. Every
 * drawn piece has class `gb-on` (hidden until the lamp is off). Built from our own numbers only (no user text).
 */
export function bayLightsSvg(
  u: string,
  l: {
    head: readonly (readonly [number, number, number])[];
    tail: readonly (readonly [number, number, number])[];
    beam: number;
    len: number;
    g: number;
  },
): string {
  const a = (l.beam * Math.PI) / 180;
  const dx = Math.cos(a);
  const dy = Math.sin(a);
  const px = -dy;
  const py = dx;
  const spread = Math.tan((15 * Math.PI) / 180) * l.len;
  let defs = `<filter id="${u}bb" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="14"/></filter>`;
  let beams = '';
  let glows = '';
  l.head.forEach(([x, y, r], i) => {
    const hx = x * 16;
    const hy = y * 10;
    const R = r * 16;
    const w0 = R * 0.75;
    const ex = hx + dx * l.len;
    const ey = hy + dy * l.len;
    defs += `<linearGradient id="${u}g${String(i)}" gradientUnits="userSpaceOnUse" x1="${r1(hx)}" y1="${r1(hy)}" x2="${r1(ex)}" y2="${r1(ey)}"><stop offset="0" stop-color="#fff6dc" stop-opacity=".85"/><stop offset=".35" stop-color="#fff1c9" stop-opacity=".38"/><stop offset="1" stop-color="#fff1c9" stop-opacity="0"/></linearGradient><filter id="${u}h${String(i)}" x="-3" y="-3" width="7" height="7"><feGaussianBlur stdDeviation="${r1(R * 0.9)}"/></filter><filter id="${u}c${String(i)}" x="-2" y="-2" width="5" height="5"><feGaussianBlur stdDeviation="${r1(R * 0.22)}"/></filter>`;
    beams += `<path class="gb-on gb-beam" d="M${r1(hx + px * w0)} ${r1(hy + py * w0)} L${r1(ex + px * spread)} ${r1(ey + py * spread)} L${r1(ex - px * spread)} ${r1(ey - py * spread)} L${r1(hx - px * w0)} ${r1(hy - py * w0)}Z" fill="url(#${u}g${String(i)})" filter="url(#${u}bb)"/>`;
    glows += `<ellipse class="gb-on" cx="${r1(hx)}" cy="${r1(hy)}" rx="${r1(R * 2.8)}" ry="${r1(R * 2.4)}" fill="#ffe7b0" filter="url(#${u}h${String(i)})"/><circle class="gb-on" cx="${r1(hx)}" cy="${r1(hy)}" r="${r1(R * 0.95)}" fill="#fffdf2" filter="url(#${u}c${String(i)})"/>`;
  });
  const first = l.head[0];
  let pool = '';
  if (first) {
    defs += `<radialGradient id="${u}fp"><stop offset="0" stop-color="#ffefc4" stop-opacity=".42"/><stop offset="1" stop-color="#ffefc4" stop-opacity="0"/></radialGradient>`;
    pool = `<ellipse class="gb-on" cx="${r1(first[0] * 16 + dx * l.len * 0.6)}" cy="${r1(l.g * 1000 + 14)}" rx="420" ry="48" fill="url(#${u}fp)"/>`;
  }
  l.tail.forEach(([x, y, r], i) => {
    const R = r * 16;
    defs += `<filter id="${u}t${String(i)}" x="-3" y="-3" width="7" height="7"><feGaussianBlur stdDeviation="${r1(R * 0.8)}"/></filter><filter id="${u}tc${String(i)}" x="-2" y="-2" width="5" height="5"><feGaussianBlur stdDeviation="${r1(R * 0.22)}"/></filter>`;
    glows += `<ellipse class="gb-on" cx="${r1(x * 16)}" cy="${r1(y * 10)}" rx="${r1(R * 2.6)}" ry="${r1(R * 2.2)}" fill="#ff2a1f" filter="url(#${u}t${String(i)})"/><circle class="gb-on" cx="${r1(x * 16)}" cy="${r1(y * 10)}" r="${r1(R * 0.8)}" fill="#ff6a55" filter="url(#${u}tc${String(i)})"/>`;
  });
  return `<svg class="gb-lights" viewBox="0 0 1600 1000" preserveAspectRatio="none" aria-hidden="true" focusable="false"><defs>${defs}</defs>${pool}${beams}${glows}</svg>`;
}
