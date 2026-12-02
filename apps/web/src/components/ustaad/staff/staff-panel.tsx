'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';
import { REPORT_REASONS } from '@mechdost/shared/ustaad/codes';
import {
  PIN_REASONS,
  PostPinResultDto,
  StaffItemActResultDto,
  StaffItemsStatusListDto,
  type StaffItemStatus,
  type StaffItemTarget,
} from '@mechdost/shared/ustaad/dto/staff-items';
import { adminApi } from '@/lib/admin-api';
import { track } from '@/lib/analytics';
import { localePath } from '@/lib/locale-path';
import { BAN_DAY_CHOICES, staffDecisionsFor, useUstaadStaffCaps } from '@/lib/ustaad/staff';
import { btnPrimary, btnQuiet, fieldClass } from '../common';

type Decision = 'keep' | 'remove' | 'warn' | 'restrict' | 'ban';

/**
 * Staff tools on one item, inside the network's ⋯ sheet (founder 2026-12-02). Shows the open reports (a count, never
 * who), "Open in Admin", and for moderators one decision at a time: pick the action, a reason code (+ note, ban
 * length), confirm. Posts also get Pin / Feature. Every call goes to the staff API, which re-checks the permission,
 * the city and four-eyes; the result line says what happened in the staff member's language.
 */
export function StaffItemPanel({
  targetType,
  targetId,
  onDone,
}: {
  targetType: StaffItemTarget;
  targetId: string;
  onDone: (message: string) => void;
}) {
  const staffT = useTranslations('ustaad.staff');
  // Keys built from codes (act_*, done_*, pin_*, err_*): every code has a key (unit test).
  const t = (key: string, values?: Record<string, string | number>) =>
    (staffT as unknown as (k: string, v?: Record<string, string | number>) => string)(key, values);
  const r = useTranslations('ustaad.feed');
  const locale = useLocale();
  const caps = useUstaadStaffCaps(locale);
  const [status, setStatus] = useState<StaffItemStatus | null>(null);
  const [failed, setFailed] = useState(false);
  const [action, setAction] = useState<Decision | null>(null);
  const [reason, setReason] = useState<string>('');
  const [days, setDays] = useState<string>('7');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const ids = { reason: useId(), days: useId(), note: useId(), err: useId() };

  useEffect(() => {
    track('ustaad_staff_menu_opened', { target: targetType });
    heading.current?.focus();
    let live = true;
    void adminApi(locale, '/admin/ustaad/items/status', StaffItemsStatusListDto, {
      method: 'POST',
      body: { items: [{ targetType, targetId }] },
    }).then((res) => {
      if (!live) return;
      if (!res.ok) setFailed(true);
      else setStatus(res.data.items[0] ?? null);
    });
    return () => {
      live = false;
    };
  }, [locale, targetType, targetId]);

  const decisions = staffDecisionsFor(caps, targetType, status?.openReports ?? 0);
  const adminHref = `${localePath('/admin/ustaad', locale)}?section=${status?.reportCode ? 'queue' : 'members'}`;

  async function decide() {
    if (busy || !action) return;
    if (!reason) {
      setMessage(t('pickReason'));
      document.getElementById(ids.reason)?.focus();
      return;
    }
    setBusy(true);
    const res = await adminApi(locale, '/admin/ustaad/items/act', StaffItemActResultDto, {
      method: 'POST',
      body: {
        targetType,
        targetId,
        action,
        reasonCode: reason,
        ...(action === 'ban' ? { days: days === 'permanent' ? null : Number(days) } : {}),
        ...(note.trim() ? { note: note.trim() } : {}),
      },
    });
    setBusy(false);
    track('ustaad_staff_action', { target: targetType, action, outcome: res.ok ? 'ok' : 'refused' });
    if (!res.ok) {
      setMessage(t(errorKey(res.code)));
      return;
    }
    onDone(res.data.pendingBan ? t('done_ban_proposed') : t(`done_${action}`));
  }

  async function toggle(kind: 'pin' | 'feature', on: boolean) {
    const ver = status?.version;
    if (busy || typeof ver !== 'number') return;
    setBusy(true);
    const res = await adminApi(locale, `/admin/ustaad/posts/${targetId}/${kind}`, PostPinResultDto, {
      method: 'POST',
      body: {
        on,
        reasonCode: reason && (PIN_REASONS as readonly string[]).includes(reason) ? reason : 'other',
        version: ver,
      },
    });
    setBusy(false);
    const act = on ? kind : kind === 'pin' ? 'unpin' : 'unfeature';
    track('ustaad_staff_action', { target: targetType, action: act, outcome: res.ok ? 'ok' : 'refused' });
    if (!res.ok) {
      setMessage(t(errorKey(res.code)));
      return;
    }
    setStatus((s) =>
      s
        ? {
            ...s,
            version: res.data.version,
            pinned: res.data.pinned,
            pinUntil: res.data.pinUntil,
            featuredUntil: res.data.featuredUntil,
          }
        : s,
    );
    setMessage(null);
    setNotice(t(`done_${act}`));
  }

  const pinReasons = action === null && targetType === 'post';
  return (
    <div className="grid gap-4" data-staff-panel>
      <div className="flex flex-wrap items-center gap-2">
        <h3
          ref={heading}
          tabIndex={-1}
          className="font-heading text-base font-extrabold text-ink outline-none"
        >
          {t('title')}
        </h3>
        <span className="rounded-full bg-info-bg px-2.5 py-0.5 text-xs font-bold text-info">
          {t('badge')}
        </span>
      </div>
      <p role="status" className="text-[15px] text-ink">
        {failed
          ? t('statusFailed')
          : status === null
            ? t('loading')
            : status.openReports > 0
              ? t('openReports', { n: status.openReports })
              : t('noReports')}
      </p>
      {status?.pinned || status?.featuredUntil ? (
        <p className="text-sm text-muted">
          {[status.pinned ? t('isPinned') : null, status.featuredUntil ? t('isFeatured') : null]
            .filter(Boolean)
            .join(' · ')}
        </p>
      ) : null}

      {decisions.length > 0 ? (
        <fieldset className="grid gap-2">
          <legend className="text-[15px] font-bold text-ink">{t('chooseAction')}</legend>
          <div className="flex flex-wrap gap-2">
            {decisions.map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={action === d}
                onClick={() => {
                  setAction(action === d ? null : d);
                  setMessage(null);
                }}
                className={`press min-h-11 rounded-button border px-3 text-sm font-bold focus-visible:outline-3 focus-visible:outline-focus ${
                  action === d
                    ? 'border-accent bg-accent-soft text-accent-soft-text'
                    : d === 'keep'
                      ? 'border-line-card text-ink'
                      : 'border-line-card text-error'
                }`}
              >
                {t(`act_${d}`)}
              </button>
            ))}
          </div>
        </fieldset>
      ) : null}

      {action ? (
        <form
          className="grid gap-3"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void decide();
          }}
        >
          <div className="grid gap-1">
            <label htmlFor={ids.reason} className="text-[15px] font-bold text-ink">
              {t('reason')}
            </label>
            <select
              id={ids.reason}
              value={reason}
              aria-invalid={message === t('pickReason') ? true : undefined}
              aria-describedby={message ? ids.err : undefined}
              onChange={(e) => {
                setReason(e.target.value);
                setMessage(null);
              }}
              className={fieldClass}
            >
              <option value="">{t('reasonPick')}</option>
              {REPORT_REASONS.map((code) => (
                <option key={code} value={code}>
                  {r(`reason_${code}`)}
                </option>
              ))}
            </select>
          </div>
          {action === 'ban' ? (
            <div className="grid gap-1">
              <label htmlFor={ids.days} className="text-[15px] font-bold text-ink">
                {t('banFor')}
              </label>
              <select
                id={ids.days}
                value={days}
                onChange={(e) => {
                  setDays(e.target.value);
                }}
                className={fieldClass}
              >
                {BAN_DAY_CHOICES.map((d) => (
                  <option key={String(d)} value={d === null ? 'permanent' : String(d)}>
                    {d === null ? t('banPermanent') : t('banDays', { n: d })}
                  </option>
                ))}
              </select>
              <p className="text-sm text-muted">{t('fourEyes')}</p>
            </div>
          ) : null}
          <div className="grid gap-1">
            <label htmlFor={ids.note} className="text-[15px] font-bold text-ink">
              {t('note')}
            </label>
            <textarea
              id={ids.note}
              value={note}
              maxLength={500}
              rows={2}
              onChange={(e) => {
                setNote(e.target.value);
              }}
              className={`${fieldClass} min-h-20`}
            />
          </div>
          <p className="text-sm text-muted">{t(`confirm_${action}`)}</p>
          <div className="flex flex-wrap gap-3">
            <button type="submit" aria-disabled={busy} className={btnPrimary}>
              {t(`act_${action}`)}
            </button>
            <button
              type="button"
              className={btnQuiet}
              onClick={() => {
                setAction(null);
              }}
            >
              {t('cancel')}
            </button>
          </div>
        </form>
      ) : null}

      {caps?.moderate && targetType === 'post' && typeof status?.version === 'number' ? (
        <div className="grid gap-2">
          {pinReasons ? (
            <>
              <label htmlFor={`${ids.reason}-pin`} className="text-[15px] font-bold text-ink">
                {t('pinWhy')}
              </label>
              <select
                id={`${ids.reason}-pin`}
                value={(PIN_REASONS as readonly string[]).includes(reason) ? reason : ''}
                onChange={(e) => {
                  setReason(e.target.value);
                }}
                className={fieldClass}
              >
                <option value="">{t('reasonPick')}</option>
                {PIN_REASONS.map((p) => (
                  <option key={p} value={p}>
                    {t(`pin_${p}`)}
                  </option>
                ))}
              </select>
            </>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              aria-pressed={status.pinned}
              onClick={() => void toggle('pin', !status.pinned)}
              className={btnQuiet}
            >
              {status.pinned ? t('unpin') : t('pin')}
            </button>
            <button
              type="button"
              aria-pressed={status.featuredUntil !== null}
              onClick={() => void toggle('feature', status.featuredUntil === null)}
              className={btnQuiet}
            >
              {status.featuredUntil ? t('unfeature') : t('feature')}
            </button>
          </div>
        </div>
      ) : null}

      <a
        href={adminHref}
        className="inline-flex min-h-11 items-center text-[15px] font-bold text-ink underline underline-offset-4 focus-visible:outline-3 focus-visible:outline-focus"
      >
        {status?.reportCode ? t('openReport', { code: status.reportCode }) : t('openAdmin')}
      </a>
      <p role="status" className="text-sm font-bold text-success empty:sr-only">
        {notice}
      </p>
      <p id={ids.err} role="alert" className="text-sm font-bold text-error empty:sr-only">
        {message}
      </p>
    </div>
  );
}

function errorKey(code: string): string {
  if (code === 'SELF_MODERATION') return 'err_self';
  if (code === 'USTAAD_PIN_LIMIT') return 'err_pin_limit';
  if (code === 'USTAAD_PIN_NOT_VISIBLE') return 'err_not_visible';
  if (code === 'USTAAD_BAN_PENDING') return 'err_pending';
  if (code.startsWith('STALE_')) return 'err_stale';
  if (code === 'FORBIDDEN') return 'err_forbidden';
  if (code === 'NOT_FOUND') return 'err_gone';
  return 'err_generic';
}
