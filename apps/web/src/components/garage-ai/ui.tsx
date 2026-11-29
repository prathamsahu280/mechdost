'use client';

import { useTranslations } from 'next-intl';
import { useCallback, useRef, useState, type ReactNode } from 'react';
import type { ApiResult } from '@/lib/orders-api';

/** Look of the AI helpers: the garage cards and buttons from the design tokens, self-contained (own copies). */
export const aiCard = 'rounded-card border border-line-card bg-surface p-5 shadow-card';
export const aiField =
  'mt-1 min-h-11 w-full rounded-input border border-input-border bg-surface px-3 text-[15px] text-ink placeholder:text-muted';
export const aiPrimary =
  'press inline-flex min-h-11 items-center justify-center rounded-button bg-accent-button px-5 text-sm font-bold text-white hover:bg-accent-button-hover disabled:opacity-60';
export const aiQuiet =
  'press inline-flex min-h-11 items-center justify-center rounded-button border border-input-border px-4 text-sm font-bold text-ink hover:bg-pill disabled:opacity-60';

/** "AI-written, check before you rely on it": on every AI answer (Hindi too). */
export function AiBadge() {
  const g = useTranslations('garageAi');
  return (
    <p className="mt-3 inline-block rounded-full bg-pill px-3 py-1 text-xs font-bold text-muted">
      {g('aiLabel')}
    </p>
  );
}

export function Section({
  id,
  title,
  intro,
  children,
}: {
  id: string;
  title: string;
  intro?: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={`${id}-h`} className={aiCard}>
      <h3 id={`${id}-h`} className="font-heading text-lg font-extrabold text-ink">
        {title}
      </h3>
      {intro ? <p className="mt-1 text-sm text-muted">{intro}</p> : null}
      <div className="mt-4">{children}</div>
    </section>
  );
}

/** The words for an API error code (shared by every helper). */
export function useErrorText(): (status: number, code: string) => string {
  const g = useTranslations('garageAi');
  const t = useTranslations('garageAiTools');
  return (status, code) => {
    switch (code) {
      case 'GARAGE_AI_FEATURE_OFF':
        return g('featureOff');
      case 'GARAGE_AI_DISABLED':
        return g('disabled');
      case 'GARAGE_AI_DAILY_LIMIT':
        return g('dailyLimit');
      case 'GARAGE_AI_BUDGET_REACHED':
        return g('budgetReached');
      case 'GARAGE_AI_CONSENT_REQUIRED':
        return t('errConsent');
      case 'PAPER_UNREADABLE':
        return g('paperUnreadable');
      case 'PAPER_AADHAAR':
        return g('paperAadhaar');
      case 'UPLOAD_TYPE':
      case 'PHOTO_TYPE':
        return t('errUpload');
      case 'VOICE_TOO_LONG':
        return t('errVoiceTooLong');
      case 'VOICE_UNREADABLE':
        return t('errVoiceUnreadable');
      case 'PDF_TOO_LONG':
        return t('errPdfTooLong');
      case 'PDF_UNREADABLE':
        return t('errPdfUnreadable');
      case 'PHOTO_TOO_LARGE':
        return t('errTooBig');
      default:
        return status === 0 ? t('errOffline') : g('unavailable');
    }
  };
}

export type RunState<T> =
  { phase: 'idle' } | { phase: 'busy' } | { phase: 'done'; data: T } | { phase: 'error'; text: string };

/** One request at a time: busy state, the answer or the error words. A new run replaces an old answer. */
export function useRun<T>() {
  const [state, setState] = useState<RunState<T>>({ phase: 'idle' });
  const errorText = useErrorText();
  const busy = useRef(false);
  const run = useCallback(
    async (fn: () => Promise<ApiResult<T>>) => {
      if (busy.current) return;
      busy.current = true;
      setState({ phase: 'busy' });
      const res = await fn();
      busy.current = false;
      setState(
        res.ok
          ? { phase: 'done', data: res.data }
          : { phase: 'error', text: errorText(res.status, res.code) },
      );
    },
    [errorText],
  );
  return {
    state,
    run,
    reset: () => {
      setState({ phase: 'idle' });
    },
  };
}

/** Status line for a run: polite while working, assertive for an error. */
export function RunStatus<T>({ state, working }: { state: RunState<T>; working: string }) {
  if (state.phase === 'busy')
    return (
      <p role="status" className="mt-3 text-sm text-muted">
        {working}
      </p>
    );
  if (state.phase === 'error')
    return (
      <p role="alert" className="mt-3 text-sm font-bold text-error">
        {state.text}
      </p>
    );
  return null;
}

/** Copy text; falls back to a selected textarea when the clipboard is blocked. Returns whether it worked. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function CopyButton({ text, trackId }: { text: string; trackId: string }) {
  const t = useTranslations('garageAiTools');
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={aiQuiet}
      data-track={trackId}
      onClick={() => {
        void copyText(text).then((ok) => {
          setDone(ok);
        });
      }}
    >
      <span aria-live="polite">{done ? t('copied') : t('copy')}</span>
    </button>
  );
}
