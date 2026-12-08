'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type ReactNode, type SyntheticEvent } from 'react';
import { PasswordField } from '../auth/password-field';
import { PASSWORD_MAX, PASSWORD_MIN } from '@/demo/passwords';
import { track } from '@/lib/analytics';
import {
  validatePasswordChange,
  wantsSignOutOthers,
  type ChangeFail,
  type ChangeInvalid,
} from '@/lib/auth/password-change';
import { announceDevicesChanged } from '@/lib/devices-changed';
import { useStaffResignIn } from '../auth/staff-resign-in-card';

const card = 'rounded-card border border-line-card bg-surface p-5 shadow-card tab:p-6';
const primary =
  'press inline-flex min-h-11 items-center justify-center rounded-button bg-accent-button px-5 text-sm font-bold text-white hover:bg-accent-button-hover disabled:opacity-60';
const quiet =
  'press inline-flex min-h-11 items-center justify-center rounded-button border border-input-border px-5 text-sm font-bold text-ink hover:bg-pill disabled:opacity-60';

type Field = 'current' | 'next' | 'confirm';
type AllState = 'idle' | 'asking' | 'busy' | { error: string };
type Outcome = 'idle' | 'changed' | { field: Field | null; text: string };

const FIELD_IDS: Record<Field, string> = {
  current: 'security-current-password',
  next: 'security-new-password',
  confirm: 'security-confirm-password',
};
const fieldOf = (problem: ChangeInvalid): Field =>
  problem === 'current' ? 'current' : problem === 'confirm' ? 'confirm' : 'next';

/**
 * Account → Profile → Security (spec 01 "Change password"). Change password (current, new, confirm; the sign-up rules;
 * real sign-in only, the demo has no Firebase account), "Sign out of all devices", then `after`: the customer page puts
 * the "Delete my account" request there (`deletion-request.tsx`, 2026-11-22). Firebase is imported on submit only, so
 * the profile page does not carry the SDK.
 *
 * `staffResign` (Admin → My account, founder 2026-12-08): the new session after a password change has no staff second
 * step, so the card says so (`changed`) and offers the one next action (`action`: sign in again with the password and
 * the phone code), which returns to this page. Staff pages pass no `after`: staff accounts are closed by a super admin.
 */
export function SecurityCard({
  context,
  after,
  staffResign,
  forceSignOutOthers,
  level = 2,
}: {
  context: { phone?: string; email?: string; name?: string };
  after?: ReactNode;
  staffResign?: { changed: string; action: string };
  /**
   * Staff page (security review 2026-12-08): a password change always signs the other devices out; the box is hidden
   * and `note` says so. Customers keep the choice (off unless ticked, founder 2026-11-29).
   */
  forceSignOutOthers?: { note: string };
  /** 3 inside Admin → My account (the section title is the h2); its blocks go one level down too. */
  level?: 2 | 3;
}) {
  const Title = level === 3 ? 'h3' : 'h2';
  const Block = level === 3 ? 'h4' : 'h3';
  const t = useTranslations('account');
  const auth = useTranslations('auth');
  const locale = useLocale();
  const [outcome, setOutcome] = useState<Outcome>('idle');
  const [busy, setBusy] = useState(false);
  // "Also sign out of my other devices": off unless the person turns it on (founder 2026-11-29).
  const [others, setOthers] = useState(false);
  const [all, setAll] = useState<AllState>('idle');
  const allButton = useRef<HTMLButtonElement>(null);
  const keepButton = useRef<HTMLButtonElement>(null);
  // The confirm step replaces the button: focus lands on the safe choice so keyboard and screen-reader users are not lost.
  useEffect(() => {
    if (all === 'asking') keepButton.current?.focus();
  }, [all]);

  /** "Sign out of all devices" (founder 2026-11-28): the API ends every session, then this device signs out too. */
  async function onSignOutAll() {
    setAll('busy');
    track('click', { id: 'signout_all_confirm', path: window.location.pathname });
    const { revokeAllSessions } = await import('@/lib/auth/sign-out-all');
    const res = await revokeAllSessions(locale);
    if (res.ok) {
      const { signOutEverywhere } = await import('@/lib/auth/sign-out');
      await signOutEverywhere();
      return;
    }
    track('click', { id: `signout_all_failed_${res.reason}`, path: window.location.pathname });
    setAll({ error: t(`signOutAllErr_${res.reason}`) });
  }

  function show(field: Field | null, text: string) {
    setOutcome({ field, text });
    if (field) document.getElementById(FIELD_IDS[field])?.focus();
  }

  async function onSubmit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    const value = (k: string) => {
      const v = data.get(k);
      return typeof v === 'string' ? v : '';
    };
    const input = { current: value('current'), next: value('next'), confirm: value('confirm') };
    const problem = validatePasswordChange(input, context);
    if (problem) {
      track('click', { id: `password_change_invalid_${problem}`, path: window.location.pathname });
      const text =
        problem === 'current'
          ? t('pwErrCurrent')
          : problem === 'same'
            ? t('pwErrSame')
            : problem === 'confirm'
              ? auth('errConfirm')
              : auth(`errPassword_${problem}`, { min: PASSWORD_MIN, max: PASSWORD_MAX });
      show(fieldOf(problem), text);
      return;
    }
    setBusy(true);
    setOutcome('idle');
    const client = await import('@/lib/auth/firebase-client');
    const signOutOthers = wantsSignOutOthers(Boolean(forceSignOutOthers), data.get('signOutOthers'));
    const res = await client.changePassword(locale, input.current, input.next, signOutOthers);
    setBusy(false);
    if (res.ok) {
      track('click', {
        id: signOutOthers ? 'password_change_ok_others' : 'password_change_ok_keep',
        path: window.location.pathname,
      });
      form.reset();
      setOthers(false);
      setOutcome('changed');
      announceDevicesChanged();
      return;
    }
    track('click', { id: `password_change_failed_${res.reason}`, path: window.location.pathname });
    const failField: Partial<Record<ChangeFail, Field>> = { wrong_current: 'current', weak: 'next' };
    show(failField[res.reason] ?? null, t(`pwFail_${res.reason}`));
  }

  const err = (f: Field) => (typeof outcome === 'object' && outcome.field === f ? outcome.text : null);
  const general = typeof outcome === 'object' && outcome.field === null ? outcome.text : null;

  return (
    <section aria-labelledby="security-title" className={`${card} max-w-xl space-y-6`}>
      <Title id="security-title" className="scroll-mt-24 font-heading text-xl font-extrabold text-ink">
        {t('securityTitle')}
      </Title>
      <form noValidate onSubmit={(e) => void onSubmit(e)} aria-labelledby="security-password-title">
        <Block id="security-password-title" className="font-heading text-base font-extrabold text-ink">
          {t('pwTitle')}
        </Block>
        <p className="mt-1 max-w-prose text-sm text-muted">{t('pwHelp')}</p>
        <PasswordField
          id={FIELD_IDS.current}
          name="current"
          label={t('pwCurrent')}
          autoComplete="current-password"
          error={err('current')}
        />
        <PasswordField
          id={FIELD_IDS.next}
          name="next"
          label={t('pwNew')}
          autoComplete="new-password"
          hint={auth('passwordHint', { min: PASSWORD_MIN })}
          error={err('next')}
        />
        <PasswordField
          id={FIELD_IDS.confirm}
          name="confirm"
          label={t('pwConfirm')}
          autoComplete="new-password"
          error={err('confirm')}
        />
        {forceSignOutOthers ? (
          <p className="mt-4 max-w-prose text-sm text-muted">{forceSignOutOthers.note}</p>
        ) : (
          <div className="mt-4">
            <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm font-bold text-ink">
              <input
                type="checkbox"
                name="signOutOthers"
                checked={others}
                onChange={(e) => {
                  setOthers(e.target.checked);
                }}
                aria-describedby="security-others-help"
                className="mt-0.5 size-5 shrink-0 accent-accent-button"
              />
              <span>{t('pwSignOutOthers')}</span>
            </label>
            <p id="security-others-help" className="ml-8 max-w-prose text-sm font-normal text-muted">
              {others ? t('pwOthersHelp') : t('pwKeepHelp')}
            </p>
          </div>
        )}
        <p
          id="security-pw-status"
          role="status"
          aria-live="polite"
          className={`mt-4 min-h-5 text-sm font-bold ${general ? 'text-error' : 'text-success'}`}
        >
          {outcome === 'changed' ? (staffResign ? staffResign.changed : t('pwChanged')) : (general ?? '')}
        </p>
        {staffResign && outcome === 'changed' ? (
          <StaffResignButton label={staffResign.action} />
        ) : (
          <button type="submit" disabled={busy} className={`${primary} mt-2`}>
            {busy ? t('pwBusy') : t('pwSubmit')}
          </button>
        )}
      </form>
      <div className="border-t border-line pt-5" aria-labelledby="security-signout-all-title" role="group">
        <Block
          id="security-signout-all-title"
          className="scroll-mt-24 font-heading text-base font-extrabold text-ink"
          // The "Not you?" link of Admin → My account lands here when the button is in its confirm step.
          tabIndex={-1}
        >
          {t('signOutAllTitle')}
        </Block>
        <p className="mt-1 max-w-prose text-sm text-muted">{t('signOutAllHelp')}</p>
        {all === 'idle' || typeof all === 'object' ? (
          <button
            ref={allButton}
            type="button"
            data-track="signout_all_open"
            onClick={() => {
              setAll('asking');
            }}
            className={`${quiet} mt-4`}
          >
            {t('signOutAllButton')}
          </button>
        ) : (
          <div className="mt-4 space-y-3">
            <p className="max-w-prose text-sm font-bold text-ink">{t('signOutAllSure')}</p>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                disabled={all === 'busy'}
                onClick={() => void onSignOutAll()}
                className={`${quiet} border-error text-error`}
              >
                {all === 'busy' ? t('signOutAllBusy') : t('signOutAllConfirm')}
              </button>
              <button
                ref={keepButton}
                type="button"
                disabled={all === 'busy'}
                onClick={() => {
                  setAll('idle');
                  requestAnimationFrame(() => allButton.current?.focus());
                }}
                className={quiet}
              >
                {t('signOutAllCancel')}
              </button>
            </div>
          </div>
        )}
        <p role="status" aria-live="polite" className="mt-3 min-h-5 text-sm font-bold text-error">
          {typeof all === 'object' ? all.error : ''}
        </p>
      </div>
      {after}
    </section>
  );
}

/** After a staff password change: sign out and back in with the new password and the phone code, back to this page. */
function StaffResignButton({ label }: { label: string }) {
  const resignIn = useStaffResignIn();
  const ref = useRef<HTMLButtonElement>(null);
  // It replaces the submit button the person just used: focus moves to it so keyboard users are not dropped.
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return (
    <button
      ref={ref}
      type="button"
      onClick={resignIn}
      // The focus move can cut off the polite status; the button carries the reason too (a11y review 2026-12-08).
      aria-describedby="security-pw-status"
      data-track="admin_my_account_resignin"
      className={`${primary} mt-2`}
    >
      {label}
    </button>
  );
}
