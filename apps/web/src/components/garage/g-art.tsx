import type { VehicleKind } from '@/lib/garage/page-model';

/**
 * The vehicle drawings of the night-garage design (scooter, bike, car), painted with the vehicle's colour. The SVG
 * is built from our own constants (hex colours from `PAINTS`, a counted id), never from user text, and is
 * decorative (`aria-hidden`): the name and plate beside it carry the meaning.
 */
const HEX = /^#[0-9a-f]{6}$/i;

function wheel(id: string, x: number, y: number, r: number): string {
  const spokes = [0, 60, 120]
    .map(
      (a) =>
        `<rect x="${x - 1.5}" y="${y - r * 0.5}" width="3" height="${r}" rx="1.5" fill="#3a404b" transform="rotate(${a} ${x} ${y})"/>`,
    )
    .join('');
  return `<g><circle cx="${x}" cy="${y}" r="${r}" fill="url(#${id}t)"/><circle cx="${x}" cy="${y}" r="${r * 0.55}" fill="url(#${id}r)"/>${spokes}<circle cx="${x}" cy="${y}" r="${r * 0.16}" fill="#20242b"/></g>`;
}

export function vehicleSvg(kind: VehicleKind, paint: readonly [string, string], id: string): string {
  const [c1, c2] = paint.map((c) => (HEX.test(c) ? c : '#8b98ab')) as [string, string];
  const defs = `<defs><linearGradient id="${id}b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient><linearGradient id="${id}s" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient><radialGradient id="${id}t" cx=".5" cy=".5" r=".5"><stop offset=".55" stop-color="#14161b"/><stop offset=".8" stop-color="#2a2e36"/><stop offset="1" stop-color="#0b0c0f"/></radialGradient><radialGradient id="${id}r" cx=".4" cy=".35" r=".7"><stop offset="0" stop-color="#e9edf3"/><stop offset="1" stop-color="#6f7886"/></radialGradient></defs>`;
  if (kind === 'car')
    return `<svg viewBox="0 0 340 150" aria-hidden="true" focusable="false">${defs}<path d="M18 104 Q16 86 34 80 L70 72 Q96 48 136 40 L206 38 Q240 40 266 62 L300 70 Q324 76 324 94 L326 106 Q326 114 316 116 L30 116 Q18 115 18 104Z" fill="url(#${id}b)"/><path d="M100 70 Q122 50 150 46 L196 45 Q222 47 244 66 Z" fill="#0d1726" opacity=".92"/><path d="M172 46 L174 68" stroke="${c2}" stroke-width="5"/><path d="M40 84 Q170 70 316 86" stroke="url(#${id}s)" stroke-width="3" fill="none"/><path d="M30 98 L320 100" stroke="#00000033" stroke-width="2"/><rect x="304" y="82" width="18" height="7" rx="3" fill="#ffe7b3"/><rect x="18" y="86" width="12" height="7" rx="3" fill="#ff4a3d"/>${wheel(id, 84, 114, 24)}${wheel(id, 262, 114, 24)}</svg>`;
  if (kind === 'bike')
    return `<svg viewBox="0 0 340 170" aria-hidden="true" focusable="false">${defs}<path d="M168 60 L222 60 L246 38 L262 38" stroke="#2a2f38" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M120 70 Q150 50 196 56 L214 62 Q218 84 196 92 L132 96 Q112 92 120 70Z" fill="url(#${id}b)"/><path d="M132 66 Q162 54 200 60" stroke="url(#${id}s)" stroke-width="3" fill="none"/><path d="M96 76 L132 70 L134 80 L100 86Z" fill="#1b1f27"/><path d="M150 96 L180 96 L186 118 L146 118Z" fill="#2b313c"/><circle cx="166" cy="110" r="9" fill="#545c69"/><path d="M232 46 L260 128" stroke="#9aa3b1" stroke-width="5" stroke-linecap="round"/><path d="M100 120 L150 100" stroke="#596170" stroke-width="5" stroke-linecap="round"/><rect x="250" y="34" width="20" height="12" rx="4" fill="#ffe7b3"/>${wheel(id, 92, 122, 32)}${wheel(id, 258, 122, 32)}</svg>`;
  return `<svg viewBox="0 0 340 170" aria-hidden="true" focusable="false">${defs}<path d="M222 46 L246 40" stroke="#2a2f38" stroke-width="6" stroke-linecap="round"/><path d="M214 46 Q236 88 250 120" stroke="#9aa3b1" stroke-width="6" stroke-linecap="round"/><path d="M206 44 Q226 46 232 70 L238 104 Q230 116 214 114 L206 70Z" fill="url(#${id}b)"/><path d="M100 98 Q104 76 140 74 L208 78 Q214 104 196 120 L120 122 Q98 118 100 98Z" fill="url(#${id}b)"/><path d="M118 78 Q122 66 144 64 L196 66 Q204 68 202 76 L122 80Z" fill="#1b1f27"/><path d="M112 92 Q160 82 206 90" stroke="url(#${id}s)" stroke-width="3" fill="none"/><rect x="228" y="52" width="14" height="10" rx="4" fill="#ffe7b3"/><rect x="96" y="96" width="8" height="8" rx="2" fill="#ff4a3d"/>${wheel(id, 118, 128, 24)}${wheel(id, 246, 128, 24)}</svg>`;
}

/** Inline drawing; `id` keeps the gradient ids of two drawings on one page apart. */
export function VehicleArt({
  kind,
  paint,
  id,
}: {
  kind: VehicleKind;
  paint: readonly [string, string];
  id: string;
}) {
  return <span className="block" dangerouslySetInnerHTML={{ __html: vehicleSvg(kind, paint, id) }} />;
}
