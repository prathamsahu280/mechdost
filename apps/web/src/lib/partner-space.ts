/**
 * "Your partner space" (founder 2026-12-01: partners who are already signed in should not be asked to "Become a
 * partner" or "Apply as a seller" again; they get a welcoming block with their dashboard instead). Pure so the variant
 * choice is unit-tested; the components pass what they know. Presentation only: every portal and the API still check
 * the account's grants themselves.
 */

/** The partner kinds a person can hold, in the order their dashboard buttons appear (main one first). */
export const PARTNER_KINDS = ['shop', 'workshop', 'delivery_agent', 'mechanic'] as const;
export type PartnerKind = (typeof PARTNER_KINDS)[number];

/** The kinds a person can apply for (the `/partners/apply/[kind]` slugs), in the order of the partners page. */
export const APPLY_KINDS = ['seller', 'garage', 'mechanic', 'delivery_agent'] as const;
export type ApplyKind = (typeof APPLY_KINDS)[number];

/** Which partner kind an application makes you. */
export const KIND_FOR_APPLY: Readonly<Record<ApplyKind, PartnerKind>> = {
  seller: 'shop',
  garage: 'workshop',
  mechanic: 'mechanic',
  delivery_agent: 'delivery_agent',
};

/** Where each kind's dashboard lives. */
export const PARTNER_PORTAL: Readonly<Record<PartnerKind, string>> = {
  shop: '/partner/shop',
  workshop: '/partner/workshop',
  delivery_agent: '/partner/delivery',
  mechanic: '/ustaad',
};

/** Every `home.partnerSpace` key the island reads (unit-tested against both locale files). */
export const PARTNER_SPACE_KEYS: readonly string[] = [
  'eyebrow',
  'title',
  'titleNoName',
  'body',
  'rolesLabel',
  'apply',
  'moreLabel',
  ...PARTNER_KINDS.flatMap((k) => [`role_${k}`, `open_${k}`]),
  ...APPLY_KINDS.flatMap((k) => [`review_${k}`, `approved_${k}`, `also_${k}`]),
];

/**
 * The island's copy as plain text, built with the server translator. Raw `getMessages()` values are precompiled by
 * next-intl (next.config.ts), so a message with an argument is compiled data, not a string (live crash 2026-12-01).
 * `title` keeps a literal `{name}` slot: the island fills in the name it reads from the session.
 */
export function partnerSpaceCopy(
  t: (key: string, values?: Record<string, string>) => string,
): Record<string, string> {
  return Object.fromEntries(
    PARTNER_SPACE_KEYS.map((key) => [key, key === 'title' ? t(key, { name: '{name}' }) : t(key)]),
  );
}

const isKind = (v: unknown): v is PartnerKind =>
  typeof v === 'string' && (PARTNER_KINDS as readonly string[]).includes(v);

/** Sorted, de-duplicated, valid kinds only. */
export function normaliseKinds(kinds: readonly unknown[]): PartnerKind[] {
  return PARTNER_KINDS.filter((k) => kinds.some((v) => isKind(v) && v === k));
}

/**
 * The partner kinds behind the grants of `GET /v1/me`: a shop grant (owner or staff) names a shop, a workshop grant a
 * workshop; the delivery agent and the Mechanic Network `mechanic` grant are self-scoped roles.
 */
export function partnerKindsFromRoles(
  roles: readonly { role: string; shopId: string | null; workshopId: string | null }[],
): PartnerKind[] {
  const kinds: PartnerKind[] = [];
  for (const r of roles) {
    if (r.shopId !== null) kinds.push('shop');
    else if (r.workshopId !== null) kinds.push('workshop');
    else if (r.role === 'delivery_agent') kinds.push('delivery_agent');
    else if (r.role === 'mechanic') kinds.push('mechanic');
  }
  return normaliseKinds(kinds);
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

/** What a person's own application of a kind says (only the kinds the API can answer by account). */
export type ApplicationStatus = 'review' | 'approved';

export type PartnerSpace =
  | { variant: 'checking' }
  | { variant: 'pitch' }
  | {
      variant: 'space';
      /** Held kinds, main first: one dashboard button each, the first one primary. */
      kinds: PartnerKind[];
      /** Applications of kinds they do not hold yet, with their status (instead of an apply link). */
      pending: { kind: ApplyKind; status: ApplicationStatus }[];
      /** Quiet "Also …? Apply" links: kinds they neither hold nor have applied for. */
      alsoApply: ApplyKind[];
    };

/**
 * Which partner block a person sees.
 * - Before the session is known (server render, hydration) → `checking`.
 * - Signed out, or signed in without any partner kind → `pitch` (exactly today's "Become a partner" pitch).
 * - A partner → `space`: their dashboards, the status of any open application of another kind, and quiet apply links
 *   for the rest. Never an apply link for a kind they already hold. A workshop is not asked to apply as a mechanic:
 *   the Mechanic Network is not for workshop owners (founder 2026-12-06), so it is not pitched to them.
 */
export function partnerSpace(input: {
  hydrated: boolean;
  kinds: readonly PartnerKind[];
  applications?: Partial<Record<ApplyKind, ApplicationStatus>>;
}): PartnerSpace {
  if (!input.hydrated) return { variant: 'checking' };
  const kinds = normaliseKinds(input.kinds);
  if (kinds.length === 0) return { variant: 'pitch' };
  const pending: { kind: ApplyKind; status: ApplicationStatus }[] = [];
  const alsoApply: ApplyKind[] = [];
  for (const apply of APPLY_KINDS) {
    const kind = KIND_FOR_APPLY[apply];
    if (kinds.includes(kind)) continue;
    if (apply === 'mechanic' && kinds.includes('workshop')) continue;
    const status = input.applications?.[apply];
    if (status) pending.push({ kind: apply, status });
    else alsoApply.push(apply);
  }
  return { variant: 'space', kinds, pending, alsoApply };
}

/**
 * The status line of a person's own application, from the API states (`new`, `in_review`, `approved`, `rejected`):
 * open ones read "under review", an approval waits for the next sign-in to bring the new grant, a refusal allows a
 * new application.
 */
export function applicationStatus(state: string | null | undefined): ApplicationStatus | null {
  if (state === 'new' || state === 'in_review') return 'review';
  if (state === 'approved') return 'approved';
  return null;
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
