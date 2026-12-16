'use client';

import { useSearchParams } from 'next/navigation';
import type { FeedTab } from '@mechdost/shared/ustaad/dto/feed';

/** The Home feed tab in the address: `/ustaad?tab=following` is Following, anything else For you (shared links, Back). */
export function feedTabOf(value: string | null | undefined): FeedTab {
  return value === 'following' ? 'following' : 'for_you';
}

/**
 * The tab the address names. The tab switch pushes the address itself (`history.pushState`, which Next syncs into
 * `useSearchParams`), so a switch never asks the server for the page again and the feed below it never remounts.
 */
export function useHomeTab(): FeedTab {
  return feedTabOf(useSearchParams().get('tab'));
}

/** The element the feed list sits in (Home): its height is held while a switch is on its way (`holdFeedHeight`). */
export const FEED_LIST_ATTR = 'data-feed-list';

/**
 * Keep the page from shrinking under the reader when a shorter list takes the place of a longer one (an empty
 * Following under a long For you): the list area gets just the minimum height that keeps the current scroll position
 * valid, nothing when the reader is near the top. `releaseFeedHeight` lets it go once the reader scrolls up into the
 * real content (or the new list is as tall), when letting go moves nothing.
 */
export function holdFeedHeight(): void {
  const list = document.querySelector<HTMLElement>(`[${FEED_LIST_ATTR}]`);
  if (!list) return;
  const below = document.documentElement.scrollHeight - list.offsetHeight;
  const need = window.scrollY + window.innerHeight - below;
  list.style.minHeight = need > 0 ? `${String(Math.ceil(need))}px` : '';
}

export function releaseFeedHeight(): void {
  const list = document.querySelector<HTMLElement>(`[${FEED_LIST_ATTR}]`);
  if (!list?.style.minHeight) return;
  // While the old list is held for a switch the new one is not there yet: letting go now would shrink the page.
  if (list.firstElementChild?.getAttribute('aria-busy') === 'true') return;
  const content = list.firstElementChild?.getBoundingClientRect().height ?? 0;
  const spare = list.offsetHeight - content;
  if (spare <= 0 || window.scrollY + window.innerHeight <= document.documentElement.scrollHeight - spare)
    list.style.minHeight = '';
}
