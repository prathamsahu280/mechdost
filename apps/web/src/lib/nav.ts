/** Primary destinations shared by the desktop nav and the mobile tab bar (concept: 4 items, same order). */
export const PRIMARY_NAV = [
  { key: 'home', href: '/' },
  { key: 'shop', href: '/shop' },
  { key: 'workshops', href: '/workshops' },
  { key: 'vehicles', href: '/garage' },
] as const;

export type PrimaryNavKey = (typeof PRIMARY_NAV)[number]['key'];

/**
 * "For business" (design 2026-11-22): one extra link in the desktop header nav only. It is not a tab: the bottom tab
 * bar stays at four items. It is active on every page under `/business`.
 */
export const BUSINESS_NAV = {
  key: 'business',
  href: '/business/garages',
  activePrefix: '/business',
} as const;
/**
 * "Roadside help" (spec 22, user 2026-11-24: "really hard to find"): a header link and the fifth (last) tab, in the
 * accent colour. Shown only while roadside is on in the city (`publishedRoadside`), so no visitor lands on a dead end.
 * Active on the request page and on a request's tracking page.
 */
export const ROADSIDE_NAV = {
  key: 'roadside',
  href: '/roadside',
  activePrefix: '/roadside',
} as const;
/**
 * "Mechanics" (founder 2026-11-30: "there should be option so the mechanics can atleast find the mechanic network
 * easily"): a header link to `/mechanics`, the public page into the Mechanic Network. Header only, like "For
 * business"; the bottom tab bar is unchanged (phones reach it from the home band, the account menu and the footer).
 */
export const MECHANICS_NAV = {
  key: 'mechanics',
  href: '/mechanics',
  activePrefix: '/mechanics',
} as const;
/**
 * The dock's "Network" tab (founder 2026-12-01: "for mechanics at the bottom bar … add mechanic network down there").
 * Shown to Mechanic Network members (approved mechanics, from the pre-paint partner hint; workshops no longer since
 * 2026-12-06) in place of
 * "Workshops", which is for vehicle owners finding a workshop. The swap is CSS (`.tab-member-only`, `.tab-guest-only`
 * in globals.css), so the page stays static and nothing shifts.
 */
export const NETWORK_TAB = {
  key: 'mechanics',
  href: '/ustaad',
  activePrefix: '/ustaad',
  replaces: 'workshops',
} as const;

/**
 * Mechanic mode (founder 2026-12-08, PROPOSED; spec 23 § 4c: "we dont need to show them workshops and for business"):
 * the header items a signed-in mechanic gets in place of Workshops, Vehicles, Roadside, For business and the public
 * Mechanics page. Shown and hidden before paint by CSS (`.mx-only` / `.mx-hide`), so the page stays static.
 * `label` is a `tabs.*` key.
 */
export const MX_NAV = [
  { key: 'network', href: '/ustaad', activePrefix: '/ustaad', label: 'networkFull' },
  { key: 'jobs', href: '/ustaad/jobs', activePrefix: '/ustaad/jobs', label: 'jobs' },
  { key: 'orders', href: '/account/orders', activePrefix: '/account/orders', label: 'orders' },
] as const;

/** Mechanic mode on the phone dock: "Orders" takes the "Vehicles" slot (the "Network" tab already replaces Workshops). */
export const MX_TAB_REPLACES = {
  key: 'orders',
  href: '/account/orders',
  activePrefix: '/account/orders',
  label: 'orders',
  replaces: 'vehicles',
} as const;

export type NavKey =
  | PrimaryNavKey
  | typeof BUSINESS_NAV.key
  | typeof ROADSIDE_NAV.key
  | typeof MECHANICS_NAV.key
  | (typeof MX_NAV)[number]['key'];

/**
 * Home matches exactly (`/` or `/hi`, so it never lights up on `/hi/shop`); every other section matches its own
 * path and anything below it.
 */
export function isActive(
  pathname: string,
  href: string,
  exact = href === '/',
  prefix: string = href,
): boolean {
  if (exact) return pathname === href;
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}
