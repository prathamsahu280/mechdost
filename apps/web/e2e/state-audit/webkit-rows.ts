/**
 * The curated rows of the WebKit (iPhone) run (`STATE_AUDIT_BROWSER=webkit`, runbook docs/runbooks/ui-test-catalogue.md
 * § 9.12). Founder 2026-12-01: the +91 box was taller than the number input on his iPhone, and the audit ran Chromium
 * only. Safari draws inputs, selects and date fields differently, so the screens people type into run there.
 * Prefixes of checklist ids; only phone widths run (the iPhone 13 profile is 390 px wide).
 */
export const WEBKIT_PREFIXES: readonly string[] = [
  'API-LOGIN-FLOW', // sign-in, sign-up phone step, forgot password (phone and email)
  'LOGIN-FORM',
  'CHK-FORM', // checkout address and payment
  'CART-',
  'PDP-BUYBOX',
  'API-USTAAD-FEED',
  'API-USTAAD-POST-SHEETS', // composer
  'API-USTAAD-ME-',
  'ACC-MYGARAGE',
  'HOME-',
];

export const WEBKIT_MAX_WIDTH = 480;
/** Desktop Safari run (`STATE_AUDIT_BROWSER=webkit-desktop`, 2026-12-13): the key pages at laptop and desktop widths. */
export const WEBKIT_DESKTOP_MIN_WIDTH = 1024;
export const WEBKIT_DESKTOP_PREFIXES: readonly string[] = [
  ...WEBKIT_PREFIXES,
  'SHOP-',
  'PDP-',
  'CHK-',
  'RSA-',
  'ADM-OVERVIEW',
  'CHR-HEADER',
];

export const isWebkitRun = () =>
  process.env.STATE_AUDIT_BROWSER === 'webkit' || process.env.STATE_AUDIT_BROWSER === 'webkit-desktop';
const isDesktopWebkit = () => process.env.STATE_AUDIT_BROWSER === 'webkit-desktop';

/** Applies the WebKit curation when the run is a WebKit run and no explicit `STATE_AUDIT_ONLY` was given. */
export function webkitKeeps(id: string, width: number, only: readonly string[]): boolean {
  if (!isWebkitRun()) return true;
  if (isDesktopWebkit()) {
    if (width < WEBKIT_DESKTOP_MIN_WIDTH) return false;
    const prefixes = only.length > 0 ? only : WEBKIT_DESKTOP_PREFIXES;
    return prefixes.some((p) => id.startsWith(p));
  }
  if (width > WEBKIT_MAX_WIDTH) return false;
  const prefixes = only.length > 0 ? only : WEBKIT_PREFIXES;
  return prefixes.some((p) => id.startsWith(p));
}
