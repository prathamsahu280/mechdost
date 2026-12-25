'use client';

import { useTranslations } from 'next-intl';
import { CAMPAIGN_BATCH_MAX, CAMPAIGN_BATCH_MIN } from '@mechdost/shared/whatsapp-campaign';
import { hourLabel, type Pace, type PaceProblem } from '@/lib/admin-campaigns-view';
import { portalField } from '../portal-styles';

export interface PaceText {
  batch: string;
  from: string;
  to: string;
  skip: string;
}
export const paceText = (p: Pace): PaceText => ({
  batch: String(p.batchSize),
  from: String(p.windowFromHour),
  to: String(p.windowToHour),
  skip: p.skipDates.join(', '),
});
export const PACE_LIMITS = { min: CAMPAIGN_BATCH_MIN, max: CAMPAIGN_BATCH_MAX };
/** Which field a problem belongs to, for the focus after a refused save. */
export const PACE_FIELD: Record<PaceProblem, keyof PaceText> = {
  err_batch: 'batch',
  err_hours: 'to',
  err_skip: 'skip',
};
const FROM = Array.from({ length: 12 }, (_, i) => 9 + i);

/** How many an hour, from when to when, and on which days not: the same fields in a new campaign and in one that runs. */
export function PaceFields({
  id,
  value,
  problem,
  onChange,
}: {
  id: string;
  value: PaceText;
  problem: PaceProblem | null;
  onChange: (next: PaceText) => void;
}) {
  const t = useTranslations('adminCampaigns');
  const wrong = (field: keyof PaceText) => problem !== null && PACE_FIELD[problem] === field;
  const error = (field: keyof PaceText) =>
    problem !== null && wrong(field) ? (
      <p id={`${id}-${field}-error`} className="mt-1 text-sm font-bold text-error">
        {t(problem, PACE_LIMITS)}
      </p>
    ) : null;
  const hours = (field: 'from' | 'to', options: readonly number[]) => (
    <div>
      <label htmlFor={`${id}-${field}`} className="text-sm font-bold text-ink">
        {t(`field_${field}`)}
      </label>
      <select
        id={`${id}-${field}`}
        value={value[field]}
        aria-invalid={wrong(field) ? true : undefined}
        aria-describedby={wrong(field) ? `${id}-${field}-error` : undefined}
        onChange={(e) => {
          onChange({ ...value, [field]: e.target.value });
        }}
        className={portalField}
      >
        {options.map((h) => (
          <option key={h} value={h}>
            {hourLabel(h)}
          </option>
        ))}
      </select>
      {error(field)}
    </div>
  );
  return (
    <div className="grid gap-4 tab:grid-cols-3">
      <div>
        <label htmlFor={`${id}-batch`} className="text-sm font-bold text-ink">
          {t('field_batch', PACE_LIMITS)}
        </label>
        <input
          id={`${id}-batch`}
          inputMode="numeric"
          autoComplete="off"
          value={value.batch}
          aria-invalid={wrong('batch') ? true : undefined}
          aria-describedby={wrong('batch') ? `${id}-batch-error` : undefined}
          onChange={(e) => {
            onChange({ ...value, batch: e.target.value });
          }}
          className={portalField}
        />
        {error('batch')}
      </div>
      {hours('from', FROM)}
      {hours(
        'to',
        FROM.map((h) => h + 1),
      )}
      <div className="tab:col-span-3">
        <label htmlFor={`${id}-skip`} className="text-sm font-bold text-ink">
          {t('field_skip')}
        </label>
        <input
          id={`${id}-skip`}
          autoComplete="off"
          value={value.skip}
          aria-invalid={wrong('skip') ? true : undefined}
          aria-describedby={`${id}-skip-hint${wrong('skip') ? ` ${id}-skip-error` : ''}`}
          onChange={(e) => {
            onChange({ ...value, skip: e.target.value });
          }}
          className={portalField}
        />
        <div id={`${id}-skip-hint`} className="mt-1 text-sm text-muted">
          {t('field_skip_hint')}
        </div>
        {error('skip')}
      </div>
    </div>
  );
}
