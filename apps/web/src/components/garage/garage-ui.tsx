'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, type ReactNode } from 'react';
import type { PaperStatus, PartHealthDto, PartStatus } from '@/lib/garage/types';
import { statusTone } from '@/lib/garage/view';

/** Shared look of the My Garage screens: the account's card, button and field classes, plus the status chip. */
export const card = 'rounded-card border border-line-card bg-surface p-5 shadow-card';
export const field =
  'mt-1 min-h-11 w-full rounded-input border border-input-border bg-surface px-3 text-[15px] text-ink placeholder:text-muted';
export const primary =
  'press inline-flex min-h-11 items-center justify-center rounded-button bg-accent-button px-5 text-sm font-bold text-white hover:bg-accent-button-hover';
export const quiet =
  'press inline-flex min-h-11 items-center justify-center rounded-button border border-input-border px-4 text-sm font-bold text-ink hover:bg-pill';

export interface Loose {
  (key: string, values?: Record<string, string | number>): string;
  has: (key: string) => boolean;
}

/** The `garage` translator for keys built from API codes (part, paper and fact codes), which typed keys cannot see. */
export function useLoose(): Loose {
  return useTranslations('garage') as unknown as Loose;
}

/** A form that opens on a click puts focus on its first field, so keyboard and screen-reader users land in it. */
export function useFocusFirst<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('input, select, textarea')?.focus();
  }, []);
  return ref;
}

/** After a panel closes, focus goes back to the button that opened it (when that button is on screen). */
export function focusOpener(key: string): void {
  requestAnimationFrame(() => {
    document.querySelector<HTMLElement>(`[data-disclosure-trigger="${key}"]`)?.focus();
  });
}

export function usePrefix(): string {
  return useLocale() === 'hi' ? '/hi' : '';
}

const TONE: Record<ReturnType<typeof statusTone>, string> = {
  danger: 'bg-error-bg text-error',
  warn: 'bg-warning-bg text-warning',
  ok: 'bg-success-bg text-success',
  quiet: 'bg-pill text-muted',
};

/** A status chip: always words, never colour alone. */
export function Chip({ status, children }: { status: PartStatus | PaperStatus; children: ReactNode }) {
  return (
    <span
      className={`inline-flex min-h-7 shrink-0 items-center whitespace-nowrap rounded-full px-3 text-xs font-bold ${TONE[statusTone(status)]}`}
    >
      {children}
    </span>
  );
}

/** The part's name in the reader's language: the label file first, the API's own name as the fallback. */
export function usePartName(): (part: Pick<PartHealthDto, 'code' | 'name'> | string) => string {
  const loose = useLoose();
  return (part) => {
    const code = typeof part === 'string' ? part : part.code;
    if (loose.has(`part_${code}`)) return loose(`part_${code}`);
    return typeof part === 'string' ? part : part.name || code;
  };
}

export function useDateLabel(): (iso: string) => string {
  const locale = useLocale();
  return (iso) =>
    new Date(`${iso.slice(0, 10)}T00:00:00+05:30`).toLocaleDateString(locale === 'hi' ? 'hi-IN' : 'en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'Asia/Kolkata',
    });
}

export function useNumber(): (n: number) => string {
  const locale = useLocale();
  return (n) => n.toLocaleString(locale === 'hi' ? 'hi-IN' : 'en-IN');
}
