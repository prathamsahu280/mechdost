'use client';

import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect } from 'react';
import type { MyReactionType } from '@mechdost/shared/ustaad/dto/mine';
import { MY_REACTION_TYPES } from '@mechdost/shared/ustaad/dto/mine';
import { track } from '@/lib/analytics';
import { localePath } from '@/lib/locale-path';
import { btnPrimary, card } from '../common';
import { PostList } from '../feed/feed-list';
import { UstaadIcon } from '../shell/icons';

/**
 * Me → Liked / Kaam ka (founder 2026-11-30, spec 23 § 21z.8): live posts I liked or marked kaam ka, newest first, only
 * for me, as the feed's own post cards (like, kaam ka, save, replies and the menu all work here). Two tabs are links
 * (`?type=useful`), so Back and a shared address keep the tab. Removed, held, blocked, muted and left authors' posts
 * never show (the API leaves them out). Taking the reaction off removes the card at once, with Undo (founder 2026-12-01); a refused call puts it back.
 */
export function MyReactionsScreen({ type }: { type: MyReactionType }) {
  const t = useTranslations('ustaad.mine');
  const locale = useLocale();
  useEffect(() => {
    track('ustaad_my_reactions_viewed', { type });
  }, [type]);
  return (
    <div className="grid gap-4">
      <nav
        aria-label={t('reactionsTabsLabel')}
        className="no-scrollbar -mx-4 -my-1.5 overflow-x-auto px-4 py-1.5 tab:mx-0 tab:px-0"
      >
        <ul className="flex w-max gap-2">
          {MY_REACTION_TYPES.map((k) => (
            <li key={k}>
              <Link
                href={localePath(
                  k === 'like' ? '/ustaad/me/reactions' : '/ustaad/me/reactions?type=useful',
                  locale,
                )}
                aria-current={k === type ? 'page' : undefined}
                scroll={false}
                className={`press inline-flex min-h-12 items-center gap-2 rounded-full px-5 text-[15px] font-bold whitespace-nowrap focus-visible:outline-3 focus-visible:outline-focus ${
                  k === type
                    ? 'bg-navy text-white'
                    : 'border border-line-card bg-surface text-ink hover:border-accent'
                }`}
              >
                <UstaadIcon name={k === 'like' ? 'heart' : 'helpful'} />
                {t(`tab_${k}`)}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <PostList
        key={type}
        listKey={`my-reactions-${type}`}
        reactionList={type}
        load={(c, cursor) => c.myReactions(type, cursor)}
        empty={
          <div className={`${card} grid justify-items-center gap-3 text-center`}>
            <h2 className="font-heading text-lg font-extrabold text-ink">{t(`empty_${type}_title`)}</h2>
            <p className="max-w-sm text-[15px] text-muted">{t(`empty_${type}_body`)}</p>
            <Link
              href={localePath('/ustaad', locale)}
              className={btnPrimary}
              data-track={`ustaad_my_reactions_empty_home_${type}`}
            >
              <UstaadIcon name="home" />
              {t('emptyHomeCta')}
            </Link>
          </div>
        }
      />
    </div>
  );
}
