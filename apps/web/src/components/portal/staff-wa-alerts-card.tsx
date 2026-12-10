'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useId, useState } from 'react';
import { StaffWaAlertsSettingDto } from '@mechdost/shared/staff-wa';
import { adminApi } from '@/lib/admin-api';
import { track } from '@/lib/analytics';

/**
 * Admin -> My account: the person's own switch for the team's WhatsApp alerts (founder 2026-12-10; spec 08 "Staff alerts").
 * On by default; changes only this person's own setting (`/admin/me/whatsapp-alerts`). A native checkbox with role switch:
 * the label names it, the state is in words, and the result is announced in a status region.
 */
export function StaffWaAlertsCard() {
  const t = useTranslations('staffAccount');
  const locale = useLocale();
  const id = useId();
  const [state, setState] = useState<
    { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; enabled: boolean; hasVerifiedPhone: boolean }
  >({ kind: 'loading' });
  const [note, setNote] = useState<'idle' | 'saved' | 'error'>('idle');

  const load = useCallback(async () => {
    const res = await adminApi(locale, '/admin/me/whatsapp-alerts', StaffWaAlertsSettingDto);
    setState(res.ok ? { kind: 'ready', ...res.data } : { kind: 'error' });
  }, [locale]);

  useEffect(() => {
    void load();
  }, [load]);

  async function change(enabled: boolean) {
    setNote('idle');
    const res = await adminApi(locale, '/admin/me/whatsapp-alerts', StaffWaAlertsSettingDto, {
      method: 'PUT',
      body: { enabled },
    });
    if (!res.ok) {
      setNote('error');
      return;
    }
    setState({ kind: 'ready', ...res.data });
    setNote('saved');
    track('staff_wa_alerts_switched', { enabled });
  }

  return (
    <section
      aria-labelledby={`${id}-title`}
      className="rounded-card border border-line-card bg-surface p-5 shadow-card tab:p-6 max-w-xl"
    >
      <h3 id={`${id}-title`} className="font-heading text-xl font-extrabold text-ink">
        {t('waAlertsTitle')}
      </h3>
      <p className="mt-1 max-w-prose text-sm text-muted">{t('waAlertsHelp')}</p>
      {state.kind === 'loading' ? (
        <div className="skeleton mt-4 h-11 rounded-input" aria-hidden="true" />
      ) : state.kind === 'error' ? (
        <p role="alert" className="mt-4 text-sm font-bold text-error">
          {t('waAlertsLoadError')}
        </p>
      ) : (
        <>
          <label className="mt-4 inline-flex min-h-11 cursor-pointer items-center gap-3 text-sm font-bold text-ink">
            {t('waAlertsSwitch')}
            <input
              type="checkbox"
              role="switch"
              checked={state.enabled}
              onChange={(e) => {
                void change(e.target.checked);
              }}
              className="peer sr-only"
            />
            <span
              aria-hidden="true"
              className="relative h-7 w-12 rounded-pill bg-line transition-colors peer-checked:bg-accent-button peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus after:absolute after:top-1 after:left-1 after:size-5 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-5"
            />
            <span className="w-10 text-xs text-muted">
              {state.enabled ? t('waAlertsOn') : t('waAlertsOff')}
            </span>
          </label>
          {state.hasVerifiedPhone ? null : (
            <p className="mt-2 text-sm font-bold text-error">{t('waAlertsNoPhone')}</p>
          )}
        </>
      )}
      <p role="status" className="mt-2 text-sm font-bold">
        {note === 'saved' ? <span className="text-success">{t('waAlertsSaved')}</span> : null}
        {note === 'error' ? <span className="text-error">{t('waAlertsError')}</span> : null}
      </p>
    </section>
  );
}
