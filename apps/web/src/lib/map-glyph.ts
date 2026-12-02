/**
 * Line icons for map markers and map controls, built with DOM APIs (MapLibre markers are plain DOM, and no icon library
 * ships with the map). They replaced the wrench, house and satellite emoji in the pins and the map switch (decisions 2026-12-02 "No
 * emoji as icons"). Same 24 px grid and stroke style as lucide; always `aria-hidden` (the button carries the name).
 */
const PATHS = {
  wrench: [
    'M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z',
  ],
  home: [
    'M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8',
    'M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  ],
  satellite: [
    'M13 7 9 3 5 7l4 4',
    'm17 11 4 4-4 4-4-4',
    'm8 12 4 4 6-6-4-4Z',
    'm16 8 3-3',
    'M9 21a6 6 0 0 0-6-6',
  ],
} as const;
export type MapGlyph = keyof typeof PATHS;

export function mapGlyph(name: MapGlyph, size = 16): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  const attrs: Record<string, string> = {
    'aria-hidden': 'true',
    focusable: 'false',
    viewBox: '0 0 24 24',
    width: String(size),
    height: String(size),
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '2',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
  };
  for (const [k, v] of Object.entries(attrs)) svg.setAttribute(k, v);
  for (const d of PATHS[name]) {
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}
