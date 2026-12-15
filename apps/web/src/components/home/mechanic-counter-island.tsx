'use client';

import {
  ArrowRight,
  ArrowUpRight,
  BriefcaseBusiness,
  CircleCheck,
  MessageCircleQuestion,
  Package,
  Star,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useSession } from '@/demo/session-state';
import { LevelEmblem } from '@/components/site/level-emblem';
import { partnerKindsOf } from '@/lib/partner-space';
import { mechanicModeFor, mechanicModeOn } from '@/lib/mechanic-mode';
import { useMechanicRoadsideOn } from '@/lib/use-mechanic-roadside';
import { loadMechanicCounter, payRange, type MechanicCounter } from '@/lib/mechanic-counter';

export interface MechanicCounterCopy {
  eyebrow: string;
  /** "Namaste, {name}". */
  greeting: string;
  greetingNoName: string;
  /** "{hunar} Hunar Points". */
  hunar: string;
  /** "{percent}% of the way to {level}". */
  toNext: string;
  topLevel: string;
  /** "#{rank} in your city this month". */
  rank: string;
  leaderboard: string;
  open: string;
  jobsTitle: string;
  jobsEmpty: string;
  jobsAll: string;
  /** "{pay} a month". */
  jobPay: string;
  questionsTitle: string;
  /** "{count} waiting for an answer". */
  questionsCount: string;
  /** "{count}+ waiting …" when there is another page. */
  questionsMore: string;
  questionsEmpty: string;
  questionsOpen: string;
  partsTitle: string;
  partsShop: string;
  partsOrders: string;
  /** Roadside jobs (spec 22): a row in the parts card while the admin switch is on. */
  roadsideJobs: string;
  partsBulk: string;
  joinTitle: string;
  joinBody: string;
  joinCta: string;
  sample: string;
  loading: string;
  levels: Record<string, string>;
}

export interface MechanicCounterHrefs {
  network: string;
  jobs: string;
  ask: string;
  leaderboard: string;
  shop: string;
  orders: string;
  roadsideJobs: string;
  bulk: string | null;
}

const FOCUS = 'focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-white';
const PRIMARY = `press inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-button bg-accent-button px-5 text-sm font-bold text-white transition-colors duration-200 hover:bg-accent-button-hover ${FOCUS}`;
const CARD = 'flex min-w-0 flex-col rounded-card bg-white/[0.07] p-4 ring-1 ring-white/10 tab:min-h-[200px]';
const CARD_HEAD = 'flex items-center gap-3 font-heading text-base font-extrabold';
const TILE = 'grid size-9 shrink-0 place-items-center rounded-inset bg-white/10 text-accent-light';
const ROW_LINK = `block rounded-inset px-2 py-2 hover:bg-white/10 ${FOCUS}`;
const NAV_ROW = `flex min-h-11 items-center justify-between gap-2 rounded-inset px-2 text-sm font-bold hover:bg-white/10 ${FOCUS}`;
const MORE_LINK = `mt-auto inline-flex min-h-11 items-center gap-1.5 self-start rounded-inset px-2 pt-2 text-sm font-bold text-white/90 hover:text-white ${FOCUS}`;
const LINK = `inline-flex min-h-11 items-center rounded-inset px-1 text-sm font-bold text-white underline underline-offset-4 hover:text-accent-light ${FOCUS}`;

const fill = (template: string, values: Record<string, string>): string =>
  Object.entries(values).reduce((s, [k, v]) => s.replace(`{${k}}`, v), template);

/** The Hunar count and the ring settle once per tab, and not at all for reduced motion or the admin's motion-off. */
const SETTLED = 'md-mx-settled';
function shouldAnimate(): boolean {
  try {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
    if (document.documentElement.hasAttribute('data-motion-off')) return false;
    if (sessionStorage.getItem(SETTLED) === '1') return false;
    sessionStorage.setItem(SETTLED, '1');
    return true;
  } catch {
    return false;
  }
}

/**
 * The Hunar Points as text with a count-up on first view. The final text sits in the same grid cell, invisible, so the
 * width is the final width from the first frame (no shift), and assistive technology reads the final value only.
 */
function CountUp({
  value,
  animate,
  format,
}: {
  value: number;
  animate: boolean;
  format: (n: number) => string;
}) {
  const [shown, setShown] = useState(animate ? 0 : value);
  useEffect(() => {
    if (!animate) return undefined;
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / 800);
      setShown(Math.round(value * (1 - (1 - t) ** 3)));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [animate, value]);
  return (
    <>
      <span className="sr-only">{format(value)}</span>
      <span aria-hidden="true" className="inline-grid">
        <span className="invisible col-start-1 row-start-1">{format(value)}</span>
        <span className="col-start-1 row-start-1">{format(shown)}</span>
      </span>
    </>
  );
}

const RING_R = 40;
const RING_C = 2 * Math.PI * RING_R;

/**
 * The level ring: the member's level emblem inside an arc that fills towards the next level (real rule counts from
 * the member card; no arc when the card has no number to show). Decorative: the text beside it says the same.
 */
function LevelRing({
  level,
  fraction,
  animate,
}: {
  level: string;
  fraction: number | null;
  animate: boolean;
}) {
  const [filled, setFilled] = useState(!animate);
  useEffect(() => {
    if (!animate) return undefined;
    const id = requestAnimationFrame(() => {
      setFilled(true);
    });
    return () => {
      cancelAnimationFrame(id);
    };
  }, [animate]);
  const offset = RING_C * (1 - (filled && fraction !== null ? fraction : 0));
  return (
    <div aria-hidden="true" className="relative size-24 shrink-0">
      <svg viewBox="0 0 96 96" className="size-full -rotate-90">
        <circle cx="48" cy="48" r={RING_R} fill="none" strokeWidth="7" className="stroke-white/15" />
        {fraction !== null ? (
          <circle
            cx="48"
            cy="48"
            r={RING_R}
            fill="none"
            strokeWidth="7"
            strokeLinecap="round"
            strokeDasharray={RING_C}
            strokeDashoffset={offset}
            className="mx-ring-arc stroke-brass"
          />
        ) : null}
      </svg>
      <div className="absolute inset-0 grid place-items-center">
        <LevelEmblem level={level} sizeClass="size-14" />
      </div>
    </div>
  );
}

/**
 * The counter's client part: renders for a mechanic only (a hidden band never asks the network), then shows the
 * member's numbers, or one "join" card for an approved mechanic who has not joined yet.
 */
export function MechanicCounterIsland({
  locale,
  copy,
  hrefs,
}: {
  locale: string;
  copy: MechanicCounterCopy;
  hrefs: MechanicCounterHrefs;
}) {
  const session = useSession();
  const kinds = partnerKindsOf(session);
  const [data, setData] = useState<MechanicCounter | null>(null);
  const wanted = mechanicModeFor(kinds, mechanicModeOn());
  const animate = useRef<boolean | null>(null);
  const roadsideOn = useMechanicRoadsideOn();

  useEffect(() => {
    if (!wanted) return;
    let live = true;
    void loadMechanicCounter(locale)
      .then((d) => {
        if (live) {
          animate.current ??= shouldAnimate();
          setData(d);
        }
      })
      .catch(() => {
        if (live) setData({ state: 'not_member' });
      });
    return () => {
      live = false;
    };
  }, [wanted, locale]);

  const id = 'mx-counter';
  const first = session?.name.split(' ')[0] ?? '';
  const nf = new Intl.NumberFormat(locale === 'hi' ? 'hi-IN' : 'en-IN');

  if (data?.state === 'not_member')
    return (
      <section
        aria-labelledby={id}
        className="mx-band relative isolate mt-6 flex flex-wrap items-center justify-between gap-4 overflow-hidden rounded-hero p-6 text-white shadow-card tab:mt-8 tab:p-8"
      >
        <div className="flex min-w-0 items-center gap-4">
          <span className="grid size-14 shrink-0 place-items-center rounded-full bg-accent-button text-white">
            <Star aria-hidden="true" className="size-6" strokeWidth={2.4} fill="currentColor" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-bold text-white/75">{copy.eyebrow}</p>
            <h2 id={id} className="mt-1 font-heading text-2xl font-extrabold text-balance tab:text-3xl">
              {copy.joinTitle}
            </h2>
            <p className="mt-1 max-w-xl text-sm text-white/80">{copy.joinBody}</p>
          </div>
        </div>
        <Link
          prefetch={false}
          data-prefetch="intent"
          href={hrefs.network}
          data-track="home_mx_join"
          className={`${PRIMARY} max-tab:w-full`}
        >
          <span>{copy.joinCta}</span>
          <ArrowUpRight aria-hidden="true" className="size-4 shrink-0" strokeWidth={2.5} />
        </Link>
      </section>
    );

  const member = data?.state === 'member' ? data : null;
  const level = member?.card.level ?? null;
  const next = member?.card.next ?? null;
  const percent = next ? Math.round(next.fraction * 100) : null;
  return (
    <section
      aria-labelledby={id}
      className="mx-band relative isolate mt-6 overflow-hidden rounded-hero p-5 text-white shadow-card tab:mt-8 tab:p-8"
    >
      <div className="flex flex-col gap-5 tab:flex-row tab:items-center tab:justify-between">
        <div className="flex min-w-0 items-center gap-4 tab:gap-5">
          {member && level ? (
            <LevelRing
              level={level}
              fraction={next ? next.fraction : null}
              animate={animate.current === true}
            />
          ) : (
            <div aria-hidden="true" className="size-24 shrink-0 rounded-full bg-white/10" />
          )}
          <div className="min-w-0">
            <p className="text-xs font-bold text-white/75">{copy.eyebrow}</p>
            <h2 id={id} className="mt-1 font-heading text-2xl font-extrabold text-balance tab:text-3xl">
              {first ? (
                <>
                  {copy.greeting.split('{name}')[0]}
                  <span data-user-content>{first}</span>
                  {copy.greeting.split('{name}')[1]}
                </>
              ) : (
                copy.greetingNoName
              )}
            </h2>
            <div className="mt-2 min-h-[72px]">
              {member && level ? (
                <>
                  <p className="flex flex-wrap items-baseline gap-x-2 text-sm tabular-nums">
                    <span className="font-heading text-lg font-extrabold text-brass">
                      {copy.levels[level] ?? ''}
                    </span>
                    <span className="font-bold text-white/90">
                      <CountUp
                        value={member.card.hunar}
                        animate={animate.current === true}
                        format={(n) => fill(copy.hunar, { hunar: nf.format(n) })}
                      />
                    </span>
                  </p>
                  {percent !== null && next ? (
                    <p className="mt-0.5 text-sm text-white/80 tabular-nums">
                      {next.level
                        ? fill(copy.toNext, {
                            percent: nf.format(percent),
                            level: copy.levels[next.level] ?? '',
                          })
                        : copy.topLevel}
                    </p>
                  ) : null}
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-sm">
                    {member.rank !== null ? (
                      <span className="font-bold text-white/90 tabular-nums">
                        {fill(copy.rank, { rank: nf.format(member.rank) })}
                      </span>
                    ) : null}
                    <Link
                      prefetch={false}
                      data-prefetch="intent"
                      href={hrefs.leaderboard}
                      data-track="home_mx_leaderboard"
                      className={LINK}
                    >
                      {copy.leaderboard}
                    </Link>
                  </p>
                </>
              ) : (
                <>
                  <span className="sr-only">{copy.loading}</span>
                  <div aria-hidden="true" className="h-[72px] w-52 max-w-full rounded-inset bg-white/10" />
                </>
              )}
            </div>
          </div>
        </div>
        <Link
          prefetch={false}
          data-prefetch="intent"
          href={hrefs.network}
          data-track="home_mx_open_network"
          className={`${PRIMARY} max-tab:w-full`}
        >
          <span>{copy.open}</span>
          <ArrowUpRight aria-hidden="true" className="size-4 shrink-0" strokeWidth={2.5} />
        </Link>
      </div>

      <div className="mt-6 grid gap-3 tab:grid-cols-3">
        <div className={CARD}>
          <h3 className={CARD_HEAD}>
            <span aria-hidden="true" className={TILE}>
              <BriefcaseBusiness className="size-[18px]" />
            </span>
            {copy.jobsTitle}
          </h3>
          {member === null ? (
            <div aria-hidden="true" className="mt-3 h-24 rounded-inset bg-white/10" />
          ) : member.jobs.items.length === 0 ? (
            <p className="mt-3 text-sm text-white/80">{copy.jobsEmpty}</p>
          ) : (
            <ul className="mt-2 grid gap-1">
              {member.jobs.items.map((j) => (
                <li key={j.code} className="min-w-0">
                  <Link
                    prefetch={false}
                    data-prefetch="intent"
                    href={`${hrefs.jobs}/${encodeURIComponent(j.code)}`}
                    data-track="home_mx_job"
                    className={ROW_LINK}
                  >
                    <span data-user-content className="block truncate text-sm font-bold">
                      {j.title}
                    </span>
                    <span className="block truncate text-xs text-white/80">
                      <span data-user-content>
                        {locale === 'hi' && j.areaLabelHi ? j.areaLabelHi : j.areaLabel}
                      </span>
                      {' · '}
                      {fill(copy.jobPay, {
                        pay: payRange(j.payMinPaiseMonth, j.payMaxPaiseMonth, locale),
                      })}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <Link
            prefetch={false}
            data-prefetch="intent"
            href={hrefs.jobs}
            data-track="home_mx_jobs_all"
            className={MORE_LINK}
          >
            {copy.jobsAll}
            <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
          </Link>
        </div>

        <div className={CARD}>
          <h3 className={CARD_HEAD}>
            <span aria-hidden="true" className={TILE}>
              <MessageCircleQuestion className="size-[18px]" />
            </span>
            {copy.questionsTitle}
          </h3>
          {member === null ? (
            <div aria-hidden="true" className="mt-3 h-10 rounded-inset bg-white/10" />
          ) : member.questions.count === 0 ? (
            <p className="mt-3 flex items-start gap-2 text-sm text-white/80">
              <CircleCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-brass" />
              <span>{copy.questionsEmpty}</span>
            </p>
          ) : (
            <p className="mt-3 font-heading text-2xl font-extrabold tabular-nums">
              {fill(member.questions.more ? copy.questionsMore : copy.questionsCount, {
                count: nf.format(member.questions.count),
              })}
            </p>
          )}
          <Link
            prefetch={false}
            data-prefetch="intent"
            href={hrefs.ask}
            data-track="home_mx_questions"
            className={MORE_LINK}
          >
            {copy.questionsOpen}
            <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
          </Link>
        </div>

        <div className={CARD}>
          <h3 className={CARD_HEAD}>
            <span aria-hidden="true" className={TILE}>
              <Package className="size-[18px]" />
            </span>
            {copy.partsTitle}
          </h3>
          <ul className="mt-2 grid gap-0.5">
            <li>
              <Link
                prefetch={false}
                data-prefetch="intent"
                href={hrefs.shop}
                data-track="home_mx_shop"
                className={NAV_ROW}
              >
                {copy.partsShop}
                <ArrowRight aria-hidden="true" className="size-4 shrink-0 text-white/70" />
              </Link>
            </li>
            <li>
              <Link
                prefetch={false}
                data-prefetch="intent"
                href={hrefs.orders}
                data-track="home_mx_orders"
                className={NAV_ROW}
              >
                {copy.partsOrders}
                <ArrowRight aria-hidden="true" className="size-4 shrink-0 text-white/70" />
              </Link>
            </li>
            {roadsideOn ? (
              <li>
                <Link
                  prefetch={false}
                  data-prefetch="intent"
                  href={hrefs.roadsideJobs}
                  data-track="home_mx_roadside_jobs"
                  className={NAV_ROW}
                >
                  {copy.roadsideJobs}
                  <ArrowRight aria-hidden="true" className="size-4 shrink-0 text-white/70" />
                </Link>
              </li>
            ) : null}
            {hrefs.bulk ? (
              <li>
                <Link
                  prefetch={false}
                  data-prefetch="intent"
                  href={hrefs.bulk}
                  data-track="home_mx_bulk"
                  className={NAV_ROW}
                >
                  {copy.partsBulk}
                  <ArrowRight aria-hidden="true" className="size-4 shrink-0 text-white/70" />
                </Link>
              </li>
            ) : null}
          </ul>
        </div>
      </div>
      {member?.sample ? <p className="mt-4 text-xs text-white/75">{copy.sample}</p> : null}
    </section>
  );
}
