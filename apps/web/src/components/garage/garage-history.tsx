'use client';

import { useTranslations } from 'next-intl';
import { useState, type SyntheticEvent } from 'react';
import { track } from '@/lib/analytics';
import { formatPrice } from '@/lib/format';
import type { GarageVehicleDto, ServiceLogDto } from '@/lib/garage/types';
import type { GarageActions } from '@/lib/garage/use-garage';
import { partsDoneChoices, timeline, todayIst } from '@/lib/garage/view';
import {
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

/** "Remove" on an entry the owner logged: one inline question (Remove / Keep), never a dialog. */
export function RemoveEntry({
  entry,
  vehicleId,
  actions,
}: {
  entry: ServiceLogDto;
  vehicleId: string;
  actions: GarageActions;
}) {
  const t = useTranslations('garage');
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  async function remove() {
    setBusy(true);
    setError(false);
    const ok = await actions.removeLog(vehicleId, entry);
    setBusy(false);
    if (ok) {
      track('click', { id: 'garage_service_removed', path: window.location.pathname });
      // The entry is gone from the list: focus goes to the button above it, not to the top of the page.
      focusOpener('garage-log');
    } else setError(true);
  }

  if (!asking)
    return (
      <button
        type="button"
        onClick={() => {
          setAsking(true);
        }}
        className="press inline-flex min-h-11 items-center rounded-button px-3 text-sm font-bold text-muted underline hover:text-ink"
      >
        {t('logDelete')}
      </button>
    );
  return (
    <div role="group" aria-label={t('logDeleteAsk')} className="flex flex-wrap items-center gap-2">
      <p className="text-sm font-bold text-ink">{t('logDeleteAsk')}</p>
      {/* Same order and words as removing a vehicle (R2-7, 2026-11-30): Keep, then Remove. */}
      <button
        type="button"
        autoFocus
        onClick={() => {
          setAsking(false);
          setError(false);
        }}
        className={quiet}
      >
        {t('logDeleteKeep')}
      </button>
      <button type="button" disabled={busy} onClick={() => void remove()} className={primary}>
        {t('logDeleteConfirm')}
      </button>
      {error ? (
        <p role="alert" className="w-full text-sm font-bold text-error">
          {t('logDeleteError')}
        </p>
      ) : null}
    </div>
  );
}

function Entry({
  entry,
  vehicleId,
  actions,
}: {
  entry: ServiceLogDto;
  vehicleId: string;
  actions: GarageActions;
}) {
  const t = useTranslations('garage');
  const fmt = useNumber();
  const dateLabel = useDateLabel();
  const partName = usePartName();
  const verified = entry.source === 'mechdost';
  return (
    <li className={card}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-heading text-base font-extrabold text-ink">{dateLabel(entry.date)}</p>
          <p className="text-sm text-muted">
            {[entry.km !== null ? t('kmAt', { km: fmt(entry.km) }) : null, entry.workshopName]
              .filter((x): x is string => x !== null && x !== '')
              .join(' · ')}
          </p>
        </div>
        {entry.totalPaise !== null ? (
          <p className="font-heading text-lg font-extrabold text-ink">{formatPrice(entry.totalPaise)}</p>
        ) : null}
      </div>
      {entry.items.length > 0 ? (
        <p className="mt-2 text-sm text-ink">{entry.items.map((i) => partName(i)).join(', ')}</p>
      ) : null}
      {entry.labourPaise !== null && entry.partsPaise !== null ? (
        <p className="mt-1 text-xs text-muted">
          {t('labourParts', { labour: formatPrice(entry.labourPaise), parts: formatPrice(entry.partsPaise) })}
        </p>
      ) : null}
      {entry.note ? <p className="mt-1 text-sm text-ink">{entry.note}</p> : null}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
        <p className="text-xs font-bold text-muted">
          {verified ? t('badge_mechdost', { code: entry.code ?? '' }) : t('sourceOwner')}
        </p>
        {!verified && entry.version !== null ? (
          <RemoveEntry entry={entry} vehicleId={vehicleId} actions={actions} />
        ) : null}
      </div>
    </li>
  );
}

export function LogForm({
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
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const partName = usePartName();
  const choices = partsDoneChoices(vehicle.parts);
  const [done, setDone] = useState<readonly string[]>([]);

  async function onSubmit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const text = (k: string) => {
      const v = data.get(k);
      return typeof v === 'string' ? v.trim() : '';
    };
    const date = text('date');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > todayIst()) {
      setError(t('logErrDate'));
      return;
    }
    const kmRaw = text('km');
    const km = kmRaw === '' ? null : Math.floor(Number(kmRaw));
    if (km !== null && (!Number.isFinite(km) || km < 0 || km > 999_999)) {
      setError(t('logErrKm'));
      return;
    }
    const paise = (k: string): number | null | undefined => {
      const rupees = text(k);
      if (rupees === '') return null;
      const n = Math.round(Number(rupees) * 100);
      return Number.isFinite(n) && n >= 0 && n <= 10_00_00_000 ? n : undefined;
    };
    const labourPaise = paise('labour');
    const partsPaise = paise('parts');
    if (labourPaise === undefined || partsPaise === undefined) {
      setError(t('logErrAmount'));
      return;
    }
    const typed = text('items')
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s !== '');
    // Ticked parts lead the list in the owner's language; typed extras follow, once each (I1, 2026-11-29).
    const ticked = choices.filter((p) => done.includes(p.code)).map((p) => partName(p));
    const items = [...new Set([...ticked, ...typed])].slice(0, 12);
    if ((text('note') || items.join(', ') || text('workshop')).length < 2) {
      setError(t('logErrWhat'));
      return;
    }
    setBusy(true);
    const ok = await actions.log(vehicle.id, {
      date,
      km,
      workshopName: text('workshop').slice(0, 80),
      labourPaise,
      partsPaise,
      items,
      partsDone: [...done],
      note: text('note').slice(0, 300),
    });
    setBusy(false);
    if (ok) {
      track('click', { id: 'garage_service_logged', path: window.location.pathname });
      onClose();
    } else setError(t('saveError'));
  }

  return (
    <form
      ref={formRef}
      noValidate
      onSubmit={(e) => void onSubmit(e)}
      aria-labelledby="garage-log-title"
      className={`${card} space-y-4`}
    >
      <h3 id="garage-log-title" className="font-heading text-lg font-extrabold text-ink">
        {t('logFormTitle')}
      </h3>
      <div className="grid gap-4 tab:grid-cols-2">
        <div>
          <label htmlFor="garage-log-date" className="text-sm font-bold text-ink">
            {t('logDate')}
          </label>
          <input
            id="garage-log-date"
            name="date"
            type="date"
            max={todayIst()}
            defaultValue={todayIst()}
            className={field}
          />
        </div>
        <div>
          <label htmlFor="garage-log-km" className="text-sm font-bold text-ink">
            {t('logKm')}
          </label>
          <input id="garage-log-km" name="km" inputMode="numeric" autoComplete="off" className={field} />
        </div>
        <div>
          <label htmlFor="garage-log-workshop" className="text-sm font-bold text-ink">
            {t('logWorkshop')}
          </label>
          <input id="garage-log-workshop" name="workshop" maxLength={80} className={field} />
        </div>
        <div>
          <label htmlFor="garage-log-labour" className="text-sm font-bold text-ink">
            {t('logLabour')}
          </label>
          <input
            id="garage-log-labour"
            name="labour"
            inputMode="decimal"
            autoComplete="off"
            className={field}
          />
        </div>
        <div>
          <label htmlFor="garage-log-parts" className="text-sm font-bold text-ink">
            {t('logParts')}
          </label>
          <input
            id="garage-log-parts"
            name="parts"
            inputMode="decimal"
            autoComplete="off"
            className={field}
          />
        </div>
      </div>
      {choices.length > 0 ? (
        <fieldset className="grid gap-2">
          <legend className="text-sm font-bold text-ink">{t('logPartsDone')}</legend>
          <p id="garage-log-parts-help" className="text-sm text-muted">
            {t('logPartsDoneHelp')}
          </p>
          <div className="g-opts" aria-describedby="garage-log-parts-help">
            {choices.map((p) => {
              const on = done.includes(p.code);
              return (
                <button
                  key={p.code}
                  type="button"
                  className="g-opt g-press"
                  aria-pressed={on}
                  data-track="garage_log_part_toggle"
                  onClick={() => {
                    setDone((d) => (on ? d.filter((c) => c !== p.code) : [...d, p.code]));
                  }}
                >
                  {partName(p)}
                </button>
              );
            })}
          </div>
        </fieldset>
      ) : null}
      <div>
        <label htmlFor="garage-log-items" className="text-sm font-bold text-ink">
          {t('logWhat')}
        </label>
        <input
          id="garage-log-items"
          name="items"
          maxLength={200}
          placeholder={t('logWhatHint')}
          className={field}
        />
      </div>
      <div>
        <label htmlFor="garage-log-note" className="text-sm font-bold text-ink">
          {t('logNote')}
        </label>
        <input id="garage-log-note" name="note" maxLength={300} className={field} />
      </div>
      {error ? (
        <p role="alert" className="text-sm font-bold text-error">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className={primary}>
          {t('save')}
        </button>
        <button type="button" data-panel-cancel="garage-log" onClick={onClose} className={quiet}>
          {t('cancel')}
        </button>
      </div>
    </form>
  );
}

/** History: MechDost jobs (verified) and the owner's own entries in one timeline, plus "Log a service". */
export function GarageHistory({ vehicle, actions }: { vehicle: GarageVehicleDto; actions: GarageActions }) {
  const t = useTranslations('garage');
  const [open, setOpen] = useState(false);
  const entries = timeline(vehicle.services);
  return (
    <div className="space-y-4">
      {open ? (
        <LogForm
          vehicle={vehicle}
          actions={actions}
          onClose={() => {
            setOpen(false);
            focusOpener('garage-log');
          }}
        />
      ) : (
        <button
          type="button"
          data-disclosure-trigger="garage-log"
          onClick={() => {
            setOpen(true);
          }}
          className={quiet}
        >
          {t('logService')}
        </button>
      )}
      {entries.length === 0 ? (
        <div className={card}>
          <p className="text-sm font-bold text-ink">{t('historyEmpty')}</p>
          <p className="text-sm text-muted">{t('historyEmptyHelp')}</p>
        </div>
      ) : (
        <ol className="space-y-3">
          {entries.map((e) => (
            <Entry key={e.id} entry={e} vehicleId={vehicle.id} actions={actions} />
          ))}
        </ol>
      )}
    </div>
  );
}
