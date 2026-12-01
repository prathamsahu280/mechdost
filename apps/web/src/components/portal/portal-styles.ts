/**
 * Shared class strings for the portal screens. Kept apart from `portal-guard.tsx` (a client component with
 * translations) so importing a style never pulls the guard's message namespaces into a page's dependency graph.
 */
export const portalCard = 'rounded-card border border-line-card bg-surface p-5 shadow-card';
export const portalPrimary =
  'press inline-flex min-h-11 items-center justify-center rounded-button bg-accent-button px-4 text-sm font-bold text-white hover:bg-accent-button-hover disabled:opacity-60 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus';
export const portalQuiet =
  'press inline-flex min-h-11 items-center justify-center rounded-button border border-input-border px-4 text-sm font-bold text-ink hover:bg-pill focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus';
/** The field without an outer margin (`mt-0` after `portalField` loses to `mt-1` in the stylesheet order). */
export const portalFieldBare =
  'min-h-11 w-full rounded-input border border-input-border bg-surface px-3 text-[15px] text-ink placeholder:text-muted focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus';
export const portalField = `mt-1 ${portalFieldBare}`;
