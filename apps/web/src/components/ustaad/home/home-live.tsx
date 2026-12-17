'use client';

import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { QuestionCard } from '@mechdost/shared/ustaad/dto/qa';
import { track } from '@/lib/analytics';
import { localePath } from '@/lib/locale-path';
import type { Job } from '@/lib/ustaad/client';
import { HOME_REFRESH_EVENT, agoParts, countBadge, pickWaiting, pullState } from '@/lib/ustaad/home-live';
import { initialSocial, rememberSocial } from '@/lib/ustaad/social-cache';
import { onAccountChange } from '@/lib/auth/account-switch';
import { socialOwner } from '@/lib/ustaad/social-owner';
import { UstaadIcon } from '../shell/icons';

/**
 * Live parts of the redesigned network Home (founder approval 2026-11-30, prototype docs/design/ustaad-2026-11-30):
 * the line under the greeting, counts on the Ask and Jobs tiles, the "waiting for an answer" card, the jobs rail on
 * desktop and pull to refresh. One load per screen (questions "for you" and open jobs, first page each), remembered for
 * the tab (social-cache, cleared on sign-out) and reloaded by pull to refresh. Numbers are the lists' real lengths.
 */

interface HomeData {
  questions: { items: QuestionCard[]; more: boolean } | null;
  jobs: { items: Job[]; more: boolean } | null;
}

const listeners = new Set<(d: HomeData) => void>();
let inflight: Promise<HomeData | null> | null = null;

function remembered(locale: string): HomeData {
  const r = initialSocial(locale, 'home:data');
  return r.state === 'ok' ? (r.data as HomeData) : { questions: null, jobs: null };
}

async function loadHome(locale: string): Promise<HomeData | null> {
  const asked = socialOwner();
  const { ustaadClient } = await import('@/lib/ustaad/client');
  const c = await ustaadClient(locale);
  // One after the other: the API shares one pool per request (outage 2026-11-29 rule applies to the browser too).
  const q = await c.questions('for_you', null);
  const j = await c.jobs(null, null);
  const data: HomeData = {
    questions: q.ok ? { items: q.data.items, more: q.data.nextCursor !== null } : null,
    jobs: j.ok ? { items: j.data.items, more: j.data.next !== null } : null,
  };
  // Asked for by another account: not kept, not shown.
  if (socialOwner() !== asked) return null;
  rememberSocial(locale, 'home:data', data, asked);
  return data;
}

// Another person: the shared request of the previous one is dropped.
onAccountChange(() => {
  inflight = null;
});

export function subscribeHome(listener: (d: HomeData) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function refreshHome(locale: string): void {
  const own = (inflight ??= loadHome(locale).finally(() => {
    // Only this request's own slot: another account's newer request stays.
    if (inflight === own) inflight = null;
  }));
  void own.then((d) => {
    if (d) for (const l of listeners) l(d);
  });
}

function useHomeData(): HomeData {
  const locale = useLocale();
  const [data, setData] = useState<HomeData>(() => remembered(locale));
  useEffect(() => {
    listeners.add(setData);
    const reload = () => {
      refreshHome(locale);
    };
    window.addEventListener(HOME_REFRESH_EVENT, reload);
    refreshHome(locale);
    return () => {
      listeners.delete(setData);
      window.removeEventListener(HOME_REFRESH_EVENT, reload);
    };
  }, [locale]);
  return data;
}

/** Questions skipped with "Not my line" this tab (memory only; never sent anywhere). */
const skipped = new Set<string>();

function waitingCount(d: HomeData): { count: number; more: boolean } {
  if (!d.questions) return { count: 0, more: false };
  const open = d.questions.items.filter((q) => !q.mine && q.answers === 0);
  return { count: open.length, more: d.questions.more };
}

/** "3 questions near you need an Ustaad" under the greeting; nothing when there are none. */
export function HelloLine() {
  const t = useTranslations('ustaad.home');
  const { count } = waitingCount(useHomeData());
  if (count === 0) return null;
  return <p className="mt-1 text-[15px] font-bold text-muted">{t('helloWaiting', { count })}</p>;
}

/** The small real count on the Ask and Jobs tile icons. */
export function ShortcutCount({ kind }: { kind: 'ask' | 'jobs' }) {
  const t = useTranslations('ustaad.home');
  const d = useHomeData();
  const badge =
    kind === 'ask'
      ? countBadge(waitingCount(d).count, waitingCount(d).more)
      : countBadge(d.jobs?.items.length ?? 0, d.jobs?.more ?? false);
  // A badge on the tile icon (absolutely placed in the icon, which is `relative`): the tile never changes size when
  // the number arrives (no CLS, the row stays one line; founder bug 2026-11-30). Only the number shows ("3"); the
  // phrase ("3 waiting") is the screen-reader text, inside the same positioned box.
  if (badge === null) return null;
  return (
    <span className="u-sc-count">
      <span aria-hidden="true">{badge}</span>
      <span className="sr-only">{t(kind === 'ask' ? 'countWaiting' : 'countOpen', { count: badge })}</span>
    </span>
  );
}

/** "Waiting for an answer": the first question near me that has none yet, with Answer and Not my line. */
export function WaitingQuestion({ empty }: { empty: ReactNode }) {
  const t = useTranslations('ustaad.home');
  const labels = useTranslations('ustaad.labels');
  const locale = useLocale();
  const d = useHomeData();
  const [, setTick] = useState(0);
  const [note, setNote] = useState('');
  const q = d.questions ? pickWaiting(d.questions.items, skipped) : null;
  if (!d.questions) return <div aria-hidden="true" className="skeleton h-[148px] rounded-[18px]" />;
  if (!q)
    return (
      <>
        {empty}
        <p role="status" className="sr-only">
          {note}
        </p>
      </>
    );
  const who = locale === 'hi' && q.asker.displayNameHi ? q.asker.displayNameHi : q.asker.displayName;
  // Approved prototype 2026-11-30: "Sonu · Chhotu · 18 min ago · voice note" (the asker's rank, as on the rank plate).
  const rankKey = `lvl_${q.asker.level}` as 'lvl_naya';
  const rank = labels.has(rankKey) ? labels(rankKey) : null;
  const ago = agoParts(q.createdAt, Date.now());
  const when = new Intl.RelativeTimeFormat(locale === 'hi' ? 'hi-IN' : 'en-IN', { numeric: 'auto' }).format(
    ago.value,
    ago.unit,
  );
  return (
    <div className="u-waiting u-settle">
      <p className="u-waiting-eyebrow">{t('waitingEyebrow')}</p>
      <p data-user-content className="text-[16px] leading-snug font-bold text-ink">
        {q.title ?? t('waitingVoice')}
      </p>
      <p className="text-[13px] text-muted">
        <span data-user-content>{who}</span>
        {rank ? ` · ${rank}` : ''} · {when}
        {q.hasVoice ? ` · ${t('waitingVoice')}` : ''}
      </p>
      <div className="flex flex-wrap gap-2">
        <Link
          href={localePath(`/ustaad/q/${encodeURIComponent(q.code)}`, locale)}
          data-track="ustaad_home_waiting_answer"
          className="press inline-flex min-h-11 items-center gap-2 rounded-pill bg-accent-button px-4 text-[15px] font-bold text-white hover:bg-accent-button-hover focus-visible:outline-3 focus-visible:outline-focus"
        >
          <UstaadIcon name="mic" size={18} />
          {t('answerNow')}
        </Link>
        <button
          type="button"
          onClick={() => {
            skipped.add(q.code);
            track('ustaad_home_waiting_skipped', {});
            setNote(t('waitingSkipped'));
            setTick((n) => n + 1);
          }}
          className="press inline-flex min-h-11 items-center rounded-pill border border-line-card bg-surface px-4 text-[15px] font-bold text-ink hover:border-ink/30 focus-visible:outline-3 focus-visible:outline-focus"
        >
          {t('waitingSkip')}
        </button>
      </div>
      <p role="status" className="sr-only">
        {note}
      </p>
    </div>
  );
}

/** Desktop right rail (≥ 1024 px): the first open jobs near me, one link to all. */
export function RailJobs() {
  const t = useTranslations('ustaad.home');
  const locale = useLocale();
  const d = useHomeData();
  const jobs = d.jobs?.items.slice(0, 3) ?? null;
  return (
    <section
      aria-labelledby="ustaad-rail-jobs"
      className="min-w-0 rounded-2xl border border-line-card bg-surface p-4 shadow-card"
    >
      <h2 id="ustaad-rail-jobs" className="font-heading text-[16px] font-extrabold text-ink">
        {t('railJobs')}
      </h2>
      {jobs === null ? (
        <div aria-hidden="true" className="skeleton mt-3 h-24 rounded-xl" />
      ) : jobs.length === 0 ? (
        <p className="mt-2 text-sm text-muted">{t('railJobsEmpty')}</p>
      ) : (
        <ul className="mt-2 grid grid-cols-1 gap-1">
          {jobs.map((j) => (
            <li key={j.id} className="min-w-0">
              <Link
                href={localePath(`/ustaad/jobs/${encodeURIComponent(j.code)}`, locale)}
                data-track="ustaad_home_rail_job"
                className="block rounded-xl px-2 py-2 hover:bg-surface-alt focus-visible:outline-3 focus-visible:outline-focus"
              >
                <span data-user-content className="block truncate text-[14px] font-bold text-ink">
                  {j.title}
                </span>
                <span data-user-content className="block truncate text-[13px] text-muted">
                  {locale === 'hi' && j.areaLabelHi ? j.areaLabelHi : j.areaLabel}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Link
        href={localePath('/ustaad/jobs', locale)}
        data-track="ustaad_home_rail_jobs_all"
        className="mt-2 inline-flex min-h-11 items-center text-[14px] font-bold text-ink underline underline-offset-4 focus-visible:outline-3 focus-visible:outline-focus"
      >
        {t('railJobsAll')}
      </Link>
    </section>
  );
}

/**
 * Pull to refresh on touch screens (Home only): from the top of the page, a wrench follows the finger; letting go past
 * the threshold reloads the Home lists in place (feed, stories, waiting question, counts) through `HOME_REFRESH_EVENT`.
 * Keyboard and mouse users have the "new posts" chip and a normal reload; nothing here is needed to use the page.
 */
export function PullToRefresh() {
  const t = useTranslations('ustaad.home');
  const wrap = useRef<HTMLDivElement>(null);
  const [spin, setSpin] = useState(false);
  const fire = useCallback(() => {
    setSpin(true);
    track('ustaad_home_pulled', {});
    window.dispatchEvent(new Event(HOME_REFRESH_EVENT));
    window.setTimeout(() => {
      setSpin(false);
    }, 900);
  }, []);
  useEffect(() => {
    let start: number | null = null;
    let last = { distance: 0, ready: false };
    const icon = () => wrap.current?.firstElementChild as HTMLElement | null | undefined;
    const reset = () => {
      start = null;
      last = { distance: 0, ready: false };
      const el = icon();
      if (el) el.style.transform = '';
      delete wrap.current?.dataset.on;
    };
    const down = (e: TouchEvent) => {
      start = window.scrollY <= 0 && e.touches.length === 1 ? (e.touches[0]?.clientY ?? null) : null;
    };
    const move = (e: TouchEvent) => {
      if (start === null) return;
      last = pullState(window.scrollY, (e.touches[0]?.clientY ?? start) - start);
      const el = icon();
      if (!el || !wrap.current) return;
      if (last.distance > 0) wrap.current.dataset.on = '';
      el.style.transform = `translateY(${String(last.distance - 48)}px) rotate(${String(last.distance * 3)}deg)`;
    };
    const up = () => {
      if (start !== null && last.ready) fire();
      reset();
    };
    window.addEventListener('touchstart', down, { passive: true });
    window.addEventListener('touchmove', move, { passive: true });
    window.addEventListener('touchend', up);
    window.addEventListener('touchcancel', reset);
    return () => {
      window.removeEventListener('touchstart', down);
      window.removeEventListener('touchmove', move);
      window.removeEventListener('touchend', up);
      window.removeEventListener('touchcancel', reset);
    };
  }, [fire]);
  return (
    <>
      <div
        ref={wrap}
        className="u-ptr"
        aria-hidden="true"
        data-spin={spin ? '' : undefined}
        data-on={spin ? '' : undefined}
      >
        <span>
          <UstaadIcon name="wrench" size={20} />
        </span>
      </div>
      <p role="status" className="sr-only">
        {spin ? t('pullRefreshing') : ''}
      </p>
    </>
  );
}
