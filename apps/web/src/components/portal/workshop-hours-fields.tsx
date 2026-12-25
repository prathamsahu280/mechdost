'use client';

import { useTranslations } from 'next-intl';
import { portalField } from './portal-styles';

export interface HoursValue {
  open: string;
  close: string;
  days: number[];
}

const WEEK = [1, 2, 3, 4, 5, 6, 0] as const;

/** The hours a form holds, or null when they make no sense (closed all week, or closing before opening). */
export function hoursFrom(data: FormData): HoursValue | null {
  const time = (k: string) => {
    const v = data.get(k);
    return typeof v === 'string' && /^\d{2}:\d{2}$/.test(v) ? v : '';
  };
  const open = time('open');
  const close = time('close');
  const days = WEEK.filter((d) => data.get(`day${String(d)}`) === 'on');
  return open === '' || close === '' || open >= close || days.length === 0 ? null : { open, close, days };
}

/** Opening and closing time and the open days: one set of fields for "My workshop" and "Finish your listing". */
export function WorkshopHoursFields({
  idPrefix,
  hours,
  invalid,
  errorId,
}: {
  idPrefix: string;
  hours: HoursValue;
  invalid: boolean;
  /** The message to read with the fields while they are wrong. */
  errorId?: string;
}) {
  const said = invalid ? errorId : undefined;
  const t = useTranslations('workshopTier1');
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        {(['open', 'close'] as const).map((k) => (
          <div key={k}>
            <label htmlFor={`${idPrefix}-${k}`} className="text-xs font-bold text-muted">
              {t(`f_${k}`)}
            </label>
            <input
              id={`${idPrefix}-${k}`}
              name={k}
              type="time"
              defaultValue={hours[k]}
              aria-invalid={invalid ? true : undefined}
              aria-describedby={said}
              className={portalField}
            />
          </div>
        ))}
      </div>
      <fieldset aria-describedby={said}>
        <legend className="text-xs font-bold text-muted">{t('daysLegend')}</legend>
        <div className="mt-1 flex flex-wrap gap-2">
          {WEEK.map((d) => (
            <label
              key={d}
              className="inline-flex min-h-11 items-center gap-2 rounded-pill bg-pill px-3 text-sm font-bold text-ink"
            >
              <input
                type="checkbox"
                name={`day${String(d)}`}
                defaultChecked={hours.days.includes(d)}
                className="size-6"
              />
              {t(`day_${d}` as 'day_0')}
            </label>
          ))}
        </div>
      </fieldset>
    </>
  );
}
