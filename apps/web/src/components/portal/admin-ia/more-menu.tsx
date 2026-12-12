'use client';

import { Ellipsis } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';

export interface MenuAction {
  id: string;
  label: string;
  onSelect: () => void;
  /** A danger action (cancel, reject) reads in the error colour. */
  danger?: boolean;
}

/**
 * The "More" menu (page anatomy part 1 and the row kebab of part 3): secondary actions behind one button, so a header or
 * a row shows ONE primary action. Opens on click, closes with Esc, an outside click or a choice; the first item takes
 * focus and arrow keys move; focus returns to the button. `align` puts the panel under the button's right or left edge.
 */
export function MoreMenu({
  actions,
  label,
  align = 'right',
}: {
  actions: readonly MenuAction[];
  /** Accessible name; defaults to "More actions". */
  label?: string;
  align?: 'left' | 'right';
}) {
  const s = useTranslations('adminShell');
  const [open, setOpen] = useState(false);
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    root.current?.querySelector<HTMLElement>('[role=menuitem]')?.focus();
    const away = (e: MouseEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', away);
    return () => {
      document.removeEventListener('mousedown', away);
    };
  }, [open]);

  if (actions.length === 0) return null;
  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };
  return (
    <div ref={root} className="relative">
      <button
        ref={trigger}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={id}
        aria-label={label ?? s('moreMenu')}
        onClick={() => {
          setOpen((o) => !o);
        }}
        className="press inline-grid size-11 place-items-center rounded-button border border-input-border text-ink hover:bg-pill focus-visible:outline-3 focus-visible:outline-focus"
      >
        <Ellipsis aria-hidden="true" className="size-5" />
      </button>
      {open ? (
        <ul
          id={id}
          role="menu"
          onKeyDown={(e) => {
            const items = [...(root.current?.querySelectorAll<HTMLElement>('[role=menuitem]') ?? [])];
            const at = items.indexOf(document.activeElement as HTMLElement);
            if (e.key === 'Escape') {
              e.preventDefault();
              close();
            } else if (e.key === 'ArrowDown') {
              e.preventDefault();
              items[(at + 1) % items.length]?.focus();
            } else if (e.key === 'Home') {
              e.preventDefault();
              items[0]?.focus();
            } else if (e.key === 'End') {
              e.preventDefault();
              items[items.length - 1]?.focus();
            } else if (e.key === 'Tab') {
              setOpen(false);
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              items[(at - 1 + items.length) % items.length]?.focus();
            }
          }}
          className={`absolute top-full z-40 mt-1 min-w-48 rounded-tile border border-line-card bg-surface p-1 shadow-float ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          {actions.map((a) => (
            <li key={a.id} role="none">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  trigger.current?.focus();
                  a.onSelect();
                }}
                className={`flex min-h-11 w-full items-center rounded-button px-3 text-left text-sm font-bold hover:bg-pill focus-visible:bg-pill focus-visible:outline-3 focus-visible:-outline-offset-2 focus-visible:outline-focus ${
                  a.danger ? 'text-error' : 'text-ink'
                }`}
              >
                {a.label}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
