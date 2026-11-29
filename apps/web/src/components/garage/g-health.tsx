'use client';

import { useTranslations } from 'next-intl';
import { track } from '@/lib/analytics';
import type { GarageVehicleDto } from '@/lib/garage/types';
import { scoreWorkings } from '@/lib/garage/view';

const R = 42;

/** A bar's colour follows its value, so a full bar reads as good, not as the orange "act now" (B10, 2026-11-29). */
export function barTone(score: number | null): string {
  if (score === null) return 'bg-(--g-edge2)';
  if (score >= 75) return 'bg-(--g-ok)';
  if (score >= 50) return 'bg-(--g-warn)';
  return 'bg-(--g-bad)';
}
const C = 2 * Math.PI * R;

function Ring({ total }: { total: number | null }) {
  const t = useTranslations('garage');
  const filled = total === null ? 0 : (C * total) / 100;
  return (
    <div className="relative size-28 shrink-0">
      <svg viewBox="0 0 100 100" className="size-full -rotate-90" aria-hidden="true">
        <circle cx="50" cy="50" r={R} fill="none" stroke="var(--g-edge2)" strokeWidth="9" />
        {/* No score, no arc: a zero-length round-capped arc painted an orange dot on the track (B5, 2026-11-29). */}
        {filled > 0 ? (
          <circle
            cx="50"
            cy="50"
            r={R}
            fill="none"
            stroke="var(--g-lamp)"
            strokeWidth="9"
            strokeLinecap="round"
            strokeDasharray={`${String(filled)} ${String(C)}`}
          />
        ) : null}
      </svg>
      {/* The label stays inside the ring's inner circle (about 84 px across at 112 px): at most 64 px wide, wrapping
          to two short lines, in English and Hindi (B5, founder screenshot 2026-11-29). */}
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-heading text-3xl font-extrabold leading-none tabular-nums">{total ?? '—'}</span>
        <span className="mt-1 max-w-16 text-center text-[11px] leading-tight font-bold text-balance text-(--g-faint)">
          {total === null ? t('scoreNone') : t('scoreOutOf')}
        </span>
      </div>
    </div>
  );
}

/**
 * The health score (spec 01 "My Garage"): the ring and the three weighted bars (Parts 50, Papers 25, Servicing 25),
 * and "How is this worked out?" with the actual sum in the open.
 */
export function GHealth({ vehicle }: { vehicle: GarageVehicleDto }) {
  const t = useTranslations('garage');
  const w = scoreWorkings(vehicle.score);
  const rows = [
    ['parts', vehicle.score.parts],
    ['papers', vehicle.score.papers],
    ['servicing', vehicle.score.servicing],
  ] as const;
  const capPart = w.cap ? vehicle.parts.find((p) => p.code === w.cap?.partCode) : undefined;
  return (
    <section className="g-card" aria-labelledby="g-health-h">
      <div className="g-head">
        <h2 id="g-health-h">{t('g_healthTitle')}</h2>
        <span className="g-meta hidden min-[480px]:inline">{t('g_healthMeta')}</span>
      </div>
      <div className="mt-4 flex items-center gap-4">
        <Ring total={vehicle.score.total} />
        <ul className="min-w-0 flex-1 space-y-2.5">
          {rows.map(([key, c]) => (
            <li key={key}>
              <div className="flex items-baseline justify-between gap-2 text-xs font-bold">
                <span>{t(`bar_${key}`)}</span>
                <span className="tabular-nums text-(--g-faint)">
                  {c.score === null ? t(c.reason ? `barReason_${c.reason}` : 'barNone') : String(c.score)}
                </span>
              </div>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-(--g-edge2)">
                <div
                  className={`h-full rounded-full ${barTone(c.score)}`}
                  style={{ width: `${String(c.score ?? 0)}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      </div>
      {vehicle.score.total === null ? (
        <p className="mt-3 text-sm text-(--g-soft)">
          {t(vehicle.score.papers.score === null ? 'scoreNoneHelp' : 'scoreNoneHelpPapersIn')}
        </p>
      ) : null}
      <details
        className="mt-4 rounded-2xl bg-(--g-panel2) px-4 py-1 text-sm open:py-3"
        onToggle={(e) => {
          if (e.currentTarget.open)
            track('click', { id: 'garage_score_how', path: window.location.pathname });
        }}
      >
        <summary className="min-h-11 cursor-pointer list-none py-2.5 font-bold underline-offset-4 hover:underline">
          {t('howTitle')}
        </summary>
        <p className="text-(--g-soft)">{t('howIntro')}</p>
        <ul className="mt-3 space-y-1">
          {w.lines.map((l) => (
            <li key={l.key}>
              {l.included && l.score !== null
                ? t('howLine', {
                    name: t(`bar_${l.key}`),
                    score: l.score,
                    weight: l.weight,
                    points: l.points,
                  })
                : `${t('howLeftOut', { name: t(`bar_${l.key}`) })}${l.reason ? ` — ${t(`howReason_${l.reason}`)}` : ''}`}
            </li>
          ))}
        </ul>
        <p className="mt-3 font-bold">
          {vehicle.score.total === null ? t('howTooFew') : t('howSum', { sum: w.sum })}
        </p>
        {w.cap ? (
          <p className="mt-1">
            {t('howCap', {
              part: capPart ? capPart.name || capPart.code : w.cap.partCode,
              limit: w.cap.limit,
            })}
          </p>
        ) : null}
        <p className="mt-3 text-xs text-(--g-faint)">{t('howGuide')}</p>
      </details>
    </section>
  );
}
