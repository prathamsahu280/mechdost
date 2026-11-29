'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useRef } from 'react';
import { clampWheel, daysInMonth, type WheelDate } from '@/lib/garage/date-wheel';

const ROW = 40;

/** One scrolling column of the wheel: snaps to a row, keyboard arrows move one row, a click picks a row. */
function Column({
  label,
  items,
  value,
  onPick,
}: {
  label: string;
  items: { v: number; text: string }[];
  value: number;
  onPick: (v: number) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const count = items.length;
  useEffect(() => {
    // Position once the dialog is on screen (a hidden element keeps no scroll position), and again when the list
    // changes length (the day column shrinks to 30, 29 or 28 when the month changes, R2-4).
    const idx = Math.max(
      0,
      items.findIndex((i) => i.v === value),
    );
    const frame = requestAnimationFrame(() => {
      if (ref.current && Math.round(ref.current.scrollTop / ROW) !== idx) ref.current.scrollTop = idx * ROW;
    });
    return () => {
      cancelAnimationFrame(frame);
    };
    // Re-run only on mount and when the number of rows changes: a scroll already moved it to `value`.
  }, [count]);
  return (
    <div
      ref={ref}
      className="g-col"
      tabIndex={0}
      role="listbox"
      aria-label={label}
      onScroll={() => {
        clearTimeout(timer.current);
        timer.current = setTimeout(() => {
          const k = Math.round((ref.current?.scrollTop ?? 0) / ROW);
          const it = items[Math.min(items.length - 1, Math.max(0, k))];
          if (it) onPick(it.v);
        }, 70);
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          ref.current?.scrollBy({ top: e.key === 'ArrowDown' ? ROW : -ROW });
        }
      }}
    >
      {items.map((it, n) => (
        <div
          key={it.v}
          role="option"
          aria-selected={it.v === value}
          data-sel={it.v === value ? 'true' : 'false'}
          onClick={() => {
            ref.current?.scrollTo({ top: n * ROW, behavior: 'smooth' });
          }}
        >
          {it.text}
        </div>
      ))}
    </div>
  );
}

/**
 * The garage's one date picker (day, month, year wheels), used by the vitals sheet and the Papers tab alike (R2-5,
 * 2026-11-30). The day wheel lists only the real days of the chosen month, and a day past the end moves back to the
 * last day, so what is shown is what is saved (R2-4).
 */
export function DateWheel({
  value,
  onChange,
  locale,
  firstYear,
  years = 16,
  labelledBy,
}: {
  value: WheelDate;
  onChange: (next: WheelDate) => void;
  locale: string;
  firstYear: number;
  years?: number;
  labelledBy?: string;
}) {
  const t = useTranslations('garage');
  const days = Array.from({ length: daysInMonth(value.y, value.m) }, (_, k) => k + 1);
  const months = Array.from({ length: 12 }, (_, m) => ({
    v: m,
    text: new Date(Date.UTC(2026, m, 1)).toLocaleDateString(locale === 'hi' ? 'hi-IN' : 'en-IN', {
      month: 'long',
      timeZone: 'UTC',
    }),
  }));
  const yearList = Array.from({ length: years }, (_, k) => firstYear + k);
  return (
    <div className="g-wheel" role="group" aria-labelledby={labelledBy}>
      <Column
        label={t('g_wheelDay')}
        items={days.map((v) => ({ v, text: String(v) }))}
        value={value.d}
        onPick={(d) => {
          onChange(clampWheel({ ...value, d }));
        }}
      />
      <Column
        label={t('g_wheelMonth')}
        items={months}
        value={value.m}
        onPick={(m) => {
          onChange(clampWheel({ ...value, m }));
        }}
      />
      <Column
        label={t('g_wheelYear')}
        items={yearList.map((v) => ({ v, text: String(v) }))}
        value={value.y}
        onPick={(y) => {
          onChange(clampWheel({ ...value, y }));
        }}
      />
    </div>
  );
}
