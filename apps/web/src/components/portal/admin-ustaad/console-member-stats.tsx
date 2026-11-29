'use client';

import { useLocale } from 'next-intl';
import { useEffect, useId, useState } from 'react';
import { MemberStatsDto, type MemberStats } from '@mechdost/shared/ustaad/dto/console';
import { adminApi } from '@/lib/admin-api';
import { AdminTable, adminCard, adminTableClass, adminTd, adminTh } from '../admin-ui';
import { useConsoleT } from './console-common';

const TILES = [
  ['total', 'ms_total'],
  ['joinedToday', 'ms_today'],
  ['joined7d', 'ms_7d'],
  ['joined30d', 'ms_30d'],
  ['activeWeek', 'ms_active'],
] as const;

/**
 * SIM-G14: how many members the network has and how many joined today, this week and this month, plus how many were
 * active this week (counts only, in the caller's cities; a city row when the grant covers several). Sits on top of
 * the Members section so a community manager sees growth before searching for one member.
 */
export function MemberStatsCard() {
  const c = useConsoleT();
  const locale = useLocale();
  const id = useId();
  const [stats, setStats] = useState<MemberStats | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    void adminApi(locale, '/admin/ustaad/member-stats', MemberStatsDto).then((res) => {
      if (!live) return;
      if (res.ok) setStats(res.data);
      else setFailed(true);
    });
    return () => {
      live = false;
    };
  }, [locale]);

  const number = (n: number) => new Intl.NumberFormat(locale === 'hi' ? 'hi-IN' : 'en-IN').format(n);

  return (
    <section aria-labelledby={`${id}-t`} className={`${adminCard} space-y-3`}>
      <h4 id={`${id}-t`} className="font-heading text-base font-extrabold text-ink">
        {c('ms_title')}
      </h4>
      {failed ? (
        <p role="alert" className="text-sm font-bold text-error">
          {c('ms_error')}
        </p>
      ) : stats === null ? (
        <div className="skeleton h-16 rounded-card" aria-hidden="true" />
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-2 tab:grid-cols-5">
            {TILES.map(([key, label]) => (
              <div key={key} className="rounded-tile bg-pill p-3">
                <dt className="text-xs text-muted">{c(label)}</dt>
                <dd className="font-heading text-xl font-extrabold text-ink tabular-nums">
                  {number(stats[key])}
                </dd>
              </div>
            ))}
          </dl>
          {stats.byCity.length > 1 ? (
            <AdminTable label={c('ms_by_city')}>
              <table className={adminTableClass}>
                <thead>
                  <tr>
                    <th scope="col" className={adminTh}>
                      {c('ms_city')}
                    </th>
                    {TILES.map(([key, label]) => (
                      <th key={key} scope="col" className={adminTh}>
                        {c(label)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {stats.byCity.map((r) => (
                    <tr key={r.cityCode}>
                      <th scope="row" className={`${adminTd} font-bold`}>
                        {r.cityCode}
                      </th>
                      {TILES.map(([key]) => (
                        <td key={key} className={`${adminTd} tabular-nums`}>
                          {number(r[key])}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </AdminTable>
          ) : null}
        </>
      )}
    </section>
  );
}
