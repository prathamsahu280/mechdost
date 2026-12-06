/**
 * Pure helpers for the admin business-applications screen: how an admin refusal shows and category labels. The
 * customer trade/fleet application form was retired on 2026-12-06 (merged into "Ask for a bulk price", decisions
 * 2026-12-06); existing applications and trade accounts stay readable for staff.
 */

/**
 * How an admin refusal on a business application shows: the two the screen explains in its own words (staff may not
 * decide their own application or trade account; a fleet enquiry is not approved), or null for the common error text.
 */
export function adminBusinessErrorKey(code: string): 'admin_err_notTrade' | 'admin_err_selfDecision' | null {
  if (code === 'NOT_A_TRADE_APPLICATION') return 'admin_err_notTrade';
  if (code === 'STAFF_SELF_CHANGE') return 'admin_err_selfDecision';
  return null;
}

/** Category slugs as the labels customers see (page language); a slug no longer listed shows as itself. */
export function categoryLabels(
  slugs: readonly string[],
  options: readonly { slug: string; name: string }[],
): string {
  const names = new Map(options.map((o) => [o.slug, o.name]));
  return slugs.map((s) => names.get(s) ?? s).join(', ');
}
