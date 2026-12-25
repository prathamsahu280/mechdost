'use client';

import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { QuietQueue as Quiet, QuietQueueId } from '@mechdost/shared/admin-analytics-api';
import { formatCount } from '@/lib/admin-analytics-view';
import { formatDateTimeIst } from '@/lib/admin-people-view';
import { AUTH_MODE } from '@/lib/auth/mode';
import { EmptyState } from '../admin-ui';
import { portalQuiet } from '../portal-styles';
import { partHref } from './sub-sections';

/** Where the earlier ones of this queue are: another tab of the same screen, by its own name. */
export type QuietHistory = { name: string } & ({ href: string } | { onSelect: () => void });

/**
 * An empty work queue (founder 2026-12-25: eight screens said "Nothing here right now" under a row of filters). One calm block: the
 * truth in a sentence, when the last one came in, and the one next step the data gives: the earlier ones when there are some,
 * otherwise the people who signed up lately, by their number. The facts are asked for by this block only, never by the poll; when they do not
 * come the sentence stands alone.
 */
export function QuietQueue({ queue, history }: { queue: QuietQueueId; history?: QuietHistory }) {
  const s = useTranslations('adminQuiet');
  const locale = useLocale();
  const prefix = locale === 'hi' ? '/hi' : '';
  const [facts, setFacts] = useState<Quiet | 'loading' | null>(AUTH_MODE === 'firebase' ? 'loading' : null);
  useEffect(() => {
    if (AUTH_MODE !== 'firebase') return;
    let live = true;
    void (async () => {
      const { fetchQuietQueue } = await import('@/lib/admin-analytics-api');
      const res = await fetchQuietQueue(locale, queue);
      if (live) setFacts(res.ok ? res.data : null);
    })();
    return () => {
      live = false;
    };
  }, [locale, queue]);

  const known = facts === 'loading' ? null : facts;
  const lines: string[] = [];
  if (known)
    lines.push(
      known.lastAt === null ? s('never') : s('last', { when: formatDateTimeIst(known.lastAt, locale) }),
    );
  const past = known?.lastAt && history ? history : null;
  const people = !past && known?.newAccounts ? known.newAccounts : null;
  if (people !== null) lines.push(s('accounts', { count: people, n: formatCount(people, locale) }));
  const action = past ? (
    'href' in past ? (
      <Link
        href={past.href}
        prefetch={false}
        data-track={`admin_quiet_${queue}_history`}
        className={portalQuiet}
      >
        {s('open', { name: past.name })}
      </Link>
    ) : (
      <button
        type="button"
        data-track={`admin_quiet_${queue}_history`}
        onClick={past.onSelect}
        className={portalQuiet}
      >
        {s('open', { name: past.name })}
      </button>
    )
  ) : people !== null ? (
    <Link
      href={partHref(prefix, 'customers')}
      prefetch={false}
      data-track={`admin_quiet_${queue}_accounts`}
      className={portalQuiet}
    >
      {s('seeWho')}
    </Link>
  ) : null;
  return (
    <div data-quiet-queue={queue} aria-busy={facts === 'loading'}>
      <EmptyState
        title={s(queue)}
        // Room for the sentence from the start: it comes a moment later and must not push anything.
        hint={lines.length > 0 ? lines.join(' ') : '\u00a0'}
        action={action}
      />
    </div>
  );
}
