/**
 * Read-only staff view of the Mechanic Network (founder 2026-12-03, Q-U-STAFF1 = yes: "build the read only staff view
 * along with the moderations that I told you to show for the users"). A staff session holding `ustaad:read` or
 * `ustaad:moderate` (city scoped) who is not a network member may call exactly these member routes, GET only. Every
 * other member route answers that viewer 403 `USTAAD_STAFF_READ_ONLY` (default deny: a new route is closed to staff
 * until it is listed here). The API enforces it (`requireUstaadMember`); the web reads the same list so it never fires a
 * call the API would refuse. Left out on purpose: messages (DM content is report-only and audited, § 3), the viewer's
 * own lists (`/me/*`, saves, follows, connections, blocks), onboarding, tutorial, composer limits, promotions (a click
 * or an impression would be counted), area map and exact location.
 */

/** OpenAPI-style paths (`{param}` = one path segment), all `GET`. */
export const USTAAD_STAFF_READ_PATHS = [
  '/ustaad/feed',
  '/ustaad/feed/fresh',
  '/ustaad/posts/{id}',
  '/ustaad/posts/{id}/comments',
  '/ustaad/stories',
  '/ustaad/tags',
  '/ustaad/tags/{slug}',
  '/ustaad/discover',
  '/ustaad/discover/suggest',
  '/ustaad/discover/tags',
  '/ustaad/discover/trending-tags',
  '/ustaad/discover/top-posts',
  '/ustaad/questions',
  '/ustaad/questions/{code}',
  '/ustaad/jobs',
  '/ustaad/jobs/{code}',
  '/ustaad/media/{id}/url',
  '/ustaad/media/{id}/pdf',
  '/ustaad/profiles/{handle}',
  '/ustaad/members/{memberId}/posts',
  '/ustaad/members/{memberId}/best-answers',
  // Area leaderboard and Ustaad of the Month (2026-12-08): public-in-network lists, no personal "me" for staff.
  '/ustaad/leaderboard',
  '/ustaad/leaderboard/cities',
  '/ustaad/month/winners',
  '/ustaad/members/{memberId}/month-awards',
] as const;

export type UstaadStaffReadPath = (typeof USTAAD_STAFF_READ_PATHS)[number];

const PATTERNS = USTAAD_STAFF_READ_PATHS.map((p) => new RegExp(`^${p.replace(/\{[^}]+\}/g, '[^/]+')}$`));

/** True when a staff reader may make this call (`path` with or without the `/v1` prefix and query string). */
export function isUstaadStaffReadCall(method: string, path: string): boolean {
  if (method.toUpperCase() !== 'GET') return false;
  const bare = (path.split('?')[0] ?? '').replace(/^\/v1(?=\/)/, '').replace(/\/+$/, '');
  return PATTERNS.some((re) => re.test(bare));
}

/** The API's answer to a staff reader on any other member route. */
export const USTAAD_STAFF_READ_ONLY = 'USTAAD_STAFF_READ_ONLY';
