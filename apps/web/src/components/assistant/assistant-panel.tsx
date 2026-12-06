'use client';

import {
  ArrowUp,
  ArrowUpRight,
  Bot,
  Car,
  ChevronRight,
  MessageCircle,
  Package,
  Receipt,
  RotateCcw,
  ThumbsDown,
  ThumbsUp,
  Wrench,
  X,
} from 'lucide-react';
import Link from 'next/link';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type PointerEvent as ReactPointerEvent,
  type SyntheticEvent,
} from 'react';
import type { AssistantCard } from '@mechdost/shared/assistant';
import type { AssistantCopy } from '@/assistant/copy';
import type { Intent } from '@/assistant/intents';
import {
  defaultTransport,
  staticTransport,
  type AssistantReply,
  type ChatMessage,
} from '@/assistant/transport';
import { replyActions, segmentReply } from '@/assistant/reply-links';
import { dragCloses, dragOffset, restingFocus } from '@/assistant/sheet-gestures';
import { track } from '@/lib/analytics';

interface Entry extends ChatMessage {
  id: number;
  intent?: Intent;
  reply?: AssistantReply;
  /** The question this failed answer belongs to (for "Try again"). */
  retryText?: string;
  vote?: 1 | -1;
}

const MAX_INPUT = 500;
const linkClass =
  'press mt-2 inline-flex min-h-11 items-center gap-1 font-bold text-accent-soft-text underline-offset-4 hover:underline';
const CARD_ICON: Record<AssistantCard['kind'], typeof Package> = {
  product: Package,
  workshop: Wrench,
  order: Receipt,
  service: Car,
};

/** Phones get the bottom sheet over the dimmed page (the CSS breakpoint in globals.css `.assistant-sheet`). */
const PHONE = '(max-width: 639.98px)';
/** Touch screens: the input is never focused for the person (the keyboard would rise), only when they tap it. */
const COARSE = '(pointer: coarse)';
const touch = () => window.matchMedia(COARSE).matches;
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const subscribePhone = (change: () => void) => {
  const q = window.matchMedia(PHONE);
  q.addEventListener('change', change);
  return () => {
    q.removeEventListener('change', change);
  };
};
const isPhone = () => window.matchMedia(PHONE).matches;

/**
 * Makes everything outside `el` inert (each sibling on the way up to <body>) except `keep` (the dim backdrop, which
 * closes the sheet when tapped); returns the undo.
 */
function inertOutside(el: HTMLElement, keep: HTMLElement | null): () => void {
  const made: HTMLElement[] = [];
  for (let node: HTMLElement | null = el; node && node !== document.body; node = node.parentElement) {
    for (const sibling of node.parentElement?.children ?? []) {
      if (sibling === node || sibling === keep || !(sibling instanceof HTMLElement) || sibling.inert)
        continue;
      sibling.inert = true;
      made.push(sibling);
    }
  }
  return () => {
    for (const m of made) m.inert = false;
  };
}

/**
 * Open and close motion (WAAPI, transform and opacity only, design 2026-12-02): from the launcher's corner on wider
 * screens, a slide up on phones. Under reduced motion nothing moves.
 */
function enter(el: HTMLElement): Animation[] {
  const phone = window.matchMedia(PHONE).matches;
  const spring = getComputedStyle(document.documentElement).getPropertyValue('--ease-spring-snappy').trim();
  return [
    el.animate(
      phone
        ? [{ transform: 'translate3d(0, 100%, 0)' }, { transform: 'none' }]
        : [{ transform: 'translate3d(0, 16px, 0) scale(0.9)' }, { transform: 'none' }],
      {
        duration: phone ? 340 : 420,
        easing: phone ? 'cubic-bezier(0.22, 1, 0.36, 1)' : spring || 'cubic-bezier(0.34, 1.56, 0.64, 1)',
      },
    ),
    el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: phone ? 160 : 200, easing: 'ease-out' }),
  ];
}

function exit(el: HTMLElement): Animation {
  const phone = window.matchMedia(PHONE).matches;
  // A sheet dragged down leaves from where the finger let go, not from its resting place.
  const from = el.style.transform || 'none';
  return el.animate(
    phone
      ? [{ transform: from }, { transform: 'translate3d(0, 100%, 0)' }]
      : [
          { transform: 'none', opacity: 1 },
          { transform: 'translate3d(0, 10px, 0) scale(0.94)', opacity: 0 },
        ],
    // Exit is faster than entry (about 60 %), accelerating away; `forwards` keeps it gone until `hidden` lands.
    { duration: phone ? 220 : 170, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' },
  );
}

/**
 * Assistant chat panel (spec 18). Non-modal dialog from 640 px (the page stays usable); on phones a bottom sheet of
 * 78 % over the dimmed page, a modal one (aria-modal, the page behind inert; a tap on the dim area or a drag down on
 * the handle closes it). Esc closes and focus returns to the launcher. Messages are announced politely. Answers come from the transport: free FAQ answers and model answers
 * from the API (with result links, a WhatsApp hand-off and a thumbs up/down), or the built-in answers when the API is
 * off. A failed request shows the built-in answer with "Try again"; focus never moves on its own.
 *
 * Layout (design 2026-12-02): a sheet anchored bottom-right from 640 px (lifted above the privacy banner while it is
 * open), a 78 % bottom sheet on phones that stands on the on-screen keyboard (visualViewport). Before the first question
 * the starter questions fill the panel; afterwards they come back as chips only after an answer that suggests them.
 */
export default function AssistantPanel({
  copy,
  open,
  onClose,
  prefill = '',
}: {
  copy: AssistantCopy;
  open: boolean;
  onClose: () => void;
  /** Words typed in the header search that found no page (founder 2026-12-02): the input starts with them. */
  prefill?: string;
}) {
  const [entries, setEntries] = useState<Entry[]>([{ id: 0, role: 'assistant', text: copy.greeting }]);
  const [draft, setDraft] = useState(prefill);
  const [seenPrefill, setSeenPrefill] = useState(prefill);
  if (prefill !== seenPrefill) {
    // A new hand-over from the search while the panel stays mounted: put the words in the input (render-time sync).
    setSeenPrefill(prefill);
    if (prefill) setDraft(prefill);
  }
  const [typing, setTyping] = useState(false);
  const panelRef = useRef<HTMLElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  /** Phones: where a drag on the handle or header started (null when not dragging). */
  const drag = useRef<{ y: number; id: number; t: number } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const nextId = useRef(1);
  const motion = useRef<Animation[]>([]);
  const closing = useRef(false);
  // One transport per panel: the API one remembers when the server has no assistant configured.
  const [transport] = useState(() => defaultTransport(copy.locale));
  // Phones: the sheet covers the page, so it is a modal there (the page behind is inert); a corner sheet elsewhere.
  const phone = useSyncExternalStore(subscribePhone, isPhone, () => false);

  // Entrance: runs before paint so the first frame is already the animation's first frame (no flash).
  useLayoutEffect(() => {
    const el = panelRef.current;
    if (!open || !el) return;
    closing.current = false;
    el.inert = false;
    // A sheet closed by dragging kept its last offset; it opens from its resting place.
    el.style.transform = '';
    el.style.transition = '';
    for (const a of motion.current) a.cancel();
    motion.current = reducedMotion() || typeof el.animate !== 'function' ? [] : enter(el);
    // Phones and touch screens: focus the conversation, not the input, so the keyboard does not rise over the starter
    // questions (founder 2026-12-03). Mouse and keyboard on wider screens start in the input.
    if (isPhone() || touch()) restOnLog();
    else inputRef.current?.focus({ preventScroll: true });
  }, [open]);

  // Phones: the sheet stands on the on-screen keyboard (--as-kb) and fits the visible area above it (--as-vvh), so the
  // keyboard never covers the composer.
  useEffect(() => {
    const el = panelRef.current;
    const vv = window.visualViewport;
    if (!open || !el || !vv) return;
    const phone = window.matchMedia(PHONE);
    const sync = () => {
      if (!phone.matches) {
        el.style.removeProperty('--as-vvh');
        el.style.removeProperty('--as-kb');
        return;
      }
      el.style.setProperty('--as-vvh', `${String(Math.round(vv.height))}px`);
      const kb = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      el.style.setProperty('--as-kb', `${String(Math.round(kb))}px`);
    };
    sync();
    vv.addEventListener('resize', sync, { passive: true });
    vv.addEventListener('scroll', sync, { passive: true });
    phone.addEventListener('change', sync);
    return () => {
      vv.removeEventListener('resize', sync);
      vv.removeEventListener('scroll', sync);
      phone.removeEventListener('change', sync);
    };
  }, [open]);

  useEffect(() => {
    const el = panelRef.current;
    if (!open || !phone || !el) return;
    return inertOutside(el, backdropRef.current);
  }, [open, phone]);

  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTo({ top: list.scrollHeight, behavior: reducedMotion() ? 'auto' : 'smooth' });
  }, [entries, typing]);

  /** Every close goes through here: the exit plays, then the launcher's state hides the panel (`hidden`). */
  function close() {
    const el = panelRef.current;
    if (closing.current) return;
    if (!el || reducedMotion() || typeof el.animate !== 'function') {
      onClose();
      return;
    }
    closing.current = true;
    // Out of reach while it leaves: no Tab, Enter or screen reader into a closing panel.
    el.inert = true;
    for (const a of motion.current) a.cancel();
    const out = exit(el);
    // The dim layer fades with it; kept in `motion` so the next open cancels the fade (its opacity comes back).
    const dim = backdropRef.current?.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: 200,
      fill: 'forwards',
    });
    motion.current = dim ? [out, dim] : [out];
    // A cancelled exit (reopened meanwhile) rejects: the panel stays.
    out.finished.then(onClose, () => {
      closing.current = false;
      el.inert = false;
    });
  }

  async function ask(text: string, history?: Entry[]) {
    const clean = text.trim().slice(0, MAX_INPUT);
    if (!clean || typing) return;
    const user: Entry = { id: nextId.current++, role: 'user', text: clean };
    const base = history ?? [...entries, user];
    if (!history) setEntries(base);
    setDraft('');
    // The pressed starter, chip, Retry or Send goes away or is disabled while answering. Touch: the input is left so
    // the keyboard closes and the answer has the sheet (founder 2026-12-03); mouse and keyboard wait in the input.
    keepFocus(true);
    setTyping(true);
    let reply: AssistantReply;
    try {
      [reply] = await Promise.all([
        transport.reply(base),
        new Promise((resolve) => setTimeout(resolve, 350)), // brief typing beat so answers do not feel abrupt
      ]);
    } catch {
      // The transports never throw; if one ever does, answer with the built-in text and offer "Try again".
      reply = { ...(await staticTransport.reply(base)), failed: true };
    }
    // Analytics (spec 12): who answered and the tools used; never the text.
    track('assistant_message_sent', {
      source: reply.source,
      ...(reply.style ? { style: reply.style } : {}),
      length: clean.length,
    });
    for (const tool of reply.tools ?? []) track('assistant_tool_used', { tool });
    if (reply.source === 'capped') track('assistant_capped', {});
    else if (reply.handoff)
      track('assistant_handoff', { reason: reply.source === 'handoff' ? 'fixed' : 'in_answer' });
    setEntries((prev) => [
      ...prev.filter((e) => !(history && e.retryText === clean)),
      {
        id: nextId.current++,
        role: 'assistant',
        text: reply.text ?? copy.answers[reply.intent].text,
        intent: reply.intent,
        reply,
        ...(reply.failed ? { retryText: clean } : {}),
      },
    ]);
    setTyping(false);
    // Focus stays in the panel (a retried entry is replaced, so its button disappears); never into the input on touch.
    keepFocus(false);
  }

  /**
   * Phones: drag the sheet down by its handle or header; past DRAG_CLOSE_PX it closes, otherwise it springs back.
   * Buttons in the header keep their own taps. Keyboard and screen-reader users have the close button and Esc.
   */
  function startDrag(e: ReactPointerEvent<HTMLElement>) {
    const el = panelRef.current;
    if (!el || !isPhone() || (e.target as Element).closest('button')) return;
    drag.current = { y: e.clientY, id: e.pointerId, t: e.timeStamp };
    e.currentTarget.setPointerCapture(e.pointerId);
    el.style.transition = 'none';
  }
  function moveDrag(e: ReactPointerEvent<HTMLElement>) {
    const el = panelRef.current;
    if (!el || drag.current?.id !== e.pointerId) return;
    el.style.transform = `translate3d(0, ${String(dragOffset(e.clientY - drag.current.y))}px, 0)`;
  }
  function endDrag(e: ReactPointerEvent<HTMLElement>) {
    const el = panelRef.current;
    if (!el || drag.current?.id !== e.pointerId) return;
    const dy = e.clientY - drag.current.y;
    const ms = e.timeStamp - drag.current.t;
    drag.current = null;
    // A cancelled pointer (the browser took the gesture) never closes; it springs back.
    if (e.type !== 'pointercancel' && dragCloses(dy, ms)) {
      // Leave the sheet where the finger let go: the exit slides on from there.
      close();
      return;
    }
    el.style.transition = reducedMotion() ? '' : 'transform 180ms ease-out';
    el.style.transform = '';
  }

  /**
   * Settles focus when it is in the panel or lost (on <body>); never pulls it back from the page. Touch screens never
   * get the input (sheet-gestures `restingFocus`); the conversation log takes focus without opening the keyboard.
   */
  function keepFocus(sent: boolean) {
    const active = document.activeElement;
    if (active && active !== document.body && !panelRef.current?.contains(active)) return;
    const to = restingFocus({
      touch: touch(),
      sent,
      active: active === inputRef.current ? 'input' : active === listRef.current ? 'log' : 'other',
    });
    if (to === 'input') inputRef.current?.focus();
    else if (to === 'log') restOnLog();
  }

  /**
   * Focus rests on the conversation log without opening the keyboard. Moved there by script from the input, Chrome
   * would draw the log's focus ring (focus-visible carries over from a text field), the orange frame the founder asked
   * to remove; on touch the rested log has no ring until a key is pressed (globals.css [data-rest-focus]).
   */
  function restOnLog() {
    const list = listRef.current;
    if (!list) return;
    if (touch()) list.dataset.restFocus = '';
    list.focus({ preventScroll: true });
  }

  function onSubmit(e: SyntheticEvent) {
    e.preventDefault();
    void ask(draft);
  }

  function vote(entry: Entry, value: 1 | -1) {
    const id = entry.reply?.id;
    if (!id || entry.vote) return;
    void transport.vote?.(id, value);
    track('assistant_feedback', {
      vote: value === 1 ? 'up' : 'down',
      source: entry.reply?.source === 'faq' ? 'faq' : 'answer',
    });
    setEntries((prev) => prev.map((e) => (e.id === entry.id ? { ...e, vote: value } : e)));
    // The vote buttons are replaced by the thanks line: keep focus in the panel (never the input on touch).
    keepFocus(false);
  }

  const started = entries.some((e) => e.role === 'user');
  const last = entries.at(-1);
  // The built-in "I am still learning" answer points at the suggestions: offer them again under it.
  const offerChips =
    started &&
    !typing &&
    last?.role === 'assistant' &&
    last.intent === 'fallback' &&
    last.reply?.source === 'static';

  return (
    <>
      {/* Phones: the page stays visible behind a dim layer; a tap on it closes the sheet (founder 2026-12-02). */}
      <div
        ref={backdropRef}
        data-assistant-backdrop
        aria-hidden="true"
        hidden={!open}
        onClick={close}
        className="assistant-backdrop fixed inset-0 z-[54] bg-navy/55 sm:hidden"
      />
      <section
        ref={panelRef}
        id="assistant-panel"
        role="dialog"
        aria-modal={phone ? 'true' : 'false'}
        aria-labelledby="assistant-title"
        aria-describedby="assistant-subtitle"
        hidden={!open}
        onKeyDown={(e) => {
          // Esc closes the panel (the launcher takes focus back); a key another control handled, or an Esc that ends
          // an IME composition (Hindi input), is left alone. Handled here, so page panels do not close on it too.
          if (e.key !== 'Escape' || e.defaultPrevented || e.nativeEvent.isComposing) return;
          e.preventDefault();
          close();
        }}
        className="assistant-sheet fixed z-[55] flex flex-col overflow-hidden border border-line-card bg-surface shadow-dialog"
      >
        {/* Phones: the grab handle; the handle and the header drag the sheet down to close it. */}
        <div
          onPointerDown={startDrag}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          className="shrink-0 touch-none bg-navy pt-2 sm:hidden"
        >
          <span className="assistant-grab" aria-hidden="true" />
        </div>
        <header
          onPointerDown={startDrag}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          className="flex shrink-0 items-center gap-3 border-b border-line bg-navy py-3 pr-2 pl-4 text-white max-sm:touch-none max-sm:pt-2"
        >
          <span className="relative flex size-10 shrink-0 items-center justify-center rounded-full bg-white/10 ring-1 ring-white/15">
            <Bot aria-hidden="true" className="size-5 text-accent-light" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id="assistant-title" className="truncate font-heading text-base leading-tight font-extrabold">
              {copy.title}
            </h2>
            <p id="assistant-subtitle" className="mt-0.5 text-xs leading-normal text-hero-copy">
              {copy.subtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={close}
            aria-label={copy.close}
            className="press inline-flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-white/10"
          >
            <X aria-hidden="true" className="size-5" />
          </button>
        </header>

        <div className={`flex min-h-0 flex-1 flex-col bg-surface-alt ${started ? '' : 'max-sm:justify-end'}`}>
          <div
            ref={listRef}
            role="log"
            aria-live="polite"
            aria-label={copy.conversationLabel}
            tabIndex={0}
            onKeyDown={(e) => {
              delete e.currentTarget.dataset.restFocus;
            }}
            onBlur={(e) => {
              delete e.currentTarget.dataset.restFocus;
            }}
            className={`${started ? 'flex-1' : 'max-h-full shrink'} mx-1.5 mt-1.5 min-h-0 overflow-y-auto overscroll-contain px-2.5 pt-2.5 pb-2 [scrollbar-width:thin]`}
          >
            <ol className="flex flex-col gap-3">
              {entries.map((m, i) => {
                const r = m.reply;
                const mine = m.role === 'user';
                // One avatar per run of assistant messages.
                const avatar = !mine && entries[i - 1]?.role !== 'assistant';
                // Built-in answers keep their action link; API answers bring their own link and cards.
                const action =
                  !mine && m.intent && (!r || r.source === 'static')
                    ? copy.answers[m.intent].action
                    : undefined;
                return (
                  <li
                    key={m.id}
                    className={`assistant-rise flex items-end gap-2 ${mine ? 'justify-end pl-10' : 'justify-start'}`}
                  >
                    {mine ? null : (
                      <span
                        aria-hidden="true"
                        className={`flex size-7 shrink-0 items-center justify-center rounded-full bg-accent-soft ring-1 ring-line-card ${avatar ? '' : 'invisible'}`}
                      >
                        <Bot className="size-4 text-accent-soft-text" />
                      </span>
                    )}
                    <div
                      className={`min-w-0 rounded-dialog px-3.5 py-2.5 text-sm leading-relaxed break-words ${
                        mine
                          ? 'max-w-full rounded-br-input bg-accent-button text-white'
                          : 'max-w-[calc(100%-2.25rem)] rounded-bl-input border border-line-card bg-surface text-ink shadow-lift'
                      }`}
                    >
                      <span className="sr-only">{mine ? copy.you : copy.bot}: </span>
                      {r?.source === 'faq' ? (
                        <span className="mb-1.5 inline-flex items-center rounded-pill bg-accent-soft px-2 py-0.5 text-xs font-bold text-accent-soft-text">
                          {copy.freeTag}
                        </span>
                      ) : null}
                      <span
                        className={`whitespace-pre-line ${mine ? '' : 'block'}`}
                        data-user-content={mine ? '' : undefined}
                      >
                        {mine || !r?.links?.length
                          ? m.text
                          : // Page names the API linked (site destinations only, spec 18 2026-12-06): a tap opens the page.
                            segmentReply(m.text, r.links).map((seg, k) =>
                              seg.kind === 'text' ? (
                                seg.text
                              ) : (
                                <Link
                                  key={`${seg.link.id}-${String(k)}`}
                                  href={seg.link.href}
                                  prefetch={false}
                                  onClick={() => {
                                    track('assistant_link_opened', { kind: 'page', page: seg.link.id });
                                    close();
                                  }}
                                  className="font-bold text-accent-soft-text underline decoration-1 underline-offset-2 hover:decoration-2"
                                >
                                  {seg.link.label}
                                </Link>
                              ),
                            )}
                      </span>
                      {!mine && r?.links?.length
                        ? (() => {
                            const { opens, extra } = replyActions(m.text, r.links);
                            return (
                              <>
                                {opens.map((l) => (
                                  // The person asked to go there: one clear button, opened only by their tap.
                                  <Link
                                    key={`open-${l.id}`}
                                    href={l.href}
                                    prefetch={false}
                                    onClick={() => {
                                      track('assistant_link_opened', { kind: 'open', page: l.id });
                                      close();
                                    }}
                                    className="press mt-2.5 mr-2 inline-flex min-h-11 items-center gap-1.5 rounded-pill bg-accent-button px-4 text-sm font-bold text-white hover:bg-accent-button-hover"
                                  >
                                    {l.action}
                                    <ArrowUpRight aria-hidden="true" className="size-4 shrink-0" />
                                  </Link>
                                ))}
                                {extra.map((l) => (
                                  <Link
                                    key={`page-${l.id}`}
                                    href={l.href}
                                    prefetch={false}
                                    onClick={() => {
                                      track('assistant_link_opened', { kind: 'page', page: l.id });
                                      close();
                                    }}
                                    className={`${linkClass} mr-3`}
                                  >
                                    {l.label}
                                    <ArrowUpRight aria-hidden="true" className="size-4 shrink-0" />
                                  </Link>
                                ))}
                              </>
                            );
                          })()
                        : null}
                      {r?.link ? (
                        <Link
                          href={r.link.href}
                          prefetch={false}
                          onClick={() => {
                            track('assistant_link_opened', { kind: 'faq' });
                            close();
                          }}
                          className={linkClass}
                        >
                          {r.link.label}
                          <ArrowUpRight aria-hidden="true" className="size-4 shrink-0" />
                        </Link>
                      ) : null}
                      {r?.cards && r.cards.length > 0 ? (
                        <ul aria-label={copy.cardsLabel} className="mt-2.5 grid gap-2">
                          {r.cards.slice(0, 3).map((card) => {
                            const Icon = CARD_ICON[card.kind];
                            return (
                              <li key={card.href}>
                                <Link
                                  href={card.href}
                                  prefetch={false}
                                  onClick={() => {
                                    track('assistant_link_opened', { kind: card.kind });
                                    close();
                                  }}
                                  className="press group flex min-h-11 items-center gap-3 rounded-xl border border-line-card bg-surface-alt px-2.5 py-2 text-ink hover:border-accent-soft-text"
                                >
                                  <span
                                    aria-hidden="true"
                                    className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent-soft-text"
                                  >
                                    <Icon className="size-4" />
                                  </span>
                                  <span className="min-w-0 flex-1">
                                    <span className="block font-bold leading-snug [overflow-wrap:anywhere]">
                                      {card.title}
                                    </span>
                                    {card.subtitle ? (
                                      <span className="block text-xs text-muted [overflow-wrap:anywhere]">
                                        {card.subtitle}
                                      </span>
                                    ) : null}
                                  </span>
                                  <ChevronRight
                                    aria-hidden="true"
                                    className="size-4 shrink-0 text-muted motion-safe:transition-transform group-hover:translate-x-0.5"
                                  />
                                </Link>
                              </li>
                            );
                          })}
                        </ul>
                      ) : null}
                      {r?.handoff ? (
                        <a
                          href={copy.whatsapp.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="press mt-2.5 inline-flex min-h-11 items-center gap-2 rounded-pill bg-navy px-4 text-xs font-bold text-white"
                        >
                          <MessageCircle aria-hidden="true" className="size-4" />
                          {copy.whatsapp.label}
                        </a>
                      ) : null}
                      {action ? (
                        action.external ? (
                          <a
                            href={action.href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={linkClass}
                          >
                            {action.label}
                            <ArrowUpRight aria-hidden="true" className="size-4" />
                          </a>
                        ) : (
                          <Link href={action.href} onClick={close} className={linkClass}>
                            {action.label}
                            <ArrowUpRight aria-hidden="true" className="size-4" />
                          </Link>
                        )
                      ) : null}
                      {m.retryText ? (
                        <span className="mt-2 block">
                          <span className="block text-xs text-muted">{copy.error}</span>
                          <button
                            type="button"
                            disabled={typing}
                            onClick={() => {
                              void ask(
                                m.retryText ?? '',
                                entries.filter((e) => e.id !== m.id),
                              );
                            }}
                            className="press mt-1 inline-flex min-h-11 items-center gap-1.5 font-bold text-accent-soft-text disabled:opacity-50"
                          >
                            <RotateCcw aria-hidden="true" className="size-4" />
                            {copy.retry}
                          </button>
                        </span>
                      ) : null}
                      {r?.id && (r.source === 'faq' || r.source === 'answer') ? (
                        m.vote ? (
                          <span role="status" className="mt-2 block text-xs text-muted">
                            {copy.voteThanks}
                          </span>
                        ) : (
                          <span
                            role="group"
                            aria-label={copy.voteLabel}
                            className="-mb-1.5 mt-1 -ml-2 flex gap-1 border-t border-line pt-1"
                          >
                            <button
                              type="button"
                              aria-label={copy.helpful}
                              onClick={() => {
                                vote(m, 1);
                              }}
                              className="press inline-flex size-11 items-center justify-center rounded-full text-muted hover:bg-pill hover:text-ink"
                            >
                              <ThumbsUp aria-hidden="true" className="size-4" />
                            </button>
                            <button
                              type="button"
                              aria-label={copy.notHelpful}
                              onClick={() => {
                                vote(m, -1);
                              }}
                              className="press inline-flex size-11 items-center justify-center rounded-full text-muted hover:bg-pill hover:text-ink"
                            >
                              <ThumbsDown aria-hidden="true" className="size-4" />
                            </button>
                          </span>
                        )
                      ) : null}
                    </div>
                  </li>
                );
              })}
              {typing ? (
                <li className="assistant-rise flex items-end gap-2">
                  <span
                    aria-hidden="true"
                    className={`flex size-7 shrink-0 items-center justify-center rounded-full bg-accent-soft ring-1 ring-line-card ${last?.role === 'assistant' ? 'invisible' : ''}`}
                  >
                    <Bot className="size-4 text-accent-soft-text" />
                  </span>
                  <span className="sr-only">{copy.answering}</span>
                  <span
                    aria-hidden="true"
                    className="flex h-10 items-center gap-1 rounded-dialog rounded-bl-input border border-line-card bg-surface px-4 shadow-lift"
                  >
                    {[0, 1, 2].map((i) => (
                      <span
                        key={i}
                        className="assistant-dot size-1.5 rounded-full bg-muted"
                        style={{ animationDelay: `${String(i * 150)}ms` }}
                      />
                    ))}
                  </span>
                </li>
              ) : null}
            </ol>
          </div>

          {started ? null : (
            // Starter questions fill the empty panel (outside the live log: they are controls, not messages).
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-2 pb-3 [scrollbar-width:thin] max-sm:flex-none sm:pl-13">
              <ul aria-label={copy.suggestionsLabel} className="flex flex-wrap gap-2">
                {copy.suggestions.map((s, i) => (
                  <li
                    key={s.intent}
                    className="assistant-rise w-full"
                    style={{ animationDelay: `${String(80 + i * 40)}ms` }}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        void ask(s.label);
                      }}
                      className="press group flex min-h-11 w-full items-center justify-between gap-3 rounded-xl border border-line-card bg-surface px-3.5 py-2 text-left text-sm font-bold text-ink hover:border-accent-soft-text"
                    >
                      {s.label}
                      <ChevronRight
                        aria-hidden="true"
                        className="size-4 shrink-0 text-accent-soft-text motion-safe:transition-transform group-hover:translate-x-0.5"
                      />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="assistant-composer shrink-0 border-t border-line bg-surface px-3 pt-2.5">
          {offerChips ? (
            <ul aria-label={copy.suggestionsLabel} className="flex flex-wrap gap-2 pb-2.5">
              {copy.suggestions.map((s) => (
                <li key={s.intent}>
                  <button
                    type="button"
                    onClick={() => {
                      void ask(s.label);
                    }}
                    className="press inline-flex min-h-11 items-center rounded-pill border border-line-card bg-surface px-3 text-xs font-bold text-ink hover:bg-pill"
                  >
                    {s.label}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          {/* The pill is the form: the field and the send button sit side by side inside it (never one over the other). */}
          {/* Focus shows on the pill (a darker border inside it), not as a ring over the send button (founder 2026-12-03;
              globals.css .assistant-field). */}
          <form
            onSubmit={onSubmit}
            data-focus-host
            className="assistant-field flex items-center gap-1 rounded-pill border border-input-border bg-surface-alt p-0.5 pl-1"
          >
            <label htmlFor="assistant-input" className="sr-only">
              {copy.placeholder}
            </label>
            <input
              ref={inputRef}
              id="assistant-input"
              value={draft}
              maxLength={MAX_INPUT}
              autoComplete="off"
              enterKeyHint="send"
              placeholder={copy.placeholder}
              onChange={(e) => {
                setDraft(e.target.value);
              }}
              // 16 px on phones: iOS Safari zooms the page into a smaller field on focus.
              className="h-11 min-w-0 flex-1 rounded-pill bg-transparent px-3 text-base text-ink placeholder:text-muted sm:text-sm"
            />
            <button
              type="submit"
              aria-label={copy.send}
              disabled={!draft.trim() || typing}
              className="press inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-accent-button text-white hover:bg-accent-button-hover disabled:bg-pill disabled:text-muted"
            >
              <ArrowUp aria-hidden="true" className="size-5" />
            </button>
          </form>
          <p className="py-2 text-center text-xs leading-normal text-muted">{copy.note}</p>
        </div>
      </section>
    </>
  );
}
