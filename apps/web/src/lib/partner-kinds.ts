/**
 * Which kinds of partner the signed-in account is, and the pre-paint hint that says so. The session of every page reads
 * these, so they live apart from the "Your partner space" block (`partner-space.ts`: its copy, apply links and
 * application states), which only the home, partners and apply pages show (JS budget, spec 16, 2026-12-23).
 */

/** The partner kinds a person can hold, in the order their dashboard buttons appear (main one first). */
export const PARTNER_KINDS = ['shop', 'workshop', 'delivery_agent', 'mechanic'] as const;
export type PartnerKind = (typeof PARTNER_KINDS)[number];

const isKind = (v: unknown): v is PartnerKind =>
  typeof v === 'string' && (PARTNER_KINDS as readonly string[]).includes(v);

/** Sorted, de-duplicated, valid kinds only. */
export function normaliseKinds(kinds: readonly unknown[]): PartnerKind[] {
  return PARTNER_KINDS.filter((k) => kinds.some((v) => isKind(v) && v === k));
}

/**
 * The kinds of the signed-in web account. Real sign-in stores them from `GET /v1/me` (`partnerKinds`); demo accounts
 * and sessions from before this field fall back to the single landing role. Staff (`admin`) keep today's pages: the
 * partner space is for partners, not for the people who run the marketplace.
 */
export function partnerKindsOf(
  account: { role: string; partnerKinds?: readonly unknown[] | undefined } | null,
): PartnerKind[] {
  if (!account || account.role === 'admin') return [];
  if (Array.isArray(account.partnerKinds)) return normaliseKinds(account.partnerKinds);
  return isKind(account.role) ? [account.role] : [];
}

// ── Pre-paint hint (no flash of the pitch for a partner, no layout shift) ─────────────────────────────────────────

/** Server-readable, identity-free cookie with the held kinds ("shop.mechanic"); presentation only, never access. */
export const PARTNER_HINT = 'md-partner';

export const partnerHintValue = (kinds: readonly PartnerKind[]): string => normaliseKinds(kinds).join('.');

export const partnerHintCookie = (kinds: readonly PartnerKind[]): string => {
  const value = partnerHintValue(kinds);
  return value
    ? `${PARTNER_HINT}=${value}; path=/; max-age=31536000; samesite=lax; secure`
    : `${PARTNER_HINT}=; path=/; max-age=0; samesite=lax; secure`;
};

/** Writes the cookie and marks `<html data-partner="shop mechanic">` at once (sign-in without a reload). */
export function writePartnerHint(kinds: readonly PartnerKind[]): void {
  if (typeof document === 'undefined') return;
  document.cookie = partnerHintCookie(kinds);
  const value = partnerHintValue(kinds);
  const html = document.documentElement;
  if (value) html.setAttribute('data-partner', value.replace(/\./g, ' '));
  else html.removeAttribute('data-partner');
}

let partnerSynced = false;
/** Once per page load: the hint follows the session (a stale hint is cleared, an old session gets one). */
export function syncPartnerHint(kinds: readonly PartnerKind[]): void {
  if (partnerSynced || typeof document === 'undefined') return;
  partnerSynced = true;
  const value = partnerHintValue(kinds);
  const current = document.cookie
    .split('; ')
    .find((c) => c.startsWith(`${PARTNER_HINT}=`))
    ?.slice(PARTNER_HINT.length + 1);
  const marked = document.documentElement.getAttribute('data-partner') ?? '';
  if ((current ?? '') !== value || marked !== value.replace(/\./g, ' ')) writePartnerHint(kinds);
}
