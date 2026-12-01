'use client';

import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';
import type { PostView } from '@mechdost/shared/ustaad/dto/feed';
import type { MyContentCounts, MyContentFilter, MyContentItem } from '@mechdost/shared/ustaad/dto/mine';
import { track } from '@/lib/analytics';
import { localePath } from '@/lib/locale-path';
import { myItemHref, myKindKey, myReasonKey, myTabs } from '@/lib/ustaad/mine-view';
import { btnPrimary, btnQuiet, card, LoadFailed, LoadingBlock, SampleNote, useTimeAgo } from '../common';
import { ClampedBody } from '../feed/clamped-body';
import { EditSheet } from '../feed/edit-form';
import { PostCard, type PostGone } from '../feed/post-card';
import { EditedMark } from '../feed/edited-mark';
import { useSocial, useSocialAction, useSocialError } from '../feed/social-common';
import { UstaadIcon } from '../shell/icons';

const chip = (on: boolean) =>
  `press inline-flex min-h-12 items-center gap-1.5 rounded-full px-4 text-[15px] font-bold whitespace-nowrap focus-visible:outline-3 focus-visible:outline-focus ${
    on ? 'bg-navy text-white' : 'border border-line-card bg-surface text-ink hover:border-accent'
  }`;

const STATUS_TONE: Record<MyContentItem['status'], string> = {
  live: 'bg-success-bg text-success',
  held: 'bg-warning-bg text-warning',
  removed: 'bg-error-bg text-error',
};

/**
 * Me → My posts (founder 2026-11-30, spec 23 § 21z.8): everything I wrote, newest first, only for me. Tabs All / Posts
 * / Questions / Answers (a kind shows only when I have one), a row per item with its status (live, waiting for a check,
 * removed with the reason and the way to appeal), its counts, Open, and Delete for my live or held posts (asks first,
 * inline; the same `DELETE /ustaad/posts/{id}` as the post menu). "Show more" follows the API's cursor.
 */
export function MyPostsScreen() {
  const t = useTranslations('ustaad.mine');
  const locale = useLocale();
  const client = useSocialAction();
  const errorText = useSocialError('feed');
  const [kind, setKind] = useState<MyContentFilter>('all');
  const { loaded, reload, refresh, sample } = useSocial((c) => c.myPosts(kind, null), `my-posts-${kind}`);
  const [items, setItems] = useState<MyContentItem[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [counts, setCounts] = useState<MyContentCounts | null>(null);
  const [more, setMore] = useState(false);
  const [status, setStatus] = useState('');
  const statusRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (loaded.state !== 'ok') return;
    setItems(loaded.data.items);
    setCursor(loaded.data.nextCursor);
    if (loaded.data.counts) setCounts(loaded.data.counts);
  }, [loaded]);

  async function loadMore() {
    if (!cursor || more) return;
    setMore(true);
    const r = await (await client()).myPosts(kind, cursor);
    setMore(false);
    if (!r.ok) {
      setStatus(errorText(r.code));
      return;
    }
    setItems((xs) => [...xs, ...r.data.items.filter((i) => !xs.some((x) => x.id === i.id))]);
    setCursor(r.data.nextCursor);
  }

  function pick(k: MyContentFilter) {
    setKind(k);
    setStatus('');
    track('ustaad_my_posts_filter', { kind: k });
  }

  function deleted(item: MyContentItem) {
    setItems((xs) => xs.filter((x) => x.id !== item.id));
    setCounts((c) => (c ? { ...c, [item.kind]: Math.max(0, c[item.kind] - 1) } : c));
    setStatus(t('deleteDone'));
    window.setTimeout(() => statusRef.current?.focus(), 150);
  }

  function edited(message: string) {
    // The list reloads quietly: the row shows the new words, "Edited" and, when held, "waiting for a check".
    refresh();
    setStatus(message);
    window.setTimeout(() => statusRef.current?.focus(), 150);
  }

  const total = counts ? counts.post + counts.question + counts.answer : null;
  const tabs = myTabs(counts, kind);

  return (
    <div className="grid gap-4">
      <SampleNote show={sample} />
      {tabs.length > 1 ? (
        <div
          role="group"
          aria-label={t('kindsLabel')}
          className="no-scrollbar -mx-4 -my-1.5 overflow-x-auto px-4 py-1.5 tab:mx-0 tab:px-0"
        >
          <ul className="flex w-max gap-2">
            {tabs.map((k) => (
              <li key={k}>
                <button
                  type="button"
                  aria-pressed={kind === k}
                  className={chip(kind === k)}
                  onClick={() => {
                    pick(k);
                  }}
                >
                  {t(`tab_${k}`)}
                  {counts ? (
                    <span className="text-[13px] opacity-80">{k === 'all' ? total : counts[k]}</span>
                  ) : null}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <p
        ref={statusRef}
        tabIndex={-1}
        role="status"
        className="text-sm font-bold text-ink empty:sr-only focus-visible:outline-3 focus-visible:outline-focus"
      >
        {status}
      </p>

      {loaded.state === 'loading' ? <LoadingBlock /> : null}
      {loaded.state === 'error' ? <LoadFailed message={t('loadFailed')} onRetry={reload} /> : null}
      {loaded.state === 'ok' && items.length === 0 ? (
        <div className={`${card} grid justify-items-center gap-3 text-center`}>
          <h2 className="font-heading text-lg font-extrabold text-ink">
            {t(kind === 'all' ? 'emptyTitle' : 'emptyKindTitle')}
          </h2>
          <p className="max-w-sm text-[15px] text-muted">
            {t(kind === 'all' ? 'emptyBody' : 'emptyKindBody')}
          </p>
          {kind === 'all' ? (
            <Link
              href={localePath('/ustaad/create', locale)}
              className={btnPrimary}
              data-track="ustaad_my_posts_empty_create"
            >
              <UstaadIcon name="create" />
              {t('emptyCta')}
            </Link>
          ) : (
            <button
              type="button"
              className={btnPrimary}
              onClick={() => {
                pick('all');
              }}
            >
              {t('showAll')}
            </button>
          )}
        </div>
      ) : null}

      {loaded.state === 'ok' && items.length > 0 ? (
        <ul className="grid gap-3">
          {items.map((it) => (
            <li key={`${it.kind}:${it.id}`}>
              <MyRow
                item={it}
                onDeleted={deleted}
                onError={setStatus}
                onEdited={edited}
                onPost={(post) => {
                  setItems((xs) => xs.map((x) => (x.id === post.id ? { ...x, post } : x)));
                }}
              />
            </li>
          ))}
        </ul>
      ) : null}

      {cursor ? (
        <button
          type="button"
          className={`${btnQuiet} justify-self-center`}
          aria-disabled={more}
          onClick={() => void loadMore()}
          data-track="ustaad_my_posts_more"
        >
          {more ? t('loadingMore') : t('loadMore')}
        </button>
      ) : null}
    </div>
  );
}

function MyRow({
  item,
  onDeleted,
  onError,
  onEdited,
  onPost,
}: {
  item: MyContentItem;
  onPost: (post: PostView) => void;
  onDeleted: (item: MyContentItem) => void;
  onError: (text: string) => void;
  onEdited: (message: string) => void;
}) {
  const t = useTranslations('ustaad.mine');
  const feed = useTranslations('ustaad.feed');
  const standing = useTranslations('ustaad.standing');
  const locale = useLocale();
  const timeAgo = useTimeAgo();
  const client = useSocialAction();
  const errorText = useSocialError('feed');
  const [asking, setAsking] = useState(false);
  const [editing, setEditing] = useState(false);
  const editBtn = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  const deleteBtn = useRef<HTMLButtonElement>(null);
  const noBtn = useRef<HTMLButtonElement>(null);
  const kindWord = myKindKey(item);
  const kindLabel =
    kindWord.ns === 'feed' ? feed(kindWord.key as 'tpl_tip') : t(kindWord.key as 'kind_question');

  useEffect(() => {
    if (asking) noBtn.current?.focus();
  }, [asking]);

  async function remove() {
    if (busy) return;
    setBusy(true);
    const r = await (await client()).deletePost(item.id);
    setBusy(false);
    if (!r.ok) {
      onError(errorText(r.code));
      return;
    }
    track('ustaad_my_post_deleted', {});
    onDeleted(item);
  }

  // My live or held posts show as the real post card (media, poll, fix log, link, menu with Edit and Delete), the
  // same one the feed uses; the row keeps its status line above. Removed posts and Q&A keep the summary row.
  if (item.post) {
    return (
      <div className="grid gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`rounded-full px-2.5 py-0.5 text-[13px] font-bold ${STATUS_TONE[item.status]}`}>
            {t(`status_${item.status}`)}
          </span>
          {item.status === 'held' ? <span className="text-[14px] text-muted">{t('heldNote')}</span> : null}
        </div>
        <PostCard
          post={item.post}
          onChange={onPost}
          onGone={(_id: string, why: PostGone) => {
            if (why === 'deleted') {
              track('ustaad_my_post_deleted', {});
              onDeleted(item);
            }
          }}
        />
      </div>
    );
  }

  const counts: string[] = [];
  if (item.kind === 'post') {
    if (item.counts.likes !== null) counts.push(t('countLikes', { count: item.counts.likes }));
    counts.push(t('countUseful', { count: item.counts.useful }));
    counts.push(t('countReplies', { count: item.counts.replies }));
  } else if (item.kind === 'question') counts.push(t('countAnswers', { count: item.counts.replies }));
  else counts.push(t('countHelpful', { count: item.counts.useful }));

  const words = item.text || t('noText');
  const wordsId = useId();
  // Member-written text is marked so the Hindi coverage check skips it (brand, model names and user text stay as typed).
  const userText = item.text ? { 'data-user-content': true } : {};
  return (
    <article className={`${card} grid gap-2`} aria-labelledby={wordsId}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[13px] font-bold text-accent-soft-text">{kindLabel}</span>
        <span className={`rounded-full px-2.5 py-0.5 text-[13px] font-bold ${STATUS_TONE[item.status]}`}>
          {t(`status_${item.status}`)}
        </span>
        {item.questionStatus ? (
          <span className="text-[13px] text-muted">{t(`q_${item.questionStatus}`)}</span>
        ) : null}
        <span className="ms-auto text-[13px] text-muted">
          {timeAgo(item.createdAt)}
          <EditedMark edited={item.edited} />
        </span>
      </div>
      <ClampedBody chars={words.length} clamp className="grid gap-1">
        <p
          id={wordsId}
          className="text-[16px] leading-snug break-words whitespace-pre-line text-ink"
          {...userText}
        >
          {words}
        </p>
      </ClampedBody>
      {item.status === 'removed' ? (
        <p className="text-[14px] text-ink">
          {standing('reasonLabel', { reason: standing(myReasonKey(item.removedReason) as 'reason_other') })}
        </p>
      ) : item.status === 'held' ? (
        <p className="text-[14px] text-muted">{t('heldNote')}</p>
      ) : (
        <p className="text-[13px] text-muted">{counts.join(' · ')}</p>
      )}

      {asking ? (
        <div role="group" aria-label={t('deleteAsk')} className="grid gap-2 rounded-xl bg-pill p-3">
          <p className="text-[15px] text-ink">{t('deleteAsk')}</p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={btnPrimary}
              aria-disabled={busy}
              onClick={() => void remove()}
              data-track="ustaad_my_posts_delete_yes"
            >
              {t('deleteYes')}
            </button>
            <button
              ref={noBtn}
              type="button"
              className={btnQuiet}
              onClick={() => {
                setAsking(false);
                window.setTimeout(() => deleteBtn.current?.focus(), 0);
              }}
            >
              {t('deleteNo')}
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={myItemHref(item, locale)}
            className={btnQuiet}
            data-track={
              item.status === 'removed' ? 'ustaad_my_posts_appeal' : `ustaad_my_posts_open_${item.kind}`
            }
          >
            {item.status === 'removed' ? t('seeWhy') : t('open')}
            <span className="sr-only" {...userText}>
              : {words}
            </span>
          </Link>
          {item.canEdit ? (
            <button
              ref={editBtn}
              type="button"
              className={btnQuiet}
              onClick={() => {
                setEditing(true);
              }}
              data-track="ustaad_my_posts_edit"
            >
              {t('edit')}
              <span className="sr-only" {...userText}>
                : {words}
              </span>
            </button>
          ) : null}
          {item.canDelete ? (
            <button
              ref={deleteBtn}
              type="button"
              className={btnQuiet}
              onClick={() => {
                setAsking(true);
              }}
              data-track="ustaad_my_posts_delete"
            >
              {t('delete')}
              <span className="sr-only" {...userText}>
                : {words}
              </span>
            </button>
          ) : null}
        </div>
      )}
      {editing ? (
        <EditSheet
          id={item.id}
          kind={item.kind}
          from="my_posts"
          onClose={() => {
            setEditing(false);
          }}
          onSaved={(_result, message) => {
            setEditing(false);
            onEdited(message);
          }}
        />
      ) : null}
    </article>
  );
}
