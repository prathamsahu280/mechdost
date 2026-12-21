import 'server-only';
import { ServiceTypesDto, type PublicServiceType, type ServiceTypes } from '@mechdost/shared/service-types';
import { seedPublicServiceTypes } from '@mechdost/shared/service-types-seed';
import { DATA_MODE } from '@/lib/data-mode';
import { ssrFetch } from '@/lib/ssr-api';

/**
 * The workshop service types for Server Components (founder 2026-12-20, option E): the admin's list from the public API,
 * cached 60 s under the `workshops` tag (the API refreshes it when the admin saves). The browser demo build has no API and
 * shows the starting list. A failed or malformed answer is `null`: the tiles are then left out rather than guessed.
 */
const TIMEOUT_MS = 2000;

export async function publishedServiceTypes(locale: string): Promise<ServiceTypes | null> {
  const loc = locale === 'hi' ? 'hi' : 'en';
  const base = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, '');
  if (DATA_MODE !== 'api' || !base) return { services: seedPublicServiceTypes(loc), buttonShine: true };
  try {
    const res = await ssrFetch(`${base}/v1/service-types?locale=${loc}`, {
      next: { revalidate: 60, tags: ['workshops'] },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const parsed = ServiceTypesDto.safeParse(await res.json());
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** The six popular tiles in the admin's order. */
export function popularServices(services: readonly PublicServiceType[]): PublicServiceType[] {
  return services
    .filter((s) => s.popularOrder !== null)
    .sort((a, b) => (a.popularOrder ?? 0) - (b.popularOrder ?? 0));
}
