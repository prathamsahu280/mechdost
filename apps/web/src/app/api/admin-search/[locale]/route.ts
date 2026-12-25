/**
 * What the header search shows staff only (founder 2026-12-06, 2026-12-22): the console's sections, the items inside
 * them (`lib/admin-search-index.ts`) and the admin's changes to those and own links into the console. The palette fetches it only for staff,
 * so neither the header's JS nor the public pages' HTML names the console. Without the staff hint the answer is 404;
 * that is secrecy, not access: who may open what is decided by the API on every call.
 */
import { NextResponse, type NextRequest } from 'next/server';
import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';
import { searchNavPart } from '@mechdost/shared/site-nav-overrides';
import { adminHidden } from '@/lib/admin-hidden';
import { adminSectionWords, buildAdminSubItems } from '@/lib/admin-search-index';
import { ADMIN_HOME_ID } from '@/lib/admin-search-items';
import { AUTH_MODE } from '@/lib/auth/mode';
import { routing } from '@/i18n/routing';
import { ADMIN_SECTIONS } from '@/lib/sections';
import { STAFF_HINT } from '@/lib/signed-in-hint';
import { publishedSearchNav } from '@/lib/site-config-content';

export async function GET(req: NextRequest, ctx: { params: Promise<{ locale: string }> }) {
  const { locale } = await ctx.params;
  if (adminHidden(req.cookies.get(STAFF_HINT)?.value) || !routing.locales.some((l) => l === locale))
    return new NextResponse(null, { status: 404 });
  const own = locale === 'hi' ? hi : en;
  const other = locale === 'hi' ? en : hi;
  const items = buildAdminSubItems(own, other, { apiSettings: AUTH_MODE === 'firebase' });
  // Titled as in the admin nav. `keywords` is for the admin's own search; the shop header has its phrases already.
  const pages = [
    {
      id: ADMIN_HOME_ID,
      title: own.siteSearch.dest_admin_console,
      keywords: adminSectionWords('overview', other),
    },
    ...ADMIN_SECTIONS.filter((s) => s !== 'overview').map((section) => ({
      id: `admin_${section}`,
      title: own.portal[`nav_${section}`],
      section,
      keywords: adminSectionWords(section, other),
    })),
  ];
  // `entries` (retitled or hidden console pages) and `custom` (the admin's own links into the console).
  const nav = searchNavPart(await publishedSearchNav(), 'console');
  return NextResponse.json(
    { items, pages, ...nav },
    { headers: { 'Cache-Control': 'private, max-age=300' } },
  );
}
