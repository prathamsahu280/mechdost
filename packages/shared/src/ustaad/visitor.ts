/**
 * The read-only view of an approved mechanic who is not a member yet (founder 2026-12-26: "they can atleast open the
 * network and view it"; spec 23 § 4a-quinquies). Off until `ustaad.general.visitor_read` is switched on, because the
 * privacy page had to say so first (it does since the same day). A visitor may call exactly these member routes, GET only; every other
 * member route answers `USTAAD_JOIN_NEEDED` (default deny: a new route is closed until it is listed here).
 * Left out on purpose: profiles, Discover, the leaderboard and monthly winners (member directory), jobs (employer
 * details), messages, everything under `/me`, the area map and pins, onboarding, promotions, composer limits.
 */
export const USTAAD_VISITOR_READ_PATHS = [
  '/ustaad/feed',
  '/ustaad/feed/fresh',
  '/ustaad/posts/{id}',
  '/ustaad/posts/{id}/comments',
  '/ustaad/stories',
  '/ustaad/tags',
  '/ustaad/tags/{slug}',
  '/ustaad/questions',
  '/ustaad/questions/{code}',
  '/ustaad/media/{id}/url',
  '/ustaad/media/{id}/pdf',
] as const;

const PATTERNS = USTAAD_VISITOR_READ_PATHS.map((p) => new RegExp(`^${p.replace(/\{[^}]+\}/g, '[^/]+')}$`));

/** True when a visitor may make this call (`path` with or without the `/v1` prefix and query string). */
export function isUstaadVisitorReadCall(method: string, path: string): boolean {
  if (method.toUpperCase() !== 'GET') return false;
  const bare = (path.split('?')[0] ?? '').replace(/^\/v1(?=\/)/, '').replace(/\/+$/, '');
  return PATTERNS.some((re) => re.test(bare));
}

/** The API's answer to a visitor on any other member route; the web opens the one-screen join for it. */
export const USTAAD_JOIN_NEEDED = 'USTAAD_JOIN_NEEDED';

/** The sheet that comes by itself after this much active reading (visible tab). */
export const VISITOR_PROMPT_AFTER_MS = 120_000;
