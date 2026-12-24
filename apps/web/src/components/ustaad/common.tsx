'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { localePath } from '@/lib/locale-path';
import type { ApiResult } from '@/lib/orders-api';
import { useCanAsk } from '@/lib/ustaad/ask-switch';
import { ustaadClient, type UstaadClient } from '@/lib/ustaad/client';
import { gateContent, memberGateView } from '@/lib/ustaad/standing-view';
import { StaffMemberOnlyCard, StaffReadBanner } from './staff/read-only';
import { MemberName, PehchaanTag } from './common/pehchaan-tag';
import { StaffResignInCard } from '@/components/auth/staff-resign-in-card';
import { UstaadNotEligible } from './not-eligible';

// Loaded only for a banned or limited member (rare), so the pages' first load does not grow (rule 6).
const BannedScreen = dynamic(() => import('./standing/standing-view').then((m) => m.BannedScreen));
const LimitedBanner = dynamic(() => import('./standing/standing-view').then((m) => m.LimitedBanner), {
  loading: () => <div className="mx-auto mb-4 min-h-[132px] w-full max-w-2xl" aria-hidden="true" />,
});

/**
 * Shared bits of the Ustaad C + E screens: the loader hook (one client, one request at a time, reload on demand), the
 * sample-data note, the load-failed state with one next action, error text from API codes, and the shared classes for
 * big, sunlight-friendly controls (48 px and up).
 */

export const btnPrimary =
  'press inline-flex min-h-12 items-center leading-tight justify-center gap-2 rounded-button bg-accent-button px-6 text-[15px] font-bold text-white hover:bg-accent-button-hover disabled:opacity-60 aria-disabled:opacity-60 focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-focus';
export const btnQuiet =
  'press inline-flex min-h-12 items-center leading-tight justify-center gap-2 rounded-button border border-input-border bg-surface px-4 text-[15px] font-bold text-ink hover:bg-pill disabled:opacity-60 aria-disabled:opacity-60 focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-focus';
export const card = 'rounded-2xl border border-line-card bg-surface p-4 shadow-card tab:p-5';
export const fieldClass =
  'min-h-12 w-full rounded-[8px] border border-input-border bg-surface px-3.5 py-2.5 text-base text-ink placeholder:text-muted';

export type Loaded<T> =
  { state: 'loading' } | { state: 'ok'; data: T } | { state: 'error'; status: number; code: string };

/** Runs `fn` with the Ustaad client on mount and whenever `key` changes; `reload` runs it again. */
export function useUstaad<T>(
  fn: (c: UstaadClient) => Promise<ApiResult<T>>,
  key: string,
): {
  loaded: Loaded<T>;
  reload: () => void;
  /** Fetch again without the loading state (the screen, focus and scroll stay; used after a write). */
  refresh: () => void;
  sample: boolean;
  set: (data: T) => void;
} {
  const locale = useLocale();
  const [loaded, setLoaded] = useState<Loaded<T>>({ state: 'loading' });
  const [sample, setSample] = useState(false);
  const [tick, setTick] = useState(0);
  const silent = useRef(false);
  const run = useRef(fn);
  run.current = fn;
  useEffect(() => {
    let live = true;
    if (!silent.current) setLoaded({ state: 'loading' });
    silent.current = false;
    ustaadClient(locale)
      .then(async (c) => {
        const r = await run.current(c);
        if (!live) return;
        setSample(c.sample);
        setLoaded(r.ok ? { state: 'ok', data: r.data } : { state: 'error', status: r.status, code: r.code });
      })
      .catch(() => {
        // The client chunk failed to load (offline, a new deploy): show "try again", never an endless spinner.
        if (live) setLoaded({ state: 'error', status: 0, code: 'NETWORK' });
      });
    return () => {
      live = false;
    };
  }, [locale, key, tick]);
  const reload = useCallback(() => {
    setTick((n) => n + 1);
  }, []);
  const refresh = useCallback(() => {
    silent.current = true;
    setTick((n) => n + 1);
  }, []);
  const set = useCallback((data: T) => {
    setLoaded({ state: 'ok', data });
  }, []);
  return { loaded, reload, refresh, sample, set };
}

/** Error text for an API code: the screen's own key (`err_CODE`) first, then the shared one, then the generic. */
export function useErrorText(ns: 'qa' | 'learn' | 'local' | 'jobs') {
  const t = useTranslations(`ustaad.${ns}`);
  const l = useTranslations('ustaad.labels');
  return (code: string): string => {
    const key = `err_${code}`;
    // Dynamic keys: the copy test checks every `err_*` the API can send exists in both languages.
    if (t.has(key as 'title')) return t(key as 'title');
    if (l.has(key as 'err_generic')) return l(key as 'err_generic');
    if (code === 'RATE_LIMITED' || code === 'HTTP_429') return l('err_RATE_LIMITED');
    return l('err_generic');
  };
}

export function SampleNote({ show }: { show: boolean }) {
  const t = useTranslations('ustaad.labels');
  if (!show) return null;
  return (
    <p className="rounded-xl bg-warning-bg px-3.5 py-2.5 text-sm leading-relaxed text-warning">
      {t('sample')}
    </p>
  );
}

export function LoadingBlock() {
  const t = useTranslations('ustaad.labels');
  return (
    <div className="grid gap-3" aria-busy="true">
      <span className="sr-only" role="status">
        {t('loading')}
      </span>
      {[0, 1, 2].map((i) => (
        <div key={i} className="skeleton h-24 rounded-2xl" aria-hidden="true" />
      ))}
    </div>
  );
}

export function LoadFailed({ message, onRetry }: { message: string; onRetry: () => void }) {
  const t = useTranslations('ustaad.labels');
  return (
    <div className={`${card} text-center`} role="alert">
      <p className="text-[15px] leading-relaxed text-ink">{message}</p>
      <button type="button" className={`${btnQuiet} mt-3`} onClick={onRetry} data-track="ustaad_retry">
        {t('retry')}
      </button>
    </div>
  );
}

/** "Ramesh Sahu · Pakka Ustaad": the name as written (user content) and the level in the page's language. */
export function AuthorLine({
  author,
  tone = 'muted',
}: {
  author: { displayName: string; displayNameHi: string | null; level: string };
  tone?: 'muted' | 'light';
}) {
  const locale = useLocale();
  const name = locale === 'hi' && author.displayNameHi ? author.displayNameHi : author.displayName;
  // U2 (E6): the level is the Pehchaan tag everywhere a name is shown.
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      <MemberName name={name} className={`font-bold ${tone === 'light' ? 'text-white' : 'text-ink'}`} />
      {/* Static here: author lines also sit inside whole-card links (Ask list), and links must not nest. */}
      <PehchaanTag level={author.level} tone={tone === 'light' ? 'light' : 'default'} interactive={false} />
    </span>
  );
}

/** "5 min ago" in the page's language (relative, IST does not matter for a difference). */
export function useTimeAgo() {
  const locale = useLocale();
  const rtf = new Intl.RelativeTimeFormat(locale === 'hi' ? 'hi-IN' : 'en-IN', { numeric: 'auto' });
  return (iso: string, now = Date.now()): string => {
    const mins = Math.round((new Date(iso).getTime() - now) / 60_000);
    if (Math.abs(mins) < 60) return rtf.format(mins, 'minute');
    const hours = Math.round(mins / 60);
    if (Math.abs(hours) < 24) return rtf.format(hours, 'hour');
    return rtf.format(Math.round(hours / 24), 'day');
  };
}

/** Segment / work label: the site's vehicle segment names, plus EV and the work codes from `ustaad.labels`. */
export function useCodeLabel() {
  const seg = useTranslations('segments');
  const l = useTranslations('ustaad.labels');
  return (code: string | null): string | null => {
    if (!code) return null;
    const work = `work_${code}` as 'work_engine';
    const ev = `seg_${code}` as 'seg_ev';
    if (l.has(work)) return l(work);
    if (l.has(ev)) return l(ev);
    const s = code as 'two_wheeler';
    return seg.has(s) ? seg(s) : null;
  };
}

/**
 * Member screens need a membership (the API answers 404 otherwise, spec 23 § 3). Staff without a membership see the
 * staff card (community console), signed-in mechanics who have not joined see one next action: join (founder
 * 2026-12-03). Pages using it load `ustaad.shell`.
 */
/**
 * SIM-RT1: a whole page that must not show its member content to a banned member, without a loading block for
 * everyone else (the Home renders at once; only a banned member's view swaps to the banned screen).
 */
export function BannedGate({
  children,
  notEligible,
}: {
  children: ReactNode;
  /** The Home passes the placeholder with the signed-in card (founder 2026-12-01); other pages keep the plain card. */
  notEligible?: ReactNode;
}) {
  const { loaded } = useUstaad((c) => c.me(), 'gate-me');
  const view = memberGateView(loaded);
  if (view === 'banned') return <BannedScreen />;
  // The placeholder's card says "sign in again" itself for staff whose staff session ended (entry-card.tsx).
  if (view === 'not_eligible' || view === 'staff_2fa')
    return (
      notEligible ??
      (view === 'staff_2fa' ? (
        <StaffResignInCard ns="ustaad.shell" track="ustaad_staff_resignin_click" />
      ) : (
        <UstaadNotEligible />
      ))
    );
  // Founder 2026-12-03: the page decides once. Staff without a membership get the staff card and an eligible
  // non-member the one join card, instead of a frame whose every section printed its own card.
  if (view === 'staff' || view === 'join') return <NonMemberCard view={view} />;
  // Q-U-STAFF1: a staff reader gets the real Home under the one "Staff view, read only" note.
  if (view === 'staff_read')
    return (
      <>
        <div className="nav:col-span-2">
          <StaffReadBanner />
        </div>
        {children}
      </>
    );
  // SIM-P23: a restricted or under-review member keeps the Home under the one limited banner (its sections, being
  // `section` gates, add none of their own).
  if (view === 'limited')
    return (
      <>
        {/* The Home is a two-column grid from 1024 px (column + rail): the banner spans both. */}
        <div className="nav:col-span-2">
          <LimitedBanner />
        </div>
        {children}
      </>
    );
  return <>{children}</>;
}

/**
 * The one card for a signed-in viewer who is let into the network but is not a member: staff (founder 2026-12-03:
 * "It shows me join button but I'm admin": staff moderate from the community console, they never join) or an eligible
 * workshop owner or approved mechanic who has not joined yet (Join now).
 */
function NonMemberCard({ view }: { view: 'staff' | 'join' }) {
  const t = useTranslations('ustaad.shell');
  const locale = useLocale();
  const staff = view === 'staff';
  return (
    <div
      data-staff-card={staff ? '' : undefined}
      className={`${card} mx-auto grid max-w-2xl justify-items-center gap-3 text-center`}
    >
      <h1 className="font-heading text-xl font-extrabold text-ink">
        {staff ? t('staffCardTitle') : t('joinTitle')}
      </h1>
      <p className="text-[15px] text-muted">{staff ? t('staffCardBody') : t('joinBody')}</p>
      {staff ? (
        <Link
          href={localePath('/admin/ustaad', locale)}
          className={btnPrimary}
          data-track="ustaad_staff_console"
        >
          {t('staffCardAction')}
        </Link>
      ) : (
        <Link href={localePath('/ustaad/join', locale)} className={btnPrimary} data-track="ustaad_gate_join">
          {t('joinCta')}
        </Link>
      )}
    </div>
  );
}

/**
 * SIM-P7: blocks that are for members who can answer (the "questions waiting" block on Home) are hidden when the API
 * says this member cannot (a Chhotu while the admin setting `qa.apprentice_can_answer` is off). Shown while the level is still loading, so the page never jumps
 * for everyone else.
 */
export function AnswererOnly({ children }: { children: ReactNode }) {
  const { loaded } = useUstaad((c) => c.me(), 'gate-me');
  if (loaded.state === 'ok' && loaded.data.canAnswer === false) return null;
  // A staff reader answers nothing (Q-U-STAFF1).
  if (loaded.state === 'ok' && loaded.data.member === null) return null;
  return <>{children}</>;
}

/** The ways to ask a question: gone while staff have questions switched off (`ustaad.posts.types.question`). */
export function AskerOnly({ children }: { children: ReactNode }) {
  return useCanAsk() ? <>{children}</> : null;
}

/**
 * `section`: a block inside a page that already decided for non-members (the Home's `BannedGate`); it draws nothing
 * for them instead of a second card (founder 2026-12-03: the join card repeated down the Home).
 */
export function MemberGate({
  children,
  section = false,
  staffRead = false,
}: {
  children: ReactNode;
  section?: boolean;
  /** Q-U-STAFF1: a staff reader may read this page (read-only); other pages show them the members-only card. */
  staffRead?: boolean;
}) {
  const { loaded } = useUstaad((c) => c.me(), 'gate-me');
  const content = gateContent(memberGateView(loaded), section ? 'section' : 'page', staffRead);
  switch (content) {
    case 'loading':
      return <LoadingBlock />;
    case 'nothing':
      return null;
    // SIM-P27: a banned member sees why, until when and the appeal, never each page's "check your internet".
    case 'banned':
      return <BannedScreen />;
    case 'staff_2fa':
      return <StaffResignInCard ns="ustaad.shell" track="ustaad_staff_resignin_click" />;
    case 'not_eligible':
      return <UstaadNotEligible />;
    // Not a member: staff (member null with staffPreview) or a viewer the gate let in who has not joined
    // (USTAAD_NOT_MEMBER: an eligible workshop owner or mechanic, a preview tester).
    case 'staff':
    case 'join':
      return <NonMemberCard view={content} />;
    // Q-U-STAFF1: a staff reader reads the page under the one read-only note (writes hidden, refused by the API).
    case 'staff_read':
      return (
        <>
          <StaffReadBanner />
          {children}
        </>
      );
    // A member's own page (Create, Me, Messages, Saved, My network, area, location): not for a staff reader.
    case 'staff_member_only':
      return <StaffMemberOnlyCard />;
    // SIM-P23: a restricted or under-review member keeps the page, under the one limited banner.
    case 'limited':
      return (
        <>
          <LimitedBanner />
          {children}
        </>
      );
    case 'children':
      return <>{children}</>;
  }
}
