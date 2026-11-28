'use client';

import { useTranslations } from 'next-intl';
import { useState, type SyntheticEvent } from 'react';
import { track } from '@/lib/analytics';
import type { GarageVehicleDto } from '@/lib/garage/types';
import type { GarageActions } from '@/lib/garage/use-garage';
import { attentionItems, daysSince, scoreWorkings } from '@/lib/garage/view';
import {
  card,
  field,
  primary,
  quiet,
  useDateLabel,
  useNumber,
  focusOpener,
  useFocusFirst,
} from './garage-ui';

const path = () => window.location.pathname;

/** The number plate: white plate, navy letters; the registration is text, so a screen reader reads it. */
export function PlateChip({ registration }: { registration: string }) {
  return (
    <span className="inline-flex min-h-8 items-center rounded-md border-2 border-white bg-white px-2.5 font-heading text-sm font-extrabold tracking-wider text-[#101f34]">
      {registration || '—'}
    </span>
  );
}

/** Rolling-drum look for the odometer; the digits are decoration, the group carries the reading. */
function Odometer({ km }: { km: number }) {
  const t = useTranslations('garage');
  const fmt = useNumber();
  const digits = String(Math.min(km, 999_999)).padStart(6, '0').split('');
  return (
    <div role="img" aria-label={t('odometerReading', { km: fmt(km) })} className="flex items-center gap-1">
      {digits.map((d, i) => (
        <span
          key={i}
          aria-hidden="true"
          className="inline-flex h-10 w-7 items-center justify-center rounded-md border border-white/20 bg-black/40 font-mono text-xl font-bold tabular-nums text-white"
        >
          {d}
        </span>
      ))}
      <span aria-hidden="true" className="ml-1 text-sm font-bold text-hero-copy">
        km
      </span>
    </div>
  );
}

const RADIUS = 42;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

function ScoreRing({ total }: { total: number | null }) {
  const t = useTranslations('garage');
  const filled = total === null ? 0 : (CIRCUMFERENCE * total) / 100;
  return (
    <div className="relative size-28 shrink-0">
      <svg viewBox="0 0 100 100" className="size-full -rotate-90" aria-hidden="true">
        <circle cx="50" cy="50" r={RADIUS} fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth="9" />
        <circle
          cx="50"
          cy="50"
          r={RADIUS}
          fill="none"
          stroke="var(--color-accent-light)"
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={`${String(filled)} ${String(CIRCUMFERENCE)}`}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-white">
        <span className="font-heading text-3xl font-extrabold tabular-nums">{total ?? '—'}</span>
        <span className="text-[11px] font-bold text-hero-copy">
          {total === null ? t('scoreNone') : t('scoreOutOf')}
        </span>
      </div>
    </div>
  );
}

function ScoreBars({ vehicle }: { vehicle: GarageVehicleDto }) {
  const t = useTranslations('garage');
  const rows = [
    ['parts', vehicle.score.parts],
    ['papers', vehicle.score.papers],
    ['servicing', vehicle.score.servicing],
  ] as const;
  return (
    <ul className="min-w-0 flex-1 space-y-2">
      {rows.map(([key, c]) => (
        <li key={key}>
          <div className="flex items-baseline justify-between gap-2 text-xs font-bold text-white">
            <span>{t(`bar_${key}`)}</span>
            <span className="tabular-nums text-hero-copy">
              {c.score === null ? t('barNone') : String(c.score)}
            </span>
          </div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-white/20">
            <div
              className="h-full rounded-full bg-accent-light"
              style={{ width: `${String(c.score ?? 0)}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** "How is this worked out?": the actual sum, in the open (design 2026-11-29, health score rules). */
function ScoreWorkings({ vehicle }: { vehicle: GarageVehicleDto }) {
  const t = useTranslations('garage');
  const w = scoreWorkings(vehicle.score);
  const part = w.cap ? vehicle.parts.find((p) => p.code === w.cap?.partCode) : undefined;
  return (
    <details
      className="mt-4 rounded-tile bg-white/10 px-4 py-1 text-sm text-white open:py-3"
      onToggle={(e) => {
        if (e.currentTarget.open) track('click', { id: 'garage_score_how', path: path() });
      }}
    >
      <summary className="min-h-11 cursor-pointer list-none py-2 font-bold underline-offset-4 hover:underline">
        {t('howTitle')}
      </summary>
      <p className="text-hero-copy">{t('howIntro')}</p>
      <ul className="mt-3 space-y-1">
        {w.lines.map((l) => (
          <li key={l.key}>
            {l.included && l.score !== null ? (
              <>
                {t('howLine', {
                  name: t(`bar_${l.key}`),
                  score: l.score,
                  weight: l.weight,
                  points: l.points,
                })}
              </>
            ) : (
              <>
                {t('howLeftOut', { name: t(`bar_${l.key}`) })}
                {l.reason ? ` — ${t(`howReason_${l.reason}`)}` : ''}
              </>
            )}
          </li>
        ))}
      </ul>
      {vehicle.score.total === null ? (
        <p className="mt-3 font-bold">{t('howTooFew')}</p>
      ) : (
        <p className="mt-3 font-bold">{t('howSum', { sum: w.sum })}</p>
      )}
      {w.cap ? (
        <p className="mt-1">
          {t('howCap', { part: part ? part.name || part.code : w.cap.partCode, limit: w.cap.limit })}
        </p>
      ) : null}
      <p className="mt-3 text-xs text-hero-copy">{t('howGuide')}</p>
    </details>
  );
}

function OdometerForm({
  vehicle,
  actions,
  onClose,
}: {
  vehicle: GarageVehicleDto;
  actions: GarageActions;
  onClose: () => void;
}) {
  const t = useTranslations('garage');
  const formRef = useFocusFirst<HTMLFormElement>();
  const fmt = useNumber();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const raw = new FormData(e.currentTarget).get('km');
    const km = Math.floor(Number(typeof raw === 'string' ? raw : ''));
    if (!Number.isFinite(km) || km < vehicle.odometerKm || km > 999_999) {
      setError(t('odoErr', { km: fmt(vehicle.odometerKm) }));
      return;
    }
    setBusy(true);
    const ok = await actions.odometer(vehicle.id, km);
    setBusy(false);
    if (ok) {
      track('click', { id: 'garage_odometer_saved', path: path() });
      onClose();
    } else setError(t('saveError'));
  }

  return (
    <form
      ref={formRef}
      noValidate
      onSubmit={(e) => void onSubmit(e)}
      aria-labelledby="garage-odo-title"
      className={`${card} mt-3`}
    >
      <h3 id="garage-odo-title" className="font-heading text-lg font-extrabold text-ink">
        {t('odoTitle')}
      </h3>
      <label className="mt-3 block text-sm font-bold text-ink" htmlFor="garage-odo-km">
        {t('odoLabel')}
      </label>
      <input
        id="garage-odo-km"
        name="km"
        inputMode="numeric"
        autoComplete="off"
        defaultValue={vehicle.odometerKm}
        aria-describedby={error ? 'garage-odo-err' : undefined}
        aria-invalid={error ? true : undefined}
        className={field}
      />
      {error ? (
        <p id="garage-odo-err" role="alert" className="mt-2 text-sm font-bold text-error">
          {error}
        </p>
      ) : null}
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className={primary}>
          {t('save')}
        </button>
        <button type="button" data-panel-cancel="garage-odo" onClick={onClose} className={quiet}>
          {t('cancel')}
        </button>
      </div>
    </form>
  );
}

/** The vehicle's header band: name, plate, odometer, next service, papers, and the health score (dark in both themes). */
export function GarageHeader({
  vehicle,
  actions,
  onShowPapers,
}: {
  vehicle: GarageVehicleDto;
  actions: GarageActions;
  onShowPapers: () => void;
}) {
  const t = useTranslations('garage');
  const fmt = useNumber();
  const dateLabel = useDateLabel();
  const [odoOpen, setOdoOpen] = useState(false);
  const paperAlerts = attentionItems({ papers: vehicle.papers, parts: [] }).length;
  const next = vehicle.nextService;
  const updated =
    vehicle.odometerUpdatedAt === null
      ? null
      : daysSince(vehicle.odometerUpdatedAt) === 0
        ? t('odoUpdatedToday')
        : t('odoUpdatedAgo', { days: daysSince(vehicle.odometerUpdatedAt) });

  return (
    <div>
      <div
        // The night-garage mood of the approved demo: the bay under one orange work light, a lit floor line below.
        style={{
          backgroundImage:
            'radial-gradient(70% 100% at 10% 0%, color-mix(in srgb, var(--color-accent) 30%, transparent), transparent 70%)',
        }}
        className="overflow-hidden rounded-card bg-navy p-5 text-white shadow-[inset_0_-3px_0_var(--color-accent),var(--shadow-card)] tab:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="font-heading text-xl font-extrabold tab:text-2xl">
              {vehicle.make} {vehicle.model}
            </h3>
            <p className="mt-0.5 text-sm text-hero-copy">{`${vehicle.year === null ? '' : `${String(vehicle.year)} · `}${t(`fuel_${vehicle.fuel}`)}`}</p>
          </div>
          <PlateChip registration={vehicle.registration} />
        </div>

        <div className="mt-5 flex flex-col gap-6 tab:flex-row tab:items-center tab:justify-between">
          <div className="space-y-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-hero-copy">{t('odometer')}</p>
              <div className="mt-1.5">
                <Odometer km={vehicle.odometerKm} />
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                {updated ? <span className="text-xs text-hero-copy">{updated}</span> : null}
                {!odoOpen ? (
                  <button
                    type="button"
                    data-disclosure-trigger="garage-odo"
                    onClick={() => {
                      setOdoOpen(true);
                    }}
                    className="min-h-11 text-sm font-bold text-accent-pale underline underline-offset-4"
                  >
                    {t('updateKm')}
                  </button>
                ) : null}
              </div>
            </div>
            <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm">
              <div>
                <dt className="text-xs font-bold uppercase tracking-wide text-hero-copy">
                  {t('nextService')}
                </dt>
                <dd className="mt-0.5 font-bold">
                  {next === null ? (
                    <span className="font-normal text-hero-copy">{t('nextServiceNone')}</span>
                  ) : (
                    <>
                      {next.dueKm !== null ? (
                        <span className="block">{t('nextServiceKm', { km: fmt(next.dueKm) })}</span>
                      ) : null}
                      {next.dueDate !== null ? (
                        <span className="block text-hero-copy">
                          {t('nextServiceOn', { date: dateLabel(next.dueDate) })}
                        </span>
                      ) : null}
                    </>
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-bold uppercase tracking-wide text-hero-copy">
                  {t('papersTitleShort')}
                </dt>
                <dd className="mt-0.5 font-bold">
                  {paperAlerts === 0 ? (
                    t('papersAllGood')
                  ) : (
                    <button
                      type="button"
                      onClick={onShowPapers}
                      className="min-h-11 text-left font-bold text-accent-pale underline underline-offset-4"
                    >
                      {t('papersNeed', { count: paperAlerts })}
                    </button>
                  )}
                </dd>
              </div>
            </dl>
          </div>

          <div className="flex items-center gap-4 tab:w-80">
            <ScoreRing total={vehicle.score.total} />
            <ScoreBars vehicle={vehicle} />
          </div>
        </div>
        {vehicle.score.total === null ? (
          <p className="mt-4 text-sm text-hero-copy">{t('scoreNoneHelp')}</p>
        ) : null}
        <ScoreWorkings vehicle={vehicle} />
      </div>
      {odoOpen ? (
        <OdometerForm
          vehicle={vehicle}
          actions={actions}
          onClose={() => {
            setOdoOpen(false);
            focusOpener('garage-odo');
          }}
        />
      ) : null}
    </div>
  );
}
