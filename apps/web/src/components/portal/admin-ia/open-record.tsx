'use client';

import { useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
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

interface Kept<T> {
  /** What the address said and, when that named something else (its order, its checkout), the record's own name. */
  codes: readonly string[];
  item: T;
}

/**
 * The record the address names, wherever it is. The loaded list is only one place to find it: a remembered filter ("Mine"), a
 * page that is not loaded or another tab leaves it out while it still waits. So a record that is not in the list is asked for by
 * itself, and an open panel never closes because a list changed under it. It closes when the person closes it, or when their own
 * action finished the record (`acted`, called after the lists have loaded again).
 *
 * A code can name more than one record: a checkout's code its orders, an order's code its refunds. The first one found is then
 * written into the address by its own name (`idOf`, `show`), so the panel stays bound to that one. Without it, approving one refund
 * would bring the next one of the same checkout under the same button, unread (review N1, 2026-12-25).
 */
export function useNamedRecord<T>({
  open,
  close,
  inList,
  settled,
  fetchOne,
  staysOpen,
  idOf,
  show,
}: {
  open: string | null;
  close: () => void;
  /** The record as the loaded lists have it. */
  inList: T | null;
  /** The lists have answered: only then it is worth asking for the record by itself. */
  settled: boolean;
  /** The record by itself; null when the API does not know it. Screens without such an answer leave this out. */
  fetchOne?: (code: string) => Promise<T | null>;
  /** After the person's own action: does this record still belong on the screen? Without it, a record that left is done. */
  staysOpen?: (item: T) => boolean;
  /** The record's own name in the address, with `show` to write it there: for screens a wider code can lead to. */
  idOf?: (item: T) => string;
  show?: (code: string) => void;
}): { record: T | null; missing: boolean; acted: () => void } {
  const [kept, setKept] = useState<Kept<T> | null>(null);
  const [missed, setMissed] = useState<string | null>(null);
  const [action, setAction] = useState(0);
  const now = useRef({ open, inList, fetchOne, staysOpen, close });
  now.current = { open, inList, fetchOne, staysOpen, close };
  const known = kept !== null && open !== null && kept.codes.includes(open);

  useEffect(() => {
    if (open === null) {
      setKept(null);
      setMissed(null);
    } else if (inList !== null) {
      setKept({ codes: [open], item: inList });
      setMissed(null);
    }
  }, [open, inList]);

  useEffect(() => {
    if (open === null || inList !== null || known || !settled || missed === open) return;
    const ask = now.current.fetchOne;
    let live = true;
    void (ask ? ask(open) : Promise.resolve(null)).then((item) => {
      if (!live) return;
      if (item === null) setMissed(open);
      else setKept({ codes: [open], item });
    });
    return () => {
      live = false;
    };
  }, [open, inList, known, settled, missed]);

  const record = open === null ? null : (inList ?? (known ? kept.item : null));
  const own = record !== null && idOf ? idOf(record) : null;
  useEffect(() => {
    if (open === null || record === null || own === null || own === open || !show) return;
    // Both names lead to it while the address changes, so the panel does not close and open again.
    setKept({ codes: [open, own], item: record });
    show(own);
  }, [open, record, own, show]);

  // The person did something to the record and the lists are loaded again.
  useEffect(() => {
    const { open: code, inList: there, fetchOne: ask, staysOpen: stays, close: shut } = now.current;
    if (action === 0 || code === null || there !== null) return;
    if (!ask || !stays) {
      shut();
      return;
    }
    let live = true;
    void ask(code).then((item) => {
      if (!live || now.current.open !== code) return;
      if (item !== null && stays(item)) setKept({ codes: [code], item });
      else now.current.close();
    });
    return () => {
      live = false;
    };
  }, [action]);

  const acted = useCallback(() => {
    setAction((n) => n + 1);
  }, []);
  return { record, missing: open !== null && record === null && missed === open, acted };
}

/**
 * An address can name a record that this screen does not find: somebody dealt with it, or it stands further down than what is
 * loaded. Then the screen says so instead of showing nothing.
 */
export function RecordMissing({ missing }: { missing: boolean }) {
  const s = useTranslations('adminShell');
  // Always there, so a screen reader hears the words when they come.
  return (
    <p
      role="status"
      className={missing ? 'rounded-tile bg-info-bg px-4 py-3 text-sm font-bold text-info' : 'sr-only'}
    >
      {missing ? s('recordGone') : ''}
    </p>
  );
}
