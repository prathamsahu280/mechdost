'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import type { StoryRing } from '@mechdost/shared/ustaad/dto/feed';
import { localePath } from '@/lib/locale-path';
import { HOME_REFRESH_EVENT } from '@/lib/ustaad/home-live';
import { UstaadIcon } from '../shell/icons';
import { Avatar, useMemberName, useSocial } from './social-common';
import { MemberOnly } from '../staff/read-only';

const StoryViewer = dynamic(() => import('./story-viewer').then((m) => m.StoryViewer));

/**
 * "Today at the garages" (spec 23 § 4 flow 6): a row of rings like the apps mechanics know: mine first (or "Add
 * story"), then the people I follow and my city. An orange ring = something new; a grey ring = all seen. Tapping a
 * ring opens the viewer (loaded on that tap).
 */
export function StoryRow() {
  const t = useTranslations('ustaad.feed');
  const locale = useLocale();
  const name = useMemberName();
  const { loaded, set, refresh } = useSocial((c) => c.stories(), 'stories', { keep: true });
  // Pull to refresh on Home (redesign 2026-11-30) refreshes the rings quietly.
  useEffect(() => {
    window.addEventListener(HOME_REFRESH_EVENT, refresh);
    return () => {
      window.removeEventListener(HOME_REFRESH_EVENT, refresh);
    };
  }, [refresh]);
  const [open, setOpen] = useState<number | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const rings = loaded.state === 'ok' ? loaded.data : [];
  const ringBtn =
    'press flex w-[76px] flex-col items-center gap-2 rounded-2xl text-center text-[13px] font-bold text-ink focus-visible:outline-3 focus-visible:outline-focus';

  function seen(ri: number, si: number) {
    const next: StoryRing[] = rings.map((r, i) => {
      if (i !== ri) return r;
      const stories = r.stories.map((s, j) => (j === si ? { ...s, seen: true } : s));
      return { ...r, stories, allSeen: stories.every((s) => s.seen) };
    });
    set(next);
  }

  return (
    <>
      {/* Fixed row height (U1, CLS): rings, names and the "new" dot fit in 120 px; "Add story" stays inside the row.
          `relative`: the row is the containing block of the absolutely placed `sr-only` labels, so they scroll and clip
          with it instead of widening the page (bug 2026-12-08: 407 px page in a 320 px desktop window). */}
      <ul className="relative flex h-[120px] gap-3 overflow-x-auto overflow-y-hidden pt-1 [scrollbar-width:none]">
        {/* "Add story" is always there, loading or not (founder video 2026-11-30: the row turned into three grey
            circles with nothing to tap while the stories call answered). */}
        {/* A staff reader posts no story (Q-U-STAFF1). */}
        <MemberOnly>
          <li>
            <Link
              href={localePath('/ustaad/create?story=1', locale)}
              data-track="ustaad_story_add"
              className={ringBtn}
            >
              <span className="flex size-[64px] items-center justify-center rounded-full border-2 border-dashed border-accent bg-surface text-accent-soft-text">
                <UstaadIcon name="plus" size={24} />
              </span>
              {t('addStory')}
            </Link>
          </li>
        </MemberOnly>
        {loaded.state === 'loading'
          ? [0, 1].map((i) => (
              <li key={i} aria-hidden="true" className="skeleton size-[64px] shrink-0 rounded-full" />
            ))
          : null}
        {rings.map((r, i) => {
          const who = name(r.author);
          return (
            <li key={r.author.id}>
              <button
                type="button"
                onClick={(e) => {
                  opener.current = e.currentTarget;
                  setOpen(i);
                }}
                className={ringBtn}
              >
                {/* U1 ring (design § 3.3): unseen = accent stroke + surface gap, seen = thin line stroke. */}
                <span
                  className="story-ring mt-[5px] flex size-[60px] items-center justify-center"
                  data-seen={r.allSeen ? '' : undefined}
                >
                  <Avatar name={who} id={r.author.id} size={60} photoMediaId={r.author.photoMediaId} />
                </span>
                <span
                  data-user-content={r.mine ? undefined : true}
                  className="mt-1 w-full truncate py-0.5 leading-normal"
                >
                  {r.mine ? t('yourStory') : who.split(' ')[0]}
                </span>
                {/* State is never colour alone: a dot under unseen names and "new" in the accessible name. */}
                <span
                  aria-hidden="true"
                  className={`size-1.5 rounded-full ${r.allSeen ? 'bg-transparent' : 'bg-accent'}`}
                />
                <span className="sr-only">
                  {`, ${r.mine ? '' : `${who}, `}${r.allSeen ? t('storySeenMark') : t('storyNewMark')}`}
                </span>
              </button>
            </li>
          );
        })}
        {loaded.state === 'ok' && rings.length === 0 ? (
          <li className="flex max-w-[260px] flex-col justify-center gap-1 text-sm leading-snug">
            <b className="font-heading font-extrabold text-ink">{t('storiesEmpty')}</b>
            <span className="text-muted">{t('storiesEmptyBody')}</span>
          </li>
        ) : null}
      </ul>
      {open !== null ? (
        <StoryViewer
          rings={rings}
          start={open}
          onSeen={seen}
          onClose={() => {
            setOpen(null);
            opener.current?.focus();
          }}
        />
      ) : null}
    </>
  );
}
