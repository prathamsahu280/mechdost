import 'server-only';
import { CONTENT_KEYS, cleanContentText, type ContentKey } from '@mechdost/shared/content';
import { DATA_MODE } from '@/lib/data-mode';
import { ssrFetch } from '@/lib/ssr-api';

/**
 * Texts staff published in Admin -> Site content, for Server Components, handed on as plain text (no client code). Real data mode
 * reads `GET /v1/content` (cached 60 s, tag `content`; the trust and savings lines make the same request, so it is one); the demo
 * build has no API, and the demo's browser-stored texts come from `SiteText`. A key nobody published, or a failed or malformed
 * answer, is simply absent: the caller shows its text from the locale files, in the page's language.
 */
const CITY = 'RPR'; // until the city selector (spec 15)
const TIMEOUT_MS = 2000;

export async function publishedContent<K extends ContentKey>(
  locale: string,
  keys: readonly K[],
): Promise<Partial<Record<K, string>>> {
  const out: Partial<Record<K, string>> = {};
  const base = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, '');
  if (DATA_MODE !== 'api' || !base) return out;
  try {
    const url = new URL(`${base}/v1/content`);
    url.searchParams.set('locale', locale === 'hi' ? 'hi' : 'en');
    url.searchParams.set('city', CITY);
    const res = await ssrFetch(url.toString(), {
      next: { revalidate: 60, tags: ['content'] },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return out;
    const body: unknown = await res.json();
    const content = typeof body === 'object' && body !== null && 'content' in body ? body.content : null;
    if (typeof content !== 'object' || content === null) return out;
    for (const [name, value] of Object.entries(content)) {
      const key = keys.find((k) => k === name);
      const text = key && typeof value === 'string' ? cleanContentText(key, value) : '';
      if (key && text) out[key] = text;
    }
    return out;
  } catch {
    return {};
  }
}

/** The two texts of the strip at the very top of every page. */
export const ANNOUNCEMENT_KEYS = CONTENT_KEYS.filter(
  (k): k is 'announcement.orders' | 'announcement.workshops' => k.startsWith('announcement.'),
);
export type PublishedAnnouncement = Partial<Record<(typeof ANNOUNCEMENT_KEYS)[number], string>>;

/** The four texts of the top picture on the home page. */
export const HERO_KEYS = CONTENT_KEYS.filter(
  (k): k is 'hero.eyebrow' | 'hero.titleLine1' | 'hero.titleLine2' | 'hero.lead' => k.startsWith('hero.'),
);
export type PublishedHero = Partial<Record<(typeof HERO_KEYS)[number], string>>;
