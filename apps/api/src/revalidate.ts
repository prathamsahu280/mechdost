import type { AppDeps } from './types';

/**
 * Tell the website to refresh what it cached by tag after staff publish content (design 2026-11-15 items 5, 6, 8;
 * the website's `/api/revalidate`, header secret `REVALIDATE_SECRET`). Best effort: the website's cache also expires
 * on its own within 60 seconds, so a failure here never fails the publish and nothing is retried.
 */
export type WebTag =
  | 'content'
  | 'site-layout'
  | 'company'
  // Egress pass 3 (decision 2026-12-08): the public response cache's writes refresh these too.
  | 'catalogue'
  | 'workshops'
  | 'roadside-city'
  | 'ustaad-access';

export type Revalidator = (tags: readonly WebTag[]) => Promise<void>;

export function createRevalidator(
  config: { webBaseUrl: string; webInternalUrl?: string | null; revalidateSecret: string | null },
  fetchImpl: typeof fetch = fetch,
): Revalidator {
  const attempt = async (tags: readonly WebTag[]): Promise<boolean> => {
    try {
      // The private address when there is one (compose `web-internal`): the secret header then never passes Caddy.
      const res = await fetchImpl(new URL('/api/revalidate', config.webInternalUrl ?? config.webBaseUrl), {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-revalidate-secret': config.revalidateSecret ?? '' },
        body: JSON.stringify({ tags }),
        signal: AbortSignal.timeout(3000),
      });
      return res.ok;
    } catch {
      return false;
    }
  };
  return async (tags) => {
    if (!config.revalidateSecret) return;
    if (await attempt(tags)) return;
    // Two more tries, 2 s and 10 s later, without holding the caller (a blip must not leave an old price for 10 minutes).
    void (async () => {
      for (const wait of RETRY_DELAYS_MS) {
        await new Promise<void>((resolve) => {
          setTimeout(resolve, wait).unref();
        });
        if (await attempt(tags)) return;
      }
    })();
  };
}

const RETRY_DELAYS_MS = [2_000, 10_000] as const;

/** Revalidate through the injected revalidator (tests) or the configured one. */
export async function revalidateWeb(deps: AppDeps, tags: readonly WebTag[]): Promise<void> {
  await (deps.revalidate ?? createRevalidator(deps.config))(tags);
}
