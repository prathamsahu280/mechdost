'use client';

import dynamic from 'next/dynamic';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  buildPriceHistory,
  defaultPriceRange,
  isLowestIn30Days,
  type PriceRecord,
} from '@mechdost/shared/price-history';
import type { PriceHistoryResponse } from '@mechdost/shared/price-history-api';
import { track } from '@/lib/analytics';
import { fetchPriceHistoryClient } from '@/lib/catalogue/price-history-client';
import type { PriceHistoryLabels } from '@/lib/catalogue/price-history-labels';

/** The panel (dialog, chart, list) is a separate chunk: it downloads on the first tap, never with the page. */
const PriceHistoryPanel = dynamic(() => import('./price-history-panel'), { ssr: false });

/** Splits the API answer into the recorded days and today's live price. */
function parts(
  data: PriceHistoryResponse | null,
): { records: PriceRecord[]; live: number | null; today: string } | null {
  if (!data || data.days.length === 0) return null;
  const live = data.days.find((d) => d.day === data.today)?.pricePaise ?? null;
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
  reserve,
  locale,
  labels,
}: {
  slug: string;
  sku: string;
  initialSku: string;
  initial: PriceHistoryResponse | null;
  reserve: boolean;
  locale: string;
  labels: PriceHistoryLabels;
}) {
  const [bySku, setBySku] = useState<Record<string, PriceHistoryResponse | null>>({ [initialSku]: initial });
  const [open, setOpen] = useState(false);
  const asked = useRef(new Set<string>([initialSku]));

  useEffect(() => {
    if (asked.current.has(sku)) return;
    asked.current.add(sku);
    const ctl = new AbortController();
    void fetchPriceHistoryClient(slug, sku, ctl.signal).then((data) => {
      if (!ctl.signal.aborted) setBySku((prev) => ({ ...prev, [sku]: data }));
    });
    // A quick switch of size keeps the answers already asked for; an aborted one is asked for again next time.
    return () => {
      ctl.abort();
      asked.current.delete(sku);
    };
  }, [slug, sku]);

  const answer = bySku[sku] ?? null;
  const data = useMemo(() => parts(answer), [answer]);
  const view = useMemo(
    () =>
      data?.live === null || data?.live === undefined
        ? null
        : buildPriceHistory(data.records, data.today, data.live, 30),
    [data],
  );
  const lowest =
    data?.live !== null && data?.live !== undefined && isLowestIn30Days(data.records, data.today, data.live);

  if (!data || !view?.available) return reserve ? <div className="min-h-11" aria-hidden="true" /> : null;

  const openPanel = () => {
    const range = defaultPriceRange(data.records, data.today, data.live ?? 0);
    track('price_history_opened', {
      slug,
      sku,
      range,
      lowestLine: lowest,
      chart: buildPriceHistory(data.records, data.today, data.live, range).chart,
    });
    setOpen(true);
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
      {open ? (
        <PriceHistoryPanel
          key={sku}
          slug={slug}
          sku={sku}
          records={data.records}
          today={data.today}
          live={data.live ?? 0}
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
