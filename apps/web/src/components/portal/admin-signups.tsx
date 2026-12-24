'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useId, useState, type SyntheticEvent } from 'react';
import {
  CODE_ATTEMPT_MARKS,
  CODE_ATTEMPT_NOTES,
  codeAttemptReason,
  type CodeAttemptMark,
  type CodeAttemptNote,
  type CodeAttemptState,
} from '@mechdost/shared/code-attempts';
import type { CodeAttempt } from '@mechdost/shared/code-attempts-api';
import type { BadgeTone } from '@/lib/admin-status-tone';
import { track } from '@/lib/analytics';
import { fetchCodeAttempts, markCodeAttempt, type CodeAttemptView } from '@/lib/code-attempts-api';
import { formatDateTimeIst } from '@/lib/format';
import { ApiError, ApiListState, LoadMore } from './api-list-state';
import { EmptyState, StatusBadge } from './admin-ui';
import { portalCard, portalField, portalPrimary, portalQuiet } from './portal-styles';
import { useApiList } from './use-api-list';
import { useNow } from './use-now';

const VIEWS: readonly CodeAttemptView[] = ['unfinished', 'all'];
const TONE: Record<CodeAttemptState, BadgeTone> = {
  requested: 'warning',
  sent: 'warning',
  send_failed: 'danger',
  confirm_failed: 'danger',
  confirmed: 'warning',
  finished: 'success',
};
/** Someone whose last step is this fresh may still be typing: no reason to call yet. */
const STILL_TRYING_MS = 10 * 60_000;

/** `+919876500000` as people read it aloud. A masked number stays as it came. */
const spoken = (phone: string) => phone.replace(/^\+91(\d{5})(\d{5})$/, '+91 $1 $2');
const nextFrame = (run: () => void) => void window.requestAnimationFrame(run);

/**
 * Admin → Customers → Unfinished sign-ups (founder 2026-12-24: "if a number requested for a code we should be aware of it right??";
 * spec 08). One line per number that asked for a code to sign up and did not get in, newest first: how far it got, why it failed in
 * plain words, the number to call. One action: mark it as called or sorted, so that nobody is called twice. The API decides
 * who sees which number in full.
 */
export function AdminSignups() {
  const t = useTranslations('adminSignups');
  const uid = useId();
  const [view, setView] = useState<CodeAttemptView>('unfinished');
  return (
    <section className={`${portalCard} mt-6`} aria-labelledby={`${uid}-title`}>
      <h2 id={`${uid}-title`} className="font-heading text-xl font-extrabold text-ink">
        {t('title')}
      </h2>
      <p className="mt-1 max-w-2xl text-sm text-muted">{t('intro')}</p>
      <Choice
        legend={t('filterLabel')}
        name={`${uid}-view`}
        options={VIEWS.map((v) => ({ value: v, label: t(`view_${v}`) }))}
        value={view}
        onChange={(v) => {
          track('click', { id: `admin_signups_view_${v}`, path: window.location.pathname });
          setView(v);
        }}
        className="mt-4"
      />
      <AttemptList key={view} view={view} />
    </section>
  );
}

/** One of a few, as a row of buttons. Chosen = filled with ink (no tick, founder 2026-12-13); the radio keeps the state. */
function Choice<T extends string>({
  legend,
  name,
  options,
  value,
  onChange,
  className,
  describedBy,
  invalid,
}: {
  legend: string;
  name: string;
  options: readonly { value: T; label: string }[];
  value: T | null;
  onChange: (value: T) => void;
  className?: string;
  describedBy?: string | undefined;
  invalid?: boolean;
}) {
  return (
    <fieldset className={className} aria-describedby={describedBy}>
      <legend className="text-sm font-bold text-ink">{legend}</legend>
      <div className="mt-2 flex flex-wrap gap-2">
        {options.map((o) => (
          <label
            key={o.value}
            className={`press inline-flex min-h-11 cursor-pointer items-center rounded-button border px-3 text-sm font-bold has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus ${value === o.value ? 'border-ink bg-ink text-surface' : 'border-input-border text-ink hover:bg-pill'}`}
          >
            <input
              type="radio"
              id={`${name}-${o.value}`}
              name={name}
              value={o.value}
              checked={value === o.value}
              aria-invalid={invalid ? true : undefined}
              onChange={() => {
                onChange(o.value);
              }}
              className="sr-only"
            />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function AttemptList({ view }: { view: CodeAttemptView }) {
  const t = useTranslations('adminSignups');
  const locale = useLocale();
  const uid = useId();
  const fetchPage = useCallback(
    (cursor: string | null) => fetchCodeAttempts(locale, view, cursor),
    [locale, view],
  );
  const { items, loading, error, next, reload, loadMore } = useApiList(fetchPage);
  const now = useNow(60_000);
  const [open, setOpen] = useState<string | null>(null);
  const [said, setSaid] = useState<'done_called' | 'done_sorted' | 'stale' | null>(null);

  /** The marked line may have left the list, so the result is said and focused outside of it. */
  async function settled(result: 'done_called' | 'done_sorted' | 'stale') {
    setOpen(null);
    setSaid(result);
    await reload();
    nextFrame(() => document.getElementById(`${uid}-result`)?.focus());
  }

  return (
    <>
      <p id={`${uid}-result`} tabIndex={-1} role="status" className="mt-4 text-sm font-bold text-ink">
        {said ? t(said) : loading || error ? '' : t('results', { count: items.length })}
      </p>
      <ApiListState
        loading={loading}
        error={error}
        count={items.length}
        empty={
          <div className="mt-3">
            {view === 'unfinished' ? (
              <EmptyState title={t('empty_unfinished')} hint={t('empty_unfinishedHint')} />
            ) : (
              <EmptyState title={t('empty_all')} />
            )}
          </div>
        }
        onRetry={() => void reload()}
      />
      {items.length > 0 ? (
        <ul className="mt-3 space-y-3">
          {items.map((a) => (
            <Attempt
              key={a.id}
              a={a}
              recent={a.status !== 'finished' && now - Date.parse(a.lastEventAt) < STILL_TRYING_MS}
              open={open === a.id}
              onOpen={() => {
                setSaid(null);
                setOpen(a.id);
              }}
              onClose={() => {
                setOpen(null);
              }}
              onSettled={settled}
            />
          ))}
        </ul>
      ) : null}
      <LoadMore show={next !== null} onClick={() => void loadMore()} />
    </>
  );
}

function Attempt({
  a,
  recent,
  open,
  onOpen,
  onClose,
  onSettled,
}: {
  a: CodeAttempt;
  recent: boolean;
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  onSettled: (result: 'done_called' | 'done_sorted' | 'stale') => Promise<void>;
}) {
  const t = useTranslations('adminSignups');
  const locale = useLocale();
  const id = `signup-${a.id}`;
  const number = a.phone === null ? null : spoken(a.phone);
  const when = (iso: string) => formatDateTimeIst(iso, locale);
  const failed = a.failCode !== null && a.status !== 'confirmed' && a.status !== 'finished';
  return (
    <li className="rounded-tile border border-line-card p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <p id={`${id}-who`} className="font-heading text-base font-extrabold text-ink tabular-nums">
          {number === null ? (
            '—'
          ) : a.phoneMasked ? (
            <span translate="no">{number}</span>
          ) : (
            <a
              href={`tel:${a.phone ?? ''}`}
              data-track="admin_signups_call"
              translate="no"
              aria-label={t('call', { phone: number })}
              className="inline-flex min-h-11 items-center underline underline-offset-4"
            >
              {number}
            </a>
          )}
        </p>
        <StatusBadge tone={TONE[a.status]}>{t(`status_${a.status}`)}</StatusBadge>
      </div>
      <ul role="list" className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-muted">
        <li>{t(`kind_${a.kind}`)}</li>
        <li>{t('asked', { when: when(a.requestedAt) })}</li>
        <li>{t(`device_${a.deviceKind}`)}</li>
        <li>{t(`language_${a.language}`)}</li>
        <li>{t(`account_${a.account}`)}</li>
      </ul>
      {/* Facts of the record stand in a div: the console folds long paragraphs away (`admin-ia/calm.ts`). */}
      {failed ? (
        <div className="mt-2 text-ink">
          {t(`reason_${codeAttemptReason(a.failCode ?? '')}`)}{' '}
          <code lang="en" className="text-xs break-all text-muted">
            {a.failCode}
          </code>
        </div>
      ) : null}
      {a.requestCount > 1 || a.wrongCodeCount > 0 ? (
        <ul role="list" className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-muted">
          {a.requestCount > 1 ? <li>{t('askedTimes', { count: a.requestCount })}</li> : null}
          {a.wrongCodeCount > 0 ? <li>{t('wrongTimes', { count: a.wrongCodeCount })}</li> : null}
        </ul>
      ) : null}
      {a.phoneMasked ? <p className="mt-1 text-muted">{t('masked')}</p> : null}
      {recent ? <p className="mt-1 font-bold text-ink">{t('recent')}</p> : null}
      {a.mark && a.markNote && a.markedAt ? (
        <div className="mt-2 text-ink">
          <strong>{t('marked', { mark: t(`mark_${a.mark}`), note: t(`note_${a.markNote}`) })}</strong>{' '}
          <span className="text-muted">
            <span data-user-content>{a.markedBy ?? t('somebody')}</span>, {when(a.markedAt)}
          </span>
        </div>
      ) : a.earlierMark ? (
        <div className="mt-2 font-bold text-ink">
          {t('earlier', {
            mark: t(`mark_${a.earlierMark.mark}`),
            note: t(`note_${a.earlierMark.note}`),
            at: when(a.earlierMark.at),
          })}
        </div>
      ) : null}
      {/* Somebody who is in needs no call. */}
      {a.status === 'finished' ? null : open ? (
        <MarkForm a={a} id={id} onClose={onClose} onSettled={onSettled} />
      ) : (
        <button
          type="button"
          id={`${id}-open`}
          data-disclosure-trigger={id}
          aria-describedby={`${id}-who`}
          className={`${portalQuiet} mt-3`}
          onClick={() => {
            onOpen();
            nextFrame(() => document.getElementById(`${id}-mark-${a.mark ?? 'called'}`)?.focus());
          }}
        >
          {t(a.mark ? 'changeMark' : 'openMark')}
        </button>
      )}
    </li>
  );
}

function MarkForm({
  a,
  id,
  onClose,
  onSettled,
}: {
  a: CodeAttempt;
  id: string;
  onClose: () => void;
  onSettled: (result: 'done_called' | 'done_sorted' | 'stale') => Promise<void>;
}) {
  const t = useTranslations('adminSignups');
  const locale = useLocale();
  const [mark, setMark] = useState<CodeAttemptMark | null>(null);
  const [note, setNote] = useState<CodeAttemptNote | ''>('');
  const [error, setError] = useState<'errMark' | 'errNote' | { code: string } | null>(null);
  const [saving, setSaving] = useState(false);

  async function save(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (saving) return;
    if (!mark || !note) {
      setError(mark ? 'errNote' : 'errMark');
      nextFrame(() => document.getElementById(mark ? `${id}-note` : `${id}-mark-called`)?.focus());
      return;
    }
    setError(null);
    setSaving(true);
    const res = await markCodeAttempt(locale, a.id, { markVersion: a.markVersion, mark, note });
    if (!res.ok && res.code !== 'STALE_MARK') {
      setSaving(false);
      setError({ code: res.code });
      return;
    }
    if (res.ok) track('click', { id: `admin_signups_marked_${mark}`, path: window.location.pathname });
    await onSettled(res.ok ? `done_${mark}` : 'stale');
  }

  const errorId = `${id}-error`;
  return (
    <form
      noValidate
      onSubmit={(e) => void save(e)}
      aria-labelledby={`${id}-who`}
      className="mt-3 rounded-tile bg-surface-alt p-3"
    >
      <div className="grid gap-3 min-[600px]:grid-cols-2">
        <div>
          <Choice
            legend={t('formTitle')}
            name={`${id}-mark`}
            options={CODE_ATTEMPT_MARKS.map((m) => ({ value: m, label: t(`mark_${m}`) }))}
            value={mark}
            onChange={setMark}
            invalid={error === 'errMark'}
            describedBy={error === 'errMark' ? `${errorId} ${id}-hint` : `${id}-hint`}
          />
          <p id={`${id}-hint`} className="mt-2 text-xs text-muted">
            {t('sortedHint')}
          </p>
        </div>
        <div>
          <label htmlFor={`${id}-note`} className="block text-sm font-bold text-ink">
            {t('noteLabel')}
          </label>
          <select
            id={`${id}-note`}
            value={note}
            onChange={(e) => {
              setNote(e.target.value as CodeAttemptNote | '');
            }}
            aria-invalid={error === 'errNote' || undefined}
            aria-describedby={error === 'errNote' ? errorId : undefined}
            className={portalField}
          >
            <option value="">{t('choose')}</option>
            {CODE_ATTEMPT_NOTES.map((n) => (
              <option key={n} value={n}>
                {t(`note_${n}`)}
              </option>
            ))}
          </select>
        </div>
      </div>
      {typeof error === 'string' ? (
        <p id={errorId} role="alert" className="mt-2 font-bold text-error">
          {t(error)}
        </p>
      ) : error ? (
        <div className="mt-2">
          <ApiError code={error.code} />
        </div>
      ) : null}
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="submit" aria-disabled={saving || undefined} className={portalPrimary}>
          {t(saving ? 'saving' : 'save')}
        </button>
        <button
          type="button"
          data-panel-cancel={id}
          className={portalQuiet}
          onClick={() => {
            onClose();
            nextFrame(() => document.getElementById(`${id}-open`)?.focus());
          }}
        >
          {t('cancel')}
        </button>
      </div>
    </form>
  );
}
