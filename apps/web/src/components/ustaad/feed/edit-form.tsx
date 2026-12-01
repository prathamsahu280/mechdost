'use client';

import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { EditableContent, EditContent, EditResult } from '@mechdost/shared/ustaad/dto/edit';
import { track } from '@/lib/analytics';
import { btnPrimary, btnQuiet, fieldClass, LoadFailed, LoadingBlock } from '../common';
import { EditMediaStrip } from './edit-media-strip';
import { Sheet } from './sheet';
import { useSocialAction, useSocialError } from './social-common';

export type EditFrom = 'my_posts' | 'post_menu' | 'thread';

const BODY_MAX = { post: 3000, question: 2000, answer: 2000 } as const;
const REFUSAL: Record<string, 'stale' | 'blocked' | 'poll_locked'> = {
  USTAAD_EDIT_STALE: 'stale',
  USTAAD_CONTENT_BLOCKED: 'blocked',
  USTAAD_CONTENT_PHONE: 'blocked',
  USTAAD_CONTENT_PLATE: 'blocked',
  USTAAD_POLL_LOCKED: 'poll_locked',
};

interface Draft {
  title: string;
  body: string;
  fixSymptom: string;
  fixCause: string;
  fixFix: string;
  options: string[];
}

const draftOf = (c: EditableContent): Draft => ({
  title: c.title ?? '',
  body: c.body ?? '',
  fixSymptom: c.fixSymptom ?? '',
  fixCause: c.fixCause ?? '',
  fixFix: c.fixFix ?? '',
  options: c.pollOptions ?? [],
});

/** Only what the member changed, so an untouched field is never rewritten. */
export function changesOf(c: EditableContent, d: Draft): EditContent | null {
  const body = d.body.trim();
  const diff = (now: string, was: string | null) => (now.trim() !== (was ?? '') ? now.trim() : undefined);
  if (c.kind === 'answer') {
    const b = diff(d.body, c.body);
    return b === undefined ? null : { kind: 'answer', version: c.version, body: b, correction: 'none' };
  }
  if (c.kind === 'question') {
    const title = diff(d.title, c.title);
    const b = diff(d.body, c.body);
    if (title === undefined && b === undefined) return null;
    return {
      kind: 'question',
      version: c.version,
      correction: 'none',
      ...(title !== undefined ? { title } : {}),
      ...(b !== undefined ? { body: b } : {}),
    };
  }
  const fixSymptom = diff(d.fixSymptom, c.fixSymptom);
  const fixCause = diff(d.fixCause, c.fixCause);
  const fixFix = diff(d.fixFix, c.fixFix);
  const b = body !== (c.body ?? '') ? body : undefined;
  const optionsChanged =
    c.pollOptions !== null &&
    !c.pollLocked &&
    d.options.some((o, i) => o.trim() !== (c.pollOptions?.[i] ?? ''));
  const any = [fixSymptom, fixCause, fixFix, b].some((x) => x !== undefined) || optionsChanged;
  if (!any) return null;
  return {
    kind: 'post',
    version: c.version,
    correction: 'none',
    ...(b !== undefined ? { body: b } : {}),
    ...(fixSymptom !== undefined ? { fixSymptom } : {}),
    ...(fixCause !== undefined ? { fixCause } : {}),
    ...(fixFix !== undefined ? { fixFix } : {}),
    ...(optionsChanged ? { pollOptions: d.options.map((o) => o.trim()) } : {}),
  };
}

function Field({
  label,
  value,
  onChange,
  max,
  rows,
  readOnly = false,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  max: number;
  rows?: number;
  readOnly?: boolean;
}) {
  const id = useId();
  const shared = {
    id,
    value,
    maxLength: max,
    readOnly,
    onChange: (e: { target: { value: string } }) => {
      onChange(e.target.value);
    },
    className: `${fieldClass} ${readOnly ? 'bg-pill text-muted' : ''}`,
  };
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-[15px] font-bold text-ink">
        {label}
      </label>
      {rows ? (
        <textarea rows={rows} {...shared} data-user-content />
      ) : (
        <input type="text" {...shared} data-user-content />
      )}
    </div>
  );
}

/**
 * The edit form for my own post, question or answer (founder 2026-12-01, Q-U-MINE1, spec 23 § 21z.9): loads the full
 * current words, sends only what changed, and says what happened (saved, waiting for a check, changed meanwhile,
 * words not allowed, poll already voted). Text only: photos and files stay as they are. It is the content of a sheet
 * (the post menu swaps to it, or `EditSheet` wraps it), never a second dialog.
 */
export function EditForm({
  id,
  from,
  onSaved,
  onCancel,
}: {
  id: string;
  from: EditFrom;
  onSaved: (result: EditResult, message: string) => void;
  onCancel: () => void;
}) {
  const t = useTranslations('ustaad.feed');
  const l = useTranslations('ustaad.labels');
  const client = useSocialAction();
  const errorText = useSocialError('feed');
  const [content, setContent] = useState<EditableContent | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const errId = useId();

  const load = useCallback(async () => {
    setLoadError(false);
    setStale(false);
    setError(null);
    const r = await (await client()).editable(id);
    if (!r.ok) {
      setLoadError(true);
      return;
    }
    setContent(r.data);
    setDraft(draftOf(r.data));
    track('ustaad_edit_opened', { kind: r.data.kind, from });
  }, [client, id, from]);

  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    if (content)
      form.current?.querySelector<HTMLElement>('textarea:not([readonly]), input:not([readonly])')?.focus();
  }, [content]);

  if (loadError) return <LoadFailed message={t('editLoadFailed')} onRetry={() => void load()} />;
  if (!content || !draft) return <LoadingBlock />;

  const set = (patch: Partial<Draft>) => {
    setDraft({ ...draft, ...patch });
    setError(null);
  };
  const isFix = content.kind === 'post' && (content.fixSymptom !== null || content.fixFix !== null);

  async function save(c: EditableContent, d: Draft) {
    if (busy) return;
    const input = changesOf(c, d);
    if (!input) {
      setError(t('editNothing'));
      return;
    }
    if (c.kind === 'answer' && d.body.trim() === '') {
      setError(t('editNeedWords'));
      return;
    }
    setBusy(true);
    const r = await (await client()).editContent(c.id, input);
    setBusy(false);
    if (!r.ok) {
      const refusal = REFUSAL[r.code] ?? 'other';
      track('ustaad_edit_refused', { kind: c.kind, reason: refusal });
      if (refusal === 'stale') setStale(true);
      setError(
        refusal === 'stale'
          ? t('editStale')
          : refusal === 'blocked'
            ? t('editBlocked')
            : refusal === 'poll_locked'
              ? t('editPollLocked')
              : errorText(r.code),
      );
      return;
    }
    onSaved(r.data, r.data.status === 'held' ? t('editSavedHeld') : t('editSaved'));
  }

  const bodyMax = BODY_MAX[content.kind];
  return (
    <form
      ref={form}
      className="grid gap-4"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void save(content, draft);
      }}
    >
      <EditMediaStrip media={content.media} />
      {content.held ? (
        <p className="rounded-xl bg-warning-bg p-3 text-[14px] font-bold text-warning">{t('editHeldNote')}</p>
      ) : null}
      {content.kind === 'question' ? (
        <Field
          label={t('editQuestionTitle')}
          value={draft.title}
          max={200}
          onChange={(v) => {
            set({ title: v });
          }}
        />
      ) : null}
      {isFix ? (
        <>
          <Field
            label={t('editSymptom')}
            value={draft.fixSymptom}
            max={500}
            rows={2}
            onChange={(v) => {
              set({ fixSymptom: v });
            }}
          />
          <Field
            label={t('editCause')}
            value={draft.fixCause}
            max={500}
            rows={2}
            onChange={(v) => {
              set({ fixCause: v });
            }}
          />
          <Field
            label={t('editFix')}
            value={draft.fixFix}
            max={500}
            rows={2}
            onChange={(v) => {
              set({ fixFix: v });
            }}
          />
        </>
      ) : null}
      <Field
        label={t('editWords')}
        value={draft.body}
        max={bodyMax}
        rows={5}
        onChange={(v) => {
          set({ body: v });
        }}
      />
      {content.pollOptions ? (
        <fieldset className="grid gap-2">
          <legend className="text-[15px] font-bold text-ink">{t('editOptions')}</legend>
          {draft.options.map((o, i) => (
            <Field
              key={i}
              label={t('editOption', { n: i + 1 })}
              value={o}
              max={80}
              readOnly={content.pollLocked}
              onChange={(v) => {
                set({ options: draft.options.map((x, j) => (j === i ? v : x)) });
              }}
            />
          ))}
          {content.pollLocked ? <p className="text-[14px] text-muted">{t('editPollLocked')}</p> : null}
        </fieldset>
      ) : null}
      <p className="text-[13px] text-muted">{t('editTextOnly')}</p>
      <p id={errId} role="alert" className="text-sm font-bold text-error empty:sr-only">
        {error}
      </p>
      <div className="flex flex-wrap gap-3">
        {stale ? (
          <button
            type="button"
            className={btnPrimary}
            onClick={() => void load()}
            data-track="ustaad_edit_reload"
          >
            {t('editReload')}
          </button>
        ) : (
          <button type="submit" aria-disabled={busy} className={btnPrimary} data-track="ustaad_edit_save">
            {t('editSave')}
          </button>
        )}
        <button type="button" className={btnQuiet} onClick={onCancel}>
          {l('cancel')}
        </button>
      </div>
    </form>
  );
}

/** The edit form in its own sheet (My posts, a question's thread). The post menu uses `EditForm` in its own sheet. */
export function EditSheet({
  id,
  kind,
  from,
  onSaved,
  onClose,
}: {
  id: string;
  kind: EditableContent['kind'];
  from: EditFrom;
  onSaved: (result: EditResult, message: string) => void;
  onClose: () => void;
}) {
  const t = useTranslations('ustaad.feed');
  return (
    <Sheet title={t(`editTitle_${kind}`)} onClose={onClose}>
      <EditForm id={id} from={from} onSaved={onSaved} onCancel={onClose} />
    </Sheet>
  );
}
