'use client';

import { Ellipsis } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';

export interface MenuAction {
  id: string;
  label: string;
  onSelect: () => void;
  /** A danger action (cancel, reject) reads in the error colour. */
  danger?: boolean;
  /** Starts a new group: a line stands above it. */
  separated?: boolean;
}

/**
 * The "More" menu (page anatomy part 1 and the row kebab of part 3): secondary actions behind one button, so a header or
 * a row shows ONE primary action. Opens on click, closes with Esc, an outside click or a choice; the first item takes
 * focus and arrow keys move; focus returns to the button. `align` puts the panel under the button's right or left edge.
 */
export function MoreMenu({
  actions,
  label,
  labelIsUserText = false,
  align = 'right',
  trigger: face,
  triggerClassName,
}: {
  actions: readonly MenuAction[];
  /** Accessible name; defaults to "More actions". */
  label?: string;
  /** The name carries a person's own text (a customer's name): kept as written on /hi. */
  labelIsUserText?: boolean;
  align?: 'left' | 'right';
  /** What the button shows instead of the three dots (a title that switches: a page part, a settings category). */
  trigger?: ReactNode;
  triggerClassName?: string;
}) {
  const s = useTranslations('adminShell');
  const [open, setOpen] = useState(false);
  // The menu is placed with `position: fixed` from the button's box, so a scrolling table never clips it;
  // it opens upward when there is no room below, and closes when the page scrolls or resizes.
  const [place, setPlace] = useState<CSSProperties>({});
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    root.current?.querySelector<HTMLElement>('[role=menuitem]')?.focus();
    const away = (e: MouseEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    const dismiss = (e: Event) => {
      // The menu's own scrolling keeps it.
      if (e.target instanceof Node && root.current?.contains(e.target)) return;
      setOpen(false);
    };
    document.addEventListener('mousedown', away);
    window.addEventListener('scroll', dismiss, true);
    window.addEventListener('resize', dismiss);
    return () => {
      document.removeEventListener('mousedown', away);
      window.removeEventListener('scroll', dismiss, true);
      window.removeEventListener('resize', dismiss);
    };
  }, [open]);

  if (actions.length === 0) return null;
  const toggle = () => {
    const box = trigger.current?.getBoundingClientRect();
    if (box && !open) {
      const room = window.innerHeight - box.bottom;
      const need = actions.length * 44 + 16;
      setPlace({
        ...(room < need && box.top > room
          ? { bottom: window.innerHeight - box.top + 4 }
          : { top: box.bottom + 4 }),
        ...(align === 'right' ? { right: window.innerWidth - box.right } : { left: box.left }),
        // A long menu scrolls inside itself; it never leaves the window.
        maxHeight: Math.max(room, box.top) - 8,
      });
    }
    setOpen((o) => !o);
  };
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
        aria-controls={open ? id : undefined}
        aria-label={label ?? s('moreMenu')}
        data-user-content={labelIsUserText ? true : undefined}
        onClick={toggle}
        onKeyDown={(e) => {
          if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
            e.preventDefault();
            toggle();
          }
        }}
        className={
          triggerClassName ??
          'press inline-grid size-11 place-items-center rounded-button border border-input-border text-ink hover:bg-pill focus-visible:outline-3 focus-visible:outline-focus'
        }
      >
        {face ?? <Ellipsis aria-hidden="true" className="size-5" />}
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
              // Focus goes back to the button first, so the browser's Tab moves on from it (not from a removed item).
              trigger.current?.focus();
              setOpen(false);
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              items[(at - 1 + items.length) % items.length]?.focus();
            }
          }}
          style={place}
          className="fixed z-40 min-w-48 overflow-y-auto rounded-tile border border-line-card bg-surface p-1 shadow-float"
        >
          {actions.map((a) => (
            <li
              key={a.id}
              role="none"
              className={a.separated ? 'mt-1 border-t border-line-card pt-1' : undefined}
            >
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
