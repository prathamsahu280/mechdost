'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useId, useState, type SyntheticEvent } from 'react';
import type { CampaignDetail } from '@mechdost/shared/admin-campaigns-api';
import { CAMPAIGN_PILOT_MAX } from '@mechdost/shared/whatsapp-campaign';
import { formatCount } from '@/lib/admin-analytics-view';
import { editCampaign } from '@/lib/admin-campaigns-api';
import { hourLabel, readPace, type PaceProblem } from '@/lib/admin-campaigns-view';
import { commonErrorKey, type CommonErrorKey } from '@/lib/api-error-key';
import { formatDate, formatDateTimeIst } from '@/lib/format';
import { adminCard } from '../admin-ui';
import { portalPrimary, portalQuiet } from '../portal-styles';
import { drawThenFocus } from './draw-then-focus';
import { PACE_FIELD, PACE_LIMITS, PaceFields, paceText } from './pace-fields';

/** How many an hour and when; changed in the same card until the campaign has ended. */
export function PaceCard({ c, onSaved }: { c: CampaignDetail; onSaved: () => Promise<void> }) {
  const t = useTranslations('adminCampaigns');
  const p = useTranslations('portal');
  const locale = useLocale();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(() => paceText(c));
  const [problem, setProblem] = useState<PaceProblem | null>(null);
  const [failed, setFailed] = useState<CommonErrorKey | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const ended = c.status === 'done' || c.status === 'stopped';

  function close(done = false) {
    drawThenFocus(() => {
      setOpen(false);
      setProblem(null);
      setFailed(null);
      setSaved(done);
    }, `${id}-edit`);
  }
  async function save(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const read = readPace(value, PACE_LIMITS);
    if (!read.ok) {
      const { problem: wrong } = read;
      drawThenFocus(() => {
        setProblem(wrong);
      }, `${id}-${PACE_FIELD[wrong]}`);
      return;
    }
    setProblem(null);
    setBusy(true);
    const res = await editCampaign(locale, c.id, { version: c.version, ...read.pace });
    setBusy(false);
    if (!res.ok) {
      setFailed(commonErrorKey(res.code));
      return;
    }
    await onSaved();
    close(true);
  }

  return (
    <div className={adminCard}>
      <h3 className="font-heading text-base font-extrabold text-ink">{t('pace_title')}</h3>
      {open ? (
        <form noValidate onSubmit={(e) => void save(e)} className="mt-3 space-y-4">
          <PaceFields id={id} value={value} problem={problem} onChange={setValue} />
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              aria-disabled={busy}
              data-track="admin_campaign_pace_save"
              className={portalPrimary}
            >
              {busy ? t('working') : t('pace_save')}
            </button>
            <button
              type="button"
              data-panel-cancel
              className={portalQuiet}
              onClick={() => {
                close();
              }}
            >
              {t('cancel')}
            </button>
          </div>
        </form>
      ) : (
        <div className="mt-1 space-y-1 text-sm text-ink">
          <div className="font-bold">
            {t('pace_line', {
              size: formatCount(c.batchSize, locale),
              from: hourLabel(c.windowFromHour),
              to: hourLabel(c.windowToHour),
            })}
          </div>
          {c.lastBatchAt === null ? (
            <div className="text-muted">
              {t('pace_pilot', { count: Math.min(c.batchSize, CAMPAIGN_PILOT_MAX) })}
            </div>
          ) : (
            <div>{t('pace_last', { when: formatDateTimeIst(c.lastBatchAt, locale) })}</div>
          )}
          {c.skipDates.length > 0 ? (
            <div>
              {t('pace_skip', {
                days: c.skipDates.map((d) => formatDate(`${d}T06:00:00Z`, locale)).join(', '),
              })}
            </div>
          ) : null}
          {c.held ? (
            <div className="font-bold">{t(c.held === 'daily_limit' ? 'pace_held' : 'pace_silent')}</div>
          ) : c.nextBatchAt ? (
            <div>{t('pace_next', { when: formatDateTimeIst(c.nextBatchAt, locale) })}</div>
          ) : null}
          {ended ? null : (
            <button
              type="button"
              id={`${id}-edit`}
              data-disclosure-trigger={id}
              data-track="admin_campaign_pace"
              className={`${portalQuiet} mt-2`}
              onClick={() => {
                drawThenFocus(() => {
                  setValue(paceText(c));
                  setSaved(false);
                  setOpen(true);
                }, `${id}-batch`);
              }}
            >
              {t('pace_edit')}
            </button>
          )}
        </div>
      )}
      <p role="status" className="mt-2 text-sm font-bold">
        {failed ? (
          <span className="text-error">{p(failed)}</span>
        ) : saved && !open ? (
          <span className="text-success">{t('pace_saved')}</span>
        ) : null}
      </p>
    </div>
  );
}
