'use client';

import { Package, Wrench } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { formatPrice } from '@/lib/format';
import { spendDelta, spends } from '@/lib/garage/page-model';
import type { GarageVehicleDto } from '@/lib/garage/types';
import type { GarageActions } from '@/lib/garage/use-garage';
import { timeline } from '@/lib/garage/view';
import { useDateLabel, useNumber, usePartName } from './garage-ui';
import { LogForm, RemoveEntry } from './garage-history';

const SPLIT_COLOURS = ['var(--g-lamp)', 'var(--g-lamp2)', 'var(--color-info)'];

/** Spends: this year's total (or one tapped month), against last year, the 12 monthly bars, and the split. */
export function GSpends({ vehicle, now }: { vehicle: GarageVehicleDto; now: Date }) {
  const t = useTranslations('garage');
  const locale = useLocale();
  const [month, setMonth] = useState<number | null>(null);
  const s = spends(vehicle, now);
  const monthName = (m: number) =>
    new Date(Date.UTC(2026, m, 1)).toLocaleDateString(locale === 'hi' ? 'hi-IN' : 'en-IN', {
      month: 'short',
      timeZone: 'UTC',
    });
  const max = Math.max(...s.months, 1);
  const shown = month !== null && (s.months[month] ?? 0) > 0 ? (s.months[month] ?? 0) : s.totalPaise;
  const diff = spendDelta(s);
  const picked = month !== null && (s.months[month] ?? 0) > 0;
  const split = [
    ['g_labour', s.labourPaise],
    ['g_partsL', s.partsPaise],
    ['g_other', s.otherPaise],
  ] as const;
  return (
    <section className="g-card" aria-labelledby="g-spends-h">
      <div className="g-head">
        <h2 id="g-spends-h">{t('g_spends')}</h2>
        <span className="g-meta">{t('g_thisYear')}</span>
      </div>
      {s.totalPaise === 0 && s.lastYearPaise === 0 ? (
        <p className="mt-3 text-sm text-(--g-soft)">{t('g_spendsNone')}</p>
      ) : (
        <>
          <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="g-big tabular-nums">{formatPrice(shown)}</span>
            {picked || diff !== null ? (
              <span className="g-delta tabular-nums" data-up={diff !== null && diff > 0 ? 'true' : 'false'}>
                {picked
                  ? `${monthName(month)} ${String(s.year)}`
                  : diff !== null && diff <= 0
                    ? t('g_downVs', { amount: formatPrice(-diff) })
                    : t('g_upVs', { amount: formatPrice(diff ?? 0) })}
              </span>
            ) : null}
          </div>
          <div className="g-bars">
            {s.months.map((a, m) => (
              <button
                key={m}
                type="button"
                data-track="garage_spend_month"
                // Holds the absolute sr-only name inside the bar: without it the hidden text escaped the
                // scrolling strip and the page scrolled sideways at 320 px (local audit 2026-11-30).
                className="relative"
                aria-pressed={month === m && a > 0}
                onClick={() => {
                  setMonth(month === m ? null : m);
                }}
              >
                <i style={{ height: `${String(a ? Math.max(8, (a / max) * 86) : 4)}%` }} />
                {/* The bar shows one letter; the name is the full month and amount from hidden text, not an
                    aria-label that the visible letter is not a word of (axe label-content-name-mismatch, 2026-11-29). */}
                <span aria-hidden="true">{monthName(m).slice(0, 1)}</span>
                <span className="sr-only">
                  {t('g_monthSpend', { month: monthName(m), amount: formatPrice(a) })}
                </span>
              </button>
            ))}
          </div>
          <div className="g-split">
            {split.map(([key, paise], n) => (
              <span key={key}>
                <i style={{ background: SPLIT_COLOURS[n] }} />
                {t(key)} <b className="tabular-nums">{formatPrice(paise)}</b>
              </span>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

type LogTab = 'all' | 'mechdost' | 'owner';

/** The service log: tabs (all, MechDost jobs, logged by you), each entry with its bill code, "log a service" and delete. */
export function GLog({ vehicle, actions }: { vehicle: GarageVehicleDto; actions: GarageActions }) {
  const t = useTranslations('garage');
  const fmt = useNumber();
  const dateLabel = useDateLabel();
  const partName = usePartName();
  const [tab, setTab] = useState<LogTab>('all');
  const [open, setOpen] = useState(false);
  const all = timeline(vehicle.services);
  const entries = all.filter((e) => tab === 'all' || (tab === 'mechdost') === (e.source === 'mechdost'));
  const tabs: [LogTab, string][] = [
    ['all', t('g_tabAll')],
    ['mechdost', t('g_tabMechdost')],
    ['owner', t('g_tabOwner')],
  ];
  return (
    <section className="g-card" aria-labelledby="g-log-h">
      <div className="g-head">
        <h2 id="g-log-h">{t('g_logTitle')}</h2>
        <span className="g-meta tabular-nums">{all.length}</span>
      </div>
      <div className="g-tabs" role="group" aria-label={t('g_logTitle')}>
        {tabs.map(([k, label]) => (
          <button
            key={k}
            type="button"
            data-track="garage_log_tab"
            aria-pressed={tab === k}
            onClick={() => {
              setTab(k);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="mt-3">
        {open ? (
          <LogForm
            vehicle={vehicle}
            actions={actions}
            onClose={() => {
              setOpen(false);
            }}
          />
        ) : (
          <button
            type="button"
            data-disclosure-trigger="garage-log"
            data-track="garage_log_open"
            onClick={() => {
              setOpen(true);
            }}
            className="g-btn g-btn-quiet g-press"
          >
            {t('logService')}
          </button>
        )}
      </div>
      {entries.length === 0 ? (
        <p className="mt-3 text-sm text-(--g-soft)">
          {all.length === 0 ? t('historyEmpty') : t('g_logNone')}
        </p>
      ) : (
        <ol className="mt-2 grid">
          {entries.map((e) => {
            const verified = e.source === 'mechdost';
            return (
              <li key={e.id} className="g-ev" data-k={verified ? 'verified' : 'owner'}>
                <span className="ic" aria-hidden="true">
                  {verified ? <Wrench className="size-5" /> : <Package className="size-5" />}
                </span>
                <div className="min-w-0">
                  <div className="t">
                    {e.items.length > 0 ? e.items.map((i) => partName(i)).join(', ') : dateLabel(e.date)}
                  </div>
                  <div className="m">
                    {[
                      e.items.length > 0 ? dateLabel(e.date) : null,
                      e.workshopName,
                      e.km === null ? null : t('kmAt', { km: fmt(e.km) }),
                    ]
                      .filter((x): x is string => x !== null && x !== '')
                      .join(' · ')}
                  </div>
                  <div className="m">
                    {verified ? t('badge_mechdost', { code: e.code ?? '' }) : t('sourceOwner')}
                  </div>
                  {e.note ? <div className="m">{e.note}</div> : null}
                  {!verified && e.version !== null ? (
                    <RemoveEntry entry={e} vehicleId={vehicle.id} actions={actions} />
                  ) : null}
                </div>
                <span className="a tabular-nums">
                  {e.totalPaise === null ? '' : formatPrice(e.totalPaise)}
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
