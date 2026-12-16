import type { PricePoint } from '@mechdost/shared/price-history';

/**
 * Geometry of the price-history chart (founder 2026-12-15, version A): a stepped line (a price holds until the day it
 * changes), plain SVG paths, no chart library. Pure, so the shape rules (break at an unknown day, steps on the day of
 * the change) are unit-tested. Money in paise; the vertical axis is labelled in whole-rupee steps.
 */
export interface ChartBox {
  width: number;
  height: number;
}

const PAD = { left: 52, right: 12, top: 30, bottom: 26 } as const;
const STEPS_RUPEES = [
  1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 2500, 5000, 10000, 20000, 50000,
];

/** The smallest round rupee step that gives at most three gridlines across `rangePaise`. */
export function niceStep(rangePaise: number): number {
  const rupees = rangePaise / 100;
  return STEPS_RUPEES.find((s) => rupees / s <= 3) ?? 100000;
}

export interface ChartRun {
  /** The stepped line, `M x y H x V y …`. */
  line: string;
  /** The line closed down to the baseline, for the soft fill. */
  area: string;
  /** One known day between unknown days: no line to draw, a dot instead. */
  single: boolean;
  x0: number;
  y0: number;
}

export interface ChartGeometry {
  runs: ChartRun[];
  ticks: { paise: number; y: number }[];
  x: (index: number) => number;
  y: (paise: number) => number;
  plot: { left: number; right: number; top: number; bottom: number };
}

export function chartGeometry(points: readonly PricePoint[], box: ChartBox): ChartGeometry {
  const known = points.flatMap((p) => (p.pricePaise === null ? [] : [p.pricePaise]));
  const low = Math.min(...known);
  const high = Math.max(...known);
  const step = niceStep(Math.max(high - low, 1)) * 100;
  let lo = Math.floor(low / step) * step;
  let hi = Math.ceil(high / step) * step;
  if (lo === low) lo -= step; // keep the line off the edges
  if (hi === high) hi += step;
  const right = box.width - PAD.right;
  const bottom = box.height - PAD.bottom;
  const last = Math.max(points.length - 1, 1);
  const x = (i: number) => PAD.left + ((right - PAD.left) * i) / last;
  const y = (p: number) => PAD.top + (bottom - PAD.top) * (1 - (p - lo) / (hi - lo));
  const r = (n: number) => Number(n.toFixed(1));

  const ticks: ChartGeometry['ticks'] = [];
  for (let p = lo; p <= hi; p += step) ticks.push({ paise: p, y: y(p) });

  const runs: ChartRun[] = [];
  let i = 0;
  while (i < points.length) {
    const first = points[i]?.pricePaise ?? null;
    if (first === null) {
      i += 1;
      continue;
    }
    const start = i;
    let line = `M${r(x(i))} ${r(y(first))}`;
    let prev = first;
    i += 1;
    for (
      let p = points[i]?.pricePaise ?? null;
      i < points.length && p !== null;
      p = points[i]?.pricePaise ?? null
    ) {
      if (p !== prev) line += `H${r(x(i))}V${r(y(p))}`;
      prev = p;
      i += 1;
    }
    const end = i - 1;
    if (end > start) line += `H${r(x(end))}`;
    runs.push({
      line,
      area: `${line}V${r(y(lo))}H${r(x(start))}Z`,
      single: end === start,
      x0: x(start),
      y0: y(first),
    });
  }
  return { runs, ticks, x, y, plot: { left: PAD.left, right, top: PAD.top, bottom } };
}
