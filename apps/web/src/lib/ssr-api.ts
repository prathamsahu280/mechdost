import 'server-only';

/**
 * The website server's own calls to the API (Server Components, metadata, sitemap) all leave from one address, so the
 * API counts them in a separate, high bucket instead of the per-visitor guest limit (incident 2026-12-21: a crawl made
 * the API answer 429 to the website itself and product pages returned 500; spec 13, decisions 2026-12-21).
 *
 * The header carries `SSR_API_SECRET`, a server-only variable: it is not `NEXT_PUBLIC_`, so Next never inlines it into
 * client code, and this module refuses to add it in a browser. Never forward it to a visitor, never log it. When the
 * variable is unset (local dev, the demo build) nothing is added and the API counts as usual.
 */
export const SSR_HEADER = 'x-mechdost-ssr';

/** One retry of a read after a short, jittered wait when the API says 429 (busy), before the caller treats it as a failure. */
const RETRY_MIN_MS = 250;
const RETRY_SPREAD_MS = 150;

export function ssrApiHeaders(): Record<string, string> {
  if (typeof window !== 'undefined') return {};
  const secret = process.env.SSR_API_SECRET;
  return secret ? { [SSR_HEADER]: secret } : {};
}

type Fetcher = typeof fetch;

/**
 * `fetch` for server-side API READS: adds the trusted header and, on a 429, tries once more after 250–400 ms. Only
 * GET and HEAD are retried (a write is never repeated here). The retry reuses the caller's own `signal`, so a page
 * never waits longer than its time limit in all; an aborted signal means no retry.
 */
export async function ssrFetch(
  url: string,
  init: RequestInit & { next?: { revalidate?: number; tags?: string[] } } = {},
  fetcher: Fetcher = fetch,
  sleep: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
): Promise<Response> {
  const headers = { ...Object.fromEntries(new Headers(init.headers).entries()), ...ssrApiHeaders() };
  const withHeaders = { ...init, headers };
  const res = await fetcher(url, withHeaders);
  if (res.status !== 429) return res;
  const method = (init.method ?? 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') return res;
  if (init.signal?.aborted) return res;
  await sleep(RETRY_MIN_MS + Math.floor(Math.random() * RETRY_SPREAD_MS));
  if (init.signal?.aborted) return res;
  return fetcher(url, withHeaders);
}
