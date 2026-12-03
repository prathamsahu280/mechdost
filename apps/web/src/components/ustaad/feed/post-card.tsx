'use client';

import dynamic from 'next/dynamic';
import { BadgeCheck, Wrench } from 'lucide-react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import type { PostView } from '@mechdost/shared/ustaad/dto/feed';
import { track } from '@/lib/analytics';
import { localePath } from '@/lib/locale-path';
import { whatsappShareUrl } from '@/lib/ustaad/feed-format';
import { doubleTapLike, toggleReaction, type Reaction } from '@/lib/ustaad/reactions';
import { EditedText } from '../correction/edited-text';
import { useCodeLabel, useTimeAgo } from '../common';
import { RulesLink } from '../rules-link';
import { PehchaanTag } from '../common/pehchaan-tag';
import { UstaadIcon } from '../shell/icons';
import { ClampedBody } from './clamped-body';
import { EditedMark } from './edited-mark';
import { FixLogBody, TipTag } from './fix-log-body';
import { PostMedia } from './post-media';
import { useUstaadStaffReader } from '@/lib/ustaad/staff-reader-state';
import { useDoubleTap } from './use-double-tap';
import { Avatar, useMemberName, useSocialAction, useSocialError } from './social-common';

/** Sheets load only when opened (spec 23 § 17: the feed's first load stays small). */
const CommentsSheet = dynamic(() => import('./comments-sheet').then((m) => m.CommentsSheet));
const PostMenu = dynamic(() => import('./post-menu').then((m) => m.PostMenu));

export type PostGone = 'hidden' | 'deleted' | 'muted' | 'blocked';

/**
 * One post in the feed (spec 23 § 4 flows 4–5; founder: "something an Indian mechanic would actually use"): who and
 * when, the words (corrected text with "see original"), a fix log or tip, tags, big media, then four actions with icons
 * and words: heart Like with the count, Comment with the count, Save, and WhatsApp share (a teaser link: no post text
 * leaves the network, SR-44). ⋯ opens report, hide, mute and block (or delete for one's own post). Likes and saves
 * change at once and roll back if the API says no; every outcome is read out in one live region.
 */
export function PostCard({
  post,
  onChange,
  onGone,
  linkToDetail = true,
  openComments = false,
  eager = false,
}: {
  post: PostView;
  onChange: (p: PostView) => void;
  onGone: (id: string, why: PostGone, authorId: string) => void;
  linkToDetail?: boolean;
  openComments?: boolean;
  eager?: boolean;
}) {
  const t = useTranslations('ustaad.feed');
  const locale = useLocale();
  const timeAgo = useTimeAgo();
  const codeLabel = useCodeLabel();
  const name = useMemberName();
  const client = useSocialAction();
  const errorText = useSocialError('feed');
  const [status, setStatus] = useState('');
  const [comments, setComments] = useState(openComments);
  const [menu, setMenu] = useState(false);
  const pinKind = post.pinned ? 'pinned' : post.featured ? 'featured' : null;
  // Q-U-STAFF1: a staff reader sees the post as a member does, with counts but no member actions.
  const reader = useUstaadStaffReader();
  useEffect(() => {
    // Engagement on pinned and featured posts (founder 2026-12-02): one event per card shown, codes only.
    if (pinKind) track('ustaad_pinned_post_seen', { kind: pinKind });
  }, [pinKind, post.id]);
  // M1 tick (visual language § 5): counts taps per reaction so the icon springs and the count rolls only after a tap,
  // never on first paint; the number is the React key that restarts the CSS animation (0 KB of motion JS).
  const [taps, setTaps] = useState({ like: 0, useful: 0, save: 0, share: 0 });
  // After turning Kaam ka on for someone else's post: "+1 Izzat to <author>" when the server confirms the author earned
  // Izzat (founder 2026-11-30, `post_useful_received`), else "+1 kaam ka for <author>" (capped, pending author, value 0).
  // Shown after the API answers, so it never claims points that were not given.
  const [floatUseful, setFloatUseful] = useState({ n: 0, izzat: 0 });
  // Hearts where a double tap landed, in card coordinates (decoration; the Like button carries the state).
  const [hearts, setHearts] = useState<{ id: number; x: number; y: number }[]>([]);
  const articleRef = useRef<HTMLElement>(null);
  const busy = useRef(false);
  const moreRef = useRef<HTMLButtonElement>(null);
  const commentRef = useRef<HTMLButtonElement>(null);
  const author = name(post.author);
  const authorArea =
    locale === 'hi' && post.author.areaLabelHi ? post.author.areaLabelHi : (post.author.areaLabel ?? null);
  const href = (p: string) => localePath(p, locale);

  /**
   * Like / Useful / Save change at once (`toggleReaction`) and roll back to the post as it was if the API says no
   * (U2, E12). One write at a time per card; a failed like says so in words ("Couldn't like. Try again").
   */
  async function react(kind: Reaction, on: boolean, via: 'button' | 'double_tap' = 'button') {
    if (busy.current) return;
    busy.current = true;
    const before = post;
    const next = toggleReaction(post, kind, on);
    setTaps((n) => ({ ...n, [kind]: n[kind] + 1 }));
    onChange(next);
    const c = await client();
    let izzat = 0;
    let r;
    if (kind === 'useful') {
      const u = await c.useful(post.id, on);
      if (u.ok) izzat = u.data.izzat;
      r = u;
    } else r = kind === 'like' ? await c.like(post.id, on) : await c.save(post.id, on);
    busy.current = false;
    if (!r.ok) {
      onChange(before);
      setStatus(kind === 'like' && on ? t('likeFailed') : errorText(r.code));
      return;
    }
    if (kind === 'useful' && on && !post.mine) setFloatUseful((f) => ({ n: f.n + 1, izzat }));
    if (!on) return;
    if (kind === 'like') track('ustaad_post_liked', { via });
    else if (kind === 'useful') track('ustaad_post_useful', {});
    else track('ustaad_post_saved', {});
  }
  const like = () => react('like', !post.likedByMe);
  /** Double tap (photo or words) only ever likes; a heart bursts where the finger was. */
  const doubleTap = (p: { x: number; y: number }) => {
    // A staff reader likes nothing (Q-U-STAFF1): a double tap does nothing for them.
    if (reader) return;
    const box = articleRef.current?.getBoundingClientRect();
    if (box) {
      const id = Date.now();
      setHearts((h) => [...h.slice(-2), { id, x: p.x - box.left, y: p.y - box.top }]);
      window.setTimeout(() => {
        setHearts((h) => h.filter((x) => x.id !== id));
      }, 900);
    }
    if (doubleTapLike(post)) void react('like', true, 'double_tap');
  };
  const bodyTap = useDoubleTap(doubleTap);
  const useful = () => react('useful', !post.usefulByMe);
  const save = () => react('save', !post.savedByMe);

  async function share() {
    const r = await (await client()).share(post.id, 'whatsapp');
    if (!r.ok) {
      setStatus(errorText(r.code));
      return;
    }
    track('ustaad_post_shared', { channel: 'whatsapp' });
    // WhatsApp opens in a new tab (or the app); the member stays on the feed.
    window.open(
      whatsappShareUrl(window.location.origin, r.data.path, t('shareText'), locale),
      '_blank',
      'noopener,noreferrer',
    );
  }

  async function vote(optionId: string) {
    if (reader) return; // A staff reader votes in no poll (Q-U-STAFF1).
    if (!post.poll || busy.current) return;
    busy.current = true;
    const r = await (await client()).vote(post.poll.id, optionId);
    busy.current = false;
    if (!r.ok) {
      setStatus(errorText(r.code));
      return;
    }
    onChange({
      ...post,
      poll: {
        ...post.poll,
        myOptionId: optionId,
        options: post.poll.options.map((o) => (o.id === optionId ? { ...o, votes: o.votes + 1 } : o)),
      },
    });
  }

  const sponsored = post.contentType === 'sponsored';
  return (
    <article
      ref={articleRef}
      aria-label={t('postBy', { name: author })}
      data-post-kind={post.kind}
      className="@container relative overflow-hidden rounded-[24px] border border-line-card bg-surface shadow-card"
    >
      {hearts.map((h) => (
        <span key={h.id} className="u-bigheart" style={{ left: h.x, top: h.y }} aria-hidden="true">
          <UstaadIcon name="heart" filled />
        </span>
      ))}
      <header className="flex items-center gap-2 pt-4 pr-2 pl-4">
        <Avatar name={author} id={post.author.id} photoMediaId={post.author.photoMediaId} />
        <div className="min-w-0 flex-1">
          {/* Approved prototype 2026-11-30: the name alone on the first line; the rank plate, the verified tick and
              "5 h · area" on the second. */}
          <p className="min-w-0">
            <Link
              href={href(`/ustaad/u/${post.author.handle}`)}
              data-track="ustaad_post_author"
              data-user-content
              className="inline-flex min-h-6 items-center rounded-lg text-base font-extrabold text-ink hover:underline focus-visible:outline-3 focus-visible:outline-focus"
            >
              {author}
            </Link>
          </p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted">
            {post.author.official ? (
              <span className="rounded-full bg-navy px-2.5 py-0.5 text-xs font-bold text-white">
                {t('officialBadge')}
              </span>
            ) : (
              <PehchaanTag level={post.author.level} />
            )}
            {post.author.verified ? (
              <BadgeCheck
                aria-label={t('authorVerified')}
                role="img"
                className="size-4 shrink-0 text-success"
              />
            ) : null}
            <span>
              <time dateTime={post.createdAt}>{timeAgo(post.createdAt)}</time>
              <EditedMark edited={Boolean(post.editedAt)} />
              {authorArea ? <span data-user-content>{` · ${authorArea}`}</span> : null}
              {post.segmentCode && codeLabel(post.segmentCode)
                ? ` · ${codeLabel(post.segmentCode) ?? ''}`
                : ''}
            </span>
          </p>
        </div>
        <button
          ref={moreRef}
          type="button"
          onClick={() => {
            setMenu(true);
          }}
          aria-label={t('more')}
          aria-haspopup="dialog"
          data-track="ustaad_post_more"
          className="press inline-flex size-12 shrink-0 items-center justify-center rounded-full text-ink hover:bg-pill focus-visible:outline-3 focus-visible:outline-focus"
        >
          <UstaadIcon name="more" />
        </button>
      </header>

      {sponsored ? (
        <p className="mx-4 mt-3 inline-block rounded-full bg-warning-bg px-3 py-1 text-xs font-bold text-warning">
          {t('sponsored')}
        </p>
      ) : null}
      {post.pinned || post.featured ? (
        // Founder 2026-12-02: "Pinned by MechDost" / "Featured" in words (never colour alone), en + hi.
        <p className="mx-4 mt-3 flex flex-wrap gap-2" data-pin-tags>
          {post.pinned ? (
            <span className="inline-flex items-center gap-2 rounded-full bg-info-bg px-3 py-1 text-xs font-bold text-info">
              <UstaadIcon name="flag" />
              {t('pinnedTag')}
            </span>
          ) : null}
          {post.featured ? (
            <span className="inline-flex items-center rounded-full bg-accent-soft px-3 py-1 text-xs font-bold text-accent-soft-text">
              {t('featuredTag')}
            </span>
          ) : null}
        </p>
      ) : null}
      {reader && post.status !== 'visible' ? (
        // Staff open held and removed posts by link: say plainly that members do not see this one.
        <p
          role="note"
          data-staff-status={post.status}
          className="mx-4 mt-3 rounded-xl bg-warning-bg px-3 py-2 text-sm font-bold text-warning"
        >
          {t(
            ['held', 'removed', 'hidden_author', 'expired'].includes(post.status)
              ? (`staffStatus_${post.status}` as 'staffStatus_held')
              : 'staffStatus_other',
          )}
        </p>
      ) : post.status === 'held' ? (
        <p role="note" className="mx-4 mt-3 rounded-xl bg-warning-bg px-3 py-2 text-sm text-warning">
          {t('held')} <RulesLink place="held_note" inheritColor />
        </p>
      ) : null}

      <div className="grid gap-3 py-3" {...bodyTap}>
        {post.template && post.template !== 'tip' ? (
          <p className="mx-4 inline-flex w-fit items-center gap-2 rounded-full bg-accent-soft px-3 py-1 text-xs font-bold text-accent-soft-text">
            {t(`tpl_${post.template}` as 'tpl_tip')}
          </p>
        ) : !post.template && post.kind === 'poll' ? (
          // Approved prototype 2026-11-30: every post kind carries its tag; a plain poll had none.
          <p className="mx-4 inline-flex w-fit items-center gap-2 rounded-full bg-pill px-3 py-1 text-xs font-bold text-ink">
            {t('kindPoll')}
          </p>
        ) : null}
        {post.template === 'tip' && post.body ? (
          // U2 (E8): a tip sits in its own tinted panel with the "Tip" tag.
          <div className="mx-4 grid gap-2 rounded-2xl bg-surface-alt p-4">
            <TipTag />
            <ClampedBody chars={post.body.length} clamp={linkToDetail} className="">
              <EditedText body={post.body} bodyOriginal={post.bodyOriginal} />
            </ClampedBody>
          </div>
        ) : post.body ? (
          <ClampedBody chars={post.body.length} clamp={linkToDetail} className="px-4">
            <EditedText body={post.body} bodyOriginal={post.bodyOriginal} />
          </ClampedBody>
        ) : null}
        {post.fix ? <FixLogBody fix={post.fix} /> : null}
        <PostMedia post={post} onVote={(id) => void vote(id)} eager={eager} />
        {post.tags.length > 0 ? (
          <ul className="flex flex-wrap gap-x-4 px-4">
            {/* Plain accent text like the approved prototype (founder 2026-11-30: "make them like the above image"),
                not pills; each link keeps a 36 px tall tap area without a visible box. */}
            {post.tags.map((tg) => (
              <li key={tg.slug}>
                <Link
                  href={href(`/ustaad/tags/${tg.slug}`)}
                  onClick={() => {
                    track('ustaad_tag_opened', {});
                  }}
                  className="inline-flex min-h-9 items-center rounded-lg text-[15px] font-bold text-accent-soft-text underline-offset-4 hover:underline focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-focus"
                >
                  #{locale === 'hi' ? tg.nameHi : tg.nameEn}
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
        {/* "Ramesh and 17 others found it kaam ka" (founder 2026-11-30, approved prototype): up to three real members
            from the API (blocked, muted, left and the viewer left out), the total from counts.useful. Nothing when no
            one else can be named. */}
        {post.usefulBy.length > 0 && post.counts.useful > 0 ? (
          <p className="mx-4 flex items-center gap-2 text-[13px] text-muted">
            <span className="flex" aria-hidden="true">
              {post.usefulBy.map((u, i) => (
                <span key={u.id} className={`rounded-full ring-2 ring-surface ${i > 0 ? '-ml-1' : ''}`}>
                  <Avatar name={name(u)} id={u.id} size={22} photoMediaId={u.photoMediaId} />
                </span>
              ))}
            </span>
            <span data-user-content className="min-w-0">
              {t('usefulProof', {
                name: name(post.usefulBy[0] ?? { displayName: '', displayNameHi: null }),
                others: Math.max(0, post.counts.useful - 1),
              })}
            </span>
          </p>
        ) : null}
        {/* SIM-P30: the author sees how many members saved the post (the API sends the count to the author only). */}
        {post.mine && post.counts.saves !== null && post.counts.saves > 0 ? (
          <p className="mx-4 text-sm font-bold text-muted">{t('savedByN', { count: post.counts.saves })}</p>
        ) : null}
        {linkToDetail && post.counts.comments > 0 ? (
          <Link
            href={href(`/ustaad/p/${post.id}`)}
            className="mx-4 inline-flex min-h-6 w-fit items-center rounded-lg text-sm font-bold text-muted hover:text-ink hover:underline focus-visible:outline-3 focus-visible:outline-focus"
          >
            {t('commentsN', { count: post.counts.comments })}
          </Link>
        ) : null}
      </div>

      {/* Tool strip (redesign approved 2026-11-30): Like · Kaam ka · Replies · Save · Share, icon and count on one
          line; the word is in each button's name (label-in-name: the visible count is part of it). Motion after a tap
          only: like pops with a burst, Kaam ka turns the spanner and floats "+1 kaam ka for <author>", save fills, share
          lifts; counts tick. */}
      {reader ? (
        // Staff reader: the counts in words and the replies (read only); no like, Kaam ka, save or share.
        <div className="u-tools" data-staff-read-tools>
          {/* Like counts follow the admin setting (null = hidden for everyone, staff included). */}
          {post.counts.likes !== null ? (
            <p className="u-tool text-muted">
              <UstaadIcon name="heart" />
              <span className="sr-only">{t('toolLike', { count: post.counts.likes })}</span>
              <span aria-hidden="true">{post.counts.likes}</span>
            </p>
          ) : null}
          <p className="u-tool text-muted">
            <Wrench aria-hidden="true" className="size-5" strokeWidth={2} />
            <span className="sr-only">{t('toolUseful', { count: post.counts.useful })}</span>
            <span aria-hidden="true">{post.counts.useful}</span>
          </p>
          <button
            ref={commentRef}
            type="button"
            onClick={() => {
              setComments(true);
            }}
            aria-haspopup="dialog"
            aria-label={t('toolReplies', { count: post.counts.comments })}
            data-track="ustaad_post_comment"
            className="u-tool press"
          >
            <UstaadIcon name="comment" />
            <span>{post.counts.comments}</span>
          </button>
        </div>
      ) : (
        <div className="u-tools">
          <button
            type="button"
            onClick={() => void like()}
            aria-pressed={post.likedByMe}
            aria-label={t('toolLike', { count: post.counts.likes ?? 0 })}
            data-track="ustaad_post_like"
            className="u-tool u-tool-like press"
          >
            <span
              key={`i${String(taps.like)}`}
              className={`relative inline-flex ${taps.like > 0 ? (post.likedByMe ? 'u-pop u-burst' : 'u-pop') : ''}`}
            >
              <UstaadIcon name="heart" filled={post.likedByMe} />
            </span>
            {post.counts.likes !== null ? (
              <span key={`c${String(taps.like)}`} className={taps.like > 0 ? 'u-count-tick' : ''}>
                {post.counts.likes}
              </span>
            ) : null}
          </button>
          <button
            type="button"
            onClick={() => void useful()}
            aria-pressed={post.usefulByMe}
            aria-label={t('toolUseful', { count: post.counts.useful })}
            data-track="ustaad_post_useful"
            className="u-tool u-tool-useful press"
          >
            <span
              key={`i${String(taps.useful)}`}
              className={`inline-flex ${taps.useful > 0 ? 'u-turn' : ''}`}
            >
              <Wrench aria-hidden="true" className="size-5" strokeWidth={2} />
            </span>
            <span key={`c${String(taps.useful)}`} className={taps.useful > 0 ? 'u-count-tick' : ''}>
              {post.counts.useful}
            </span>
            {floatUseful.n > 0 ? (
              <span key={`f${String(floatUseful.n)}`} className="u-float" aria-hidden="true">
                {floatUseful.izzat > 0
                  ? t('usefulFloatIzzat', { name: author, points: floatUseful.izzat })
                  : t('usefulFloat', { name: author })}
              </span>
            ) : null}
          </button>
          <button
            ref={commentRef}
            type="button"
            onClick={() => {
              setComments(true);
            }}
            aria-haspopup="dialog"
            aria-label={t('toolReplies', { count: post.counts.comments })}
            data-track="ustaad_post_comment"
            className="u-tool press"
          >
            <UstaadIcon name="comment" />
            <span>{post.counts.comments}</span>
          </button>
          <button
            type="button"
            onClick={() => void save()}
            aria-pressed={post.savedByMe}
            aria-label={post.savedByMe ? t('saved') : t('save')}
            data-track="ustaad_post_save"
            className="u-tool u-tool-save press"
          >
            <span key={`s${String(taps.save)}`} className={`inline-flex ${taps.save > 0 ? 'u-fill' : ''}`}>
              <UstaadIcon name="saved" filled={post.savedByMe} />
            </span>
          </button>
          {post.status === 'visible' ? (
            <button
              type="button"
              onClick={() => {
                setTaps((n) => ({ ...n, share: n.share + 1 }));
                void share();
              }}
              aria-label={t('shareAria')}
              data-track="ustaad_post_share"
              className="u-tool u-tool-share press"
            >
              <span
                key={`w${String(taps.share)}`}
                className={`inline-flex ${taps.share > 0 ? 'u-lift' : ''}`}
              >
                <UstaadIcon name="whatsapp" />
              </span>
              <span className="u-share-word">{t('share')}</span>
            </button>
          ) : null}
        </div>
      )}
      <p role="status" className="px-4 text-sm text-muted empty:sr-only">
        {status}
      </p>

      {comments ? (
        <CommentsSheet
          post={post}
          onClose={() => {
            setComments(false);
            commentRef.current?.focus();
          }}
          onCount={(n) => {
            onChange({ ...post, counts: { ...post.counts, comments: n } });
          }}
        />
      ) : null}
      {menu ? (
        <PostMenu
          post={post}
          onClose={(msg) => {
            setMenu(false);
            // Written after the dialog is gone, so screen readers do not drop it.
            if (msg)
              window.setTimeout(() => {
                setStatus(msg);
              }, 150);
            moreRef.current?.focus();
          }}
          onGone={(why) => {
            setMenu(false);
            onGone(post.id, why, post.author.id);
          }}
          onEdited={() => {
            void (async () => {
              const r = await (await client()).post(post.id);
              if (r.ok) onChange(r.data);
            })();
          }}
        />
      ) : null}
    </article>
  );
}
