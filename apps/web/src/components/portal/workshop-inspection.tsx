'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { track } from '@/lib/analytics';
import {
  INSPECTION_BUCKETS,
  INSPECTION_NOTE_MAX,
  buildInspectionBody,
  inspectionSummary,
  partsFor,
  type InspectionBody,
  type InspectionBucket,
  type InspectionErrorKey,
  type InspectionErrors,
  type InspectionPart,
  type PartDraft,
} from '@/lib/garage/inspection';
import type { VehicleType } from '@mechdost/shared/vehicles';
import { portalField, portalPrimary, portalQuiet } from './portal-styles';

export type InspectionSaveResult = { ok: true } | { ok: false; key: InspectionErrorKey };

type Mode = 'closed' | 'form' | 'review';

const BUCKET_STYLE: Record<InspectionBucket, string> = {
  good: 'border-success bg-success-bg text-success',
  fair: 'border-warning bg-warning-bg text-warning',
  worn: 'border-accent-soft-text bg-accent-soft text-accent-soft-text',
  replace_now: 'border-error bg-error-bg text-error',
};
const BUCKET_UNSELECTED = 'border-input-border bg-surface text-ink hover:bg-pill';
const EMPTY: PartDraft = { value: '', bucket: null, note: '' };
const UNIT_LABEL = { mm: 'mm', percent: '%', volt: 'V' } as const;

const path = () => window.location.pathname;
const touched = (d: PartDraft | undefined) => d !== undefined && (d.value.trim() !== '' || d.bucket !== null);

/**
 * "Record inspection" on a job the workshop holds (My Garage v3, spec 07): the parts of this vehicle type, each
 * skipped until the mechanic reads a measurement or taps a condition (never defaulted to Good), a review step with the
 * plain summary, then one save. What is saved is shown to the customer as "Verified by your workshop".
 * `onSave` posts to the API (real sign-in) or the demo store; `saved` is what the demo store already holds.
 */
export function WorkshopInspection({
  requestCode,
  vehicleType,
  odometerKm,
  saved = null,
  onSave,
}: {
  requestCode: string;
  vehicleType: VehicleType;
  odometerKm: number | null;
  saved?: InspectionBody | null;
  onSave: (body: InspectionBody) => Promise<InspectionSaveResult>;
}) {
  const t = useTranslations('workshopInspection');
  const locale = useLocale();
  const parts = partsFor(vehicleType);
  const [mode, setMode] = useState<Mode>('closed');
  const [odometer, setOdometer] = useState(odometerKm === null ? '' : String(odometerKm));
  const [drafts, setDrafts] = useState<Record<string, PartDraft>>({});
  const [errors, setErrors] = useState<InspectionErrors>({});
  const [body, setBody] = useState<InspectionBody | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<InspectionErrorKey | null>(null);
  const [localSaved, setLocalSaved] = useState<InspectionBody | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const id = (k: string) => `${requestCode}-insp-${k}`;
  const shown = saved ?? localSaved;
  const name = (p: InspectionPart) => (locale === 'hi' ? p.hi : p.en);

  // Move focus to the new step's heading, so a keyboard or screen-reader user lands on what changed.
  useEffect(() => {
    if (mode !== 'closed') heading.current?.focus();
  }, [mode]);

  function patch(code: string, change: Partial<PartDraft>) {
    setDrafts((d) => ({ ...d, [code]: { ...EMPTY, ...d[code], ...change } }));
    setErrors((e) => {
      if (!e.parts?.[code]) return e;
      const rest = Object.fromEntries(Object.entries(e.parts).filter(([k]) => k !== code));
      return { ...e, parts: rest };
    });
  }

  function close() {
    setMode('closed');
    setErrors({});
    setFailure(null);
    track('click', { id: 'workshop_inspection_cancel', path: path() });
  }

  function onReview(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const res = buildInspectionBody(odometer, parts, drafts);
    if (!res.ok) {
      setErrors(res.errors);
      const bad = Object.keys(res.errors.parts ?? {}).find((c) => res.errors.parts?.[c]);
      const target = res.errors.odometer ? id('odometer') : bad ? id(`v-${bad}`) : null;
      if (target) document.getElementById(target)?.focus();
      return;
    }
    setErrors({});
    setBody(res.body);
    setMode('review');
    track('click', { id: 'workshop_inspection_review', path: path() });
  }

  async function onSaveClick() {
    if (!body || busy) return;
    setBusy(true);
    setFailure(null);
    const res = await onSave(body);
    setBusy(false);
    if (res.ok) {
      track('click', { id: 'workshop_inspection_saved', path: path() });
      setLocalSaved(body);
      setMode('closed');
      return;
    }
    setFailure(res.key);
  }

  if (mode === 'closed')
    return (
      <section className="mt-3 border-t border-line pt-3" aria-labelledby={id('title')}>
        <h3 id={id('title')} className="text-sm font-extrabold text-ink">
          {t('title')}
        </h3>
        {shown ? (
          <>
            <p role="status" className="mt-2 rounded-lg bg-success-bg p-3 text-sm font-bold text-success">
              {t('savedNote')}
            </p>
            <SavedChecks body={shown} parts={parts} name={name} />
          </>
        ) : (
          <>
            <p className="mt-1 text-xs text-muted">{t('hint')}</p>
            <button
              type="button"
              data-disclosure-trigger={`inspection-${requestCode}`}
              onClick={() => {
                setMode('form');
                track('click', { id: 'workshop_inspection_open', path: path() });
              }}
              className={`${portalQuiet} mt-2 w-full`}
            >
              {t('open')}
            </button>
          </>
        )}
      </section>
    );

  const cancel = (
    <button
      type="button"
      data-panel-cancel={`inspection-${requestCode}`}
      onClick={close}
      disabled={busy}
      className={portalQuiet}
    >
      {t('cancel')}
    </button>
  );

  if (mode === 'review' && body) {
    const sum = inspectionSummary(body.checks);
    return (
      <section className="mt-3 space-y-3 border-t border-line pt-3" aria-labelledby={id('title')}>
        <h3 id={id('title')} ref={heading} tabIndex={-1} className="text-sm font-extrabold text-ink">
          {t('review')}
        </h3>
        <p className="text-sm font-bold text-ink">
          {t('summary', { checked: sum.checked, replace: sum.replaceNow })}
        </p>
        <SavedChecks body={body} parts={parts} name={name} />
        <p className="text-xs text-muted">{t('shareNote')}</p>
        <div role="status" aria-live="polite" className="min-h-5 text-sm">
          {busy ? (
            <span className="text-muted">{t('saving')}</span>
          ) : failure ? (
            <span role="alert" className="font-bold text-error">
              {t(failure)}
            </span>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void onSaveClick()}
            disabled={busy}
            aria-busy={busy}
            className={`${portalPrimary} flex-1`}
          >
            {busy ? t('saving') : t('save')}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setMode('form');
              setFailure(null);
              track('click', { id: 'workshop_inspection_back', path: path() });
            }}
            className={portalQuiet}
          >
            {t('back')}
          </button>
          {cancel}
        </div>
      </section>
    );
  }

  return (
    <form
      noValidate
      onSubmit={onReview}
      className="mt-3 space-y-4 border-t border-line pt-3"
      aria-labelledby={id('title')}
    >
      <div>
        <h3 id={id('title')} ref={heading} tabIndex={-1} className="text-sm font-extrabold text-ink">
          {t('title')}
        </h3>
        <p className="mt-1 text-xs text-muted">{t('formHint')}</p>
      </div>
      <div>
        <label htmlFor={id('odometer')} className="text-xs font-bold text-muted">
          {t('odometer')}
        </label>
        <input
          id={id('odometer')}
          inputMode="numeric"
          autoComplete="off"
          value={odometer}
          onChange={(e) => {
            setOdometer(e.target.value);
            setErrors((x) => ({ ...x, odometer: undefined }));
          }}
          aria-invalid={errors.odometer ? true : undefined}
          aria-describedby={errors.odometer ? id('odometer-err') : undefined}
          className={portalField}
        />
        {errors.odometer ? (
          <p id={id('odometer-err')} role="alert" className="mt-1 text-sm font-bold text-error">
            {t('errOdometer')}
          </p>
        ) : null}
      </div>
      <ul className="divide-y divide-line-card rounded-lg border border-line-card">
        {parts.map((p) => (
          <PartRow
            key={p.code}
            part={p}
            label={name(p)}
            draft={drafts[p.code] ?? EMPTY}
            error={errors.parts?.[p.code]}
            idOf={(k) => id(`${k}-${p.code}`)}
            onChange={(change) => {
              patch(p.code, change);
            }}
          />
        ))}
      </ul>
      <div role="status" aria-live="polite" className="min-h-5 text-sm">
        {errors.checks ? (
          <span role="alert" className="font-bold text-error">
            {t('errChecks')}
          </span>
        ) : (
          <span className="text-muted">
            {t('checkedCount', { count: parts.filter((p) => touched(drafts[p.code])).length })}
          </span>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={`${portalPrimary} flex-1`}>
          {t('toReview')}
        </button>
        {cancel}
      </div>
    </form>
  );
}

function PartRow({
  part,
  label,
  draft,
  error,
  idOf,
  onChange,
}: {
  part: InspectionPart;
  label: string;
  draft: PartDraft;
  error: 'value' | 'note' | undefined;
  idOf: (k: string) => string;
  onChange: (change: Partial<PartDraft>) => void;
}) {
  const t = useTranslations('workshopInspection');
  const unit = part.unit ? UNIT_LABEL[part.unit] : null;
  const checked = touched(draft);
  return (
    <li className="p-3">
      <fieldset className="min-w-0">
        <legend className="flex w-full items-baseline justify-between gap-2 text-sm font-bold text-ink">
          <span>{label}</span>
          <span className={`text-xs font-bold ${checked ? 'text-success' : 'text-muted'}`}>
            {checked ? t('checked') : t('skipped')}
          </span>
        </legend>
        {unit ? (
          <div className="mt-2">
            <label htmlFor={idOf('v')} className="text-xs font-bold text-muted">
              {t('measure', { part: label, unit })}
            </label>
            <input
              id={idOf('v')}
              inputMode="decimal"
              autoComplete="off"
              value={draft.value}
              onChange={(e) => {
                onChange({ value: e.target.value });
              }}
              aria-invalid={error === 'value' ? true : undefined}
              aria-describedby={error === 'value' ? idOf('v-err') : undefined}
              className={`${portalField} max-w-40`}
            />
            {error === 'value' ? (
              <p id={idOf('v-err')} role="alert" className="mt-1 text-sm font-bold text-error">
                {t('errValue')}
              </p>
            ) : null}
          </div>
        ) : null}
        <div
          role="group"
          aria-label={t('bucketGroup', { part: label })}
          className="mt-2 grid grid-cols-2 gap-2"
        >
          {INSPECTION_BUCKETS.map((b) => {
            const on = draft.bucket === b;
            return (
              <button
                key={b}
                type="button"
                aria-pressed={on}
                onClick={() => {
                  onChange({ bucket: on ? null : b });
                }}
                className={`press inline-flex min-h-11 items-center justify-center gap-1 rounded-button border px-2 text-sm font-bold focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus ${on ? BUCKET_STYLE[b] : BUCKET_UNSELECTED}`}
              >
                {on ? <span aria-hidden="true">✓</span> : null}
                {t(`bucket_${b}`)}
              </button>
            );
          })}
        </div>
        <details className="mt-2">
          <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-bold text-accent-soft-text">
            {t('addNote')}
          </summary>
          <label htmlFor={idOf('n')} className="sr-only">
            {t('noteLabel', { part: label, max: INSPECTION_NOTE_MAX })}
          </label>
          <input
            id={idOf('n')}
            value={draft.note}
            maxLength={INSPECTION_NOTE_MAX + 20}
            onChange={(e) => {
              onChange({ note: e.target.value });
            }}
            placeholder={t('notePlaceholder')}
            aria-invalid={error === 'note' ? true : undefined}
            className={portalField}
          />
          {error === 'note' ? (
            <p role="alert" className="mt-1 text-sm font-bold text-error">
              {t('errNote', { max: INSPECTION_NOTE_MAX })}
            </p>
          ) : null}
        </details>
      </fieldset>
    </li>
  );
}

/** The checks as a short list (review step, and after saving). */
function SavedChecks({
  body,
  parts,
  name,
}: {
  body: InspectionBody;
  parts: readonly InspectionPart[];
  name: (p: InspectionPart) => string;
}) {
  const t = useTranslations('workshopInspection');
  const byCode = new Map(parts.map((p) => [p.code, p]));
  return (
    <div>
      <ul className="mt-2 divide-y divide-line-card rounded-lg border border-line-card text-sm">
        {body.checks.map((c) => {
          const p = byCode.get(c.partCode);
          return (
            <li key={c.partCode} className="flex flex-wrap items-baseline justify-between gap-x-3 px-3 py-2">
              <span className="font-bold text-ink">{p ? name(p) : c.partCode}</span>
              <span className="text-muted">
                {[
                  c.measurement ? `${String(c.measurement.value)} ${UNIT_LABEL[c.measurement.unit]}` : null,
                  c.bucket ? t(`bucket_${c.bucket}`) : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
              {c.note ? (
                <span data-user-content className="w-full text-xs text-muted">
                  {c.note}
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
