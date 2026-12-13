import type { Metadata } from 'next';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { ClientMessages } from '@/components/ui/client-messages';
import { AnswererOnly, BannedGate, MemberGate } from '@/components/ustaad/common';
import { MemberOnly } from '@/components/ustaad/staff/read-only';
import { HomeFeed } from '@/components/ustaad/feed/feed-list';
import { HOME_TILE, HOME_TILE_ICON, HomeMore } from '@/components/ustaad/feed/home-more';
import {
  HelloLine,
  PullToRefresh,
  RailJobs,
  ShortcutCount,
  WaitingQuestion,
} from '@/components/ustaad/home/home-live';
import { StoryRow } from '@/components/ustaad/feed/story-row';
import { TrendingTags } from '@/components/ustaad/home/trending-tags';
import { RulesLink } from '@/components/ustaad/rules-link';
import { UstaadIcon, type UstaadIconName } from '@/components/ustaad/shell/icons';
import { CoachMark } from '@/components/ustaad/tutorial/coach-mark';
import { UstaadEntryCard } from '@/components/ustaad/entry-card';
import { MyAwardCard } from '@/components/ustaad/board/month-view';
import { UstaadPreviewFrame, UstaadSignedOutPreview } from '@/components/ustaad/signed-out-preview';
import { UstaadGreeting } from '@/components/ustaad/shell/ustaad-gate';
import type { Locale } from '@/i18n/routing';
import { localePath } from '@/lib/locale-path';
import { guardUstaadPage } from '@/lib/ustaad/page-guard';
import { publishedUstaadAccess } from '@/lib/site-config-content';

interface Props {
  params: Promise<{ locale: Locale }>;
  searchParams?: Promise<{ tab?: string }>;
}

/**
 * Tab title: the network's name and line once the network is open to everyone (audit 2026-12-02: it showed the home
 * page's title). While it is off or in the staff preview the title stays generic, because the gate shows "page not
 * found" to those refused (review 2026-11-26). Always noindex: it is not a landing page (founder 2026-12-01; `/mechanics`
 * is the public page).
 */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const robots = { index: false, follow: false };
  if ((await publishedUstaadAccess()) !== 'open') return { robots };
  const { locale } = await params;
  const [shell, home] = await Promise.all([
    getTranslations({ locale, namespace: 'ustaad.shell' }),
    getTranslations({ locale, namespace: 'home.mechanicsBand' }),
  ]);
  return { title: shell('brand'), description: home('lead'), robots };
}

/** Shortcut tiles (spec 23 § 5 Home). Each opens its workstream's screen (B–E build them). */
type ShortcutKey =
  | 'ask'
  | 'jobs'
  | 'dukaan'
  | 'learn'
  | 'discover'
  | 'board'
  | 'network'
  | 'area'
  | 'saved'
  | 'orders'
  | 'services'
  | 'pin'
  | 'card';
/** The first four are tiles; the rest open from "More" (UI upgrade U1, design § 3.1 item 3). */
const VISIBLE = 4;
const SHORTCUTS: readonly { key: ShortcutKey; icon: UstaadIconName; path: string }[] = [
  { key: 'ask', icon: 'mic', path: '/ustaad/ask' },
  { key: 'jobs', icon: 'jobs', path: '/ustaad/jobs' },
  { key: 'dukaan', icon: 'dukaan', path: '/shop' },
  { key: 'learn', icon: 'learn', path: '/ustaad/learn' },
  { key: 'discover', icon: 'discover', path: '/ustaad/discover' },
  // Area leaderboard (founder 2026-12-08): "Top Ustaads" in More, beside Discover.
  { key: 'board', icon: 'crown', path: '/ustaad/leaderboard' },
  { key: 'network', icon: 'network', path: '/ustaad/network' },
  { key: 'area', icon: 'area', path: '/ustaad/area' },
  { key: 'saved', icon: 'saved', path: '/ustaad/saved' },
  { key: 'orders', icon: 'orders', path: '/ustaad/orders' },
  { key: 'services', icon: 'services', path: '/ustaad/services' },
  { key: 'pin', icon: 'pin', path: '/ustaad/me/location' },
  { key: 'card', icon: 'card', path: '/ustaad/me' },
];

/**
 * Ustaad Home (spec 23 § 5; plan task A3): greeting, the one bold thing on the screen (ask an Ustaad by voice), today's
 * stories, big shortcut tiles and the feed. Workstream A ships the frame with its empty states (each with one next
 * action); B–E fill stories, questions and the feed. Server-rendered; the greeting is the only client island.
 */
export default async function UstaadHome({ params, searchParams }: Props) {
  const access = await guardUstaadPage({ allowPreview: true });
  const { locale } = await params;
  // Signed out during the staff preview (founder 2026-12-01): the static placeholder, before anything of the network.
  if (access === 'preview') {
    return (
      <div className="mx-auto w-full max-w-[1200px] px-4 py-6 tab:px-6 tab:py-10">
        <UstaadSignedOutPreview locale={locale} />
      </div>
    );
  }
  const following = (await searchParams)?.tab === 'following';
  const t = await getTranslations({ locale, namespace: 'ustaad.home' });
  const href = (path: string) => localePath(path, locale);
  return (
    <div className="mx-auto max-w-2xl nav:grid nav:max-w-none nav:grid-cols-[minmax(0,1fr)_280px] nav:items-start nav:gap-8">
      {/* SIM-RT1: a banned member sees the banned screen instead of the Home (reason, end date, appeal). */}
      <ClientMessages
        namespaces={['ustaad.standing', 'ustaad.shell', 'ustaad.labels', 'ustaad.home', 'segments']}
      >
        <BannedGate
          notEligible={
            // Signed in, not a workshop or approved mechanic (founder 2026-12-01): the placeholder with their own card.
            <UstaadPreviewFrame locale={locale}>
              <ClientMessages namespaces={['ustaad.signedOutPreview']}>
                <UstaadEntryCard />
              </ClientMessages>
            </UstaadPreviewFrame>
          }
        >
          {/* One explicit `minmax(0,1fr)` column: an implicit `auto` track grows to its items' min-content, and the
              stories row (a sideways-scrolling list of 76 px tiles) made the whole column 428 px wide on a 390 px
              phone (bug 2026-12-08). The row scrolls inside its own box instead. */}
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-5">
            <PullToRefresh />
            <div>
              <h1 className="font-heading text-[clamp(24px,5vw,32px)] font-extrabold tracking-[-0.02em] text-ink">
                <UstaadGreeting template={t('greeting', { name: '{name}' })} fallback={t('greetingStaff')} />
              </h1>
              <AnswererOnly>
                <HelloLine />
              </AnswererOnly>
            </div>

            {/* Ustaad of the Month (founder 2026-12-08): the winner's card, only while their answer is open. */}
            <MemberOnly>
              <ClientMessages namespaces={['ustaad.month', 'ustaad.messages']}>
                <MyAwardCard />
              </ClientMessages>
            </MemberOnly>

            <section aria-labelledby="ustaad-stories">
              <h2 id="ustaad-stories" className="font-heading text-lg font-extrabold text-ink">
                {t('storiesTitle')}
              </h2>
              <div className="mt-3">
                <ClientMessages
                  namespaces={[
                    'ustaad.feed',
                    // Staff tools in the network (founder 2026-12-02): rendered for staff sessions only.
                    'ustaad.staff',
                    'ustaad.videoLink',
                    'ustaad.story',
                    'ustaad.labels',
                    'ustaad.media',
                    'ustaad.correction',
                    'ustaad.shell',
                    'ustaad.standing',
                    'segments',
                  ]}
                >
                  <StoryRow />
                </ClientMessages>
              </div>
            </section>

            {/* Asking is a member's action: not drawn for a staff reader (Q-U-STAFF1). */}
            <MemberOnly>
              <section
                aria-labelledby="ustaad-ask"
                className="rounded-hero bg-navy p-4 text-white shadow-float tab:p-5"
              >
                <div className="flex items-center gap-4">
                  <Link
                    id="ustaad-ask-mic"
                    href={href('/ustaad/ask/new')}
                    aria-label={t('heroAction')}
                    data-track="ustaad_home_ask"
                    className="press inline-flex size-16 shrink-0 items-center justify-center rounded-full bg-accent-button text-white ring-4 ring-white/15 hover:bg-accent-button-hover focus-visible:outline-3 focus-visible:outline-focus"
                  >
                    <UstaadIcon name="mic" size={24} />
                  </Link>
                  <div className="min-w-0 flex-1">
                    <h2 id="ustaad-ask" className="font-heading text-lg font-extrabold tab:text-xl">
                      {t('askTitle')}
                    </h2>
                    <p className="mt-0.5 text-[14px] leading-snug text-white/85">{t('askBody')}</p>
                    {/* Kept as the card's secondary text button: it opens the full composer. */}
                    <Link
                      href={href('/ustaad/ask/new')}
                      data-track="ustaad_home_ask_text"
                      className="mt-1 inline-flex min-h-11 items-center text-[15px] font-bold text-white underline underline-offset-4 focus-visible:outline-3 focus-visible:outline-focus"
                    >
                      {t('askCta')}
                    </Link>
                  </div>
                </div>
                <ClientMessages namespaces={['ustaad.tutorial']}>
                  <CoachMark target="mic" returnFocusTo="ustaad-ask-mic" />
                </ClientMessages>
              </section>
            </MemberOnly>

            <section aria-labelledby="ustaad-shortcuts">
              <h2 id="ustaad-shortcuts" className="sr-only">
                {t('shortcutsTitle')}
              </h2>
              <ul className="grid grid-cols-5 gap-2 tab:gap-3">
                {SHORTCUTS.slice(0, VISIBLE).map((s) => (
                  <li key={s.key} className="min-w-0">
                    <Link href={href(s.path)} data-track={`ustaad_shortcut_${s.key}`} className={HOME_TILE}>
                      {/* The count sits on the icon as a badge, so every tile keeps one size and the row stays one line
                          (founder bug 2026-11-30: a "1" under Jobs made that tile taller and broke the row). */}
                      <span className={`relative ${HOME_TILE_ICON}`}>
                        <UstaadIcon name={s.icon} />
                        {s.key === 'ask' || s.key === 'jobs' ? <ShortcutCount kind={s.key} /> : null}
                      </span>
                      {t(`sc_${s.key}`)}
                    </Link>
                  </li>
                ))}
                <li>
                  <ClientMessages namespaces={['ustaad.labels']}>
                    <HomeMore
                      label={t('more')}
                      title={t('moreTitle')}
                      icon={<UstaadIcon name="more" />}
                      links={SHORTCUTS.slice(VISIBLE).map((s) => ({
                        key: s.key,
                        href: href(s.path),
                        label: t(`sc_${s.key}`),
                        icon: <UstaadIcon name={s.icon} />,
                      }))}
                    />
                  </ClientMessages>
                </li>
              </ul>
            </section>

            {/* Phones and tablets: the waiting question sits in the column; from 1024 px it moves to the right rail. */}
            <AnswererOnly>
              <section aria-labelledby="ustaad-questions" className="nav:hidden">
                <h2 id="ustaad-questions" className="sr-only">
                  {t('waitingTitle')}
                </h2>
                <WaitingQuestion
                  empty={
                    <div className="rounded-2xl border border-line-card bg-surface p-5 shadow-card">
                      <p className="font-heading text-lg font-extrabold text-ink">{t('questionsUstaad')}</p>
                      <p className="mt-2 text-[15px] leading-relaxed text-muted">{t('questionsEmpty')}</p>
                    </div>
                  }
                />
              </section>
            </AnswererOnly>

            {/* Phones and tablets: trending tags as one scrolling line above the feed; from 1024 px they sit in the rail. */}
            {/* `section`: the Home decides once for non-members (BannedGate); these blocks then draw nothing. */}
            <MemberGate section>
              <TrendingTags variant="row" />
            </MemberGate>

            <section aria-labelledby="ustaad-feed">
              {/* Approved prototype 2026-11-30: the For you / Following switch sits on the heading's row (wraps under it
                  on narrow phones). */}
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                <h2 id="ustaad-feed" className="min-w-0 font-heading text-lg font-extrabold text-ink">
                  {t('feedTitle')}
                </h2>
                <nav aria-label={t('feedTitle')}>
                  <ul className="inline-flex rounded-full bg-pill p-1">
                    <li>
                      <Link
                        href={href('/ustaad')}
                        scroll={false}
                        aria-current={following ? undefined : 'true'}
                        data-track="ustaad_feed_for_you"
                        className={`inline-flex min-h-11 items-center rounded-full px-4 text-sm font-bold ${following ? 'text-muted hover:text-ink' : 'bg-surface text-ink shadow-card'}`}
                      >
                        {t('feed_for_you')}
                      </Link>
                    </li>
                    {/* A staff reader follows nobody: no Following tab (Q-U-STAFF1). */}
                    <MemberOnly>
                      <li>
                        <Link
                          href={href('/ustaad?tab=following')}
                          scroll={false}
                          aria-current={following ? 'true' : undefined}
                          data-track="ustaad_feed_following"
                          className={`inline-flex min-h-11 items-center rounded-full px-4 text-sm font-bold ${following ? 'bg-surface text-ink shadow-card' : 'text-muted hover:text-ink'}`}
                        >
                          {t('feed_following')}
                        </Link>
                      </li>
                    </MemberOnly>
                  </ul>
                </nav>
              </div>
              <div className="mt-4">
                <ClientMessages
                  namespaces={[
                    'ustaad.feed',
                    'ustaad.videoLink',
                    'ustaad.home',
                    'ustaad.labels',
                    'ustaad.media',
                    'ustaad.correction',
                    'ustaad.shell',
                    'ustaad.standing',
                    'segments',
                  ]}
                >
                  <MemberGate section>
                    <HomeFeed tab={following ? 'following' : 'for_you'} />
                  </MemberGate>
                </ClientMessages>
              </div>
            </section>

            <section
              aria-labelledby="ustaad-pin"
              className="flex items-start gap-4 rounded-2xl border border-line-card bg-surface p-5 shadow-card"
            >
              <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent-soft-text">
                <UstaadIcon name="pin" />
              </span>
              <div>
                <h2 id="ustaad-pin" className="font-heading text-base font-extrabold text-ink">
                  <Link
                    href={href('/ustaad/me/location')}
                    data-track="ustaad_home_pin"
                    className="inline-flex min-h-12 items-center underline-offset-4 hover:underline"
                  >
                    {t('pinTitle')}
                  </Link>
                </h2>
                <p className="mt-1 text-sm leading-relaxed text-muted">{t('pinBody')}</p>
              </div>
            </section>
            <RulesLink place="home" />
          </div>
          {/* Desktop right rail (redesign 2026-11-30): the waiting question and jobs near me, sticky under the header. */}
          <aside className="hidden min-w-0 nav:sticky nav:top-[72px] nav:grid nav:grid-cols-1 nav:gap-4">
            <AnswererOnly>
              <section aria-labelledby="ustaad-questions-rail">
                <h2 id="ustaad-questions-rail" className="sr-only">
                  {t('waitingTitle')}
                </h2>
                <WaitingQuestion
                  empty={
                    <div className="rounded-2xl border border-line-card bg-surface p-5 shadow-card">
                      <p className="font-heading text-lg font-extrabold text-ink">{t('questionsUstaad')}</p>
                      <p className="mt-2 text-[15px] leading-relaxed text-muted">{t('questionsEmpty')}</p>
                    </div>
                  }
                />
              </section>
            </AnswererOnly>
            <RailJobs />
            <MemberGate section>
              <TrendingTags variant="rail" />
            </MemberGate>
          </aside>
        </BannedGate>
      </ClientMessages>
    </div>
  );
}
