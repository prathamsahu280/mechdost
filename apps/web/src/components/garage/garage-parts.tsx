'use client';

import { useTranslations } from 'next-intl';
import { useState, type SyntheticEvent } from 'react';
import { track } from '@/lib/analytics';
import type { GarageVehicleDto, PartHealthDto } from '@/lib/garage/types';
import type { GarageActions } from '@/lib/garage/use-garage';
import { PART_FILTERS, daysSince, filterParts, partCounts, type PartFilter } from '@/lib/garage/view';
import {
  Chip,
  card,
  field,
  primary,
  quiet,
  useDateLabel,
  useNumber,
  usePartName,
  focusOpener,
  useFocusFirst,
} from './garage-ui';

const FLAG_REASONS = [
  'wrong_reading',
  'wrong_part',
  'wrong_date',
  'wrong_vehicle',
  'not_my_visit',
  'other',
] as const;

function Measurement({ part }: { part: PartHealthDto }) {
  const t = useTranslations('garage');
  const m = part.measurement;
  if (!m) return null;
  const withLimit = m.limit !== null;
  return (
    <p className="text-sm text-ink">
      {t(withLimit ? `measure_${m.unit}Limit` : `measure_${m.unit}`, { value: m.value, limit: m.limit ?? 0 })}
    </p>
  );
}

function FlagForm({
  vehicleId,
  part,
  actions,
  onClose,
}: {
  vehicleId: string;
  part: PartHealthDto;
  actions: GarageActions;
  onClose: () => void;
}) {
  const t = useTranslations('garage');
  const formRef = useFocusFirst<HTMLFormElement>();
  const partName = usePartName();
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const key = `garage-flag-${part.code}`;

  async function onSubmit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const reason = data.get('reason');
    const note = data.get('note');
    setBusy(true);
    const ok = await actions.flag(
      vehicleId,
      part.checkId ?? '',
      typeof reason === 'string' ? reason : 'wrong_reading',
      typeof note === 'string' ? note.trim().slice(0, 300) : '',
    );
    setBusy(false);
    if (ok) {
      track('click', { id: 'garage_flag_sent', path: window.location.pathname });
      onClose();
    } else setError(true);
  }

  return (
    <form
      ref={formRef}
      noValidate
      onSubmit={(e) => void onSubmit(e)}
      aria-labelledby={`${key}-title`}
      className="mt-3 space-y-3 rounded-tile border border-line-card bg-surface-alt p-4"
    >
      <h4 id={`${key}-title`} className="text-sm font-bold text-ink">
        {t('flagTitle', { name: partName(part) })}
      </h4>
      <fieldset>
        <legend className="text-sm font-bold text-ink">{t('flagReason')}</legend>
        <div className="mt-2 flex flex-col gap-1">
          {FLAG_REASONS.map((r, i) => (
            <label key={r} className="flex min-h-11 items-center gap-2 text-sm text-ink">
              <input
                type="radio"
                name="reason"
                value={r}
                defaultChecked={i === 0}
                className="size-5 accent-[var(--color-accent-button)]"
              />
              {t(`flag_${r}`)}
            </label>
          ))}
        </div>
      </fieldset>
      <div>
        <label htmlFor={`${key}-note`} className="text-sm font-bold text-ink">
          {t('flagNote')}
        </label>
        <input id={`${key}-note`} name="note" maxLength={300} className={field} />
      </div>
      {error ? (
        <p role="alert" className="text-sm font-bold text-error">
          {t('saveError')}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className={primary}>
          {t('flagSend')}
        </button>
        <button type="button" data-panel-cancel={key} onClick={onClose} className={quiet}>
          {t('cancel')}
        </button>
      </div>
    </form>
  );
}

function PartCard({
  vehicle,
  part,
  actions,
  flagOpen,
  onFlag,
}: {
  vehicle: GarageVehicleDto;
  part: PartHealthDto;
  actions: GarageActions;
  flagOpen: boolean;
  onFlag: (open: boolean) => void;
}) {
  const t = useTranslations('garage');
  const partName = usePartName();
  const fmt = useNumber();
  const dateLabel = useDateLabel();
  const checked = part.lastCheckedAt !== null;
  const ago = checked && part.lastCheckedAt !== null ? daysSince(part.lastCheckedAt) : 0;
  const life = part.lifeLeftPct;
  const replaceKm = part.replaceBy?.km;
  const replaceDate = part.replaceBy?.date;
  const barColour = part.status === 'due' ? 'bg-error' : part.status === 'watch' ? 'bg-brass' : 'bg-success';
  const key = `garage-flag-${part.code}`;

  return (
    <li className={card}>
      {/* Wraps: the page column is 440 px even on a tablet, so two cards side by side leave a name and its chip little room. */}
      <div className="row-start-1 flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <h4 data-row="title" className="min-w-0 font-heading text-base font-extrabold text-ink">
          {partName(part)}
        </h4>
        <Chip status={part.status}>{t(`chip_${part.status}`)}</Chip>
      </div>
      {/* Its own row of the list's shared rows (card rows align): a card without the label leaves the row empty. */}
      {part.safetyCritical ? (
        <p className="row-start-2 text-xs font-bold text-muted">{t('safetyPart')}</p>
      ) : null}

      {life === null ? (
        <div data-row="body" className="row-start-3 mt-3">
          <p className="text-sm font-bold text-ink">{t('partNotChecked')}</p>
          <p className="text-sm text-muted">{t('partNotCheckedHelp')}</p>
        </div>
      ) : (
        <div data-row="body" className="row-start-3 mt-3">
          <div
            role="progressbar"
            aria-label={t('partLife', { pct: life })}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={life}
            className="h-2.5 overflow-hidden rounded-full bg-pill"
          >
            <div className={`h-full rounded-full ${barColour}`} style={{ width: `${String(life)}%` }} />
          </div>
          <p className="mt-1 text-sm font-bold text-ink">{t('partLife', { pct: life })}</p>
          <Measurement part={part} />
          {replaceKm !== null && replaceKm !== undefined ? (
            <p className="text-sm text-muted">{t('replaceByKm', { km: fmt(replaceKm) })}</p>
          ) : null}
          {replaceDate !== null && replaceDate !== undefined ? (
            <p className="text-sm text-muted">{t('replaceByDate', { date: dateLabel(replaceDate) })}</p>
          ) : null}
        </div>
      )}

      {checked ? (
        <div className="row-start-4 mt-3 border-t border-line pt-3 text-xs text-muted">
          <p>{ago === 0 ? t('checkedToday') : t('checkedAgo', { days: ago })}</p>
          <p className="mt-0.5 font-bold">
            {part.source === 'workshop'
              ? t('sourceWorkshop', { name: part.workshopName ?? '' })
              : t('sourceOwner')}
          </p>
          {part.source === 'workshop' && part.checkId !== null ? (
            part.flagged ? (
              <p className="mt-1">{t('flagged')}</p>
            ) : flagOpen ? null : (
              <button
                type="button"
                data-disclosure-trigger={key}
                onClick={() => {
                  onFlag(true);
                }}
                className="mt-1 min-h-11 font-bold text-ink underline underline-offset-4"
              >
                {t('flagAction')}
              </button>
            )
          ) : null}
        </div>
      ) : null}

      {flagOpen ? (
        <div className="row-start-5">
          <FlagForm
            vehicleId={vehicle.id}
            part={part}
            actions={actions}
            onClose={() => {
              onFlag(false);
              focusOpener(`garage-flag-${part.code}`);
            }}
          />
        </div>
      ) : null}
    </li>
  );
}

/** Parts: one card per part with a life bar, a chip, the measurement in words and who checked it, and filter chips. */
export function GarageParts({ vehicle, actions }: { vehicle: GarageVehicleDto; actions: GarageActions }) {
  const t = useTranslations('garage');
  const [filter, setFilter] = useState<PartFilter>('all');
  const [flagCode, setFlagCode] = useState<string | null>(null);
  const counts = partCounts(vehicle.parts);
  const shown = filterParts(vehicle.parts, filter);
  const [listOpen, setListOpen] = useState(false);
  // Nothing checked yet: one line instead of 13-17 identical "Not checked" cards (simulation I4, 2026-11-29).
  const noneChecked = vehicle.parts.length > 0 && vehicle.parts.every((x) => x.lifeLeftPct === null);
  if (noneChecked && !listOpen)
    return (
      <div className="space-y-3">
        <p className="text-sm text-(--g-soft)">{t('partsNoneChecked', { count: vehicle.parts.length })}</p>
        <button
          type="button"
          className="g-btn g-btn-quiet g-press"
          data-track="garage_parts_show_list"
          onClick={() => {
            setListOpen(true);
          }}
        >
          {t('partsShowList')}
        </button>
      </div>
    );
  return (
    <div className="space-y-4">
      <div role="group" aria-label={t('filterLabel')} className="flex flex-wrap gap-2">
        {PART_FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={filter === f}
            onClick={() => {
              setFilter(f);
              track('click', { id: `garage_parts_filter_${f}`, path: window.location.pathname });
            }}
            className="press inline-flex min-h-11 items-center gap-2 rounded-full border border-input-border px-4 text-sm font-bold text-ink hover:bg-pill aria-pressed:border-accent-button aria-pressed:bg-accent-soft aria-pressed:text-accent-soft-text"
          >
            {t(`filter_${f}`)}
            <span className="tabular-nums">{counts[f]}</span>
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <p className="text-sm text-muted">{t('partsEmpty')}</p>
      ) : (
        <ul className="card-rows grid gap-3 [--card-gap:0.75rem] [--card-rows:5] tab:grid-cols-2">
          {shown.map((p) => (
            <PartCard
              key={p.code}
              vehicle={vehicle}
              part={p}
              actions={actions}
              flagOpen={flagCode === p.code}
              onFlag={(open) => {
                setFlagCode(open ? p.code : null);
              }}
            />
          ))}
        </ul>
      )}
    </div>
  );
}
