import 'server-only';
import { PriceHistorySchema, type PriceHistoryResponse } from '@mechdost/shared/price-history-api';
import { CATALOGUE_SLUG_RE } from '@mechdost/shared/catalogue';
import { CITY } from './api-source';
import { ssrFetch } from '@/lib/ssr-api';

/** Short: a slow history must never hold up the product page; the browser loads it later (`failed`). */
const TIMEOUT_MS = 800;

export type PriceHistoryResult = { kind: 'ok'; data: PriceHistoryResponse | null } | { kind: 'failed' };

/**
 * The price history of one pack from the API, for the product page (server only). History is a nicety: a slow or failed
 * call, a 404 or a malformed body answers `null` (no link) and never breaks the page.
 */
export async function fetchPriceHistory(slug: string, sku: string): Promise<PriceHistoryResult> {
  const base = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, '');
  if (!base || !CATALOGUE_SLUG_RE.test(slug)) return { kind: 'ok', data: null };
  try {
    const url = new URL(`${base}/v1/catalogue/products/${slug}/price-history`);
    url.searchParams.set('sku', sku);
    url.searchParams.set('city', CITY);
    const res = await ssrFetch(url.toString(), {
      next: { revalidate: 60, tags: ['catalogue'] },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    // 404 = no such pack here: nothing to show. Anything else that is not an answer is a failure to retry in the browser.
    if (res.status === 404) return { kind: 'ok', data: null };
    if (!res.ok) return { kind: 'failed' };
    const parsed = PriceHistorySchema.safeParse(await res.json());
    return parsed.success ? { kind: 'ok', data: parsed.data } : { kind: 'failed' };
  } catch {
    return { kind: 'failed' };
  }
}
