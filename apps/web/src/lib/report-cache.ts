import { sessionSnapshot } from '@/demo/session-state';
import type { AdminResult } from './admin-api';

/**
 * The reports of the admin are kept by the API for two minutes; this keeps them as long in the open page. Going from one tab of
 * Analytics to another and back, or from Home to Analytics, asks for nothing twice (founder 2026-12-25: "Too many tries at once" after
 * thirty screens). In memory only, one person's (the account stands in the key), failures are never kept.
 */
export const REPORT_KEEP_MS = 120_000;
const MAX = 40;
const kept = new Map<string, { at: number; answer: Promise<AdminResult<unknown>> }>();

export function keptReport<T>(
  key: string,
  load: () => Promise<AdminResult<T>>,
  now: number = Date.now(),
): Promise<AdminResult<T>> {
  const id = `${sessionSnapshot()?.id ?? ''}|${key}`;
  const have = kept.get(id);
  if (have && now - have.at < REPORT_KEEP_MS) return have.answer as Promise<AdminResult<T>>;
  const answer = load();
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
