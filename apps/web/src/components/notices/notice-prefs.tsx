'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { NoticePreferences } from '@mechdost/shared/notice-api';
import { whatsAppEventsFor } from '@mechdost/shared/whatsapp';
import { WA_EVENT_LABEL } from './wa-event-labels';
import { fetchNoticePreferences, saveNoticePreferences } from '@/lib/notices-api';
import { PushDevice } from './push-card';

const card = 'rounded-card border border-line-card bg-surface p-5 shadow-card';

type Status = 'idle' | 'saving' | 'saved' | 'error';

/**
 * Notification choices (spec 10, design 2026-11-15): the push device card, "Order, booking and support updates" on
 * push (the bell itself always shows them), and, for customers only, "Offers and promotions", which records or
 * withdraws the marketing consent (DPDP, notice version). Saves on each change.
 */
export function NoticeSettings({ role }: { role: string }) {
  const t = useTranslations('bell');
  const locale = useLocale();
  const [prefs, setPrefs] = useState<NoticePreferences | null>(null);
  const [number, setNumber] = useState<string | null>(null);
  const saving = useRef(false);
  const [failed, setFailed] = useState(false);
  const [status, setStatus] = useState<Status>('idle');
  const introId = useId();
  const waHelpId = useId();
  const partnerEvents = (role === 'customer' || role === 'admin' ? [] : whatsAppEventsFor('partner')).filter(
    (k): k is keyof typeof WA_EVENT_LABEL => k in WA_EVENT_LABEL,
  );

  const load = useCallback(async () => {
    const res = await fetchNoticePreferences(locale);
    if (saving.current) return;
    if (res.ok) {
      setPrefs({
        pushTransactional: res.data.pushTransactional,
        promotions: res.data.promotions,
        whatsappUpdates: res.data.whatsappUpdates,
      });
      setNumber(res.data.whatsappNumberMasked);
    } else setFailed(true);
  }, [locale]);

  useEffect(() => {
    void load();
    // The choice can change on WhatsApp ("stop notifications") while this screen stays open: read it again whenever the
    // tab comes back, so the switch never shows an old value and a tap cannot undo a newer choice unseen.
    const onVisible = () => {
      if (document.visibilityState === 'visible') void load();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [load]);

  async function change(next: Partial<NoticePreferences>) {
    if (!prefs) return;
    const before = prefs;
    setPrefs({ ...prefs, ...next });
    setStatus('saving');
    saving.current = true;
    // Only the changed field is sent, so a stale screen can never write back an old value of another choice.
    const res = await saveNoticePreferences(locale, next);
    saving.current = false;
    if (res.ok) {
      setPrefs({
        pushTransactional: res.data.pushTransactional,
        promotions: res.data.promotions,
        whatsappUpdates: res.data.whatsappUpdates,
      });
      setNumber(res.data.whatsappNumberMasked);
      setStatus('saved');
    } else {
      setPrefs(before);
      setStatus('error');
    }
  }

  const box = 'mt-0.5 size-5 shrink-0 accent-[var(--color-accent-button)]';
  return (
    <div className="space-y-6">
      <PushDevice />
      <section aria-labelledby={introId} className={`${card} space-y-4`}>
        <div>
          <h2 id={introId} className="font-heading text-base font-extrabold text-ink">
            {t('prefsTitle')}
          </h2>
          <p className="mt-1 text-sm text-muted">{t('prefsIntro')}</p>
        </div>
        {failed ? (
          <p role="alert" className="text-sm font-bold text-error">
            {t('loadError')}
          </p>
        ) : null}
        {!prefs && !failed ? (
          <div className="skeleton h-24 rounded-card" aria-hidden="true" />
        ) : prefs ? (
          <div className="space-y-4">
            <label className="flex min-h-11 items-start gap-3">
              <input
                type="checkbox"
                className={box}
                checked={prefs.pushTransactional}
                onChange={(e) => void change({ pushTransactional: e.target.checked })}
              />
              <span>
                <span className="block text-sm font-bold text-ink">{t('prefsTransactional')}</span>
                <span className="block text-[13px] text-muted">{t('prefsTransactionalHelp')}</span>
              </span>
            </label>
            <div className="space-y-2">
              <label className="flex min-h-11 items-start gap-3">
                <input
                  type="checkbox"
                  className={box}
                  checked={prefs.whatsappUpdates}
                  disabled={number === null}
                  aria-describedby={waHelpId}
                  onChange={(e) => void change({ whatsappUpdates: e.target.checked })}
                />
                <span>
                  <span className="block text-sm font-bold text-ink">{t('prefsWhatsapp')}</span>
                  <span id={waHelpId} className="block text-[13px] text-muted">
                    {number === null ? t('prefsWhatsappNoNumber') : t('prefsWhatsappHelp', { number })}
                  </span>
                </span>
              </label>
              {partnerEvents.length > 0 ? (
                <div className="ml-8 text-[13px] text-muted">
                  <p>{t('prefsWhatsappPartnerIntro')}</p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-5">
                    {partnerEvents.map((k) => (
                      <li key={k}>{t(WA_EVENT_LABEL[k])}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {role === 'admin' ? (
                <p className="ml-8 text-[13px] text-muted">{t('prefsWhatsappStaff')}</p>
              ) : null}
              <p className="ml-8 text-[13px] text-muted">{t('prefsWhatsappNote')}</p>
            </div>
            {role === 'customer' ? (
              <label className="flex min-h-11 items-start gap-3">
                <input
                  type="checkbox"
                  className={box}
                  checked={prefs.promotions}
                  onChange={(e) => void change({ promotions: e.target.checked })}
                />
                <span>
                  <span className="block text-sm font-bold text-ink">{t('prefsPromo')}</span>
                  <span className="block text-[13px] text-muted">{t('prefsPromoHelp')}</span>
                </span>
              </label>
            ) : null}
          </div>
        ) : null}
        <p role="status" aria-live="polite" className="min-h-5 text-sm text-muted">
          {status === 'saved' ? t('prefsSaved') : status === 'error' ? t('prefsError') : ''}
        </p>
      </section>
    </div>
  );
}
