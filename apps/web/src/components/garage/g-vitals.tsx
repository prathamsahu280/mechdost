'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import {
  paperVital,
  serviceVital,
  type PaperGroup,
  type PaperVital,
  type Tone,
} from '@/lib/garage/page-model';
import type { GarageVehicleDto } from '@/lib/garage/types';
import { useDateLabel, useNumber } from './garage-ui';

const RING_COLOUR: Record<Tone, string> = { ok: 'var(--g-ok)', soon: 'var(--g-warn)', due: 'var(--g-bad)' };

function Ring({ frac, tone }: { frac: number; tone: Tone }) {
  const r = 17;
  const c = 2 * Math.PI * r;
  return (
    <svg className="g-arc" viewBox="0 0 42 42" aria-hidden="true">
      <circle cx="21" cy="21" r={r} fill="none" stroke="var(--g-edge2)" strokeWidth="5" />
      <circle
        cx="21"
        cy="21"
        r={r}
        fill="none"
        stroke={RING_COLOUR[tone]}
        strokeWidth="5"
        strokeLinecap="round"
        strokeDasharray={`${String(c * frac)} ${String(c)}`}
        transform="rotate(-90 21 21)"
      />
    </svg>
  );
}

/** The six odometer digits of a reading (capped at 999,999, as on a real meter). */
export function odoDigits(km: number): number[] {
  return String(Math.min(Math.max(0, Math.round(km)), 999_999))
    .padStart(6, '0')
    .split('')
    .map(Number);
}

/**
 * The odometer as rolling digits (founder 2026-11-30): each column is a 0–9 strip moved to its digit, so a new reading
 * or another bay rolls the changed columns like a real meter. The first paint does not roll (no transition until
 * mounted); the reading itself is the screen-reader text next to it; reduced motion turns the roll off (garage.css).
 */
function Roll({ km }: { km: number }) {
  const [live, setLive] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      setLive(true);
    });
    return () => {
      cancelAnimationFrame(id);
    };
  }, []);
  return (
    <span className="g-flip g-odo tabular-nums" aria-hidden="true" data-live={live ? 'true' : 'false'}>
      {odoDigits(km).map((d, i) => (
        <span key={i}>
          <span
            className="g-roll"
            style={{ transform: `translateY(-${String(d * 10)}%)`, transitionDelay: `${String(i * 60)}ms` }}
          >
            {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
              <span key={n}>{n}</span>
            ))}
          </span>
        </span>
      ))}
    </span>
  );
}

/**
 * The 2x2 vitals (design 2026-11-28): odometer with flip digits, next service with its ring, and the two papers the
 * law asks for first (insurance, PUC). Each is one button that opens its sheet; colour is never the only signal
 * (every tile also says a word).
 */
export function GVitals({
  vehicle,
  now,
  onOdometer,
  onService,
  onPaper,
}: {
  vehicle: GarageVehicleDto;
  now: Date;
  onOdometer: () => void;
  onService: () => void;
  onPaper: (group: PaperGroup, v: PaperVital) => void;
}) {
  const t = useTranslations('garage');
  const fmt = useNumber();
  const dateLabel = useDateLabel();
  const sv = serviceVital(vehicle, now);

  const paperTile = (group: PaperGroup) => {
    const pv = paperVital(vehicle, group);
    const name = t(group === 'insurance' ? 'g_insurance' : 'g_puc');
    if (pv.kind === 'na')
      return (
        <div className="g-vital" data-st="ok">
          <span className="g-k">{name}</span>
          <span className="g-v" data-st="ok">
            {t('chip_paper_not_needed')}
          </span>
          <span className="g-s">&nbsp;</span>
        </div>
      );
    return (
      <button
        type="button"
        key={group}
        data-track={`garage_vital_${group}`}
        className="g-vital g-press"
        data-st={pv.kind === 'set' ? pv.tone : undefined}
        onClick={() => {
          onPaper(group, pv);
        }}
      >
        <span className="g-k">{name}</span>
        {pv.kind === 'add' ? (
          <>
            <span className="g-v text-lg text-(--g-lamp2)">+ {t('g_addDate')}</span>
            <span className="g-s">&nbsp;</span>
          </>
        ) : (
          <>
            <span className="g-v tabular-nums" data-st={pv.tone}>
              {(pv.paper.daysLeft ?? 0) < 0 ? t('g_expired') : t('g_days', { days: pv.paper.daysLeft ?? 0 })}
            </span>
            <span className="g-s">
              {(pv.paper.daysLeft ?? 0) < 0
                ? t('g_daysAgo', { days: -(pv.paper.daysLeft ?? 0) })
                : t('g_expires', { date: dateLabel(pv.paper.validUntil ?? '') })}
            </span>
          </>
        )}
      </button>
    );
  };

  const word = (tone: Tone) => t(tone === 'due' ? 'g_stDue' : tone === 'soon' ? 'g_stSoon' : 'g_stOk');
  return (
    <section className="g-vitals" aria-label={t('g_vitals')}>
      <button
        type="button"
        data-odo=""
        data-track="garage_vital_odometer"
        data-disclosure-trigger="garage-odo"
        className="g-vital g-press"
        onClick={onOdometer}
      >
        <span className="g-k">{t('odometer')}</span>
        {/* The flip digits are decorative; the name comes from the content (no aria-label, so it can never differ from the visible words). */}
        <span className="sr-only">{t('odometerReading', { km: fmt(vehicle.odometerKm) })}</span>
        <Roll km={vehicle.odometerKm} />
        <span className="g-s">{t('g_odoTap')}</span>
      </button>
      {sv.kind === 'none' ? (
        <button
          type="button"
          data-track="garage_vital_service"
          className="g-vital g-press"
          onClick={onService}
        >
          <span className="g-k">{t('nextService')}</span>
          <span className="g-v text-lg text-(--g-lamp2)">{t('g_noService')}</span>
          <span className="g-s">{t('g_noServiceHelp')}</span>
        </button>
      ) : (
        <button
          type="button"
          data-track="garage_vital_service"
          className="g-vital g-press"
          data-st={sv.tone}
          onClick={onService}
        >
          <span className="g-k">{t('nextService')}</span>
          {sv.kmLeft === null ? (
            <span className="g-v tabular-nums" data-st={sv.tone}>
              {sv.daysLeft !== null && sv.daysLeft < 0
                ? t('g_expired')
                : t('g_days', { days: sv.daysLeft ?? 0 })}
            </span>
          ) : (
            <span className="g-v tabular-nums" data-st={sv.tone}>
              {fmt(Math.abs(sv.kmLeft))}
              <small className="text-sm"> km</small>
            </span>
          )}
          <span className="g-s">
            {sv.kmLeft !== null && sv.kmLeft <= 0 ? t('g_kmOver', { km: fmt(-sv.kmLeft) }) : word(sv.tone)}
          </span>
          <Ring frac={sv.used} tone={sv.tone} />
        </button>
      )}
      {paperTile('insurance')}
      {paperTile('puc')}
    </section>
  );
}
