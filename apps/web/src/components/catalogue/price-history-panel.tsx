'use client';

import { X } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  buildPriceHistory,
  defaultPriceRange,
  type PriceHistoryRange,
  type PriceHistoryView,
  type PriceRecord,
  type PriceSentence,
} from '@mechdost/shared/price-history';
import { track } from '@/lib/analytics';
import { chartGeometry } from '@/lib/catalogue/price-history-chart';
import type { PriceHistoryLabels } from '@/lib/catalogue/price-history-labels';
import { formatPrice } from '@/lib/format';

const fill = (text: string, values: Record<string, string | number>) =>
  text.replace(/\{(\w+)\}/g, (_, k: string) => String(values[k] ?? ''));

function dayFormatter(locale: string): (day: string) => string {
  const f = new Intl.DateTimeFormat(locale === 'hi' ? 'hi-IN-u-nu-latn' : 'en-IN', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
  return (day) => f.format(new Date(`${day}T00:00:00Z`));
}

function sentenceText(s: PriceSentence, labels: PriceHistoryLabels, date: (d: string) => string): string {
  switch (s.kind) {
    case 'lowest':
      return fill(labels.isLow, { days: s.days });
    case 'above':
      return fill(labels.above, { amount: formatPrice(s.abovePaise), days: s.days });
    case 'flat':
      return fill(labels.flat, { days: s.days });
    case 'since':
      return fill(labels.since, { date: date(s.day) });
  }
}

/**
 * The price-history panel (founder 2026-12-15, version A): a bottom sheet on phones and a dialog on computers on one
 * native `<dialog>` (focus trap, Esc, and a tap outside close it, so does the button). One plain sentence, 30/90 days,
 * a stepped line (plain SVG) with a touch and keyboard readout, lowest and highest, and the list of changes. Never
 * changed or under 30 days of records: the sentence only. The 90-day choice only when it holds more than 30 days.
 * Selected state is a colour, never a tick.
 */
export interface PriceHistoryPanelProps {
  slug: string;
  sku: string;
  records: readonly PriceRecord[];
  today: string;
  live: number;
  /** The "Lowest price in the last 30 days" line was showing when the panel opened (analytics). */
  lowestLine: boolean;
  locale: string;
  labels: PriceHistoryLabels;
  onClose: () => void;
}

export default function PriceHistoryPanel({
  slug,
  sku,
  records,
  today,
  live,
  lowestLine,
  locale,
  labels,
  onClose,
}: PriceHistoryPanelProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [range, setRange] = useState<PriceHistoryRange>(() => defaultPriceRange(records, today, live));
  const view = useMemo(() => buildPriceHistory(records, today, live, range), [records, today, live, range]);
  const ninety = useMemo(() => buildPriceHistory(records, today, live, 90).canNinety, [records, today, live]);
  const date = useMemo(() => dayFormatter(locale), [locale]);
  const [showChanges, setShowChanges] = useState(false);

  // Opening the panel is the event (the link stays small: no history maths ships with the page).
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    const first = buildPriceHistory(records, today, live, defaultPriceRange(records, today, live));
    track('price_history_opened', { slug, sku, range: first.range, lowestLine, chart: first.chart });
  }, [records, today, live, slug, sku, lowestLine]);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    // The panel is unmounted on close, so focus goes back to the link that opened it by hand.
    const opener = document.activeElement;
    if (!d.open) d.showModal();
    return () => {
      if (d.open) d.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);

  const choose = (next: PriceHistoryRange) => {
    if (next === range) return;
    setRange(next);
    track('price_history_range_changed', { slug, sku, range: next });
  };

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="m-0 mt-auto max-h-[92%] w-full max-w-none overflow-auto rounded-t-[18px] border border-line bg-surface p-[18px] pb-[22px] text-ink backdrop:bg-[#0a142499] md:m-auto md:max-w-[560px] md:rounded-[18px] md:p-[22px]"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id={titleId} className="font-heading text-lg font-extrabold">
          {labels.title}
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label={labels.close}
          className="press -mr-2 grid size-11 place-items-center rounded-button text-ink"
        >
          <X aria-hidden="true" className="size-5 shrink-0" />
        </button>
      </div>
      <p className="mt-1.5 font-semibold" data-testid="price-history-sentence">
        {sentenceText(view.sentence, labels, date)}
      </p>
      {view.lastChangeDay && !view.young ? (
        <p className="mt-0.5 text-[13px] text-muted">
          {fill(labels.sinceChange, { date: date(view.lastChangeDay) })}
        </p>
      ) : view.young ? (
        <p className="mt-0.5 text-[13px] text-muted">{labels.young}</p>
      ) : null}

      {ninety ? (
        <div
          role="group"
          aria-label={labels.range}
          className="mt-3.5 inline-flex rounded-[9px] bg-surface-alt p-[3px] ring-1 ring-line ring-inset"
        >
          {([30, 90] as const).map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={range === n}
              onClick={() => {
                choose(n);
              }}
              className={`press min-h-11 rounded-lg px-3.5 text-sm font-bold ${
                range === n ? 'bg-selected-bg text-selected-fg' : 'text-muted'
              }`}
            >
              {n === 30 ? labels.d30 : labels.d90}
            </button>
          ))}
        </div>
      ) : null}

      {view.chart ? (
        <>
          <Chart
            view={view}
            locale={locale}
            labels={labels}
            date={date}
            sentence={sentenceText(view.sentence, labels, date)}
          />
          {view.points.some((p) => p.pricePaise === null) ? (
            <p className="mt-2 text-[13px] text-muted">{labels.unknownGap}</p>
          ) : null}
          <div className="mt-3.5 grid grid-cols-2 gap-3">
            {(
              [
                [labels.low, view.low],
                [labels.high, view.high],
              ] as const
            ).map(([k, v]) => (
              <div key={k} className="rounded-xl bg-surface-alt px-3 py-2.5">
                <span className="block text-xs text-muted">{k}</span>
                <b className="font-heading text-lg font-extrabold">{formatPrice(v)}</b>
              </div>
            ))}
          </div>
          <button
            type="button"
            aria-expanded={showChanges}
            aria-controls={`${titleId}-changes`}
            onClick={() => {
              setShowChanges((v) => !v);
            }}
            className="press mt-1 inline-flex min-h-11 items-center text-sm font-bold underline underline-offset-4"
          >
            {showChanges ? labels.less : labels.more}
          </button>
          <ul id={`${titleId}-changes`} hidden={!showChanges} className="m-0 list-none p-0">
            {[...view.changes].reverse().map((c) => (
              <li key={c.day} className="flex justify-between gap-3 border-t border-line py-2.5">
                <span className="text-muted">{c === view.changes[0] ? labels.start : date(c.day)}</span>
                <div className="text-right">
                  {c.diffPaise !== null ? (
                    <small className="mr-2 text-xs text-muted">
                      {fill(c.diffPaise < 0 ? labels.down : labels.up, {
                        amount: formatPrice(Math.abs(c.diffPaise)),
                      })}
                    </small>
                  ) : null}
                  <b>{formatPrice(c.pricePaise)}</b>
                </div>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <p className="mt-3 text-[13px] text-muted">{labels.foot}</p>
    </dialog>
  );
}

/** The stepped line. A slider for the readout: arrow keys, Home and End move it; touch and pointer drag it. */
function Chart({
  view,
  labels,
  date,
  sentence,
}: {
  view: PriceHistoryView;
  locale: string;
  labels: PriceHistoryLabels;
  date: (d: string) => string;
  sentence: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [at, setAt] = useState<number | null>(null);
  const height = 196;

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      setWidth(el.clientWidth);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => {
      ro.disconnect();
    };
  }, []);

  const n = view.points.length;
  const geo = useMemo(
    () => (width > 0 ? chartGeometry(view.points, { width, height }) : null),
    [view.points, width],
  );
  const k = at ?? n - 1;
  const point = view.points[k];
  const readout = point
    ? point.pricePaise === null
      ? fill(labels.readout, { price: labels.gap, date: date(point.day) })
      : fill(labels.readout, {
          price: formatPrice(point.pricePaise),
          date: k === n - 1 ? labels.today : date(point.day),
        })
    : '';
  const hasPrice = point?.pricePaise !== null && point?.pricePaise !== undefined;

  const fromPointer = (clientX: number) => {
    const el = box.current;
    if (!el || !geo) return;
    const { left, right } = geo.plot;
    const x = clientX - el.getBoundingClientRect().left;
    setAt(Math.max(0, Math.min(n - 1, Math.round(((x - left) / (right - left)) * (n - 1)))));
  };

  return (
    <div
      ref={box}
      tabIndex={0}
      role="slider"
      aria-label={`${labels.title}. ${sentence}. ${labels.low} ${formatPrice(view.low)}, ${labels.high} ${formatPrice(view.high)}. ${labels.chart}`}
      aria-valuemin={0}
      aria-valuemax={n - 1}
      aria-valuenow={k}
      aria-valuetext={readout}
      onPointerMove={(e) => {
        fromPointer(e.clientX);
      }}
      onPointerDown={(e) => {
        fromPointer(e.clientX);
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === 'mouse') setAt(null);
      }}
      onBlur={() => {
        setAt(null);
      }}
      onKeyDown={(e) => {
        const step = { ArrowLeft: -1, ArrowRight: 1, ArrowDown: -1, ArrowUp: 1 }[e.key];
        if (step !== undefined) {
          e.preventDefault();
          setAt(Math.max(0, Math.min(n - 1, k + step)));
        } else if (e.key === 'Home' || e.key === 'End') {
          e.preventDefault();
          setAt(e.key === 'Home' ? 0 : n - 1);
        }
      }}
      className="relative mt-[22px] touch-pan-y rounded-lg"
      style={{ minHeight: height }}
      data-testid="price-history-chart"
    >
      {geo ? (
        <svg
          width={width}
          height={height}
          viewBox={`0 0 ${width} ${height}`}
          aria-hidden="true"
          className="block overflow-visible"
        >
          {geo.ticks.map((t) => (
            <g key={t.paise}>
              <line x1={geo.plot.left} x2={geo.plot.right} y1={t.y} y2={t.y} className="stroke-line" />
              <text x={geo.plot.left - 8} y={t.y + 4} textAnchor="end" className="fill-muted text-xs">
                {formatPrice(t.paise)}
              </text>
            </g>
          ))}
          <text x={geo.plot.left} y={height - 4} className="fill-muted text-xs">
            {date(view.points[0]?.day ?? '')}
          </text>
          <text x={geo.plot.right} y={height - 4} textAnchor="end" className="fill-muted text-xs">
            {labels.today}
          </text>
          {geo.runs.map((r) =>
            r.single ? (
              <circle key={r.line} cx={r.x0} cy={r.y0} r={3} className="fill-[var(--color-series)]" />
            ) : (
              <g key={r.line}>
                <path d={r.area} className="fill-[var(--color-series)] opacity-10" />
                <path
                  d={r.line}
                  fill="none"
                  strokeWidth={2}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  className="stroke-[var(--color-series)]"
                />
              </g>
            ),
          )}
          {at !== null ? (
            <line
              x1={geo.x(k)}
              x2={geo.x(k)}
              y1={geo.plot.top}
              y2={geo.plot.bottom}
              className="stroke-input-border"
            />
          ) : null}
          {hasPrice ? (
            <circle
              cx={geo.x(k)}
              cy={geo.y(point.pricePaise ?? 0)}
              r={5}
              strokeWidth={2}
              className="fill-[var(--color-series)] stroke-surface"
            />
          ) : null}
        </svg>
      ) : null}
      {at !== null && geo ? (
        <div
          className="pointer-events-none absolute -top-4 -translate-x-1/2 rounded-lg bg-ink px-2 py-1 text-xs leading-snug whitespace-nowrap text-surface"
          style={{ left: Math.min(width - 40, Math.max(40, geo.x(k))) }}
        >
          <b className="block text-sm">{hasPrice ? formatPrice(point.pricePaise ?? 0) : labels.gap}</b>
          <span>{k === n - 1 ? labels.today : date(point?.day ?? '')}</span>
        </div>
      ) : null}
    </div>
  );
}
