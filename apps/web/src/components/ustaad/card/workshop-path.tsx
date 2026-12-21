'use client';

import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { WORKSHOP_APPLICANT_ROLES, isWorkshopApplicantRole } from '@mechdost/shared/partner-codes';
import type { WorkshopPath } from '@mechdost/shared/ustaad/dto/verification';
import { track } from '@/lib/analytics';
import { localePath } from '@/lib/locale-path';
import { isChhattisgarhPin } from '@/lib/service-pincodes';
import { btnBase, btnFillPrimary, btnOutline, panel } from './styles';

type Field = 'garageName' | 'pincode' | 'applicantRole' | 'consent';
const KNOWN_ERRORS = ['APPLICATION_OPEN', 'PINCODE_OUTSIDE_REGION', 'USTAAD_LEVEL_REQUIRED'] as const;
const STATUS_KEYS = ['new', 'in_review', 'approved', 'rejected'] as const;

/**
 * "Open your workshop on MechDost" (Garage Malik unlock, founder 2026-12-08): the workshop partner application
 * pre-filled from the member's card. One primary action (Send). Below the level, it explains how to get there instead.
 * The server decides (level, verification, one open application); the page only explains.
 */
export function WorkshopPathScreen() {
  const t = useTranslations('ustaad.workshop');
  const card = useTranslations('ustaad.card');
  const locale = useLocale();
  const [path, setPath] = useState<WorkshopPath | null>(null);
  const [failed, setFailed] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const done = useRef<HTMLParagraphElement>(null);
  const serverRef = useRef<HTMLParagraphElement>(null);
  // Bumped on each failed submit: focus moves after the errors are rendered (aria-invalid + describedby first).
  const [errorSeq, setErrorSeq] = useState(0);

  const load = useCallback(async () => {
    setFailed(false);
    const api = await import('@/lib/ustaad/identity-api');
    const res = await api.fetchWorkshopPath(locale);
    if (res.ok) {
      setPath(res.data);
      track('ustaad_workshop_path_opened', { eligible: res.data.problem === null });
    } else setFailed(true);
  }, [locale]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (sent) done.current?.focus();
  }, [sent]);

  useEffect(() => {
    if (errorSeq === 0) return;
    const first = (['garageName', 'pincode', 'applicantRole', 'consent'] as const).find((k) => errors[k]);
    // The role group: focus its first radio (a real control with a visible ring), never the fieldset.
    const id = first === 'applicantRole' ? 'ws-applicantRole-owner' : first ? `ws-${first}` : null;
    if (id) document.getElementById(id)?.focus();
    // Only on a new failed submit, not on every edit of `errors`.
  }, [errorSeq]);

  useEffect(() => {
    if (serverError) serverRef.current?.focus();
  }, [serverError]);

  if (failed)
    return (
      <div role="alert" className="grid gap-3">
        <p className="text-base text-ink">{t('err_generic')}</p>
        <button type="button" onClick={() => void load()} className={`${btnBase} ${btnOutline}`}>
          {card('retry')}
        </button>
      </div>
    );
  if (!path)
    return (
      <p role="status" className="text-base text-muted">
        {t('loading')}
      </p>
    );

  const levelName = card(`level_${path.minLevel}`);
  const statusText = (s: string) =>
    (STATUS_KEYS as readonly string[]).includes(s) ? t(`status_${s as (typeof STATUS_KEYS)[number]}`) : s;

  if (sent || path.existing)
    return (
      <section className={`${panel} grid gap-3`}>
        <p
          ref={done}
          tabIndex={-1}
          className="text-base text-ink outline-none focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-focus"
        >
          {sent
            ? t('sent', { code: sent })
            : t('existing', {
                code: path.existing?.code ?? '',
                status: statusText(path.existing?.status ?? ''),
              })}
        </p>
        <Link href={localePath('/partners/status', locale)} className={`${btnBase} ${btnOutline}`}>
          {t('seeStatus')}
        </Link>
      </section>
    );

  if (path.problem)
    return (
      <section className={`${panel} grid gap-3`}>
        <p className="text-base text-ink">
          {path.problem === 'not_verified'
            ? t('lockedVerify', { level: levelName })
            : t('locked', { level: levelName })}
        </p>
        <Link href={localePath('/ustaad/me', locale)} className={`${btnBase} ${btnOutline}`}>
          {t('seeLadder')}
        </Link>
      </section>
    );

  async function onSubmit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (sending) return;
    const data = new FormData(e.currentTarget);
    const text = (k: string) => {
      const v = data.get(k);
      return typeof v === 'string' ? v.trim() : '';
    };
    const role = data.get('applicantRole');
    const next: Partial<Record<Field, string>> = {};
    if (text('garageName').length < 2) next.garageName = t('errName');
    if (!/^[1-9]\d{5}$/.test(text('pincode'))) next.pincode = t('errPincode');
    else if (!isChhattisgarhPin(text('pincode'))) next.pincode = t('errPincodeOutside');
    if (!isWorkshopApplicantRole(role)) next.applicantRole = t('errRole');
    if (data.get('consent') !== 'on') next.consent = t('errConsent');
    setErrors(next);
    setServerError(null);
    if (Object.keys(next).length > 0 || !isWorkshopApplicantRole(role)) {
      setErrorSeq((n) => n + 1);
      return;
    }
    setSending(true);
    const api = await import('@/lib/ustaad/identity-api');
    const res = await api.sendWorkshopApplication(locale, {
      garageName: text('garageName'),
      pincode: text('pincode'),
      applicantRole: role,
      consent: true,
    });
    setSending(false);
    if (res.ok) setSent(res.data.code);
    else
      setServerError(
        (KNOWN_ERRORS as readonly string[]).includes(res.code)
          ? t(`err_${res.code as (typeof KNOWN_ERRORS)[number]}`)
          : t('err_generic'),
      );
  }

  const input =
    'mt-1 min-h-12 w-full rounded-input border border-input-border bg-surface px-3 text-base text-ink aria-[invalid=true]:border-error';
  const aria = (id: Field) => ({
    id: `ws-${id}`,
    'aria-required': true,
    'aria-invalid': errors[id] ? true : undefined,
    'aria-describedby': errors[id] ? `ws-${id}-error` : undefined,
  });
  /** A corrected field loses its error at once (no stale "invalid" until the next submit). */
  const clear = (id: Field) => {
    if (errors[id]) setErrors(({ [id]: _gone, ...rest }) => rest);
  };
  const err = (id: Field) =>
    errors[id] ? (
      <p id={`ws-${id}-error`} className="mt-1 text-sm font-bold text-error">
        {errors[id]}
      </p>
    ) : null;

  return (
    <form noValidate onSubmit={(e) => void onSubmit(e)} className={`${panel} grid gap-5`}>
      <p className="text-sm font-bold text-accent-soft-text">{t('fastTrack')}</p>
      <p className="text-sm text-muted">{t('allRequired')}</p>
      {serverError ? (
        <p
          ref={serverRef}
          tabIndex={-1}
          role="alert"
          className="rounded-lg bg-warning-bg px-3 py-2 text-sm font-bold text-warning outline-none focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-focus"
        >
          {serverError}
        </p>
      ) : null}
      <div>
        <label htmlFor="ws-garageName" className="text-sm font-bold text-ink">
          {t('garageName')}
        </label>
        <input
          {...aria('garageName')}
          name="garageName"
          autoComplete="organization"
          maxLength={160}
          defaultValue={path.prefill.garageName ?? ''}
          onChange={() => {
            clear('garageName');
          }}
          className={input}
        />
        {err('garageName')}
      </div>
      <div>
        <label htmlFor="ws-pincode" className="text-sm font-bold text-ink">
          {t('pincode')}
        </label>
        <input
          {...aria('pincode')}
          name="pincode"
          inputMode="numeric"
          autoComplete="postal-code"
          maxLength={6}
          defaultValue={path.prefill.pincode}
          onChange={() => {
            clear('pincode');
          }}
          className={input}
        />
        {err('pincode')}
      </div>
      <fieldset aria-describedby={errors.applicantRole ? 'ws-applicantRole-error' : undefined}>
        <legend className="text-sm font-bold text-ink">{t('role')}</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {WORKSHOP_APPLICANT_ROLES.map((r) => (
            <label
              key={r}
              className="press inline-flex min-h-12 cursor-pointer items-center gap-2 rounded-button border border-input-border px-5 text-base font-bold text-ink has-checked:border-accent-button has-checked:bg-accent-soft has-checked:text-accent-soft-text"
            >
              <input
                id={`ws-applicantRole-${r}`}
                type="radio"
                name="applicantRole"
                value={r}
                onChange={() => {
                  clear('applicantRole');
                }}
                defaultChecked={r === 'owner'}
                className="size-5 accent-[var(--color-accent-button)]"
              />
              {t(`role_${r}`)}
            </label>
          ))}
        </div>
        {err('applicantRole')}
      </fieldset>
      <div>
        <label className="flex min-h-12 cursor-pointer items-start gap-3 text-base text-ink">
          <input
            {...aria('consent')}
            type="checkbox"
            name="consent"
            onChange={() => {
              clear('consent');
            }}
            className="mt-1 size-5 shrink-0 accent-[var(--color-accent-button)]"
          />
          <span>{t('consent')}</span>
        </label>
        {err('consent')}
      </div>
      <button
        type="submit"
        aria-disabled={sending || undefined}
        className={`${btnBase} ${btnFillPrimary} aria-disabled:opacity-60`}
      >
        {sending ? t('sending') : t('send')}
      </button>
      <p role="status" className="sr-only">
        {sending ? t('sending') : ''}
      </p>
    </form>
  );
}
