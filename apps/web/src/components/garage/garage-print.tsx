'use client';

import { useTranslations } from 'next-intl';
import { formatPrice } from '@/lib/format';
import type { GarageVehicleDto } from '@/lib/garage/types';
import { maskedNumber, sortPapers, timeline } from '@/lib/garage/view';
import { useDateLabel, useNumber, usePartName } from './garage-ui';

/**
 * The printable record of one vehicle (design 2026-11-29): hidden on screen, the only thing printed. Numbers are
 * masked to the last four characters; the official papers stay in DigiLocker or mParivahan.
 */
export function GaragePrint({ vehicle }: { vehicle: GarageVehicleDto }) {
  const t = useTranslations('garage');
  const fmt = useNumber();
  const dateLabel = useDateLabel();
  const partName = usePartName();
  return (
    <div id="garage-print" aria-hidden="true">
      <style>{`
        #garage-print { display: none; }
        @page { size: A4; margin: 12mm; }
        @media print {
          body * { visibility: hidden; }
          #garage-print, #garage-print * { visibility: visible; }
          #garage-print { display: block; position: absolute; inset: 0 auto auto 0; width: 100%; color: #000; background: #fff; font-size: 12px; }
          #garage-print table { width: 100%; border-collapse: collapse; margin: 6px 0 14px; }
          #garage-print th, #garage-print td { border: 1px solid #888; padding: 3px 6px; text-align: left; overflow-wrap: anywhere; }
          #garage-print h1 { font-size: 20px; margin: 0; }
          #garage-print h2 { font-size: 14px; margin: 14px 0 4px; }
        }
      `}</style>
      <h1>
        {vehicle.make} {vehicle.model} · {vehicle.registration}
      </h1>
      <p>
        {t('odometerReading', { km: fmt(vehicle.odometerKm) })} ·{' '}
        {vehicle.year === null ? '' : `${String(vehicle.year)} · `}
        {t(`fuel_${vehicle.fuel}`)}
        {vehicle.score.total !== null ? ` · ${t('printScore', { score: vehicle.score.total })}` : ''}
      </p>
      <p>{t('printedOn', { date: dateLabel(new Date().toISOString()) })}</p>

      <h2>{t('tab_papers')}</h2>
      <table>
        <tbody>
          {sortPapers(vehicle.papers)
            .filter((p) => p.status !== 'add' && p.status !== 'not_needed')
            .map((p) => (
              <tr key={p.kind}>
                <td>{t(`paper_${p.kind}`)}</td>
                <td>{t(`chip_paper_${p.status}`)}</td>
                <td>{p.validUntil ? dateLabel(p.validUntil) : ''}</td>
                <td>{maskedNumber(p.last4) ?? ''}</td>
                <td>{p.issuer ?? ''}</td>
              </tr>
            ))}
        </tbody>
      </table>

      <h2>{t('tab_parts')}</h2>
      <table>
        <tbody>
          {vehicle.parts.map((p) => (
            <tr key={p.code}>
              <td>{partName(p)}</td>
              <td>{t(`chip_${p.status}`)}</td>
              <td>{p.lifeLeftPct === null ? t('partNotChecked') : t('partLife', { pct: p.lifeLeftPct })}</td>
              <td>{p.lastCheckedAt ? dateLabel(p.lastCheckedAt) : ''}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2>{t('tab_history')}</h2>
      <table>
        <tbody>
          {timeline(vehicle.services).map((s) => (
            <tr key={s.id}>
              <td>{dateLabel(s.date)}</td>
              <td>{s.km === null ? '' : t('kmAt', { km: fmt(s.km) })}</td>
              <td>{s.workshopName ?? ''}</td>
              <td>{s.items.map((i) => partName(i)).join(', ')}</td>
              <td>{s.totalPaise === null ? '' : formatPrice(s.totalPaise)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>{t('printNote')}</p>
    </div>
  );
}
