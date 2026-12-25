'use client';

import { useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { replaceParam } from './sub-sections';

/**
 * The record whose side panel is open lives in the address (`?open=<code>`), so a row on Home, a notice or a shared link
 * opens the record itself and not only its queue (founder 2026-12-25). Closing the panel takes it out again.
 */
export function useOpenRecord(): { open: string | null; show: (code: string) => void; close: () => void } {
  const open = useSearchParams().get('open');
  const show = useCallback((code: string) => {
    replaceParam('open', code);
  }, []);
  const close = useCallback(() => {
    replaceParam('open', null);
  }, []);
  return { open, show, close };
}

/**
 * An address can name a record that has left the list since: somebody dealt with it, or it is far down. Then the screen
 * says so instead of showing nothing. A record that leaves while its own panel is open (routed, cancelled) needs no
 * message: the person did it, so only the address is cleaned.
 */
export function RecordGone({
  open,
  found,
  settled,
  onLeft,
}: {
  open: string | null;
  found: boolean;
  /** The lists have answered: only then "not there" is true. */
  settled: boolean;
  onLeft: () => void;
}) {
  const s = useTranslations('adminShell');
  const [seen, setSeen] = useState<string | null>(null);
  useEffect(() => {
    if (open === null) return;
    if (found) setSeen(open);
    else if (settled && seen === open) onLeft();
  }, [open, found, settled, seen, onLeft]);
  const gone = open !== null && !found && settled && seen !== open;
  // Always there, so a screen reader hears the words when they come.
  return (
    <p
      role="status"
      className={gone ? 'rounded-tile bg-info-bg px-4 py-3 text-sm font-bold text-info' : 'sr-only'}
    >
      {gone ? s('recordGone') : ''}
    </p>
  );
}
