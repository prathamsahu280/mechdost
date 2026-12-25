'use client';

import { useLocale, useTranslations } from 'next-intl';
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type SyntheticEvent,
} from 'react';
import {
  AdminChatbotView,
  FAQ_TOPICS,
  REPLY_STYLES,
  type AdminFaqDto,
  type AdminSuggestionDto,
  type ReplyStyle,
} from '@mechdost/shared/assistant';
import { adminApi, type ResponseSchema } from '@/lib/admin-api';
import {
  EDITOR_LIMITS,
  editorFromFaq,
  editorFromNote,
  editorFromSuggestion,
  editorToEntry,
  emptyEditor,
  entryFromFaq,
  faqMatchesSearch,
  firstPhrasing,
  formatCost,
  formatCount,
  formatMicroPaise,
  freeSharePercent,
  noteToEntry,
  type EditorResult,
  type EditorState,
} from '@/lib/admin-ai-view';
import type { BadgeTone } from '@/lib/admin-status-tone';
import { ApiError } from './api-list-state';
import { CHATBOT_TABS } from './admin-ia/section-parts';
import { useTabParam } from './admin-ia/sub-sections';
import { AdminHeaderActions } from './admin-page-header';
import { portalField, portalPrimary, portalQuiet } from './portal-styles';
import { AdminSkeleton, EmptyState, StatusBadge, adminCard } from './admin-ui';

type State =
  { kind: 'loading' } | { kind: 'failed'; code: string } | { kind: 'ready'; data: AdminChatbotView };
type Tab = (typeof CHATBOT_TABS)[number];
type Edit =
  | { kind: 'suggestion'; id: string }
  | { kind: 'faq'; id: string }
  | { kind: 'new'; entryKind: 'faq' | 'note' }
  | null;
type Notice = { kind: 'ok' | 'error'; text: string } | null;

/** The write answers carry nothing the screen needs: it reloads the list instead. */
const AnyBody: ResponseSchema<unknown> = { safeParse: (data) => ({ success: true, data }) };

const busyClass = 'aria-disabled:cursor-wait aria-disabled:opacity-60';
const SOURCE_TONE: Record<AdminFaqDto['source'], BadgeTone> = {
  seed: 'neutral',
  admin: 'info',
  suggestion: 'accent',
  auto: 'muted',
};

/**
 * Admin → Chatbot (founder 2026-12-01; spec 08, docs/research/assistant-chatbot.md): how much of the assistant is
 * answered free, the suggestions mined from real questions (approve in an inline editor, or dismiss), the answer list
 * with its switches and the notes given to the model. One list call (`suggestions=all`); every write reloads it, and a
 * 409 (someone changed it meanwhile) says so and reloads. Super admins only (`assistant:manage`).
 */
/** Focus an element once React has painted the change that shows it. */
function focusAfterFrame(ref: { current: HTMLElement | null }) {
  requestAnimationFrame(() => ref.current?.focus());
}

/** The language of each reply style's text (Hinglish is Hindi in Latin script); content fields carry it. */
const STYLE_LANG = { en: 'en', hi: 'hi', hinglish: 'hi-Latn' } as const;

export function AdminChatbotApi() {
  const t = useTranslations('adminChatbot');
  const tp = useTranslations('portal');
  const locale = useLocale();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [chosen, setTab] = useTabParam(CHATBOT_TABS);
  const tab: Tab = chosen ?? 'suggestions';
  const [edit, setEdit] = useState<Edit>(null);
  const [notice, setNotice] = useState<Notice>(null);
  // After an editor closes its controls are gone: focus moves to the message that says what happened (WCAG 2.4.3).
  const statusRef = useRef<HTMLParagraphElement>(null);
  const alertRef = useRef<HTMLParagraphElement>(null);
  const [retrying, setRetrying] = useState(false);
  const [busy, setBusy] = useState(false);
  const tabRefs = useRef<Partial<Record<Tab, HTMLButtonElement | null>>>({});

  const load = useCallback(async () => {
    const res = await adminApi(locale, '/admin/assistant?suggestions=all', AdminChatbotView);
    setState(res.ok ? { kind: 'ready', data: res.data } : { kind: 'failed', code: res.code });
  }, [locale]);

  useEffect(() => {
    void load();
  }, [load]);
  // Another tab, by a click or by the address (the search): an editor of the tab before closes.
  useEffect(() => {
    setEdit(null);
  }, [tab]);

  /** One write: reloads the list on success and on a stale version; returns the error text, or null when done. */
  const write = useCallback(
    async (
      path: string,
      method: 'POST' | 'PUT',
      body: unknown,
      done: string,
      notify = false,
    ): Promise<string | null> => {
      if (busy) return null;
      setBusy(true);
      const res = await adminApi(locale, path, AnyBody, { method, body });
      setBusy(false);
      if (res.ok) {
        setEdit(null);
        setNotice({ kind: 'ok', text: done });
        await load();
        if (!notify) focusAfterFrame(statusRef);
        return null;
      }
      if (res.status === 409) {
        setEdit(null);
        setNotice({ kind: 'error', text: t('err_stale') });
        await load();
        focusAfterFrame(alertRef);
        return t('err_stale');
      }
      if (notify) setNotice({ kind: 'error', text: t('err_save') });
      return t('err_save');
    },
    [busy, load, locale, t],
  );

  const onTabKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = CHATBOT_TABS.indexOf(tab);
    const next =
      e.key === 'ArrowRight'
        ? CHATBOT_TABS[(i + 1) % CHATBOT_TABS.length]
        : e.key === 'ArrowLeft'
          ? CHATBOT_TABS[(i + CHATBOT_TABS.length - 1) % CHATBOT_TABS.length]
          : null;
    if (!next) return;
    e.preventDefault();
    setTab(next);
    tabRefs.current[next]?.focus();
  };

  if (state.kind === 'loading') {
    return (
      <div aria-busy="true">
        <AdminSkeleton rows={4} rowClass="h-24" label={t('loading')} />
      </div>
    );
  }
  if (state.kind === 'failed') {
    return (
      <div className={`${adminCard} flex flex-wrap items-center gap-3`}>
        <ApiError code={state.code} />
        <button
          type="button"
          aria-disabled={retrying}
          onClick={() => {
            if (retrying) return;
            setRetrying(true);
            void load().finally(() => {
              setRetrying(false);
            });
          }}
          className={`${portalQuiet} ${busyClass}`}
        >
          {tp('api_retry')}
        </button>
      </div>
    );
  }

  const { data } = state;
  const pending = data.suggestions.filter((s) => s.status === 'pending');
  const auto = data.suggestions.filter((s) => s.status === 'auto_published');
  const answers = data.faqs.filter((f) => f.kind === 'faq');
  const notes = data.faqs.filter((f) => f.kind === 'note');
  const counts: Record<Tab, number> = {
    suggestions: pending.length,
    answers: answers.length,
    notes: notes.length,
  };

  return (
    <div className="space-y-4">
      {tab !== 'suggestions' ? (
        <AdminHeaderActions>
          <button
            type="button"
            data-track="admin_chatbot_add"
            onClick={() => {
              setNotice(null);
              setEdit({ kind: 'new', entryKind: tab === 'notes' ? 'note' : 'faq' });
            }}
            className={portalPrimary}
          >
            {tab === 'notes' ? t('add_note') : t('add_answer')}
          </button>
        </AdminHeaderActions>
      ) : null}

      <Stats stats={data.stats} locale={locale} />

      <p ref={statusRef} tabIndex={-1} role="status" className="min-h-5 text-sm font-bold text-ink">
        {notice?.kind === 'ok' ? notice.text : ''}
      </p>
      {notice?.kind === 'error' ? (
        <p ref={alertRef} tabIndex={-1} role="alert" className="text-sm font-bold text-error">
          {notice.text}
        </p>
      ) : null}

      <div role="tablist" aria-label={t('tabs_label')} onKeyDown={onTabKey} className="flex flex-wrap gap-2">
        {CHATBOT_TABS.map((k) => (
          <button
            key={k}
            ref={(el) => {
              tabRefs.current[k] = el;
            }}
            type="button"
            role="tab"
            id={`chatbot-tab-${k}`}
            aria-selected={tab === k}
            aria-controls={`chatbot-panel-${k}`}
            tabIndex={tab === k ? 0 : -1}
            data-track="admin_chatbot_tab"
            onClick={() => {
              setTab(k);
            }}
            className={`${portalQuiet} aria-selected:border-accent-button aria-selected:bg-accent-soft aria-selected:text-accent-soft-text`}
          >
            {t(`tab_${k}`)} ({formatCount(counts[k], locale)})
          </button>
        ))}
      </div>

      <div
        role="tabpanel"
        id={`chatbot-panel-${tab}`}
        aria-labelledby={`chatbot-tab-${tab}`}
        className="space-y-3"
      >
        {tab === 'suggestions' ? (
          <SuggestionsTab
            pending={pending}
            auto={auto}
            edit={edit}
            setEdit={setEdit}
            busy={busy}
            write={write}
            locale={locale}
          />
        ) : null}
        {tab === 'answers' ? (
          <AnswersTab
            faqs={answers}
            flagged={data.stats.flaggedFaqIds}
            edit={edit}
            setEdit={setEdit}
            busy={busy}
            write={write}
            locale={locale}
          />
        ) : null}
        {tab === 'notes' ? (
          <NotesTab notes={notes} edit={edit} setEdit={setEdit} busy={busy} write={write} />
        ) : null}
      </div>
    </div>
  );
}

/** `notify`: a one-tap action (switch, dismiss) with no form to show its error, so a failure becomes the notice. */
type Write = (
  path: string,
  method: 'POST' | 'PUT',
  body: unknown,
  done: string,
  notify?: boolean,
) => Promise<string | null>;

function Stats({ stats, locale }: { stats: AdminChatbotView['stats']; locale: string }) {
  const t = useTranslations('adminChatbot');
  const percent = freeSharePercent(stats.freeAnswers, stats.aiAnswers);
  const n = (v: number) => formatCount(v, locale);
  return (
    <section aria-label={t('stats_title', { days: stats.days })}>
      <p className="mb-2 text-sm text-muted">{t('stats_title', { days: stats.days })}</p>
      <div className="grid grid-cols-2 gap-3 desk:grid-cols-5">
        <Stat
          label={t('stat_free')}
          value={percent === null ? t('stat_free_none') : t('stat_free_value', { percent })}
          hint={
            percent === null
              ? null
              : t('stat_free_hint', { free: n(stats.freeAnswers), ai: n(stats.aiAnswers) })
          }
        />
        <Stat label={t('stat_saved')} value={formatCost(stats.savedPaise)} hint={t('stat_saved_hint')} />
        <Stat label={t('stat_cost')} value={formatCost(stats.aiCostPaise)} hint={null} />
        <Stat label={t('stat_pending')} value={n(stats.pendingSuggestions)} hint={null} />
        <Stat label={t('stat_votes')} value={`${n(stats.votesUp)} / ${n(stats.votesDown)}`} hint={null} />
      </div>
    </section>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint: string | null }) {
  return (
    <div className={`${adminCard} min-w-0`}>
      <p className="text-sm font-bold text-muted">{label}</p>
      <p className="mt-1 font-heading text-xl font-extrabold text-ink tabular-nums [overflow-wrap:anywhere]">
        {value}
      </p>
      {hint ? <p className="mt-1 text-xs text-muted">{hint}</p> : null}
    </div>
  );
}

// ── Suggestions ─────────────────────────────────────────────────────────────────────────────────────────────────

function SuggestionsTab({
  pending,
  auto,
  edit,
  setEdit,
  busy,
  write,
  locale,
}: {
  pending: AdminSuggestionDto[];
  auto: AdminSuggestionDto[];
  edit: Edit;
  setEdit: (e: Edit) => void;
  busy: boolean;
  write: Write;
  locale: string;
}) {
  const t = useTranslations('adminChatbot');
  return (
    <>
      {pending.length === 0 ? (
        <EmptyState title={t('sug_empty_title')} hint={t('sug_empty_body')} />
      ) : (
        <ul className="space-y-3">
          {pending.map((s) => (
            <li key={s.id}>
              <SuggestionCard
                s={s}
                editing={edit?.kind === 'suggestion' && edit.id === s.id}
                onEdit={() => {
                  setEdit({ kind: 'suggestion', id: s.id });
                }}
                onCancel={() => {
                  setEdit(null);
                }}
                busy={busy}
                write={write}
                locale={locale}
              />
            </li>
          ))}
        </ul>
      )}
      {auto.length > 0 ? (
        <section className="space-y-2" aria-labelledby="chatbot-auto-h">
          <h3 id="chatbot-auto-h" className="font-heading text-base font-extrabold text-ink">
            {t('auto_title')}
          </h3>
          <p className="text-sm text-muted">{t('auto_hint')}</p>
          <ul className="space-y-3">
            {auto.map((s) => (
              <li key={s.id}>
                <SuggestionCard
                  s={s}
                  editing={false}
                  onEdit={() => undefined}
                  onCancel={() => undefined}
                  busy={busy}
                  write={write}
                  locale={locale}
                />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}

function SuggestionCard({
  s,
  editing,
  onEdit,
  onCancel,
  busy,
  write,
  locale,
}: {
  s: AdminSuggestionDto;
  editing: boolean;
  onEdit: () => void;
  onCancel: () => void;
  busy: boolean;
  write: Write;
  locale: string;
}) {
  const t = useTranslations('adminChatbot');
  const open = s.status === 'pending';
  return (
    <article className={`${adminCard} min-w-0`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h4
          className="min-w-0 font-heading text-base font-extrabold text-ink [overflow-wrap:anywhere]"
          data-user-content
        >
          {s.canonicalQuestion}
        </h4>
        <div className="flex flex-wrap gap-2">
          {s.status === 'auto_published' ? <StatusBadge tone="muted">{t('sug_auto')}</StatusBadge> : null}
          <StatusBadge tone={s.consistent ? 'success' : 'warning'}>
            {s.consistent ? t('sug_consistent') : t('sug_inconsistent')}
          </StatusBadge>
        </div>
      </div>
      <p className="mt-1 text-sm text-muted tabular-nums">
        {t('sug_asked', { count: s.occurrences })} ·{' '}
        {t('sug_cost', { cost: formatMicroPaise(s.avgCostMicroPaise) })}
        {s.downVotes > 0 ? ` · ${t('sug_down', { count: s.downVotes })}` : ''}
      </p>

      <dl className="mt-3 space-y-2 text-sm">
        {REPLY_STYLES.map((style) => (
          <div key={style}>
            <dt className="font-bold text-ink">
              {t('sug_answer')} · {t(`style_${style}`)}
            </dt>
            <dd className="text-ink" lang={STYLE_LANG[style]} data-user-content>
              {s.answer[style] || <span className="text-muted">{t('sug_no_answer')}</span>}
            </dd>
          </div>
        ))}
      </dl>

      {REPLY_STYLES.some((st) => s.variants[st].length > 0) ? (
        <details className="mt-2 text-sm">
          <summary className="inline-flex min-h-11 cursor-pointer items-center rounded-button font-bold text-ink focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus">
            {t('sug_variants')}
          </summary>
          <ul className="list-disc space-y-1 pl-5 text-muted" data-user-content>
            {REPLY_STYLES.flatMap((st) => s.variants[st].map((v) => ({ st, v }))).map(({ st, v }) => (
              <li key={`${st}-${v}`}>{v}</li>
            ))}
          </ul>
        </details>
      ) : null}

      {open && !editing ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            data-track="admin_chatbot_approve_open"
            onClick={onEdit}
            className={portalPrimary}
          >
            {t('approve')}
            <span className="sr-only" data-user-content>
              {' '}
              {s.canonicalQuestion}
            </span>
          </button>
          <button
            type="button"
            data-track="admin_chatbot_dismiss"
            aria-disabled={busy}
            onClick={() => {
              void write(
                `/admin/assistant/suggestions/${s.id}/dismiss`,
                'POST',
                { expectedVersion: s.version },
                t('dismissed_done'),
                true,
              );
            }}
            className={`${portalQuiet} ${busyClass}`}
          >
            {t('dismiss')}
            <span className="sr-only" data-user-content>
              {' '}
              {s.canonicalQuestion}
            </span>
          </button>
        </div>
      ) : null}

      {editing ? (
        <EntryEditor
          title={t('ed_title_approve')}
          initial={editorFromSuggestion(s)}
          mode="faq"
          submitLabel={t('approve')}
          onCancel={onCancel}
          onSubmit={(entry) =>
            write(
              `/admin/assistant/suggestions/${s.id}/approve`,
              'POST',
              { entry, expectedVersion: s.version },
              t('approved_done'),
            )
          }
          locale={locale}
        />
      ) : null}
    </article>
  );
}

// ── Answers ─────────────────────────────────────────────────────────────────────────────────────────────────────

function AnswersTab({
  faqs,
  flagged,
  edit,
  setEdit,
  busy,
  write,
  locale,
}: {
  faqs: AdminFaqDto[];
  flagged: string[];
  edit: Edit;
  setEdit: (e: Edit) => void;
  busy: boolean;
  write: Write;
  locale: string;
}) {
  const t = useTranslations('adminChatbot');
  const [q, setQ] = useState('');
  const [topic, setTopic] = useState('');
  const searchId = useId();
  const topicId = useId();
  const shown = useMemo(
    () => faqs.filter((f) => (topic === '' || f.topic === topic) && faqMatchesSearch(f, q)),
    [faqs, topic, q],
  );
  const adding = edit?.kind === 'new' && edit.entryKind === 'faq';

  return (
    <>
      {adding ? (
        <div className={adminCard}>
          <EntryEditor
            title={t('ed_title_new')}
            initial={emptyEditor()}
            mode="faq"
            submitLabel={t('save')}
            onCancel={() => {
              setEdit(null);
            }}
            onSubmit={(entry) => write('/admin/assistant/faqs', 'POST', { kind: 'faq', entry }, t('saved'))}
            locale={locale}
          />
        </div>
      ) : null}

      {faqs.length === 0 && !adding ? (
        <EmptyState title={t('ans_empty_title')} hint={t('ans_empty_body')} />
      ) : null}

      {faqs.length > 0 ? (
        <>
          <div className="grid gap-3 tab:grid-cols-[1fr_14rem]">
            <div>
              <label htmlFor={searchId} className="text-sm font-bold text-ink">
                {t('search_label')}
              </label>
              <input
                id={searchId}
                type="search"
                value={q}
                placeholder={t('search_ph')}
                onChange={(e) => {
                  setQ(e.target.value);
                }}
                className={portalField}
              />
            </div>
            <div>
              <label htmlFor={topicId} className="text-sm font-bold text-ink">
                {t('topic_filter')}
              </label>
              <select
                id={topicId}
                value={topic}
                onChange={(e) => {
                  setTopic(e.target.value);
                }}
                className={portalField}
              >
                <option value="">{t('topic_all')}</option>
                {FAQ_TOPICS.map((k) => (
                  <option key={k} value={k}>
                    {t(`topic_${k}`)}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <p role="status" className="text-sm text-muted">
            {t('ans_count', { count: shown.length })}
          </p>
          {shown.length === 0 ? (
            <EmptyState
              title={t('ans_none_found')}
              action={
                <button
                  type="button"
                  onClick={() => {
                    setQ('');
                    setTopic('');
                  }}
                  className={portalQuiet}
                >
                  {t('ans_clear')}
                </button>
              }
            />
          ) : (
            <ul className="space-y-3">
              {shown.map((f) => (
                <li key={f.id}>
                  <FaqRow
                    f={f}
                    flagged={flagged.includes(f.id)}
                    editing={edit?.kind === 'faq' && edit.id === f.id}
                    onEdit={() => {
                      setEdit({ kind: 'faq', id: f.id });
                    }}
                    onCancel={() => {
                      setEdit(null);
                    }}
                    busy={busy}
                    write={write}
                    locale={locale}
                  />
                </li>
              ))}
            </ul>
          )}
        </>
      ) : null}
    </>
  );
}

function FaqRow({
  f,
  flagged,
  editing,
  onEdit,
  onCancel,
  busy,
  write,
  locale,
}: {
  f: AdminFaqDto;
  flagged: boolean;
  editing: boolean;
  onEdit: () => void;
  onCancel: () => void;
  busy: boolean;
  write: Write;
  locale: string;
}) {
  const t = useTranslations('adminChatbot');
  const name = firstPhrasing(f, locale);
  const answer = (locale === 'hi' ? f.answer.hi : f.answer.en) || f.answer.en;
  return (
    <article className={`${adminCard} min-w-0`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <h4
            className="font-heading text-base font-extrabold text-ink [overflow-wrap:anywhere]"
            data-user-content
          >
            {name}
          </h4>
          <p className="mt-1 line-clamp-2 text-sm text-muted" data-user-content>
            {answer}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <StatusBadge tone="neutral">{t(`topic_${f.topic}`)}</StatusBadge>
            <StatusBadge tone={SOURCE_TONE[f.source]}>{t(`source_${f.source}`)}</StatusBadge>
            {flagged ? <StatusBadge tone="danger">{t('flagged')}</StatusBadge> : null}
            {!f.active ? <StatusBadge tone="muted">{t('inactive')}</StatusBadge> : null}
          </div>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            role="switch"
            aria-checked={f.active}
            aria-disabled={busy}
            aria-label={t('active_switch', { name })}
            data-user-content
            data-track="admin_chatbot_toggle"
            onClick={() => {
              void write(
                `/admin/assistant/faqs/${f.id}`,
                'PUT',
                { entry: entryFromFaq(f, { active: !f.active }), expectedVersion: f.version },
                t('saved'),
                true,
              );
            }}
            className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-button focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus ${busyClass}`}
          >
            <span
              aria-hidden="true"
              className={`flex h-6 w-11 items-center rounded-pill border border-input-border p-0.5 ${f.active ? 'justify-end bg-success' : 'justify-start bg-pill'}`}
            >
              <span className="h-4 w-4 rounded-pill bg-surface ring-1 ring-input-border" />
            </span>
          </button>
          {!editing ? (
            <button type="button" data-track="admin_chatbot_edit" onClick={onEdit} className={portalQuiet}>
              {t('edit')}
              <span className="sr-only" data-user-content>
                {' '}
                {name}
              </span>
            </button>
          ) : null}
        </div>
      </div>
      {editing ? (
        <EntryEditor
          title={t('ed_title_edit')}
          initial={editorFromFaq(f)}
          mode="faq"
          submitLabel={t('save')}
          onCancel={onCancel}
          onSubmit={(entry) =>
            write(`/admin/assistant/faqs/${f.id}`, 'PUT', { entry, expectedVersion: f.version }, t('saved'))
          }
          locale={locale}
        />
      ) : null}
    </article>
  );
}

// ── Notes ───────────────────────────────────────────────────────────────────────────────────────────────────────

function NotesTab({
  notes,
  edit,
  setEdit,
  busy,
  write,
}: {
  notes: AdminFaqDto[];
  edit: Edit;
  setEdit: (e: Edit) => void;
  busy: boolean;
  write: Write;
}) {
  const t = useTranslations('adminChatbot');
  const adding = edit?.kind === 'new' && edit.entryKind === 'note';
  return (
    <>
      <p className="text-sm text-muted">{t('notes_lead')}</p>
      {adding ? (
        <div className={adminCard}>
          <EntryEditor
            title={t('ed_title_note')}
            initial={editorFromNote(null)}
            mode="note"
            submitLabel={t('save')}
            onCancel={() => {
              setEdit(null);
            }}
            onSubmit={(entry) => write('/admin/assistant/faqs', 'POST', { kind: 'note', entry }, t('saved'))}
            locale="en"
          />
        </div>
      ) : null}
      {notes.length === 0 && !adding ? (
        <EmptyState title={t('notes_empty_title')} hint={t('notes_empty_body')} />
      ) : null}
      <ul className="space-y-3">
        {notes.map((f) => {
          const editing = edit?.kind === 'faq' && edit.id === f.id;
          return (
            <li key={f.id}>
              <article className={`${adminCard} min-w-0`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <p
                    className="min-w-0 flex-1 basis-64 text-sm text-ink [overflow-wrap:anywhere]"
                    data-user-content
                  >
                    {f.answer.en}
                  </p>
                  <div className="flex items-center gap-3">
                    {!f.active ? <StatusBadge tone="muted">{t('inactive')}</StatusBadge> : null}
                    {!editing ? (
                      <button
                        type="button"
                        data-track="admin_chatbot_edit"
                        aria-disabled={busy}
                        onClick={() => {
                          setEdit({ kind: 'faq', id: f.id });
                        }}
                        className={portalQuiet}
                      >
                        {t('edit')}
                        <span className="sr-only" data-user-content>
                          {' '}
                          {f.answer.en.slice(0, 40)}
                        </span>
                      </button>
                    ) : null}
                  </div>
                </div>
                {editing ? (
                  <EntryEditor
                    title={t('ed_title_note')}
                    initial={editorFromNote(f)}
                    mode="note"
                    submitLabel={t('save')}
                    onCancel={() => {
                      setEdit(null);
                    }}
                    onSubmit={(entry) =>
                      write(
                        `/admin/assistant/faqs/${f.id}`,
                        'PUT',
                        { entry, expectedVersion: f.version },
                        t('saved'),
                      )
                    }
                    locale="en"
                  />
                ) : null}
              </article>
            </li>
          );
        })}
      </ul>
    </>
  );
}

// ── The editor (inline; one at a time) ──────────────────────────────────────────────────────────────────────────

function EntryEditor({
  title,
  initial,
  mode,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  title: string;
  initial: EditorState;
  mode: 'faq' | 'note';
  submitLabel: string;
  onSubmit: (entry: Extract<EditorResult, { ok: true }>['entry']) => Promise<string | null>;
  onCancel: () => void;
  locale: string;
}) {
  const t = useTranslations('adminChatbot');
  const id = useId();
  const [s, setS] = useState<EditorState>(initial);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const firstRef = useRef<HTMLSelectElement & HTMLTextAreaElement>(null);

  useEffect(() => {
    firstRef.current?.focus();
  }, []);

  const label = (field: string): string => {
    if (mode === 'note') return t('note_label');
    const [group, a, b] = field.split('.');
    const style = (b ?? a) as ReplyStyle | undefined;
    const styleName = style && REPLY_STYLES.includes(style) ? t(`style_${style}`) : '';
    if (group === 'phrasings') return t('f_phrasings', { style: styleName });
    if (group === 'answer') return t('f_answer', { style: styleName });
    if (group === 'link') return a === 'label' ? t('f_link_label', { style: styleName }) : t('f_link');
    return t('f_topic');
  };

  const submit = async (e: SyntheticEvent) => {
    e.preventDefault();
    if (saving) return;
    const r = mode === 'note' ? noteToEntry(s.answer.en, s.active) : editorToEntry(s);
    if (!r.ok) {
      setError(
        r.code === 'bad_link'
          ? t('err_bad_link')
          : r.code === 'missing'
            ? t('err_missing', { field: label(r.field) })
            : r.code === 'too_long'
              ? t('err_too_long', { field: label(r.field) })
              : t('err_invalid', { field: label(r.field) }),
      );
      return;
    }
    setSaving(true);
    setError('');
    const problem = await onSubmit(r.entry);
    setSaving(false);
    if (problem) setError(problem);
  };

  const setStyle = (key: 'phrasings' | 'answer' | 'linkLabel', style: ReplyStyle, value: string) => {
    setS((cur) => ({ ...cur, [key]: { ...cur[key], [style]: value } }));
  };

  return (
    <form
      noValidate
      aria-labelledby={`${id}-h`}
      onSubmit={(e) => {
        void submit(e);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !e.nativeEvent.isComposing) onCancel();
      }}
      className="mt-4 space-y-4 border-t border-line-card pt-4"
    >
      <h4 id={`${id}-h`} className="font-heading text-base font-extrabold text-ink">
        {title}
      </h4>

      {mode === 'note' ? (
        <div>
          <label htmlFor={`${id}-note`} className="text-sm font-bold text-ink">
            {t('note_label')}
          </label>
          <textarea
            id={`${id}-note`}
            ref={firstRef}
            rows={4}
            maxLength={EDITOR_LIMITS.answer}
            value={s.answer.en}
            lang="en"
            data-user-content
            aria-describedby={`${id}-note-hint`}
            onChange={(e) => {
              setS((cur) => ({ ...cur, answer: { ...cur.answer, en: e.target.value } }));
            }}
            className={`${portalField} py-2`}
          />
          <p id={`${id}-note-hint`} className="mt-1 text-xs text-muted">
            {t('note_hint', { max: EDITOR_LIMITS.answer })}
          </p>
        </div>
      ) : (
        <>
          <div>
            <label htmlFor={`${id}-topic`} className="text-sm font-bold text-ink">
              {t('f_topic')}
            </label>
            <select
              id={`${id}-topic`}
              value={s.topic}
              onChange={(e) => {
                const next = FAQ_TOPICS.find((k) => k === e.target.value);
                if (next) setS((cur) => ({ ...cur, topic: next }));
              }}
              className={portalField}
            >
              {FAQ_TOPICS.map((k) => (
                <option key={k} value={k}>
                  {t(`topic_${k}`)}
                </option>
              ))}
            </select>
          </div>

          {REPLY_STYLES.map((style, i) => (
            <fieldset key={style} className="min-w-0 space-y-3 rounded-card border border-line-card p-3">
              <legend className="px-1 text-sm font-extrabold text-ink">{t(`style_${style}`)}</legend>
              <div>
                <label htmlFor={`${id}-p-${style}`} className="text-sm font-bold text-ink">
                  {t('f_phrasings', { style: t(`style_${style}`) })}
                </label>
                <textarea
                  id={`${id}-p-${style}`}
                  ref={i === 0 ? firstRef : undefined}
                  rows={4}
                  value={s.phrasings[style]}
                  aria-describedby={`${id}-p-hint`}
                  lang={STYLE_LANG[style]}
                  data-user-content
                  onChange={(e) => {
                    setStyle('phrasings', style, e.target.value);
                  }}
                  className={`${portalField} py-2`}
                />
                {i === 0 ? (
                  <p id={`${id}-p-hint`} className="mt-1 text-xs text-muted">
                    {t('f_phrasings_hint')}
                  </p>
                ) : null}
              </div>
              <div>
                <label htmlFor={`${id}-a-${style}`} className="text-sm font-bold text-ink">
                  {t('f_answer', { style: t(`style_${style}`) })}
                </label>
                <textarea
                  id={`${id}-a-${style}`}
                  rows={4}
                  maxLength={EDITOR_LIMITS.answer}
                  value={s.answer[style]}
                  lang={STYLE_LANG[style]}
                  data-user-content
                  onChange={(e) => {
                    setStyle('answer', style, e.target.value);
                  }}
                  className={`${portalField} py-2`}
                />
              </div>
              <div>
                <label htmlFor={`${id}-l-${style}`} className="text-sm font-bold text-ink">
                  {t('f_link_label', { style: t(`style_${style}`) })}
                </label>
                <input
                  id={`${id}-l-${style}`}
                  type="text"
                  maxLength={EDITOR_LIMITS.label}
                  value={s.linkLabel[style]}
                  lang={STYLE_LANG[style]}
                  data-user-content
                  onChange={(e) => {
                    setStyle('linkLabel', style, e.target.value);
                  }}
                  className={portalField}
                />
              </div>
            </fieldset>
          ))}

          <div>
            <label htmlFor={`${id}-href`} className="text-sm font-bold text-ink">
              {t('f_link')}
            </label>
            <input
              id={`${id}-href`}
              type="text"
              inputMode="url"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={EDITOR_LIMITS.href}
              value={s.linkHref}
              aria-describedby={`${id}-href-hint`}
              onChange={(e) => {
                setS((cur) => ({ ...cur, linkHref: e.target.value }));
              }}
              className={portalField}
            />
            <p id={`${id}-href-hint`} className="mt-1 text-xs text-muted">
              {t('f_link_hint')}
            </p>
          </div>
        </>
      )}

      <label className="flex min-h-11 items-center gap-2 text-sm font-bold text-ink">
        <input
          type="checkbox"
          checked={s.active}
          onChange={(e) => {
            setS((cur) => ({ ...cur, active: e.target.checked }));
          }}
          className="h-5 w-5"
        />
        {t('f_active')}
      </label>

      <p role="alert" className="min-h-5 text-sm font-bold text-error">
        {error}
      </p>

      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          data-track="admin_chatbot_save"
          aria-disabled={saving}
          className={`${portalPrimary} ${busyClass}`}
        >
          {saving ? t('saving') : submitLabel}
        </button>
        <button type="button" onClick={onCancel} className={portalQuiet}>
          {t('cancel')}
        </button>
      </div>
    </form>
  );
}
