'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { track } from '@/lib/analytics';
import { formatPrice } from '@/lib/format';
import type { GarageVehicleDto } from '@/lib/garage/types';
import {
  attentionItems,
  costPerKmPaise,
  costTotalPaise,
  roadAhead,
  strengthsAndShortcomings,
  type AttentionItem,
} from '@/lib/garage/view';
import { Chip, card, primary, useLoose, usePartName, usePrefix, useNumber } from './garage-ui';

function AttentionRow({ item }: { item: AttentionItem }) {
  const t = useTranslations('garage');
  const partName = usePartName();
  const loose = useLoose();
  const name = item.kind === 'paper' ? loose(`paper_${item.subject}`) : partName(item.subject);
  let text: string;
  if (item.kind === 'paper') {
    const days = item.daysLeft ?? 0;
    text = days < 0 ? t('attPaperExpired', { name, days: -days }) : t('attPaperDays', { name, days });
  } else {
    text = item.level === 'due' ? t('attPartDue', { name }) : t('attPartWatch', { name });
  }
  return (
    <li className="flex min-h-11 items-center justify-between gap-3 rounded-tile border border-line-card bg-surface-alt px-4 py-2">
      <span className="text-sm font-bold text-ink">{text}</span>
      <Chip status={item.level}>
        {t(item.kind === 'paper' ? `chip_paper_${item.level}` : `chip_${item.level}`)}
      </Chip>
    </li>
  );
}

/** "Road ahead": the next stops by kilometres, drawn as a lit road with the stops as lamps (the approved demo's km ruler). */
function RoadAhead({ vehicle }: { vehicle: GarageVehicleDto }) {
  const t = useTranslations('garage');
  const fmt = useNumber();
  const partName = usePartName();
  const stops = roadAhead(vehicle, 5);
  return (
    <section aria-labelledby="garage-road-title" className={card}>
      <h3 id="garage-road-title" className="font-heading text-lg font-extrabold text-ink">
        {t('roadTitle')}
      </h3>
      <p className="text-sm text-muted">{t('roadHelp')}</p>
      {stops.length === 0 ? (
        <p className="mt-3 text-sm text-muted">{t('roadNone')}</p>
      ) : (
        <ol className="mt-4 border-l-2 border-dashed border-input-border pl-5">
          {stops.map((s) => (
            <li key={`${s.kind}-${s.subject}`} className="relative pb-4 last:pb-0">
              <span
                aria-hidden="true"
                className={`absolute -left-[1.78rem] top-1 size-3.5 rounded-full border-2 border-surface ${s.away === 0 ? 'bg-error' : 'bg-accent'}`}
              />
              <p className="text-sm font-bold text-ink">
                {s.kind === 'service' ? t('roadService') : partName(s.subject)}
              </p>
              <p className="text-xs text-muted">
                {s.away === 0 ? t('roadNow') : t('roadIn', { km: fmt(s.away) })} ·{' '}
                {t('kmAt', { km: fmt(s.km) })}
              </p>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

const BAR_COLOURS = { labour: 'bg-accent', parts: 'bg-info', insurance: 'bg-success' } as const;

function CostCard({ vehicle }: { vehicle: GarageVehicleDto }) {
  const t = useTranslations('garage');
  const fmt = useNumber();
  const { cost } = vehicle;
  const total = costTotalPaise(cost);
  const perKm = costPerKmPaise(cost);
  const rows = [
    ['labour', cost.labourPaise],
    ['parts', cost.partsPaise],
    ['insurance', cost.insurancePaise],
  ] as const;
  return (
    <section aria-labelledby="garage-cost-title" className={card}>
      <h3 id="garage-cost-title" className="font-heading text-lg font-extrabold text-ink">
        {t('costTitle')}
      </h3>
      {total === 0 ? (
        <p className="mt-2 text-sm text-muted">{t('costNone')}</p>
      ) : (
        <>
          <p className="mt-1 font-heading text-2xl font-extrabold text-ink">{formatPrice(total)}</p>
          <ul className="mt-3 space-y-3">
            {rows.map(([key, paise]) => (
              <li key={key}>
                <div className="flex justify-between text-sm">
                  <span className="font-bold text-ink">{t(`cost_${key}`)}</span>
                  <span className="tabular-nums text-muted">{formatPrice(paise)}</span>
                </div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-pill">
                  <div
                    className={`h-full rounded-full ${BAR_COLOURS[key]}`}
                    style={{ width: `${String(Math.round((paise / total) * 100))}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm text-muted">
            {perKm === null || cost.km12m === null
              ? t('costNoKm')
              : t('costPerKm', { rupees: formatPrice(perKm), km: fmt(cost.km12m) })}
          </p>
        </>
      )}
    </section>
  );
}

function PartList({
  title,
  parts,
  empty,
}: {
  title: string;
  parts: { code: string; name: string }[];
  empty: string;
}) {
  const partName = usePartName();
  return (
    <div>
      <h4 className="text-sm font-bold text-ink">{title}</h4>
      {parts.length === 0 ? (
        <p className="mt-1 text-sm text-muted">{empty}</p>
      ) : (
        <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-ink">
          {parts.map((p) => (
            <li key={p.code}>{partName(p)}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Overview: what needs attention (one primary action), the last 12 months' cost, and what is going well or not. */
export function GarageOverview({ vehicle }: { vehicle: GarageVehicleDto }) {
  const t = useTranslations('garage');
  const prefix = usePrefix();
  const items = attentionItems(vehicle);
  const { strengths, shortcomings } = strengthsAndShortcomings(vehicle.parts);
  return (
    <div className="space-y-4">
      <section aria-labelledby="garage-attention-title" className={card}>
        <h3 id="garage-attention-title" className="font-heading text-lg font-extrabold text-ink">
          {t('attentionTitle')}
        </h3>
        {items.length === 0 ? (
          <p className="mt-2 text-sm text-muted">{t('attentionNone')}</p>
        ) : (
          <>
            <ul className="mt-3 space-y-2">
              {items.map((item) => (
                <AttentionRow key={`${item.kind}-${item.subject}`} item={item} />
              ))}
            </ul>
            <Link
              href={`${prefix}/workshops`}
              onClick={() => {
                track('click', { id: 'garage_book_service', path: window.location.pathname });
              }}
              className={`${primary} mt-4 w-full tab:w-auto`}
            >
              {t('bookService')}
            </Link>
          </>
        )}
      </section>
      <div className="grid gap-4 tab:grid-cols-2">
        <RoadAhead vehicle={vehicle} />
        <CostCard vehicle={vehicle} />
      </div>
      <section aria-labelledby="garage-sw-title" className={card}>
        <h3 id="garage-sw-title" className="font-heading text-lg font-extrabold text-ink">
          {t('swTitle')}
        </h3>
        <div className="mt-3 grid gap-4 tab:grid-cols-2">
          <PartList title={t('strengthsTitle')} parts={strengths} empty={t('swNone')} />
          <PartList title={t('shortTitle')} parts={shortcomings} empty={t('swNone')} />
        </div>
        <p className="mt-3 text-xs text-muted">{t('basedOn')}</p>
      </section>
    </div>
  );
}
