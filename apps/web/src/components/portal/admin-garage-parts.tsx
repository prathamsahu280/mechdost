'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useId, useRef, useState, type SyntheticEvent } from 'react';
import {
  AdminGaragePartList,
  AdminGarageSaved,
  GARAGE_SEGMENTS,
  PART_CONFIDENCE,
  type AdminGaragePartDto,
  type GarageSegment,
  type PartConfidence,
} from '@mechdost/shared/garage';
import { adminApi } from '@/lib/admin-api';
import { ApiListState } from './api-list-state';
import { EmptyState, StatusBadge, adminCard } from './admin-ui';
import { focusLater, garageErrorKey } from './admin-garage-shared';
import { portalField, portalPrimary, portalQuiet } from './portal-styles';

const busy = 'aria-disabled:cursor-wait aria-disabled:opacity-60';
const x100 = (v: number | null) => (v === null ? '' : String(v / 100));
const CHECKBOX =
  'size-6 shrink-0 accent-[var(--color-accent-button)] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus';

/** A whole number in range, or null for empty; `undefined` when the text is not valid. */
function wholeOrNull(text: string, min: number, max: number): number | null | undefined {
  const v = text.trim();
  if (v === '') return null;
  if (!/^\d{1,7}$/.test(v)) return undefined;
  const n = Number(v);
  return n >= min && n <= max ? n : undefined;
}
/** A number of up to two decimals as hundredths, or null for empty; `undefined` when invalid. */
function hundredthsOrNull(text: string): number | null | undefined {
  const v = text.trim().replace(',', '.');
  if (v === '') return null;
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(v)) return undefined;
  return Math.round(Number(v) * 100);
}

/**
 * Admin → My Garage → Parts catalogue (spec 08, 2026-11-29): the intervals, severe-use factor, new/warn/limit values,
 * safety flag, confidence and the English and Hindi names of every part, per vehicle kind. A row staff have saved is
 * marked "Edited by staff", and `db:seed:garage-parts --update` leaves it alone. Saving is compare-and-set on the
 * row's version and audited by the API.
 */
export function AdminGarageParts({ onNotice }: { onNotice: (text: string) => void }) {
  const t = useTranslations('adminGarage');
  const locale = useLocale();
  const segId = useId();
  const [segment, setSegment] = useState<GarageSegment>('2w_motorcycle');
  const [rows, setRows] = useState<AdminGaragePartDto[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [code, setCode] = useState('');
  const [editId, setEditId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await adminApi(locale, `/admin/garage/parts?segment=${segment}`, AdminGaragePartList);
    if (res.ok) {
      setRows(res.data.items);
      setState('ready');
    } else {
      setCode(res.code);
      setState('failed');
    }
  }, [locale, segment]);
  useEffect(() => {
    setState('loading');
    void load();
  }, [load]);

  return (
    <section aria-labelledby="garage-parts-h" className="space-y-3">
      <h3 id="garage-parts-h" className="sr-only">
        {t('tab_parts')}
      </h3>
      <p className="text-sm text-muted">{t('parts_hint')}</p>
      <div>
        <label htmlFor={segId} className="text-sm font-bold text-ink">
          {t('segment_label')}
        </label>
        <select
          id={segId}
          value={segment}
          onChange={(e) => {
            const v = GARAGE_SEGMENTS.find((s) => s === e.target.value);
            if (v) {
              setEditId(null);
              setSegment(v);
            }
          }}
          className={`${portalField} max-w-xs`}
        >
          {GARAGE_SEGMENTS.map((s) => (
            <option key={s} value={s}>
              {t(`segment_${s}`)}
            </option>
          ))}
        </select>
      </div>
      <ApiListState
        loading={state === 'loading'}
        error={state === 'failed' ? code : null}
        count={rows.length}
        empty={<EmptyState title={t('parts_empty')} />}
        onRetry={() => void load()}
      />
      <ul className="space-y-3">
        {rows.map((p) => (
          <li key={p.id} className={adminCard}>
            <PartRow
              part={p}
              open={editId === p.id}
              onOpen={() => {
                setEditId(p.id);
              }}
              onClose={() => {
                setEditId(null);
                focusLater(`part-open-${p.id}`);
              }}
              onSaved={() => {
                setEditId(null);
                onNotice(t('saved'));
                focusLater(`part-open-${p.id}`);
                void load();
              }}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

function PartRow({
  part: p,
  open,
  onOpen,
  onClose,
  onSaved,
}: {
  part: AdminGaragePartDto;
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations('adminGarage');
  const locale = useLocale();
  const name = locale === 'hi' ? p.nameHi : p.nameEn;
  const interval =
    p.kmInterval !== null && p.monthInterval !== null
      ? t('part_interval', { km: p.kmInterval.toLocaleString('en-IN'), months: p.monthInterval })
      : p.kmInterval !== null
        ? t('part_interval_km', { km: p.kmInterval.toLocaleString('en-IN') })
        : p.monthInterval !== null
          ? t('part_interval_months', { months: p.monthInterval })
          : t('part_interval_none');
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-bold text-ink [overflow-wrap:anywhere]">{name}</p>
          <p className="mt-1 text-sm text-muted">{interval}</p>
          <p className="text-sm text-muted">
            {p.unit === 'bucket'
              ? t('part_condition')
              : t('part_limits', {
                  newValue: x100(p.newX100) || '-',
                  warn: x100(p.warnX100) || '-',
                  limit: x100(p.limitX100) || '-',
                  unit: t(`unit_${p.unit}`),
                })}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <StatusBadge tone={p.confidence === 'md_default' ? 'muted' : 'success'}>
            {t(`confidence_${p.confidence}`)}
          </StatusBadge>
          {p.safetyCritical ? <StatusBadge tone="warning">{t('part_safety')}</StatusBadge> : null}
          {p.edited ? <StatusBadge tone="info">{t('part_edited')}</StatusBadge> : null}
          {!p.active ? <StatusBadge tone="danger">{t('part_inactive')}</StatusBadge> : null}
        </div>
      </div>
      <div className="mt-3">
        <button
          id={`part-open-${p.id}`}
          type="button"
          data-track="admin_garage_part_edit"
          data-disclosure-trigger={`part-${p.id}`}
          aria-expanded={open}
          aria-controls={open ? `part-panel-${p.id}` : undefined}
          onClick={onOpen}
          className={portalQuiet}
        >
          {t('edit')}
          <span className="sr-only"> {t('edit_sr', { name })}</span>
        </button>
      </div>
      {open ? (
        <PartForm part={p} id={`part-panel-${p.id}`} name={name} onClose={onClose} onSaved={onSaved} />
      ) : null}
    </>
  );
}

function TextField({
  id,
  label,
  hint,
  value,
  onChange,
  error,
  numeric,
  inputRef,
}: {
  id: string;
  label: string;
  hint?: string;
  value: string;
  onChange: (v: string) => void;
  error: boolean;
  numeric?: boolean;
  inputRef?: React.Ref<HTMLInputElement>;
}) {
  const t = useTranslations('adminGarage');
  const describedBy = [hint ? `${id}-hint` : '', error ? `${id}-err` : ''].filter(Boolean).join(' ');
  return (
    <div>
      <label htmlFor={id} className="text-sm font-bold text-ink">
        {label}
      </label>
      <input
        ref={inputRef}
        id={id}
        name={id}
        value={value}
        inputMode={numeric ? 'decimal' : undefined}
        autoComplete="off"
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        onChange={(e) => {
          onChange(e.target.value);
        }}
        className={`${portalField} ${numeric ? 'max-w-48' : 'max-w-md'}`}
      />
      {hint ? (
        <p id={`${id}-hint`} className="mt-1 text-xs text-muted">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-err`} role="alert" className="mt-1 text-sm font-bold text-error">
          {t('err_number')}
        </p>
      ) : null}
    </div>
  );
}

function PartForm({
  part: p,
  id,
  name,
  onClose,
  onSaved,
}: {
  part: AdminGaragePartDto;
  id: string;
  name: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations('adminGarage');
  const locale = useLocale();
  const [nameEn, setNameEn] = useState(p.nameEn);
  const [nameHi, setNameHi] = useState(p.nameHi);
  const [km, setKm] = useState(p.kmInterval === null ? '' : String(p.kmInterval));
  const [months, setMonths] = useState(p.monthInterval === null ? '' : String(p.monthInterval));
  const [severe, setSevere] = useState(String(p.severeFactorPct));
  const [fresh, setFresh] = useState(x100(p.newX100));
  const [warn, setWarn] = useState(x100(p.warnX100));
  const [limit, setLimit] = useState(x100(p.limitX100));
  const [safety, setSafety] = useState(p.safetyCritical);
  const [active, setActive] = useState(p.active);
  const [confidence, setConfidence] = useState<PartConfidence>(p.confidence);
  const [bad, setBad] = useState<Record<string, boolean>>({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => {
    first.current?.focus();
  }, []);
  const measured = p.unit !== 'bucket';
  const unit = t(`unit_${p.unit}`);

  const submit = async (e: SyntheticEvent) => {
    e.preventDefault();
    if (saving) return;
    const kmInterval = wholeOrNull(km, 1, 1_000_000);
    const monthInterval = wholeOrNull(months, 1, 240);
    const severeFactorPct = wholeOrNull(severe, 10, 100);
    const newX100 = measured ? hundredthsOrNull(fresh) : null;
    const warnX100 = measured ? hundredthsOrNull(warn) : null;
    const limitX100 = measured ? hundredthsOrNull(limit) : null;
    const problems = {
      km: kmInterval === undefined,
      months: monthInterval === undefined,
      severe: severeFactorPct === undefined || severeFactorPct === null,
      fresh: newX100 === undefined,
      warn: warnX100 === undefined,
      limit: limitX100 === undefined,
      nameEn: nameEn.trim().length < 2,
      nameHi: nameHi.trim().length < 2,
    };
    setBad(problems);
    if (
      Object.values(problems).some(Boolean) ||
      kmInterval === undefined ||
      monthInterval === undefined ||
      severeFactorPct === undefined ||
      severeFactorPct === null ||
      newX100 === undefined ||
      warnX100 === undefined ||
      limitX100 === undefined
    )
      return;
    setSaving(true);
    setError('');
    const res = await adminApi(locale, `/admin/garage/parts/${p.id}`, AdminGarageSaved, {
      method: 'PUT',
      body: {
        nameEn: nameEn.trim(),
        nameHi: nameHi.trim(),
        kmInterval,
        monthInterval,
        severeFactorPct,
        newX100,
        warnX100,
        limitX100,
        safetyCritical: safety,
        confidence,
        active,
        expectedVersion: p.version,
      },
    });
    setSaving(false);
    if (res.ok) onSaved();
    else setError(t(garageErrorKey(res.code) as 'err_generic'));
  };

  return (
    <form
      id={id}
      onSubmit={(e) => void submit(e)}
      aria-label={t('edit_title', { name })}
      className="mt-4 space-y-4 rounded-card border border-line-card bg-pill/40 p-4"
    >
      <h4 className="font-heading text-base font-extrabold text-ink">{t('edit_title', { name })}</h4>
      <div className="grid gap-4 tab:grid-cols-2">
        <TextField
          id={`${id}-name-en`}
          label={t('f_name_en')}
          value={nameEn}
          onChange={setNameEn}
          error={Boolean(bad.nameEn)}
          inputRef={first}
        />
        <TextField
          id={`${id}-name-hi`}
          label={t('f_name_hi')}
          value={nameHi}
          onChange={setNameHi}
          error={Boolean(bad.nameHi)}
        />
        <TextField
          id={`${id}-km`}
          label={t('f_km')}
          value={km}
          onChange={setKm}
          error={Boolean(bad.km)}
          numeric
        />
        <TextField
          id={`${id}-months`}
          label={t('f_months')}
          hint={t('f_interval_hint')}
          value={months}
          onChange={setMonths}
          error={Boolean(bad.months)}
          numeric
        />
        <TextField
          id={`${id}-severe`}
          label={t('f_severe')}
          hint={t('f_severe_hint')}
          value={severe}
          onChange={setSevere}
          error={Boolean(bad.severe)}
          numeric
        />
        {measured ? (
          <>
            <TextField
              id={`${id}-new`}
              label={t('f_new', { unit })}
              hint={t('f_limits_hint')}
              value={fresh}
              onChange={setFresh}
              error={Boolean(bad.fresh)}
              numeric
            />
            <TextField
              id={`${id}-warn`}
              label={t('f_warn', { unit })}
              value={warn}
              onChange={setWarn}
              error={Boolean(bad.warn)}
              numeric
            />
            <TextField
              id={`${id}-limit`}
              label={t('f_limit', { unit })}
              value={limit}
              onChange={setLimit}
              error={Boolean(bad.limit)}
              numeric
            />
          </>
        ) : null}
      </div>
      <div>
        <label htmlFor={`${id}-confidence`} className="text-sm font-bold text-ink">
          {t('f_confidence')}
        </label>
        <select
          id={`${id}-confidence`}
          value={confidence}
          onChange={(e) => {
            setConfidence(PART_CONFIDENCE.find((c) => c === e.target.value) ?? confidence);
          }}
          className={`${portalField} max-w-sm`}
        >
          {PART_CONFIDENCE.map((c) => (
            <option key={c} value={c}>
              {t(`confidence_${c}`)}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1">
        <label className="flex min-h-11 items-center gap-2 text-sm text-ink">
          <input
            type="checkbox"
            checked={safety}
            onChange={(e) => {
              setSafety(e.target.checked);
            }}
            className={CHECKBOX}
          />
          {t('f_safety')}
        </label>
        <label className="flex min-h-11 items-center gap-2 text-sm text-ink">
          <input
            type="checkbox"
            checked={active}
            onChange={(e) => {
              setActive(e.target.checked);
            }}
            className={CHECKBOX}
          />
          {t('f_active')}
        </label>
      </div>
      {error ? (
        <p role="alert" className="text-sm font-bold text-error">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          data-track="admin_garage_part_save"
          aria-disabled={saving}
          className={`${portalPrimary} ${busy}`}
        >
          {saving ? t('saving') : t('f_save')}
        </button>
        <button type="button" data-panel-cancel={`part-${p.id}`} onClick={onClose} className={portalQuiet}>
          {t('cancel')}
        </button>
      </div>
    </form>
  );
}
