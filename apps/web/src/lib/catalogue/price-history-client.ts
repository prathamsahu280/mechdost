import { PriceHistorySchema, type PriceHistoryResponse } from '@mechdost/shared/price-history-api';

const API = (process.env.NEXT_PUBLIC_API_URL ?? '').replace(/\/$/, '');

/** The price history of another size, from the browser (public read); `null` on any failure (the link stays hidden). */
export async function fetchPriceHistoryClient(
  slug: string,
  sku: string,
  signal: AbortSignal,
): Promise<PriceHistoryResponse | null> {
  if (!API) return null;
  try {
    const url = `${API}/v1/catalogue/products/${encodeURIComponent(slug)}/price-history?sku=${encodeURIComponent(sku)}&city=RPR`;
    const res = await fetch(url, { signal });
    if (!res.ok) return null;
    const parsed = PriceHistorySchema.safeParse(await res.json());
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
