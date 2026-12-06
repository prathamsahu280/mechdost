/**
 * The header search's index of items inside admin pages (founder 2026-12-06), one static JSON per language, built at
 * build time from the registries and the locale files (`lib/admin-search-index.ts`). The palette fetches it only for
 * staff, so the header's JS stays the same (spec 16). Public data: the same titles the admin screens ship; who may
 * open each item is still decided by the section's permission in the palette and by the API on every call.
 */
import { NextResponse } from 'next/server';
import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';
import { buildAdminSubItems } from '@/lib/admin-search-index';
import { AUTH_MODE } from '@/lib/auth/mode';
import { routing } from '@/i18n/routing';

export const dynamic = 'force-static';
export const dynamicParams = false;

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function GET(_req: Request, ctx: { params: Promise<{ locale: string }> }) {
  const { locale } = await ctx.params;
  if (!routing.locales.some((l) => l === locale)) return new NextResponse(null, { status: 404 });
  const items = buildAdminSubItems(locale === 'hi' ? hi : en, locale === 'hi' ? en : hi, {
    apiSettings: AUTH_MODE === 'firebase',
  });
  return NextResponse.json({ items });
}
