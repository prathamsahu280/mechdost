'use client';

import { useTranslations } from 'next-intl';
import { formatPrice } from '@/lib/format';
import type { GarageVehicleDto } from '@/lib/garage/types';
import { maskedNumber, printModel } from '@/lib/garage/view';
import { useDateLabel, useNumber, usePartName } from './garage-ui';

/**
 * The printable record of one vehicle (design 2026-11-29, redone for simulation I8): hidden on screen, the only thing
 * printed. A4 with margins, a MechDost header (vehicle, plate last four, odometer, date), the core papers always
 * (added or "Not added"), only the checked parts plus a count of the rest, and the service log. No empty columns:
 * a column shows only when a row has a value. Numbers are masked; official papers stay in DigiLocker or mParivahan.
 */
export function GaragePrint({ vehicle }: { vehicle: GarageVehicleDto }) {
  const t = useTranslations('garage');
  const fmt = useNumber();
  const dateLabel = useDateLabel();
  const partName = usePartName();
  const m = printModel(vehicle);
  const name = [vehicle.make, vehicle.model, vehicle.variant].filter(Boolean).join(' ');
  const showNumber = m.papers.some((r) => r.paper?.last4);
  const showIssuer = m.papers.some((r) => r.paper?.issuer);
  const showWhere = m.history.some((s) => s.workshopName);
  const showAmount = m.history.some((s) => s.totalPaise !== null);
  return (
    <div id="garage-print" aria-hidden="true">
      <style>{`
        #garage-print { display: none; }
        @page { size: A4; margin: 14mm 14mm 16mm; }
        @media print {
          html, body { background: #fff !important; }
          /* Remove (not just hide) everything but the record: visibility:hidden kept the long garage page's height,
             which printed as 4 blank A4 pages after the record (founder bug 2026-11-30). The record's ancestors stay
             but lose their own size, so they wrap only the record. */
          body *:not(:has(#garage-print)):not(#garage-print):not(#garage-print *) { display: none !important; }
          body *:has(#garage-print) { position: static !important; min-height: 0 !important; height: auto !important; margin: 0 !important; padding: 0 !important; border: 0 !important; box-shadow: none !important; background: none !important; overflow: visible !important; }
          #garage-print, #garage-print * { visibility: visible; }
          #garage-print { display: block; position: static; width: 100%; color: #111; background: #fff; font: 11.5px/1.45 var(--font-body, system-ui), sans-serif; }
          #garage-print header { display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; border-bottom: 2px solid #101f34; padding-bottom: 8px; margin-bottom: 10px; }
          #garage-print .brand { font: 800 13px/1 var(--font-heading, system-ui), sans-serif; color: #101f34; letter-spacing: .02em; }
          #garage-print .brand b { color: #ea5728; }
          #garage-print h1 { font: 800 19px/1.2 var(--font-heading, system-ui), sans-serif; margin: 4px 0 0; }
          #garage-print .meta { color: #444; margin: 2px 0 0; }
          #garage-print .when { text-align: right; color: #444; white-space: nowrap; }
          #garage-print h2 { font: 800 13px/1.2 var(--font-heading, system-ui), sans-serif; margin: 14px 0 4px; color: #101f34; }
          #garage-print table { width: 100%; border-collapse: collapse; margin: 0 0 4px; break-inside: auto; }
          #garage-print tr { break-inside: avoid; }
          #garage-print th { text-align: left; font-weight: 700; color: #333; border-bottom: 1px solid #888; padding: 3px 6px; }
          #garage-print td { border-bottom: 1px solid #ddd; padding: 3px 6px; vertical-align: top; overflow-wrap: anywhere; }
          #garage-print td.num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
          #garage-print .muted { color: #666; }
          #garage-print footer { margin-top: 16px; border-top: 1px solid #ccc; padding-top: 6px; color: #555; font-size: 10px; }
        }
      `}</style>
      <header>
        <div>
          <div className="brand">
            Mech<b>Dost</b> · {t('printTitle')}
          </div>
          <h1>{name}</h1>
          <p className="meta">
            {[
              m.plate,
              vehicle.year === null ? null : String(vehicle.year),
              t(`fuel_${vehicle.fuel}`),
              t('odometerReading', { km: fmt(vehicle.odometerKm) }),
              vehicle.score.total === null ? null : t('printScore', { score: vehicle.score.total }),
            ]
              .filter((x): x is string => x !== null && x !== '')
              .join(' · ')}
          </p>
        </div>
        <p className="when">{t('printedOn', { date: dateLabel(new Date().toISOString()) })}</p>
      </header>

      <h2>{t('tab_papers')}</h2>
      <table>
        <thead>
          <tr>
            <th>{t('printColPaper')}</th>
            <th>{t('printColStatus')}</th>
            <th>{t('printColValid')}</th>
            {showNumber ? <th>{t('printColNumber')}</th> : null}
            {showIssuer ? <th>{t('printColIssuer')}</th> : null}
          </tr>
        </thead>
        <tbody>
          {m.papers.map(({ kind, added, paper }) => (
            <tr key={kind}>
              <td>{t(`paper_${kind}`)}</td>
              <td className={added ? undefined : 'muted'}>
                {added && paper ? t(`chip_paper_${paper.status}`) : t('printNotAdded')}
              </td>
              <td>{paper?.validUntil ? dateLabel(paper.validUntil) : ''}</td>
              {showNumber ? <td>{maskedNumber(paper?.last4 ?? null) ?? ''}</td> : null}
              {showIssuer ? <td>{paper?.issuer ?? ''}</td> : null}
            </tr>
          ))}
        </tbody>
      </table>

      <h2>{t('tab_parts')}</h2>
      {m.checkedParts.length > 0 ? (
        <table>
          <thead>
            <tr>
              <th>{t('printColPart')}</th>
              <th>{t('printColStatus')}</th>
              <th className="num">{t('printColLife')}</th>
              <th>{t('printColChecked')}</th>
            </tr>
          </thead>
          <tbody>
            {m.checkedParts.map((p) => (
              <tr key={p.code}>
                <td>{partName(p)}</td>
                <td>{t(`chip_${p.status}`)}</td>
                <td className="num">{p.lifeLeftPct === null ? '' : `${String(p.lifeLeftPct)}%`}</td>
                <td>
                  {p.lastCheckedAt ? dateLabel(p.lastCheckedAt) : ''}
                  {p.source === 'owner' ? ` · ${t('sourceOwner')}` : ''}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      {m.notCheckedCount > 0 ? (
        <p className="muted">{t('printNotChecked', { count: m.notCheckedCount })}</p>
      ) : null}

      <h2>{t('tab_history')}</h2>
      {m.history.length > 0 ? (
        <table>
          <thead>
            <tr>
              <th>{t('printColDate')}</th>
              <th className="num">{t('printColKm')}</th>
              <th>{t('printColWork')}</th>
              {showWhere ? <th>{t('printColWhere')}</th> : null}
              {showAmount ? <th className="num">{t('printColAmount')}</th> : null}
            </tr>
          </thead>
          <tbody>
            {m.history.map((s) => (
              <tr key={s.id}>
                <td>{dateLabel(s.date)}</td>
                <td className="num">{s.km === null ? '' : fmt(s.km)}</td>
                <td>
                  {s.items.length > 0 ? s.items.map((i) => partName(i)).join(', ') : (s.note ?? '')}
                  {s.source === 'mechdost' && s.code ? ` · ${s.code}` : ''}
                </td>
                {showWhere ? <td>{s.workshopName ?? ''}</td> : null}
                {showAmount ? (
                  <td className="num">{s.totalPaise === null ? '' : formatPrice(s.totalPaise)}</td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="muted">{t('printNoHistory')}</p>
      )}
      <footer>{t('printNote')}</footer>
    </div>
  );
}
