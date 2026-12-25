'use client';

import { useLocale } from 'next-intl';
import { useEffect, useState } from 'react';
import {
  ADMIN_SEARCH_MAX,
  ADMIN_SEARCH_MIN,
  AdminSearchResult,
  type AdminSearchResultDto,
} from '@mechdost/shared/admin-search-api';
import { adminApi } from '@/lib/admin-api';
import { track } from '@/lib/analytics';

/** Typing pauses this long before the records are asked for. The screens answer at once. */
export const RECORD_SEARCH_WAIT_MS = 250;

export interface RecordSearch {
  /** Asked, or about to be, and not answered yet. */
  pending: boolean;
  groups: AdminSearchResultDto['groups'];
  /** `busy` = too many searches in a minute; `failed` = no answer at all. */
  problem: 'busy' | 'failed' | null;
}

const NONE: RecordSearch = { pending: false, groups: [], problem: null };

/**
 * The records for the text in the admin's search box. An answer belongs to the text it was asked for: one that arrives
 * after the text changed is dropped, so records of older words are never shown. The typed text goes to this one request
 * and nowhere else (not kept, not tracked).
 */
export function useRecordSearch(query: string, open: boolean): RecordSearch {
  const locale = useLocale();
  const q = query.trim();
  const ask = open && q.length >= ADMIN_SEARCH_MIN && q.length <= ADMIN_SEARCH_MAX;
  const [answer, setAnswer] = useState<(RecordSearch & { q: string }) | null>(null);

  useEffect(() => {
    if (!ask) {
      setAnswer(null);
      return;
    }
    let live = true;
    const timer = window.setTimeout(() => {
      void adminApi(locale, `/admin/search?${new URLSearchParams({ q }).toString()}`, AdminSearchResult).then(
        (res) => {
          if (!live) return;
          if (!res.ok) {
            // 403: this person may open none of the kinds; the screens are all there is for them.
            const problem = res.status === 403 ? null : res.status === 429 ? 'busy' : 'failed';
            setAnswer({ q, pending: false, groups: [], problem });
            return;
          }
          const { groups } = res.data;
          setAnswer({ q, pending: false, groups, problem: null });
          track('admin_record_search', {
            kinds: groups.filter((g) => g.items.length > 0).length,
            results: groups.reduce((n, g) => n + g.items.length, 0),
            failed: groups.filter((g) => g.failed).length,
          });
        },
      );
    }, RECORD_SEARCH_WAIT_MS);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [ask, q, locale]);

  if (!ask) return NONE;
  return answer?.q === q ? answer : { ...NONE, pending: true };
}
