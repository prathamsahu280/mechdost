'use client';

import {
  ArrowLeft,
  Ban,
  Bell,
  BellOff,
  Check,
  CheckCheck,
  Clock,
  Flag,
  Lock,
  MoreVertical,
  Share2,
} from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { localePath } from '@/lib/locale-path';
import { socialClient, type MessageView, type ThreadView } from '@/lib/ustaad/messages-api';
import { LoadFailed, LoadingBlock, SampleNote, btnPrimary, btnQuiet } from '../common';
import { VoiceNote } from '../media/voice-note';
import { useLightbox } from '../media/lightbox';
import { Composer } from './composer';
import { ComposerBar } from './composer-bar';
import { ReportDialog } from './report-dialog';
import {
  Avatar,
  LiveNote,
  MemberLine,
  backLink,
  useAct,
  useDmErrorText,
  useMemberName,
  useSocial,
} from './shared';
import {
  chronological,
  composerMode,
  countIncoming,
  dayWord,
  groupByDay,
  isClosedThread,
  isNearBottom,
  shouldPinToBottom,
  tickState,
} from './view';

/**
 * One conversation (spec 23 § 5 `/ustaad/messages/[id]`; SR-33–35), WhatsApp habit: their messages on the left,
 * mine on the right in navy, oldest at the top, "Show older" above. Ticks are words as well as icons (Sent / Seen),
 * and my held message says "Being checked" (only I see it; the other member never does). Before acceptance the
 * receiver sees Accept / Decline and the sender a waiting note; the composer (text, hold-to-talk voice, photo) shows
 * only on an open conversation. "More" holds mute notices, report and block. Whenever an action replaces the focused
 * control, focus moves to the control that replaces it (accessibility review 2026-11-26).
 */
/** How long the polite line stays before it is cleared (so the next arrival is announced again). */
const ANNOUNCE_MS = 5000;
/** The thread's own header, sticky under the 56 px network header; the composer is a fixed bar (composer-bar.tsx). */
const STICKY_HEAD =
  'sticky top-14 z-20 -mx-4 grid gap-3 border-b border-line-card bg-surface-raised px-4 py-2 tab:-mx-6 tab:px-6';

export function ThreadScreen({ id }: { id: string }) {
  const t = useTranslations('ustaad.messages');
  const locale = useLocale();
  const errorText = useDmErrorText();
  const { loaded, reload, refresh, sample } = useSocial((c) => c.messages(id, null), id);
  const [older, setOlder] = useState<{ items: MessageView[]; next: string | null } | null>(null);
  const [olderBusy, setOlderBusy] = useState(false);
  const [olderError, setOlderError] = useState<string | null>(null);
  const [blocked, setBlocked] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  // One polite line for new messages from the other member; the region is mounted empty first (L-UCE2).
  const [announce, setAnnounce] = useState('');
  const knownIds = useRef<Set<string> | null>(null);
  const [arrived, setArrived] = useState<ReadonlySet<string>>(new Set());
  const listRef = useRef<HTMLOListElement>(null);
  const scrolled = useRef(false);
  const pinned = useRef(true);
  const rootRef = useRef<HTMLDivElement>(null);
  const readSent = useRef(false);

  const data = loaded.state === 'ok' ? loaded.data : null;
  const thread = data?.thread ?? null;
  const next = older ? older.next : (data?.nextCursor ?? null);
  const seen = new Set<string>();
  const merged = [...(data?.items ?? []), ...(older?.items ?? [])].filter((m) =>
    seen.has(m.id) ? false : (seen.add(m.id), true),
  );
  const messages = chronological(merged);
  const days = groupByDay(messages);
  // Every photo of the conversation in reading order: a tap opens the shared viewer and a swipe moves between them.
  const photoIds = days.flatMap((d) =>
    d.items.flatMap((m) => (m.kind === 'photo' && m.mediaId ? [m.mediaId] : [])),
  );
  const lightbox = useLightbox(photoIds);
  const nowIso = new Date().toISOString();
  const dayLabel = (day: string) =>
    new Intl.DateTimeFormat(locale === 'hi' ? 'hi-IN' : 'en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'Asia/Kolkata',
    }).format(new Date(`${day}T12:00:00+05:30`));

  // Read receipt once the conversation is on screen (the other member's ticks turn to "Seen").
  useEffect(() => {
    if (!thread || readSent.current || thread.status !== 'open') return;
    readSent.current = true;
    void socialClient(locale).then((c) => c.markRead(id));
  }, [thread, id, locale]);
  // A new message from the other member is announced once (never on first load, never for my own or older ones).
  const otherName = useMemberName()(thread?.other ?? { displayName: '', displayNameHi: null });
  // The line is cleared after a few seconds, so the same words are announced again for the next arrival and are
  // never left standing in the page for a screen reader's browse mode to read twice.
  useEffect(() => {
    if (announce === '') return;
    const id = window.setTimeout(() => {
      setAnnounce('');
    }, ANNOUNCE_MS);
    return () => {
      window.clearTimeout(id);
    };
  }, [announce]);
  useEffect(() => {
    if (!data) return;
    const ids = [...data.items, ...(older?.items ?? [])];
    const fresh = countIncoming(knownIds.current, ids);
    // A message that arrives while the thread is open fades in (150 ms); the first load and older pages never do.
    const before = knownIds.current;
    if (before) {
      const added = data.items.filter((m) => !before.has(m.id)).map((m) => m.id);
      if (added.length > 0) setArrived((prev) => new Set([...prev, ...added]));
    }
    knownIds.current = new Set(ids.map((m) => m.id));
    if (fresh > 0) setAnnounce(t('newIncomingNote', { name: otherName }));
  }, [data, older, otherName, t]);
  // Coming back to the tab brings in what arrived meanwhile (no polling; the thread list pings elsewhere).
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refresh]);
  // Like a chat: the newest message is in view on first open, and stays in view while the person is at the bottom
  // (a new message, an image or voice note that finishes loading, the list coming back after a skeleton). Scrolled up
  // to read, the view never moves (founder video 2026-12-01: the chat jumped to the oldest message).
  const toBottom = useCallback(() => {
    // The real bottom of the page: the list's bottom padding (the fixed bar's height) is included, so the newest
    // message ends above the bar.
    window.scrollTo({ top: document.documentElement.scrollHeight });
  }, []);
  useEffect(() => {
    const onScroll = () => {
      pinned.current = isNearBottom({
        scrollY: window.scrollY,
        innerHeight: window.innerHeight,
        docHeight: document.documentElement.scrollHeight,
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
    };
  }, []);
  // The keyboard opening or closing changes the visible height, not the page: keep the newest message in view.
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const onResize = () => {
      if (pinned.current) toBottom();
    };
    vv.addEventListener('resize', onResize);
    return () => {
      vv.removeEventListener('resize', onResize);
    };
  }, [toBottom]);
  useEffect(() => {
    if (!data) {
      // A skeleton or error replaced the list: the next list opens at the newest message again.
      scrolled.current = false;
      pinned.current = true;
      return;
    }
    if (shouldPinToBottom({ firstLoad: !scrolled.current, wasPinned: pinned.current })) {
      scrolled.current = true;
      toBottom();
    }
  }, [data, toBottom]);
  // Late-loading media and growing bubbles change the height after the first scroll: follow while pinned.
  useEffect(() => {
    const root = rootRef.current;
    if (!root || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      if (pinned.current) toBottom();
    });
    ro.observe(root);
    return () => {
      ro.disconnect();
    };
  }, [toBottom]);

  async function loadOlder() {
    if (!next || olderBusy) return;
    setOlderBusy(true);
    setOlderError(null);
    const r = await (await socialClient(locale)).messages(id, next);
    setOlderBusy(false);
    if (!r.ok) {
      setOlderError(r.code);
      return;
    }
    setOlder({ items: [...(older?.items ?? []), ...r.data.items], next: r.data.nextCursor });
    setAnnounce(t('moreLoaded', { n: r.data.items.length }));
    // The button leaves when nothing older is left: focus the conversation instead of losing it.
    if (r.data.nextCursor === null) requestAnimationFrame(() => listRef.current?.focus());
  }

  return (
    // As tall as the content area: the sticky header sticks within this box, so a short thread (a blocked one) does
    // not carry its header up under the network bar when the page scrolls (UI state audit 2026-11-29, 480 px).
    <div
      ref={rootRef}
      data-ustaad-thread
      className="mx-auto -mb-8 grid pb-[var(--composer-h,0px)] min-h-[calc(100dvh-56px-16px)] max-w-2xl grid-cols-1 content-start gap-3 nav:-mb-14 nav:min-h-[calc(100dvh-56px-32px)]"
    >
      {thread ? null : (
        <>
          <Link
            href={localePath('/ustaad/messages', locale)}
            className={backLink}
            data-track="ustaad_thread_back"
          >
            <ArrowLeft aria-hidden="true" className="size-5" />
            {t('backToMessages')}
          </Link>
          <h1 className="sr-only">{t('title')}</h1>
        </>
      )}
      {/* The one polite region of the thread: new messages and "N earlier messages loaded". */}
      <p role="status" className="sr-only">
        {announce}
      </p>
      <SampleNote show={sample} />
      {loaded.state === 'loading' ? <LoadingBlock /> : null}
      {loaded.state === 'error' ? <LoadFailed message={errorText(loaded.code)} onRetry={reload} /> : null}
      {thread ? (
        <>
          <ThreadHeader
            thread={thread}
            lastTheirs={merged.find((m) => !m.mine)?.id ?? null}
            blocked={blocked}
            onBlocked={(b) => {
              setBlocked(b);
              if (!b) refresh();
            }}
            onNote={setNote}
            onChanged={refresh}
          />
          <LiveNote text={note} />
          {blocked ? null : (
            <>
              {next ? (
                <button
                  type="button"
                  className={`${btnQuiet} scroll-mt-32 justify-self-center`}
                  onClick={() => void loadOlder()}
                  aria-disabled={olderBusy}
                  data-track="ustaad_thread_older"
                >
                  {olderBusy ? t('loadingMore') : t('showOlder')}
                </button>
              ) : null}
              <LiveNote tone="error" text={olderError ? errorText(olderError) : null} />
              <ol
                ref={listRef}
                tabIndex={-1}
                aria-label={t('conversationLabel')}
                className="grid gap-4 rounded-xl py-2 focus-visible:outline-3 focus-visible:outline-focus"
              >
                {days.map((d) => (
                  <li key={d.day} className="grid gap-3">
                    <h2 className="justify-self-center rounded-full bg-pill px-3 py-1 text-xs font-bold text-muted">
                      {dayWord(d.day, nowIso) ? t(dayWord(d.day, nowIso) ?? 'today') : dayLabel(d.day)}
                    </h2>
                    <ol className="grid gap-3">
                      {d.items.map((m) => (
                        <li key={m.id} className={`flex ${m.mine ? 'justify-end' : 'justify-start'}`}>
                          <Bubble m={m} fresh={arrived.has(m.id)} onPhoto={lightbox.open} />
                        </li>
                      ))}
                    </ol>
                  </li>
                ))}
              </ol>
              <ThreadFooter thread={thread} onChanged={refresh} onNote={setNote} />
            </>
          )}
        </>
      ) : null}
      {lightbox.viewer}
    </div>
  );
}

function ThreadHeader({
  thread,
  lastTheirs,
  blocked,
  onBlocked,
  onNote,
  onChanged,
}: {
  thread: ThreadView;
  lastTheirs: string | null;
  blocked: boolean;
  onBlocked: (b: boolean) => void;
  onNote: (s: string | null) => void;
  onChanged: () => void;
}) {
  const t = useTranslations('ustaad.messages');
  const locale = useLocale();
  const name = useMemberName()(thread.other);
  const errorText = useDmErrorText();
  const { act, busy, error } = useAct();
  const [open, setOpen] = useState(false);
  const [confirmBlock, setConfirmBlock] = useState(false);
  const [reporting, setReporting] = useState(false);
  const menuId = useId();
  const confirmId = useId();
  const moreRef = useRef<HTMLButtonElement>(null);
  const blockRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const unblockRef = useRef<HTMLButtonElement>(null);
  /** Set by a block / unblock the member just did, so focus follows the swapped header (never on first render). */
  const focusAfter = useRef<'unblock' | 'more' | null>(null);

  useEffect(() => {
    const target = focusAfter.current;
    if (!target) return;
    focusAfter.current = null;
    (target === 'unblock' ? unblockRef : moreRef).current?.focus();
  }, [blocked]);
  /** Set by Cancel on the block confirmation, so focus goes back to Block once the three buttons are back. */
  const backToBlock = useRef(false);
  // The confirmation takes the place of the three buttons (UI state audit 2026-11-29: below them, in the menu's
  // 40 vh scroll box, a long name pushed Block now / Cancel out of view at 320 px): focus its safe answer (Cancel).
  useEffect(() => {
    if (confirmBlock) cancelRef.current?.focus();
    else if (backToBlock.current) {
      backToBlock.current = false;
      blockRef.current?.focus();
    }
  }, [confirmBlock]);

  async function mute() {
    const r = await act('mute', (c) => c.muteThread(thread.id, !thread.muted));
    if (r) {
      onNote(r.muted ? t('mutedNote') : t('unmutedNote'));
      onChanged();
    }
  }
  async function block(on: boolean) {
    const r = await act('block', (c) => c.block(thread.other.id, on));
    if (!r) return;
    setConfirmBlock(false);
    setOpen(false);
    focusAfter.current = r.blocked ? 'unblock' : 'more';
    onBlocked(r.blocked);
    onNote(r.blocked ? t('blockedNote', { name }) : t('unblockedNote', { name }));
  }
  function closeMenu() {
    setOpen(false);
    setConfirmBlock(false);
    moreRef.current?.focus();
  }

  if (blocked)
    return (
      <div className={STICKY_HEAD}>
        <h1 className="font-heading text-[16px] font-extrabold text-ink">
          <span data-user-content>{name}</span>
        </h1>
        <p className="text-[15px] text-ink">
          {t.rich('youBlocked', { who: name, name: (chunks) => <span data-user-content>{chunks}</span> })}
        </p>
        <button
          ref={unblockRef}
          type="button"
          className={`${btnQuiet} justify-self-start`}
          onClick={() => void block(false)}
          aria-disabled={busy !== null}
          data-track="ustaad_thread_unblock"
        >
          {t('unblock')}
        </button>
        <LiveNote tone="error" text={error ? errorText(error) : null} />
      </div>
    );

  return (
    <div className={STICKY_HEAD}>
      <div className="flex items-center gap-2">
        <Link
          href={localePath('/ustaad/messages', locale)}
          aria-label={t('backToMessages')}
          className="press -ml-2 inline-flex size-12 shrink-0 items-center justify-center rounded-full text-ink hover:bg-pill focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-focus"
          data-track="ustaad_thread_back"
        >
          <ArrowLeft aria-hidden="true" className="size-6" />
        </Link>
        <Avatar name={name} photoMediaId={thread.other.photoMediaId} />
        <div className="min-w-0 flex-1">
          <MemberLine m={thread.other} heading />
        </div>
        <button
          ref={moreRef}
          type="button"
          aria-expanded={open}
          aria-controls={open ? menuId : undefined}
          onClick={() => {
            setOpen((o) => !o);
            setConfirmBlock(false);
          }}
          aria-label={t('more')}
          className="press inline-flex size-12 shrink-0 items-center justify-center rounded-full text-ink hover:bg-pill focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-focus"
          data-track="ustaad_thread_more"
        >
          <MoreVertical aria-hidden="true" className="size-6" />
        </button>
      </div>
      {open ? (
        <div
          id={menuId}
          className="grid max-h-[40vh] gap-2 overflow-auto border-t border-line-card pt-3 sm:grid-cols-3"
          onKeyDown={(e) => {
            if (e.key === 'Escape' && !reporting) {
              e.stopPropagation();
              closeMenu();
            }
          }}
        >
          {confirmBlock ? null : (
            <>
              <button
                type="button"
                className={btnQuiet}
                onClick={() => void mute()}
                aria-disabled={busy !== null}
                data-track="ustaad_thread_mute"
              >
                {thread.muted ? (
                  <Bell aria-hidden="true" className="size-5" />
                ) : (
                  <BellOff aria-hidden="true" className="size-5" />
                )}
                {thread.muted ? t('unmuteThread') : t('muteThread')}
              </button>
              <button
                type="button"
                className={btnQuiet}
                onClick={() => {
                  setReporting(true);
                }}
                data-track="ustaad_thread_report"
              >
                <Flag aria-hidden="true" className="size-5" />
                {t('report')}
              </button>
              <button
                ref={blockRef}
                type="button"
                className={`${btnQuiet} text-error`}
                onClick={() => {
                  setConfirmBlock(true);
                }}
                data-track="ustaad_thread_block"
              >
                <Ban aria-hidden="true" className="size-5" />
                {t('block')}
              </button>
            </>
          )}
          {confirmBlock ? (
            <div
              role="group"
              aria-labelledby={confirmId}
              className="grid gap-2 rounded-xl bg-error-bg p-3 sm:col-span-3"
            >
              <p id={confirmId} className="text-[15px] text-ink">
                {t('blockConfirm')}
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={`${btnQuiet} border-error text-error`}
                  onClick={() => void block(true)}
                  aria-disabled={busy !== null}
                  data-track="ustaad_thread_block_confirm"
                >
                  {busy === 'block' ? t('working') : t('blockYes')}
                </button>
                <button
                  ref={cancelRef}
                  type="button"
                  className={btnQuiet}
                  onClick={() => {
                    backToBlock.current = true;
                    setConfirmBlock(false);
                  }}
                  data-track="ustaad_thread_block_cancel"
                >
                  {t('cancel')}
                </button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
      <LiveNote tone="error" text={error ? errorText(error) : null} />
      {reporting ? (
        <ReportDialog
          target={lastTheirs ? { type: 'message', id: lastTheirs } : { type: 'member', id: thread.other.id }}
          onClose={(sent) => {
            // The dialog closes itself first, so the browser returns focus to the Report button.
            setReporting(false);
            if (sent) onNote(t('reportSent'));
          }}
        />
      ) : null}
    </div>
  );
}

function ThreadFooter(props: {
  thread: ThreadView;
  onChanged: () => void;
  onNote: (s: string | null) => void;
}) {
  return (
    <ComposerBar>
      <FooterBody {...props} />
    </ComposerBar>
  );
}

function FooterBody({
  thread,
  onChanged,
  onNote,
}: {
  thread: ThreadView;
  onChanged: () => void;
  onNote: (s: string | null) => void;
}) {
  const t = useTranslations('ustaad.messages');
  const name = useMemberName()(thread.other);
  const errorText = useDmErrorText();
  const { act, busy, error } = useAct();
  const mode = composerMode(thread);
  const [decided, setDecided] = useState<'accept' | 'decline' | null>(null);
  const closedRef = useRef<HTMLParagraphElement>(null);

  // After Decline the buttons leave: focus the closed note that replaces them.
  useEffect(() => {
    if (mode === 'closed' && decided === 'decline') closedRef.current?.focus();
  }, [mode, decided]);

  async function decide(action: 'accept' | 'decline') {
    const r = await act(action, (c) => c.threadAction(thread.id, action));
    if (!r) return;
    setDecided(action);
    onNote(action === 'accept' ? t('acceptedNote') : t('declinedNote'));
    onChanged();
  }

  // Closed (declined or blocked): one line of words and no composer, before a send is ever tried.
  if (isClosedThread(thread))
    return (
      <p
        ref={closedRef}
        tabIndex={-1}
        className="flex items-center gap-2 rounded-xl bg-pill p-4 text-[15px] text-ink focus-visible:outline-3 focus-visible:outline-focus"
      >
        <Lock aria-hidden="true" className="size-5 shrink-0 text-muted" />
        {t('closedNote')}
      </p>
    );
  if (mode === 'open')
    return (
      <Composer
        threadId={thread.id}
        onSent={onChanged}
        onNote={onNote}
        // After Accept the composer replaces the buttons: the message field takes focus.
        focusOnMount={decided === 'accept'}
      />
    );
  if (mode === 'waiting')
    return (
      <p
        role="note"
        className="flex items-start gap-2 rounded-xl bg-info-bg p-4 text-[15px] leading-relaxed text-ink"
      >
        <Clock aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-info" />
        <span>
          {t.rich('waitingNote', { who: name, name: (chunks) => <span data-user-content>{chunks}</span> })}
        </span>
      </p>
    );
  if (mode === 'decide')
    return (
      <div className="grid gap-3">
        <p className="text-[15px] leading-relaxed text-ink">
          {t.rich('decideNote', { who: name, name: (chunks) => <span data-user-content>{chunks}</span> })}
        </p>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            className={btnPrimary}
            onClick={() => void decide('accept')}
            aria-disabled={busy !== null}
            data-track="ustaad_thread_accept"
          >
            <Check aria-hidden="true" className="size-5" />
            {busy === 'accept' ? t('working') : t('accept')}
          </button>
          <button
            type="button"
            className={btnQuiet}
            onClick={() => void decide('decline')}
            aria-disabled={busy !== null}
            data-track="ustaad_thread_decline"
          >
            {busy === 'decline' ? t('working') : t('decline')}
          </button>
        </div>
        <LiveNote tone="error" text={error ? errorText(error) : null} />
      </div>
    );
  return null;
}

function Bubble({
  m,
  fresh,
  onPhoto,
}: {
  m: MessageView;
  fresh: boolean;
  onPhoto: (mediaId: string, opener: HTMLElement) => void;
}) {
  const t = useTranslations('ustaad.messages');
  const locale = useLocale();
  const tick = tickState(m);
  const time = new Intl.DateTimeFormat(locale === 'hi' ? 'hi-IN' : 'en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  }).format(new Date(m.createdAt));
  const mine = m.mine;
  return (
    <div
      className={`grid max-w-[85%] gap-2 rounded-[18px] px-4 py-3 shadow-card sm:max-w-[75%] ${
        fresh ? 'ustaad-bubble-in ' : ''
      }${
        mine
          ? `rounded-br-lg border border-white/15 bg-navy-raised text-white ${m.pending ? 'outline-2 outline-offset-2 outline-warning outline-dashed' : ''}`
          : 'rounded-bl-lg border border-line-card bg-surface text-ink'
      }`}
    >
      <span className="sr-only">{mine ? t('you') : t('them')}</span>
      {m.kind === 'voice' && m.mediaId ? (
        <VoiceNote mediaId={m.mediaId} tone={mine ? 'dark' : 'light'} info={{ ...m.voice, mine }} />
      ) : null}
      {m.kind === 'photo' && m.mediaId ? <PhotoBubble mediaId={m.mediaId} onOpen={onPhoto} /> : null}
      {m.kind === 'post_share' && m.postId ? (
        <Link
          href={localePath(`/ustaad/p/${m.postId}`, locale)}
          className={`inline-flex min-h-12 scroll-mt-32 scroll-mb-28 items-center gap-2 rounded-xl px-3 font-bold underline-offset-4 hover:underline focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-focus ${
            mine ? 'bg-white/12 text-white' : 'bg-pill text-ink'
          }`}
          data-track="ustaad_thread_post_open"
        >
          <Share2 aria-hidden="true" className="size-5" />
          {t('sharedPost')}
        </Link>
      ) : null}
      {m.text ? (
        <p data-user-content className="text-[16px] leading-relaxed break-words whitespace-pre-wrap">
          {m.text}
        </p>
      ) : null}
      <p className={`flex items-center justify-end gap-2 text-xs ${mine ? 'text-white/80' : 'text-muted'}`}>
        <time dateTime={m.createdAt} className="whitespace-nowrap">
          {time}
        </time>
        {tick === 'pending' ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-warning-bg px-2 py-0.5 font-bold text-warning">
            <Clock aria-hidden="true" className="size-4" />
            {t('tick_pending')}
          </span>
        ) : null}
        {tick === 'seen' ? (
          <span className="inline-flex items-center gap-1 font-bold">
            <CheckCheck aria-hidden="true" className="size-4" />
            {t('tick_seen')}
          </span>
        ) : null}
        {tick === 'sent' ? (
          <span className="inline-flex items-center gap-1">
            <Check aria-hidden="true" className="size-4" />
            {t('tick_sent')}
          </span>
        ) : null}
      </p>
      {tick === 'pending' ? <p className="text-sm text-white/90">{t('pendingNote')}</p> : null}
    </div>
  );
}

/** A photo in a message: the short-lived URL is fetched only when the bubble scrolls into view (low data). */
function PhotoBubble({
  mediaId,
  onOpen,
}: {
  mediaId: string;
  onOpen: (mediaId: string, opener: HTMLElement) => void;
}) {
  const t = useTranslations('ustaad.messages');
  const locale = useLocale();
  const box = useRef<HTMLDivElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let live = true;
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      io.disconnect();
      void socialClient(locale)
        .then((c) => c.mediaUrl(mediaId))
        .then((r) => {
          if (!live) return;
          if (r.ok) setUrl(r.data.url);
          else setFailed(true);
        });
    });
    io.observe(el);
    return () => {
      live = false;
      io.disconnect();
    };
  }, [mediaId, locale]);
  return (
    // max-w in vw, not %: a percentage of the bubble, which takes its width from this photo, let the bubble shrink
    // below its own time line (UI state audit 2026-11-29: "9:12 pm" stuck out of a photo bubble by 24 px at 320 px).
    <div ref={box} className="relative aspect-[4/3] w-64 max-w-[60vw] overflow-hidden rounded-xl bg-white/10">
      {url ? (
        <Image src={url} alt="" fill unoptimized sizes="256px" className="object-cover" />
      ) : (
        // Loading is told to screen readers only (the box is already a quiet placeholder): visible words would sit under
        // the photo's button. A failed photo shows its words and has no button.
        <span
          className={failed ? 'absolute inset-0 grid place-items-center p-2 text-center text-sm' : 'sr-only'}
        >
          {failed ? t('photoFailed') : t('photoLoading')}
        </span>
      )}
      {/* The whole photo is one button (founder video 2026-12-01: tapping a photo did nothing): it opens the same
          full-screen viewer as the feed, over all photos of this conversation. */}
      {failed ? null : (
        <button
          type="button"
          aria-label={t('openPhoto')}
          data-photo-open
          data-photo-id={mediaId}
          onClick={(e) => {
            onOpen(mediaId, e.currentTarget);
          }}
          className="absolute inset-0 block size-full cursor-zoom-in rounded-none focus-visible:outline-3 focus-visible:-outline-offset-4 focus-visible:outline-focus"
        />
      )}
    </div>
  );
}
