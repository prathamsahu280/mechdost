'use client';

import { useLocale } from 'next-intl';
import { useId, useState } from 'react';
import { TakedownCandidatesDto, type TakedownCandidateRow } from '@mechdost/shared/ustaad/dto/moderation';
import { adminApi } from '@/lib/admin-api';
import { track } from '@/lib/analytics';
import { portalField, portalQuiet } from '../portal-styles';
import { labelClass, useConsoleT, useErrorText, useFormatWhen } from './console-common';

export type PickedItem = TakedownCandidateRow;

/**
 * SIM-B12: the takedown form's item picker. Staff type the author's handle or words from the text, read the matches
 * (masked snippet, author, date) and choose one; nobody pastes a 36-character id. A message is found by its sender
 * only (its text stays behind the audited thread read). The chosen item is shown in words with a way to change it.
 */
export function TakedownPicker({
  type,
  picked,
  invalid,
  inputId,
  onPick,
}: {
  type: string;
  picked: PickedItem | null;
  invalid: boolean;
  inputId: string;
  onPick: (item: PickedItem | null) => void;
}) {
  const c = useConsoleT();
  const locale = useLocale();
  const errorText = useErrorText();
  const when = useFormatWhen();
  const id = useId();
  const [q, setQ] = useState('');
  const [items, setItems] = useState<TakedownCandidateRow[] | null>(null);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function search() {
    const term = q.trim();
    if (term.length < 2) {
      setMessage({ tone: 'error', text: c('td_find_hint') });
      document.getElementById(inputId)?.focus();
      return;
    }
    setBusy(true);
    const res = await adminApi(
      locale,
      `/admin/ustaad/moderation/takedown-items?type=${encodeURIComponent(type)}&q=${encodeURIComponent(term)}`,
      TakedownCandidatesDto,
    );
    setBusy(false);
    track('admin_ustaad_console_action', { action: 'takedown_search', outcome: res.ok ? 'ok' : 'refused' });
    if (!res.ok) {
      setMessage({ tone: 'error', text: errorText(res.code) });
      return;
    }
    setItems(res.data.items);
    setMessage({
      tone: 'ok',
      text: res.data.items.length === 0 ? c('td_none') : c('td_found', { count: res.data.items.length }),
    });
  }

  if (picked) {
    return (
      <div className="space-y-2 tab:col-span-2">
        <p className={labelClass}>{c('td_find')}</p>
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-tile bg-pill p-3">
          <p className="min-w-0 text-sm text-ink">
            <span className="font-bold">{c('td_picked')} </span>
            <span className="break-words" data-user-content>
              {picked.snippet ?? `@${picked.authorHandle}`}
            </span>
            <span className="block text-xs text-muted">
              {c('td_by', { handle: picked.authorHandle })} · {when(picked.createdAt)}
            </span>
          </p>
          <button
            type="button"
            className={portalQuiet}
            onClick={() => {
              onPick(null);
              setItems(null);
              setMessage(null);
            }}
          >
            {c('td_change')}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2 tab:col-span-2">
      <label htmlFor={inputId} className="block space-y-1">
        <span className={labelClass}>{c('td_find')}</span>
      </label>
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-56 flex-1">
          <input
            id={inputId}
            className={portalField}
            value={q}
            aria-invalid={invalid ? true : undefined}
            aria-describedby={`${id}-hint ${id}-status`}
            autoComplete="off"
            spellCheck={false}
            maxLength={60}
            onChange={(e) => {
              setQ(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void search();
              }
            }}
          />
          <span id={`${id}-hint`} className="mt-1 block text-xs text-muted">
            {c('td_find_hint')}
          </span>
        </div>
        <button type="button" aria-disabled={busy} className={portalQuiet} onClick={() => void search()}>
          {c('td_search_btn')}
        </button>
      </div>
      {type === 'message' ? <p className="text-xs text-muted">{c('td_message_note')}</p> : null}
      <p
        id={`${id}-status`}
        role={message?.tone === 'error' ? 'alert' : 'status'}
        className={`text-sm ${message?.tone === 'error' ? 'font-bold text-error' : 'text-muted'}`}
      >
        {message?.text}
      </p>
      {items && items.length > 0 ? (
        <ul
          aria-label={c('td_results')}
          className="divide-y divide-line rounded-tile border border-line-card"
        >
          {items.map((item) => (
            <li key={item.targetId} className="flex flex-wrap items-center justify-between gap-2 p-3">
              <p className="min-w-0 text-sm text-ink">
                <span className="block break-words" data-user-content>
                  {item.snippet ?? `@${item.authorHandle}`}
                </span>
                <span className="block text-xs text-muted">
                  {c('td_by', { handle: item.authorHandle })} · {when(item.createdAt)}
                </span>
              </p>
              <button
                type="button"
                className={portalQuiet}
                onClick={() => {
                  track('admin_ustaad_console_action', { action: 'takedown_pick', outcome: 'ok' });
                  onPick(item);
                  setMessage(null);
                }}
              >
                {c('td_pick')}
                <span className="sr-only" data-user-content>
                  {' '}
                  {item.snippet ?? `@${item.authorHandle}`}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
