import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { DATA_MODE } from '@/lib/data-mode';
import { SIGNED_IN_HINT, ustaadHiddenOnServer } from '@/lib/signed-in-hint';
import { publishedUstaadAccess } from '@/lib/site-config-content';

/**
 * The Mechanic Network's server guard for a page (SIM-B1, live fix 2026-11-28). The layout runs the same check, but
 * Next renders a page in parallel with its layout, so a page's own ClientMessages reached the 404 HTML of a viewer the
 * network is hidden from. Every `/ustaad` page awaits this first: off → 404; staff preview and signed out → 404.
 *
 * Founder 2026-12-01: the Home alone passes `allowPreview` and gets `'preview'` instead of the 404 for a signed-out
 * visitor, so it can show the static placeholder (nothing from the network is read or rendered for them). Every other
 * page keeps the real 404. `'preview'` never means access: the API refuses every member route to non-members.
 */
export async function guardUstaadPage(options?: { allowPreview?: boolean }): Promise<'member' | 'preview'> {
  // Read the request first: it makes every network page render per request. Asking the API first let `next build`
  // (no API reachable) bake "access off" into the static pages as a 404 for good (UI state audit 2026-11-29:
  // /ustaad/welcome, learn, jobs, create, me, saved, messages, join and discover all answered 404).
  const hint = (await cookies()).get(SIGNED_IN_HINT)?.value;
  const access = await publishedUstaadAccess();
  if (access === 'off') notFound();
  if (ustaadHiddenOnServer(access, hint, DATA_MODE)) {
    if (options?.allowPreview) return 'preview';
    notFound();
  }
  return 'member';
}
