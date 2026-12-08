import { timingSafeEqual } from 'node:crypto';

/**
 * The check behind `/api/revalidate`: the API calls it after staff publish a policy, the home layout or company
 * details (design 2026-11-15 items 5, 6, 8), and since egress pass 3 (decision 2026-12-08) after every write that
 * changes the catalogue, workshops, the roadside switch or the network access mode. Only a server that knows
 * `REVALIDATE_SECRET` (compared in constant time) may ask, and only for the tags below; with no secret configured the
 * route answers 404, as if absent.
 */
export const REVALIDATE_TAGS = [
  'content',
  'site-layout',
  'company',
  'catalogue',
  'workshops',
  'roadside-city',
  'ustaad-access',
] as const;
export type RevalidateTag = (typeof REVALIDATE_TAGS)[number];

export type RevalidateCheck = { ok: true; tags: RevalidateTag[] } | { ok: false; status: 400 | 401 | 404 };

const isTag = (v: unknown): v is RevalidateTag => REVALIDATE_TAGS.some((t) => t === v);

function sameSecret(expected: string, given: string | null): boolean {
  if (given === null) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * How long stale data may still be served after a refresh request: prices and stock never (`expire: 0`, the next
 * request waits for the fresh answer), site furniture for as long as the refresh takes (`max`, stale-while-revalidate).
 */
export function revalidateProfile(tag: RevalidateTag): 'max' | { expire: number } {
  return tag === 'catalogue' ? { expire: 0 } : 'max';
}

const MAX_TAGS_IN_BODY = 32;

export function checkRevalidate(
  expectedSecret: string | undefined,
  givenSecret: string | null,
  body: unknown,
): RevalidateCheck {
  if (!expectedSecret || expectedSecret.length < 32) return { ok: false, status: 404 };
  if (!sameSecret(expectedSecret, givenSecret)) return { ok: false, status: 401 };
  const tags = typeof body === 'object' && body !== null && 'tags' in body ? body.tags : null;
  // Unknown entries are ignored, not fatal (review 2026-12-08): an API one release ahead may send a tag this website
  // does not have yet, and the batch's known tags must still refresh. Nothing known at all is a bad request.
  if (!Array.isArray(tags) || tags.length === 0 || tags.length > MAX_TAGS_IN_BODY)
    return { ok: false, status: 400 };
  const known = [...new Set(tags.filter(isTag))];
  if (known.length === 0) return { ok: false, status: 400 };
  return { ok: true, tags: known };
}
