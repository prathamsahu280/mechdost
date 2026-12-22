'use client';

import { usePortalRoute } from '@/lib/portal-path';
import { MessageCircleQuestion } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import type { AssistantCopy } from '@/assistant/copy';
import { track } from '@/lib/analytics';

/** The header search hands a question over with this window event (detail: the words typed). */
export const ASK_EVENT = 'mechdost:assistant-ask';

// The panel (messages, input, transport) loads on first open; the page only ships this button.
const AssistantPanel = lazy(() => import('./assistant-panel'));

/** Floating "Ask MechDost" button, above the mobile tab bar, bottom-right on desktop. */
export function AssistantLauncher({ copy }: { copy: AssistantCopy }) {
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [prefill, setPrefill] = useState('');
  const buttonRef = useRef<HTMLButtonElement>(null);
  const pathname = usePathname();
  const portal = usePortalRoute();
  // "Ask MechDost" from the header search (founder 2026-12-02): open with the typed words in the input.
  useEffect(() => {
    const onAsk = (e: Event) => {
      const q = e instanceof CustomEvent && typeof e.detail === 'string' ? e.detail.slice(0, 200) : '';
      track('assistant_opened', { path: window.location.pathname });
      setPrefill(q);
      setLoaded(true);
      setOpen(true);
    };
    window.addEventListener(ASK_EVENT, onAsk);
    return () => {
      window.removeEventListener(ASK_EVENT, onAsk);
    };
  }, []);
  // Focus returns to the button once it is visible again: while the panel is open the button is `visibility: hidden`
  // (it must not sit, invisible, over page content: audit 2026-11-16, CHR-ASSIST), and hidden elements cannot take focus.
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open) wasOpen.current = true;
    else if (wasOpen.current) buttonRef.current?.focus();
  }, [open]);
  // The assistant helps shoppers; in the partner and admin portals it covered working controls (QA 2026-11-14,
  // U10 / crawler F9). Hooks above run on every render; only the output stops here.
  if (portal) return null;
  // Fetch the panel's chunk when a pointer or focus reaches the button, so the first open animates at once.
  const preload = () => void import('./assistant-panel');

  return (
    <>
      {loaded ? (
        <Suspense>
          <AssistantPanel
            copy={copy}
            open={open}
            prefill={prefill}
            onClose={() => {
              setOpen(false);
            }}
          />
        </Suspense>
      ) : null}
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={loaded ? 'assistant-panel' : undefined}
        onPointerEnter={preload}
        onFocus={preload}
        onClick={() => {
          if (!open) track('assistant_opened', { path: pathname });
          setLoaded(true);
          setOpen((v) => !v);
        }}
        className={`assistant-launcher press fixed right-4 z-40 inline-flex size-13 items-center justify-center gap-2 rounded-full bg-navy text-sm font-bold sm:size-auto sm:min-h-12 sm:rounded-pill sm:px-4 text-white shadow-dialog hover:-translate-y-0.5 bottom-[calc(84px+env(safe-area-inset-bottom))] nav:right-6 nav:bottom-6 ${
          open
            ? 'invisible pointer-events-none'
            : 'opacity-100 transition-[opacity,transform] duration-[var(--duration-base)]'
        }`}
      >
        <MessageCircleQuestion aria-hidden="true" className="size-6 text-accent-light sm:size-5" />
        <span className="sr-only sm:not-sr-only">{copy.launcher}</span>
      </button>
    </>
  );
}
