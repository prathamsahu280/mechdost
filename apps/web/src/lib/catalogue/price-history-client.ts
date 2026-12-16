import type { PriceHistoryResponse } from '@mechdost/shared/price-history-api';

const API = (process.env.NEXT_PUBLIC_API_URL ?? '').replace(/\/$/, '');
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Checks the answer by hand: the shared Zod schema must not reach the browser bundle (it put ~39 KB gz on every product
 * page, JS budget 2026-12-15). Same rules as `PriceHistorySchema`; the server read validates with the schema.
 */
export function readPriceHistory(raw: unknown): PriceHistoryResponse | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { today, days, todayLowPaise } = raw as { today?: unknown; days?: unknown; todayLowPaise?: unknown };
  if (typeof today !== 'string' || !DAY.test(today) || !Array.isArray(days) || days.length > 91) return null;
  // A key that is missing (an answer cached by the API before this field existed) is NOT "no record today": without
  // it the "lowest price" claim cannot be checked, so the answer counts as no history. `null` is the real "none".
  if (todayLowPaise === undefined) return null;
  const low = todayLowPaise;
  if (low !== null && (typeof low !== 'number' || !Number.isSafeInteger(low) || low < 0)) return null;
  const out: PriceHistoryResponse['days'] = [];
  for (const d of days as unknown[]) {
    if (typeof d !== 'object' || d === null) return null;
    const { day, pricePaise } = d as { day?: unknown; pricePaise?: unknown };
    if (typeof day !== 'string' || !DAY.test(day)) return null;
    if (typeof pricePaise !== 'number' || !Number.isSafeInteger(pricePaise) || pricePaise < 0) return null;
    out.push({ day, pricePaise });
  }
  return { today, todayLowPaise: low, days: out };
}

/** The price history of another size, from the browser (public read); `null` on any failure (the link stays hidden). */
export async function fetchPriceHistoryClient(
  slug: string,
  sku: string,
  city: string,
  signal: AbortSignal,
): Promise<PriceHistoryResponse | null> {
  if (!API) return null;
  try {
    const url = `${API}/v1/catalogue/products/${encodeURIComponent(slug)}/price-history?sku=${encodeURIComponent(sku)}&city=${encodeURIComponent(city)}`;
    const res = await fetch(url, { signal });
    return res.ok ? readPriceHistory(await res.json()) : null;
  } catch {
    return null;
  }
}
