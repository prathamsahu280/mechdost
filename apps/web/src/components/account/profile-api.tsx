'use client';

import { useLocale, useTranslations } from 'next-intl';
import { lazy, Suspense, useState, type ReactNode, type SyntheticEvent } from 'react';
import type { MyProfile } from '@mechdost/shared/account-api';
import { updateProfile as updateBrowserProfile } from '@/demo/session';
import * as api from '@/lib/account-api';
import { SaveTickLabel, useSaveTick } from '../ui/save-tick';
import {
  card,
  field,
  isStale,
  LoadFailed,
  primary,
  Skeleton,
  text,
  useApiData,
  useSaveError,
} from './account-api-common';

const DevicesCard = lazy(() => import('./devices-card').then((m) => ({ default: m.DevicesCard })));

const EMAIL_HINT_ID = 'profile-email-hint';

/** What `ProfileApi` hands to the Security slot: the person's own words a new password must not contain. */
export interface SecurityContext {
  phone?: string;
  email?: string;
  name?: string;
}

/**
 * Profile on the API (customers: Account → Profile; staff: Admin → My account, founder 2026-12-08). The caller fills the
 * slots, so each page loads only its own texts: `security` renders the Security card (customers add the deletion
 * request, staff the fresh-sign-in step), `emailHint` goes under the email field (staff: verified or not), `phoneNote`
 * replaces the customer phone note, `between` goes after the form (staff: the verify card and "Your access").
 */
export function ProfileApi({
  footer,
  security,
  emailHint,
  phoneNote,
  between,
  level = 2,
}: {
  /** 3 inside Admin → My account (the section title is the h2); the cards below follow it. */
  level?: 2 | 3;
  footer?: ReactNode;
  security: (context: SecurityContext) => ReactNode;
  emailHint?: (me: MyProfile) => ReactNode;
  phoneNote?: ReactNode;
  between?: (me: MyProfile) => ReactNode;
}) {
  const t = useTranslations('account');
  const a = useTranslations('accountApi');
  const locale = useLocale();
  const { loaded, reload } = useApiData(api.fetchProfile);
  const saveError = useSaveError();
  const [status, setStatus] = useState<'idle' | 'saved' | { error: string }>('idle');
  const [nameError, setNameError] = useState<string | null>(null);
  const Heading = level === 3 ? 'h3' : 'h2';
  const [busy, setBusy] = useState(false);
  // 4A "Saved" (founder 2026-12-04): the button shows a tick for a moment (admin switch ui.save_tick_animation).
  const tick = useSaveTick(busy);

  if (loaded.state === 'loading') return <Skeleton />;
  if (loaded.state === 'error') return <LoadFailed onRetry={() => void reload()} />;
  const me: MyProfile = loaded.data;
  const hint = me.email ? emailHint?.(me) : null;

  async function onSubmit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const name = text(data, 'name').replace(/\s+/g, ' ');
    const language = text(data, 'language') === 'hi' ? 'hi' : 'en';
    if (name.length < 2 || name.length > 60) {
      // At the field, and focus goes there (a11y review 2026-12-08), like the Security card's errors.
      setStatus('idle');
      setNameError(a('errName'));
      document.getElementById('profile-name')?.focus();
      return;
    }
    setNameError(null);
    // Cleared first, so a second "Saved" is announced again (the tick flashes again too).
    setStatus('idle');
    setBusy(true);
    const res = await api.saveProfile(locale, me.version, {
      ...(name === (me.name ?? '') ? {} : { name }),
      ...(language === me.language ? {} : { language }),
    });
    setBusy(false);
    if (!res.ok) {
      setStatus({ error: saveError(res.code) });
      if (isStale(res.code)) await reload();
      return;
    }
    // The name and language also live in the browser account the rest of the screens greet with.
    updateBrowserProfile({ name: res.data.name ?? name, language: res.data.language });
    setStatus('saved');
    tick.flash();
    await reload();
  }

  // The "Profile" region holds the heading and the form only; the cards after it are regions of their own (a11y
  // review 2026-12-08: landmark navigation listed Security and the devices inside "Profile").
  return (
    <div className="space-y-4">
      <section aria-labelledby="profile-title" className="space-y-4">
        <Heading id="profile-title" className="font-heading text-xl font-extrabold text-ink">
          {t('profileTitle')}
        </Heading>
        <form noValidate onSubmit={(e) => void onSubmit(e)} className={`${card} max-w-xl space-y-4`}>
          <div>
            <label htmlFor="profile-name" className="text-sm font-bold text-ink">
              {t('name')}
            </label>
            <input
              id="profile-name"
              name="name"
              autoComplete="name"
              maxLength={60}
              data-user-content
              defaultValue={me.name ?? ''}
              aria-invalid={nameError ? true : undefined}
              aria-describedby={nameError ? 'profile-name-error' : undefined}
              className={field}
            />
            {nameError ? (
              <p id="profile-name-error" className="mt-1 text-xs font-bold text-error">
                {nameError}
              </p>
            ) : null}
          </div>
          <div>
            <label htmlFor="profile-language" className="text-sm font-bold text-ink">
              {a('languageLabel')}
            </label>
            <select
              id="profile-language"
              name="language"
              defaultValue={me.language}
              aria-describedby="profile-language-note"
              className={field}
            >
              <option value="en">{a('language_en')}</option>
              <option value="hi">{a('language_hi')}</option>
            </select>
            <p id="profile-language-note" className="mt-1 text-xs text-muted">
              {a('languageNote')}
            </p>
          </div>
          <div>
            <label htmlFor="profile-email" className="text-sm font-bold text-ink">
              {t('email')}
            </label>
            <input
              id="profile-email"
              readOnly
              value={me.email ?? ''}
              aria-describedby={hint ? EMAIL_HINT_ID : undefined}
              className={`${field} bg-surface-alt`}
            />
            {hint ? <div id={EMAIL_HINT_ID}>{hint}</div> : null}
          </div>
          <div>
            <label htmlFor="profile-phone" className="text-sm font-bold text-ink">
              {t('phone')}
            </label>
            <input
              id="profile-phone"
              readOnly
              value={me.phone ?? ''}
              aria-describedby="profile-phone-note"
              className={`${field} bg-surface-alt`}
            />
            <p id="profile-phone-note" className="mt-1 text-xs text-muted">
              {phoneNote ?? t('phoneNote')}
            </p>
          </div>
          <p
            role="status"
            className={`text-sm font-bold ${typeof status === 'object' ? 'text-error' : 'text-success'}`}
          >
            {status === 'saved' ? t('saved') : typeof status === 'object' ? status.error : ''}
          </p>
          <div className="flex flex-wrap gap-3">
            <button
              type="submit"
              disabled={busy}
              className={primary}
              {...(tick.on ? { 'data-save-state': tick.state } : {})}
            >
              {tick.on ? (
                <SaveTickLabel state={tick.state} savedLabel={t('saved')}>
                  {t('save')}
                </SaveTickLabel>
              ) : (
                t('save')
              )}
            </button>
            {footer}
          </div>
        </form>
      </section>
      {between?.(me)}
      <Suspense fallback={<Skeleton />}>
        {security({
          ...(me.phone ? { phone: me.phone.replace(/\D/g, '') } : {}),
          ...(me.email ? { email: me.email } : {}),
          ...(me.name ? { name: me.name } : {}),
        })}
      </Suspense>
      <Suspense fallback={null}>
        <DevicesCard level={level} />
      </Suspense>
    </div>
  );
}
