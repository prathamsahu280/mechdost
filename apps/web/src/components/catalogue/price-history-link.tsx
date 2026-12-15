'use client';

import { useEffect, useMemo, useRef, useState, type ComponentType } from 'react';
import { isLowestIn30Days, type PriceRecord } from '@mechdost/shared/price-history';
import type { PriceHistoryResponse } from '@mechdost/shared/price-history-api';
import type { PriceHistoryPanelProps } from './price-history-panel';
import type { PriceHistoryLabels } from '@/lib/catalogue/price-history-labels';

/** The panel (dialog, chart, list) is a separate chunk: it downloads on the first tap, never with the page. */
type Panel = ComponentType<PriceHistoryPanelProps>;

/** Splits the API answer into the recorded days and today's live price. */
function parts(
  data: PriceHistoryResponse | null,
): { records: PriceRecord[]; live: number; today: string } | null {
  if (!data || data.days.length === 0) return null;
  const live = data.days.find((d) => d.day === data.today)?.pricePaise;
  if (live === undefined) return null;
  return { records: data.days.filter((d) => d.day < data.today), live, today: data.today };
}

/**
 * "Price history" link under the price, with the "Lowest price in the last 30 days" line beside it when it is true
 * (founder 2026-12-15, version A). The default size's history arrives with the page; on a product sold in several sizes
 * it follows the chosen size (fetched from the public API, kept per size). No records: nothing renders.
 * `reserve` keeps the 44 px row in place while another size loads or has no history, so the page never shifts.
 */
export function PriceHistoryLink({
  slug,
  sku,
  initialSku,
  initial,
  city,
  displayedPaise,
  reserve,
  locale,
  labels,
}: {
  slug: string;
  sku: string;
  initialSku: string;
  /** The default size's answer; `undefined` = the server could not load it in time: the browser asks again. */
  initial: PriceHistoryResponse | null | undefined;
  /** The page's city (the same one the server asked for). */
  city: string;
  /** The price shown on the page for this size, paise: the line appears only if the history's live price equals it. */
  displayedPaise: number | null;
  reserve: boolean;
  locale: string;
  labels: PriceHistoryLabels;
}) {
  const [bySku, setBySku] = useState<Record<string, PriceHistoryResponse | null>>(
    initial === undefined ? {} : { [initialSku]: initial },
  );
  const [Panel, setPanel] = useState<Panel | null>(null);
  const [open, setOpen] = useState(false);
  const asked = useRef(new Set<string>(initial === undefined ? [] : [initialSku]));

  useEffect(() => {
    if (asked.current.has(sku)) return;
    asked.current.add(sku);
    const ctl = new AbortController();
    // The browser's own read (another size, or the server could not answer in time) is a separate chunk: the default
    // size's answer comes with the page and needs none of it.
    void import('@/lib/catalogue/price-history-client')
      .then((m) => m.fetchPriceHistoryClient(slug, sku, city, ctl.signal))
      .then((data) => {
        if (!ctl.signal.aborted) setBySku((prev) => ({ ...prev, [sku]: data }));
      });
    // A quick switch of size keeps the answers already asked for; an aborted one is asked for again next time.
    return () => {
      ctl.abort();
      asked.current.delete(sku);
    };
  }, [slug, sku, city]);

  const answer = bySku[sku] ?? null;
  const data = useMemo(() => parts(answer), [answer]);
  const lowest = useMemo(
    () =>
      data !== null && displayedPaise === data.live && isLowestIn30Days(data.records, data.today, data.live),
    [data, displayedPaise],
  );

  // A size still loading (or the server's answer is being fetched again) keeps its 44 px row: nothing moves.
  if (!data) return reserve || initial === undefined ? <div className="min-h-11" aria-hidden="true" /> : null;

  // A plain import() on the first tap (no loadable runtime ships with the page: JS budget).
  const openPanel = () => {
    setOpen(true);
    if (!Panel)
      void import('./price-history-panel').then((m) => {
        setPanel(() => m.default);
      });
  };

  return (
    <div className="flex min-h-11 flex-wrap items-center gap-x-4 gap-y-1">
      <button
        type="button"
        onClick={openPanel}
        aria-haspopup="dialog"
        className="press inline-flex min-h-11 items-center text-sm font-bold text-ink underline underline-offset-4"
      >
        {labels.link}
      </button>
      {lowest ? <p className="text-sm font-bold text-success">{labels.lowestLine}</p> : null}
      {open && Panel ? (
        <Panel
          key={sku}
          slug={slug}
          sku={sku}
          records={data.records}
          today={data.today}
          live={data.live}
          lowestLine={lowest}
          locale={locale}
          labels={labels}
          onClose={() => {
            setOpen(false);
          }}
        />
      ) : null}
    </div>
  );
}
