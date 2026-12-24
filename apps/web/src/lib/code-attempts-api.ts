import type { CodeAttemptMark, CodeAttemptNote } from '@mechdost/shared/code-attempts';
import {
  CodeAttemptListDto,
  CodeAttemptMarkedDto,
  type CodeAttempt,
} from '@mechdost/shared/code-attempts-api';
import { adminApi, type AdminResult } from './admin-api';

/** Admin → Customers → Unfinished sign-ups (founder 2026-12-24, spec 08): the list and the mark. */
export type CodeAttemptView = 'unfinished' | 'all';

export async function fetchCodeAttempts(
  locale: string,
  view: CodeAttemptView,
  cursor: string | null,
): Promise<AdminResult<{ items: CodeAttempt[]; next: string | null }>> {
  const query = new URLSearchParams({ view, ...(cursor ? { cursor } : {}) });
  const res = await adminApi(locale, `/admin/code-attempts?${query.toString()}`, CodeAttemptListDto);
  return res.ok ? { ok: true, data: { items: res.data.items, next: res.data.nextCursor } } : res;
}

/** `markVersion`: what the staff member saw; someone who was faster is answered with `STALE_MARK`. */
export const markCodeAttempt = (
  locale: string,
  id: string,
  body: { markVersion: number; mark: CodeAttemptMark; note: CodeAttemptNote },
) =>
  adminApi(locale, `/admin/code-attempts/${encodeURIComponent(id)}/mark`, CodeAttemptMarkedDto, {
    method: 'POST',
    body,
  });
