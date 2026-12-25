import 'server-only';
import { PublicOffersDto, type PublicOffer } from '@mechdost/shared/coupon-api';
import type { Locale } from '@/i18n/routing';
import { ssrFetch } from '@/lib/ssr-api';

/**
 * The public offers list from the API (spec 03 "Public offers", 2026-11-16). Server side only: imported by the
 * Server Component page, never by client code. The answer is parsed with the shared DTO. A failure is returned as
 * `null` (the page shows its "could not load" state with the same single next action) instead of an empty list that
 * would look like "no offers". City is Raipur until the city selector (spec 15), like the catalogue.
 */
const CITY = 'RPR';
const TIMEOUT_MS = 3000;

export async function fetchOffers(locale: Locale): Promise<PublicOffer[] | null> {
  return (await readOffers(locale))?.offers ?? null;
}

/** The list and when the API answered with it (ms; null = unknown): a stored answer keeps its own time, however new the page is. */
export async function readOffers(
  locale: Locale,
): Promise<{ offers: PublicOffer[]; readAt: number | null } | null> {
  const base = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, '');
  if (!base) return null;
  const url = new URL(`${base}/v1/offers`);
  url.searchParams.set('city', CITY);
  url.searchParams.set('locale', locale);
  try {
    const res = await ssrFetch(url.toString(), {
      // `catalogue` is what the API refreshes on every coupon change and on every order (`WRITE_RULES`), and it expires at
      // once: a paused, edited or used-up offer leaves the pages with the next visit, not one stale visit later.
      next: { revalidate: 60, tags: ['catalogue'] },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const parsed = PublicOffersDto.safeParse(await res.json());
    if (!parsed.success) return null;
    const readAt = Date.parse(res.headers.get('date') ?? '');
    return { offers: parsed.data.offers, readAt: Number.isNaN(readAt) ? null : readAt };
  } catch {
    return null;
  }
}
