import { SITE_DESTINATIONS, type SiteDestination } from '@mechdost/shared/site-nav';

/**
 * Which built-in search destinations this build and city offer (founder 2026-12-02, spec 02). The same answers the
 * header and footer use (L354): offers in real data mode, bulk quotes where they exist, roadside where the city has
 * it, real-sign-in-only pages with Firebase, and account sections only where the build has them. Server Components
 * only (the header): the registry's keywords stay out of the first-load JS.
 */
export interface NavBuild {
  api: boolean;
  quotes: boolean;
  roadside: boolean;
  realAuth: boolean;
  /** `ACCOUNT_SECTIONS` of this build (without `overview`). */
  accountSections: readonly string[];
}

export function availableNavDestinations(build: NavBuild): SiteDestination[] {
  return SITE_DESTINATIONS.filter((d) => {
    const section = /^\/account\/([a-z_]+)$/u.exec(d.href)?.[1];
    if (section !== undefined && !build.accountSections.includes(section)) return false;
    return (d.requires ?? []).every((r) => build[r]);
  });
}
