import { PriceHistorySchema, type PriceHistoryResponse } from '@mechdost/shared/price-history-api';
import { CATALOGUE_SLUG_RE } from '@mechdost/shared/catalogue';
import { CITY } from './api-source';

const TIMEOUT_MS = 1500;

/**
 * The price history of one pack from the API, for the product page (server only). History is a nicety: a slow or failed
 * call, a 404 or a malformed body answers `null` (no link) and never breaks the page.
 */
export async function fetchPriceHistory(slug: string, sku: string): Promise<PriceHistoryResponse | null> {
  const base = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, '');
  if (!base || !CATALOGUE_SLUG_RE.test(slug)) return null;
  try {
    const url = new URL(`${base}/v1/catalogue/products/${slug}/price-history`);
    url.searchParams.set('sku', sku);
    url.searchParams.set('city', CITY);
    const res = await fetch(url.toString(), {
      next: { revalidate: 60, tags: ['catalogue'] },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const parsed = PriceHistorySchema.safeParse(await res.json());
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
