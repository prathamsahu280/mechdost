'use client';

import { useLocale } from 'next-intl';
import { useState } from 'react';
import { ui as copy } from './copy';
import { ADMIN_UI_AVAILABLE, setAdminUi, useAdminUi, type AdminUi } from './mode';
import { addSampleQueue } from './sample-data';

/**
 * Demo-only tool for the founder review (2026-12-10): flips between today's admin and Options A and B, and fills the
 * browser store with a few waiting orders, tickets and applications so the queues have something in them. It is not
 * part of either design and never renders in a real sign-in build.
 */
export function Switcher() {
  const locale = useLocale();
  const current = useAdminUi();
  const [added, setAdded] = useState(false);
  if (!ADMIN_UI_AVAILABLE) return null;
  const options: { id: AdminUi; label: string }[] = [
    { id: 'off', label: copy('optOff', locale) },
    { id: 'a', label: copy('optA', locale) },
    { id: 'b', label: copy('optB', locale) },
  ];
  return (
    <div
      role="group"
      aria-label={copy('demoSwitch', locale)}
      data-ia-switcher
      className="fixed bottom-20 left-1/2 z-50 flex -translate-x-1/2 flex-wrap items-center gap-1 rounded-card border border-line-card bg-surface p-1.5 text-xs shadow-float nav:bottom-3 max-w-[96vw] justify-center"
    >
      <span className="hidden px-2 font-bold text-muted tab:inline">{copy('demoSwitch', locale)}</span>
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={current === o.id}
          onClick={() => {
            setAdminUi(o.id);
          }}
          className={`press min-h-9 rounded-button px-2.5 font-bold whitespace-nowrap ${
            current === o.id ? 'bg-navy text-white' : 'text-ink hover:bg-pill'
          }`}
        >
          {o.label}
        </button>
      ))}
      <button
        type="button"
        disabled={added}
        onClick={() => {
          addSampleQueue();
          setAdded(true);
        }}
        className="press hidden min-h-9 rounded-button border border-input-border px-3 font-bold whitespace-nowrap text-ink hover:bg-pill disabled:opacity-60 tab:inline-block"
      >
        {copy('addSample', locale)}
      </button>
    </div>
  );
}

/** The switcher on today's admin (no shell around it). */
export function SwitcherForOff() {
  const current = useAdminUi();
  return current === 'off' ? <Switcher /> : null;
}
