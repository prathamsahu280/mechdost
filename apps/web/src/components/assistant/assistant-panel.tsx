'use client';

import { ArrowUpRight, Bot, MessageCircle, RotateCcw, Send, ThumbsDown, ThumbsUp, X } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState, type SyntheticEvent } from 'react';
import type { AssistantCopy } from '@/assistant/copy';
import type { Intent } from '@/assistant/intents';
import {
  defaultTransport,
  staticTransport,
  type AssistantReply,
  type ChatMessage,
} from '@/assistant/transport';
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
  'mt-2 flex items-center gap-1 font-bold text-accent-soft-text underline-offset-4 hover:underline';

/**
 * Assistant chat panel (spec 18). Non-modal dialog: the page stays usable, Esc closes and focus returns to the
 * launcher. Messages are announced politely. Answers come from the transport: free FAQ answers and model answers
 * from the API (with result links, a WhatsApp hand-off and a thumbs up/down), or the built-in answers when the API is
 * off. A failed request shows the built-in answer with "Try again"; focus never moves on its own.
 */
export default function AssistantPanel({
  copy,
  open,
  onClose,
}: {
  copy: AssistantCopy;
  open: boolean;
  onClose: () => void;
}) {
  const [entries, setEntries] = useState<Entry[]>([{ id: 0, role: 'assistant', text: copy.greeting }]);
  const [draft, setDraft] = useState('');
  const [typing, setTyping] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const nextId = useRef(1);
  // One transport per panel: the API one remembers when the server has no assistant configured.
  const [transport] = useState(() => defaultTransport(copy.locale));

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  useEffect(() => {
    const list = listRef.current;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (list) list.scrollTo({ top: list.scrollHeight, behavior: reduce ? 'auto' : 'smooth' });
  }, [entries, typing]);

  async function ask(text: string, history?: Entry[]) {
    const clean = text.trim().slice(0, MAX_INPUT);
    if (!clean || typing) return;
    const user: Entry = { id: nextId.current++, role: 'user', text: clean };
    const base = history ?? [...entries, user];
    if (!history) setEntries(base);
    setDraft('');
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
    // Focus stays in the panel (a retried or voted entry is replaced, so its button disappears).
    inputRef.current?.focus();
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
    // The vote buttons are replaced by the thanks line: keep focus in the panel.
    inputRef.current?.focus();
  }

  return (
    <section
      id="assistant-panel"
      role="dialog"
      aria-modal="false"
      aria-labelledby="assistant-title"
      hidden={!open}
      onKeyDown={(e) => {
        // Esc closes the panel (the launcher takes focus back); a key another control handled is left alone.
        if (e.key === 'Escape' && !e.defaultPrevented) onClose();
      }}
      className="motion-safe:animate-page-in fixed right-4 z-50 flex h-[min(560px,calc(100dvh-200px))] min-h-[min(20rem,calc(100dvh-1rem))] w-[min(380px,calc(100vw-2rem))] flex-col overflow-hidden rounded-dialog border border-line-card bg-surface shadow-dialog bottom-[calc(84px+env(safe-area-inset-bottom))] nav:right-6 nav:bottom-6"
    >
      <header className="flex items-start gap-3 bg-navy px-4 py-3 text-white">
        <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-white/10">
          <Bot aria-hidden="true" className="size-5 text-accent-light" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="assistant-title" className="font-heading text-base font-extrabold">
            {copy.title}
          </h2>
          <p className="text-xs text-hero-copy">{copy.subtitle}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={copy.close}
          className="press inline-flex size-11 items-center justify-center rounded-full hover:bg-white/10"
        >
          <X aria-hidden="true" className="size-5" />
        </button>
      </header>

      <div
        ref={listRef}
        role="log"
        aria-live="polite"
        aria-label={copy.title}
        tabIndex={0}
        className="flex-1 overflow-y-auto px-4 py-4"
      >
        <ol className="space-y-3">
          {entries.map((m) => {
            const r = m.reply;
            // Built-in answers keep their action link; API answers bring their own link and cards.
            const action =
              m.role === 'assistant' && m.intent && (!r || r.source === 'static')
                ? copy.answers[m.intent].action
                : undefined;
            return (
              <li key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`motion-safe:animate-page-in max-w-[85%] min-w-0 rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed break-words ${
                    m.role === 'user'
                      ? 'rounded-br-md bg-accent-button text-white'
                      : 'rounded-bl-md bg-pill text-ink'
                  }`}
                >
                  <span className="sr-only">{m.role === 'user' ? copy.you : copy.bot}: </span>
                  {r?.source === 'faq' ? (
                    <span className="mb-1 block text-xs font-bold uppercase tracking-wide text-muted">
                      {copy.freeTag}
                    </span>
                  ) : null}
                  <span className="whitespace-pre-line">{m.text}</span>
                  {r?.link ? (
                    <Link href={r.link.href} prefetch={false} onClick={onClose} className={linkClass}>
                      {r.link.label}
                      <ArrowUpRight aria-hidden="true" className="size-4 shrink-0" />
                    </Link>
                  ) : null}
                  {r?.cards && r.cards.length > 0 ? (
                    <ul aria-label={copy.cardsLabel} className="mt-2 space-y-1.5">
                      {r.cards.slice(0, 3).map((card) => (
                        <li key={card.href}>
                          <Link
                            href={card.href}
                            prefetch={false}
                            onClick={() => {
                              track('assistant_link_opened', { kind: card.kind });
                              onClose();
                            }}
                            className="press flex min-h-11 items-center justify-between gap-2 rounded-xl border border-line-card bg-surface px-3 py-2 text-ink hover:border-accent-soft-text"
                          >
                            <span className="min-w-0">
                              <span className="block font-bold [overflow-wrap:anywhere]">{card.title}</span>
                              {card.subtitle ? (
                                <span className="block text-xs text-muted [overflow-wrap:anywhere]">
                                  {card.subtitle}
                                </span>
                              ) : null}
                            </span>
                            <ArrowUpRight aria-hidden="true" className="size-4 shrink-0" />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {r?.handoff ? (
                    <a
                      href={copy.whatsapp.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="press mt-2 inline-flex min-h-11 items-center gap-2 rounded-pill bg-navy px-3.5 text-xs font-bold text-white"
                    >
                      <MessageCircle aria-hidden="true" className="size-4" />
                      {copy.whatsapp.label}
                    </a>
                  ) : null}
                  {action ? (
                    action.external ? (
                      <a href={action.href} target="_blank" rel="noopener noreferrer" className={linkClass}>
                        {action.label}
                        <ArrowUpRight aria-hidden="true" className="size-4" />
                      </a>
                    ) : (
                      <Link href={action.href} onClick={onClose} className={linkClass}>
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
                      <span role="group" aria-label={copy.voteLabel} className="mt-1 flex gap-1">
                        <button
                          type="button"
                          aria-label={copy.helpful}
                          onClick={() => {
                            vote(m, 1);
                          }}
                          className="press inline-flex size-11 items-center justify-center rounded-full text-muted hover:bg-surface hover:text-ink"
                        >
                          <ThumbsUp aria-hidden="true" className="size-4" />
                        </button>
                        <button
                          type="button"
                          aria-label={copy.notHelpful}
                          onClick={() => {
                            vote(m, -1);
                          }}
                          className="press inline-flex size-11 items-center justify-center rounded-full text-muted hover:bg-surface hover:text-ink"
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
            <li className="flex justify-start">
              <span className="sr-only">{copy.answering}</span>
              <span aria-hidden="true" className="flex gap-1 rounded-2xl rounded-bl-md bg-pill px-4 py-3">
                {[0, 1, 2].map((i) => (
                  <span
                    key={i}
                    className="size-2 motion-safe:animate-bounce rounded-full bg-muted"
                    style={{ animationDelay: `${i * 120}ms` }}
                  />
                ))}
              </span>
            </li>
          ) : null}
        </ol>
      </div>

      <div className="border-t border-line px-3 pt-2">
        <ul aria-label={copy.suggestionsLabel} className="flex flex-wrap gap-2 pb-2">
          {copy.suggestions.map((s) => (
            <li key={s.intent}>
              <button
                type="button"
                onClick={() => {
                  void ask(s.label);
                }}
                className="press inline-flex min-h-11 items-center rounded-pill border border-line-card px-3 text-xs font-bold text-ink hover:bg-pill"
              >
                {s.label}
              </button>
            </li>
          ))}
        </ul>
        <form onSubmit={onSubmit} className="flex items-center gap-2 pb-2">
          <label htmlFor="assistant-input" className="sr-only">
            {copy.placeholder}
          </label>
          <input
            ref={inputRef}
            id="assistant-input"
            value={draft}
            maxLength={MAX_INPUT}
            autoComplete="off"
            placeholder={copy.placeholder}
            onChange={(e) => {
              setDraft(e.target.value);
            }}
            className="min-h-11 min-w-0 flex-1 rounded-input border border-input-border bg-surface px-3 text-sm text-ink placeholder:text-muted"
          />
          <button
            type="submit"
            aria-label={copy.send}
            disabled={!draft.trim() || typing}
            className="press inline-flex size-11 shrink-0 items-center justify-center rounded-input bg-accent-button text-white hover:bg-accent-button-hover disabled:opacity-50"
          >
            <Send aria-hidden="true" className="size-4" />
          </button>
        </form>
        <p className="pb-2 text-center text-xs text-muted">{copy.note}</p>
      </div>
    </section>
  );
}
