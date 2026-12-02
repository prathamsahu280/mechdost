'use client';

import { useLocale } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import type { ConsoleCaps } from '@mechdost/shared/ustaad/dto/console';
import {
  PinnedPostsDto,
  PostPinResultDto,
  type PinnedPostRow,
} from '@mechdost/shared/ustaad/dto/staff-items';
import { adminApi } from '@/lib/admin-api';
import { track } from '@/lib/analytics';
import { commonErrorKey, type CommonErrorKey } from '@/lib/api-error-key';
import { LoadState } from '../admin-site-api';
import { adminCard, EmptyState } from '../admin-ui';
import { DataTable } from '../analytics-charts';
import { useConsoleT, useErrorText, useFormatWhen } from './console-common';

/**
 * Admin → Ustaad → Pinned and featured (founder 2026-12-02: "yes u can add pinned or featured post"): the live pinned
 * and featured posts of the caller's cities with their likes, comments, saves and views, and Unpin / Stop featuring
 * for moderators. Pinning itself happens on the post, from the staff tools in the network (one place to decide).
 */
export function PinnedSection({ caps, headId }: { caps: ConsoleCaps; headId: string }) {
  const c = useConsoleT();
  const errorText = useErrorText();
  const when = useFormatWhen();
  const locale = useLocale();
  const [rows, setRows] = useState<PinnedPostRow[] | null>(null);
  const [max, setMax] = useState(0);
  const [error, setError] = useState<CommonErrorKey | null>(null);
  const [status, setStatus] = useState('');

  const load = useCallback(async () => {
    const res = await adminApi(locale, '/admin/ustaad/pinned', PinnedPostsDto);
    if (!res.ok) {
      setError(commonErrorKey(res.code));
      return;
    }
    setError(null);
    setRows(res.data.items);
    setMax(res.data.maxPinned);
  }, [locale]);

  useEffect(() => {
    void load();
  }, [load]);

  async function stop(row: PinnedPostRow, kind: 'pin' | 'feature') {
    const res = await adminApi(locale, `/admin/ustaad/posts/${row.id}/${kind}`, PostPinResultDto, {
      method: 'POST',
      body: { on: false, reasonCode: 'other', version: row.version },
    });
    const action = kind === 'pin' ? 'unpin' : 'unfeature';
    track('admin_ustaad_console_action', { action, outcome: res.ok ? 'ok' : 'refused' });
    setStatus(res.ok ? c(`pn_done_${action}`) : errorText(res.code));
    if (res.ok) await load();
  }

  const fmt = (n: number) => new Intl.NumberFormat(locale === 'hi' ? 'hi-IN' : 'en-IN').format(n);
  return (
    <section aria-labelledby={headId} className="space-y-4">
      <div>
        <h2 id={headId} tabIndex={-1} className="font-heading text-xl font-extrabold text-ink outline-none">
          {c('sec_pinned')}
        </h2>
        <p className="text-sm text-muted">{c('pn_intro', { max })}</p>
      </div>
      <p role="status" className="text-sm font-bold text-ink empty:sr-only">
        {status}
      </p>
      {rows === null ? (
        <LoadState error={error} onRetry={() => void load()} />
      ) : rows.length === 0 ? (
        <EmptyState title={c('pn_empty')} hint={c('pn_empty_hint')} />
      ) : (
        <div className={adminCard}>
          <DataTable
            caption={c('sec_pinned')}
            columns={[
              { label: c('pn_col_post') },
              { label: c('pn_col_state') },
              { label: c('pn_col_likes'), numeric: true },
              { label: c('pn_col_comments'), numeric: true },
              { label: c('pn_col_saves'), numeric: true },
              { label: c('pn_col_views'), numeric: true },
              { label: c('pn_col_actions') },
            ]}
            rows={rows.map((r) => [
              <span key="p" className="grid gap-0.5">
                <span data-user-content className="max-w-[28ch] truncate">
                  {r.excerpt ?? c('pn_no_text')}
                </span>
                <span className="text-xs text-muted">
                  <span data-user-content>@{r.authorHandle}</span> · {r.cityCode}
                </span>
              </span>,
              <span key="s" className="grid gap-0.5 text-sm">
                {r.pinned ? (
                  <span>
                    {r.pinUntil ? c('pn_pinned_until', { when: when(r.pinUntil) }) : c('pn_pinned')}
                  </span>
                ) : null}
                {r.featuredUntil ? (
                  <span>{c('pn_featured_until', { when: when(r.featuredUntil) })}</span>
                ) : null}
              </span>,
              fmt(r.likes),
              fmt(r.comments),
              fmt(r.saves),
              fmt(r.views),
              caps.moderate ? (
                <span key="a" className="flex flex-wrap gap-2">
                  {r.pinned ? (
                    <button
                      type="button"
                      onClick={() => void stop(r, 'pin')}
                      className="press min-h-11 rounded-button border border-line-card px-3 text-sm font-bold text-ink hover:bg-pill focus-visible:outline-3 focus-visible:outline-focus"
                    >
                      {c('pn_unpin')}
                    </button>
                  ) : null}
                  {r.featuredUntil ? (
                    <button
                      type="button"
                      onClick={() => void stop(r, 'feature')}
                      className="press min-h-11 rounded-button border border-line-card px-3 text-sm font-bold text-ink hover:bg-pill focus-visible:outline-3 focus-visible:outline-focus"
                    >
                      {c('pn_unfeature')}
                    </button>
                  ) : null}
                </span>
              ) : (
                '—'
              ),
            ])}
            empty={c('pn_empty')}
          />
        </div>
      )}
    </section>
  );
}
