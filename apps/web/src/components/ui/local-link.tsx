import NextLink from 'next/link';
import { useLocale } from 'next-intl';
import type { ComponentProps } from 'react';
import { INTENT } from '@/lib/intent-link';
import { localePath } from '@/lib/locale-path';

type Props = Omit<ComponentProps<typeof NextLink>, 'href'> & {
  /** Unprefixed app path, e.g. `/shop`. */
  href: string;
  query?: Record<string, string>;
};

/**
 * Server-side locale-aware link: resolves `/shop` → `/hi/shop` on the server and renders a plain next/link,
 * so no i18n runtime ships to the browser (spec 16 JS budget). Use this instead of next-intl's `Link`.
 */
export function LocalLink({ href, query, ...props }: Props) {
  const locale = useLocale();
  const path = localePath(href, locale);
  const search = query ? `?${new URLSearchParams(query).toString()}` : '';
  // Prefetch on intent (hover, focus, touch), not on sight: see `lib/intent-link.ts`. A caller may still pass `prefetch`.
  return <NextLink href={`${path}${search}`} {...INTENT} {...props} />;
}
