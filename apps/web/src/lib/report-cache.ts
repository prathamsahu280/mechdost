import { istDateString } from '@mechdost/shared/time';
import type { AdminResult } from './admin-api';
import { adminPerson } from './admin-person';

/** An answer with the time it was asked for. The API may have kept it two minutes before that, so the numbers are of then or a little older. */
export type Kept<T> = AdminResult<T> & { readAt: number };

/**
 * The reports of the admin are kept by the API for two minutes; this keeps them as long in the open page. The two add up: what is on the
 * screen can be four minutes old, so a screen shows `readAt`, the time of the answer, and not the time it drew it (review 2026-12-25). Going from one tab of
 * Analytics to another and back, or from Home to Analytics, asks for nothing twice (founder 2026-12-25: "Too many tries at once" after
 * thirty screens). In memory only, one person's (the account stands in the key), of one day ("today" and "7 days" mean other days after
 * midnight in India, as in the API's own key), failures are never kept.
 */
export const REPORT_KEEP_MS = 120_000;
const MAX = 40;
const kept = new Map<string, { at: number; answer: Promise<Kept<unknown>> }>();

export function keptReport<T>(
  key: string,
  load: () => Promise<AdminResult<T>>,
  now: number = Date.now(),
): Promise<Kept<T>> {
  const id = `${adminPerson()}|${istDateString(new Date(now))}|${key}`;
  const have = kept.get(id);
  if (have && now - have.at < REPORT_KEEP_MS) return have.answer as Promise<Kept<T>>;
  const answer = load().then((r): Kept<T> => ({ ...r, readAt: now }));
  kept.delete(id);
  kept.set(id, { at: now, answer });
  if (kept.size > MAX) {
    const oldest = kept.keys().next().value;
    if (oldest !== undefined) kept.delete(oldest);
  }
  const drop = () => {
    if (kept.get(id)?.answer === answer) kept.delete(id);
  };
  answer.then((r) => {
    if (!r.ok) drop();
  }, drop);
  return answer;
}
