import { redirect } from 'next/navigation';
import type { Locale } from '@/i18n/routing';
import { QUOTES_AVAILABLE } from '@/lib/data-mode';
import { localePath } from '@/lib/locale-path';

interface Props {
  params: Promise<{ locale: Locale }>;
  searchParams: Promise<{ kind?: string | string[] }>;
}

/**
 * The trade account application and fleet enquiry were merged into "Ask for a bulk price" (founder 2026-12-06,
 * decisions 2026-12-06). Old links (`?kind=trade`, `?kind=fleet`, none or unknown) keep working: they all land on the
 * bulk price request, which collects the same need. Where bulk quotes are off, the business landing page for the kind
 * is the next best place (never a 404).
 */
export default async function BusinessApplyRedirect({ params, searchParams }: Props) {
  const [{ locale }, { kind }] = await Promise.all([params, searchParams]);
  const fleet = (Array.isArray(kind) ? kind[0] : kind) === 'fleet';
  const target = QUOTES_AVAILABLE ? '/quotes/new' : fleet ? '/business/fleets' : '/business/garages';
  redirect(localePath(target, locale));
}
