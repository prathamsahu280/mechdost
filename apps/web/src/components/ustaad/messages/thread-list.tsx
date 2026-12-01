'use client';

import {
  BellOff,
  Camera,
  ChevronRight,
  Inbox,
  MessageCircle,
  MessageCirclePlus,
  Mic,
  Share2,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useRef } from 'react';
import { localePath } from '@/lib/locale-path';
import type { ThreadView } from '@/lib/ustaad/messages-api';
import { LoadFailed, LoadingBlock, SampleNote, btnPrimary, useTimeAgo } from '../common';
import { PehchaanTag } from '../common/pehchaan-tag';
import { Avatar, MoreButton, TabLinks, useDmErrorText, useMemberName, usePaged, useSocial } from './shared';
import { THREAD_BOXES, previewOf, type ThreadBox } from './view';

/**
 * Messages (spec 23 § 5 `/ustaad/messages`, WhatsApp habit): Chats, Requests (to me: accept or decline inside) and
 * Sent (my requests waiting). One row per conversation: initials, the name as written, the time, and an unread dot
 * with the word "New" (the API gives no last-message text, so none is shown). The address keeps the tab.
 */
export function ThreadList({ box }: { box: ThreadBox }) {
  const t = useTranslations('ustaad.messages');
  const locale = useLocale();
  const errorText = useDmErrorText();
  const list = usePaged((c, cursor) => c.threads(box, cursor), box);
  const { loaded, items, next, loadMore, busy, moreError, reload, sample } = list;
  const heading = useRef<HTMLHeadingElement>(null);
  // Requests wait in their own group above the chats (WhatsApp habit); the count comes from the first page.
  const requests = useSocial(
    (c) =>
      box === 'inbox'
        ? c.threads('requests', null)
        : Promise.resolve({ ok: true as const, data: { items: [], nextCursor: null } }),
    `requests-${box}`,
  );
  const requestCount = requests.loaded.state === 'ok' ? requests.loaded.data.items.length : 0;

  return (
    <div className="mx-auto grid max-w-2xl grid-cols-1 gap-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid min-w-0 flex-1 gap-1 basis-56">
          <h1
            ref={heading}
            tabIndex={-1}
            className="font-heading text-[clamp(24px,5vw,32px)] font-extrabold tracking-[-0.02em] text-ink"
          >
            {t('title')}
          </h1>
          <p className="text-[15px] leading-relaxed text-muted">{t('intro')}</p>
        </div>
        {/* The one way to start a conversation: pick a member (their profile's Message opens the request form,
            so a first message is still a request until accepted). The empty state carries its own button. */}
        {loaded.state === 'ok' && items.length === 0 ? null : (
          <Link
            href={localePath('/ustaad/discover', locale)}
            className={`${btnPrimary} shrink-0`}
            data-track="ustaad_messages_new_chat"
          >
            <MessageCirclePlus aria-hidden="true" className="size-5" />
            {t('newChat')}
          </Link>
        )}
      </header>

      <TabLinks
        label={t('boxesLabel')}
        tabs={THREAD_BOXES}
        current={box}
        hrefFor={(k) => localePath(k === 'inbox' ? '/ustaad/messages' : `/ustaad/messages?box=${k}`, locale)}
        textFor={(k) => t(`box_${k}`)}
        track="ustaad_messages_box"
      />

      <SampleNote show={sample} />

      {loaded.state === 'loading' ? <LoadingBlock /> : null}
      {loaded.state === 'error' ? <LoadFailed message={errorText(loaded.code)} onRetry={reload} /> : null}
      {loaded.state === 'ok' && items.length === 0 ? (
        <div className="grid justify-items-center gap-3 rounded-2xl border border-dashed border-line-card bg-surface p-6 text-center">
          <p className="text-[15px] leading-relaxed text-ink">{t(`empty_${box}`)}</p>
          <Link
            href={localePath('/ustaad/discover', locale)}
            className={btnPrimary}
            data-track="ustaad_messages_empty_discover"
          >
            <Users aria-hidden="true" className="size-5" />
            {t('findPeople')}
          </Link>
        </div>
      ) : null}

      {requestCount > 0 ? (
        <Link
          href={localePath('/ustaad/messages?box=requests', locale)}
          className="press flex min-h-14 items-center gap-3 rounded-2xl border border-line-card bg-surface-raised px-4 text-[15px] font-bold text-ink shadow-card hover:border-accent focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
          data-track="ustaad_messages_requests_group"
        >
          <Inbox aria-hidden="true" className="size-5 shrink-0 text-accent-soft-text" />
          <span className="min-w-0 flex-1">{t('requestsRow', { count: requestCount })}</span>
          <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-muted" />
        </Link>
      ) : null}

      {items.length > 0 ? (
        <ul className="grid grid-cols-1 divide-y divide-line-card overflow-hidden rounded-2xl border border-line-card bg-surface shadow-card">
          {items.map((th) => (
            <li key={th.id}>
              <ThreadRow th={th} box={box} />
            </li>
          ))}
        </ul>
      ) : null}

      <MoreButton
        next={next}
        busy={busy}
        moreError={moreError}
        loadMore={loadMore}
        endFocus={heading}
        label={t('loadMore')}
        track="ustaad_messages_more"
      />
    </div>
  );
}

function ThreadRow({ th, box }: { th: ThreadView; box: ThreadBox }) {
  const t = useTranslations('ustaad.messages');
  const locale = useLocale();
  const name = useMemberName()(th.other);
  const ago = useTimeAgo();
  const preview = previewOf(th.last);
  const status =
    box === 'requests'
      ? t('row_request')
      : box === 'sent'
        ? t('row_waiting')
        : th.unread
          ? t('row_new')
          : null;
  return (
    <Link
      href={localePath(`/ustaad/messages/${th.id}`, locale)}
      className="press flex min-h-[72px] items-center gap-3 px-4 py-3 hover:bg-pill focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-focus"
      data-track="ustaad_thread_open"
    >
      <Avatar name={name} photoMediaId={th.other.photoMediaId} />
      {th.unread ? <span className="sr-only">{t('unreadWord')}</span> : null}
      <span className="grid min-w-0 flex-1 grid-cols-1 gap-0.5">
        <span className="flex min-w-0 items-center gap-2">
          <span
            data-user-content
            className={`min-w-0 truncate font-heading text-[16px] text-ink ${th.unread ? 'font-extrabold' : 'font-bold'}`}
          >
            {name}
          </span>
          {/* The tag keeps its width; the name gives way with an ellipsis (audit 2026-11-30: a shrunk tag let
              the name run over "Pakka Ustaad"). */}
          <span className="inline-flex shrink-0">
            <PehchaanTag level={th.other.level} interactive={false} />
          </span>
          {th.muted ? (
            <BellOff aria-label={t('mutedIcon')} role="img" className="size-4 shrink-0 text-muted" />
          ) : null}
        </span>
        <span
          className={`flex min-w-0 items-center gap-1.5 text-sm ${th.unread ? 'font-bold text-ink' : 'text-muted'}`}
        >
          {preview?.kind === 'voice' ? <Mic aria-hidden="true" className="size-4 shrink-0" /> : null}
          {preview?.kind === 'photo' ? <Camera aria-hidden="true" className="size-4 shrink-0" /> : null}
          {preview?.kind === 'post_share' ? <Share2 aria-hidden="true" className="size-4 shrink-0" /> : null}
          {preview === null ? <MessageCircle aria-hidden="true" className="size-4 shrink-0" /> : null}
          <span className="truncate">
            {preview?.mine ? t('previewYou') : null}
            {preview?.kind === 'text' ? <span data-user-content>{preview.text}</span> : null}
            {preview?.kind === 'voice' ? t('previewVoice') : null}
            {preview?.kind === 'photo' ? t('previewPhoto') : null}
            {preview?.kind === 'post_share' ? t('previewShared') : null}
            {preview === null ? (status ?? t('row_open')) : null}
          </span>
          {/* The voice length is a figure: it never shortens; only the words before it give way (audit 2026-11-30,
              "You: Voice · 0:42" was ellipsed at 320 px). */}
          {preview?.kind === 'voice' && preview.clock ? (
            <span className="shrink-0 whitespace-nowrap tabular-nums">· {preview.clock}</span>
          ) : null}
        </span>
      </span>
      <span className="grid shrink-0 justify-items-end gap-1 text-xs whitespace-nowrap text-muted">
        {th.lastMessageAt ? <time dateTime={th.lastMessageAt}>{ago(th.lastMessageAt)}</time> : null}
        {th.unread ? <span aria-hidden="true" className="size-3 rounded-full bg-accent-button" /> : null}
      </span>
    </Link>
  );
}
