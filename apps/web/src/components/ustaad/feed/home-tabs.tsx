'use client';

import Link from 'next/link';
import type { MouseEvent } from 'react';
import type { FeedTab } from '@mechdost/shared/ustaad/dto/feed';
import { holdFeedHeight, useHomeTab } from '@/lib/ustaad/home-tab';
import { MemberOnly } from '../staff/read-only';

/**
 * Home's "For you / Following" switch (founder 2026-12-15: "fix the page doing all that when i switch"). Real links
 * (a new tab, a copied link and Back keep working), but a plain click does not ask the server for the page again: it
 * pushes the address and the feed below swaps in place (`HomeFeed` reads the tab from the address). The tab itself
 * highlights at once; the list keeps its place and height until the new tab's cards are ready.
 */
export function HomeTabs({
  label,
  forYou,
  following,
  forYouHref,
  followingHref,
}: {
  label: string;
  forYou: string;
  following: string;
  forYouHref: string;
  followingHref: string;
}) {
  const tab = useHomeTab();
  const pick = (next: FeedTab, href: string) => (e: MouseEvent<HTMLAnchorElement>) => {
    // A modified click or a middle click is the browser's own (open in a new tab).
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (next === tab) return;
    holdFeedHeight();
    window.history.pushState(null, '', href);
  };
  const on = (t: FeedTab) => (tab === t ? 'bg-surface text-ink shadow-card' : 'text-muted hover:text-ink');
  const cls = 'inline-flex min-h-11 items-center rounded-full px-4 text-sm font-bold';
  return (
    <nav aria-label={label} data-feed-tabs>
      <ul className="inline-flex rounded-full bg-pill p-1">
        <li>
          <Link
            href={forYouHref}
            scroll={false}
            onClick={pick('for_you', forYouHref)}
            aria-current={tab === 'for_you' ? 'true' : undefined}
            data-track="ustaad_feed_for_you"
            className={`${cls} ${on('for_you')}`}
          >
            {forYou}
          </Link>
        </li>
        {/* A staff reader follows nobody: no Following tab (Q-U-STAFF1). */}
        <MemberOnly>
          <li>
            <Link
              href={followingHref}
              scroll={false}
              onClick={pick('following', followingHref)}
              aria-current={tab === 'following' ? 'true' : undefined}
              data-track="ustaad_feed_following"
              className={`${cls} ${on('following')}`}
            >
              {following}
            </Link>
          </li>
        </MemberOnly>
      </ul>
    </nav>
  );
}
