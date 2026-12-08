'use client';

import { ArrowUpRight, BriefcaseBusiness, MessageCircleQuestion, Package, Star } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useSession } from '@/demo/session-state';
import { partnerKindsOf } from '@/lib/partner-space';
import { activeVariant, mechanicModeFor } from '@/lib/mechanic-mode';
import { loadMechanicCounter, payRange, type MechanicCounter } from '@/lib/mechanic-counter';

export interface MechanicCounterCopy {
  eyebrow: string;
  /** "Namaste, {name}". */
  greeting: string;
  greetingNoName: string;
  /** "{level} · {hunar} Hunar Points". */
  level: string;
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
  bulk: string | null;
}

const PRIMARY =
  'press inline-flex min-h-11 shrink-0 items-center gap-2 rounded-button bg-accent-button px-5 text-sm font-bold text-white transition-colors duration-200 hover:bg-accent-button-hover focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-white';
const CARD = 'flex min-w-0 tab:min-h-[184px] flex-col rounded-2xl bg-white/10 p-4';
const CARD_TITLE = 'flex items-center gap-2 font-heading text-[15px] font-extrabold';
const ROW_LINK =
  'block rounded-xl px-2 py-2 hover:bg-white/10 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-white';
const LINK =
  'inline-flex min-h-11 items-center gap-1 self-start rounded-lg px-1 text-sm font-bold text-white underline underline-offset-4 hover:text-accent-light focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-white';
const QUIET_LINK = `mt-auto ${LINK}`;

const fill = (template: string, values: Record<string, string>): string =>
  Object.entries(values).reduce((s, [k, v]) => s.replace(`{${k}}`, v), template);

/**
 * The counter's client part: renders only in its own slot's variant for a mechanic (a hidden slot never asks the
 * network), then shows the member's numbers, or one "join" card for an approved mechanic who has not joined yet.
 */
export function MechanicCounterIsland({
  slot,
  locale,
  copy,
  hrefs,
}: {
  slot: 'top' | 'below-hero';
  locale: string;
  copy: MechanicCounterCopy;
  hrefs: MechanicCounterHrefs;
}) {
  const session = useSession();
  const kinds = partnerKindsOf(session);
  const [data, setData] = useState<MechanicCounter | null>(null);
  const mine = slot === 'top' ? 'c' : 'b';
  const wanted = mechanicModeFor(kinds, activeVariant()) && activeVariant() === mine;

  useEffect(() => {
    if (!wanted) return;
    let live = true;
    void loadMechanicCounter(locale)
      .then((d) => {
        if (live) setData(d);
      })
      .catch(() => {
        if (live) setData({ state: 'not_member' });
      });
    return () => {
      live = false;
    };
  }, [wanted, locale]);

  const Heading = slot === 'top' ? 'h1' : 'h2';
  // The cards sit one level under the counter's heading (h2 under the page h1 in variant C, h3 under h2 in B).
  const CardHeading = slot === 'top' ? 'h2' : 'h3';
  const id = `mx-counter-${slot}`;
  const first = session?.name.split(' ')[0] ?? '';
  const nf = new Intl.NumberFormat(locale === 'hi' ? 'hi-IN' : 'en-IN');

  if (data?.state === 'not_member')
    return (
      <section
        aria-labelledby={id}
        className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-hero bg-navy p-6 text-white shadow-card tab:mt-8 tab:p-8"
      >
        <div className="min-w-0">
          <p className="text-xs font-bold tracking-wide text-white/75">{copy.eyebrow}</p>
          <Heading id={id} className="mt-1 font-heading text-2xl font-extrabold text-balance tab:text-3xl">
            {copy.joinTitle}
          </Heading>
          <p className="mt-1 max-w-xl text-sm text-white/80">{copy.joinBody}</p>
        </div>
        <Link href={hrefs.network} data-track="home_mx_join" className={PRIMARY}>
          <span>{copy.joinCta}</span>
          <ArrowUpRight aria-hidden="true" className="size-4 shrink-0" strokeWidth={2.5} />
        </Link>
      </section>
    );

  const member = data?.state === 'member' ? data : null;
  return (
    <section
      aria-labelledby={id}
      className="mt-6 rounded-hero bg-navy p-5 text-white shadow-card tab:mt-8 tab:p-8"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-bold tracking-wide text-white/75">{copy.eyebrow}</p>
          <Heading id={id} className="mt-1 font-heading text-2xl font-extrabold text-balance tab:text-3xl">
            {first ? (
              <>
                {copy.greeting.split('{name}')[0]}
                <span data-user-content>{first}</span>
                {copy.greeting.split('{name}')[1]}
              </>
            ) : (
              copy.greetingNoName
            )}
          </Heading>
          <div className="mt-3 flex min-h-8 flex-wrap items-center gap-x-3 gap-y-2">
            {member ? (
              <>
                <p className="inline-flex items-center gap-2 rounded-pill bg-white/10 px-3 py-1 text-sm font-bold tabular-nums">
                  <Star aria-hidden="true" className="size-4 shrink-0 text-brass" />
                  {fill(copy.level, {
                    level: copy.levels[member.card.level] ?? '',
                    hunar: nf.format(member.card.hunar),
                  })}
                </p>
                {member.rank !== null ? (
                  <span className="text-sm font-bold text-white/90 tabular-nums">
                    {fill(copy.rank, { rank: nf.format(member.rank) })}
                  </span>
                ) : null}
                <Link href={hrefs.leaderboard} data-track="home_mx_leaderboard" className={LINK}>
                  {copy.leaderboard}
                </Link>
              </>
            ) : (
              <span className="sr-only">{copy.loading}</span>
            )}
          </div>
        </div>
        <Link href={hrefs.network} data-track="home_mx_open_network" className={PRIMARY}>
          <span>{copy.open}</span>
          <ArrowUpRight aria-hidden="true" className="size-4 shrink-0" strokeWidth={2.5} />
        </Link>
      </div>

      <div className="mt-6 grid gap-3 tab:grid-cols-3">
        <div className={CARD}>
          <CardHeading className={CARD_TITLE}>
            <BriefcaseBusiness aria-hidden="true" className="size-4 shrink-0 text-accent-light" />
            {copy.jobsTitle}
          </CardHeading>
          {member === null ? (
            <div aria-hidden="true" className="mt-3 h-24 rounded-xl bg-white/10" />
          ) : member.jobs.items.length === 0 ? (
            <p className="mt-2 text-sm text-white/80">{copy.jobsEmpty}</p>
          ) : (
            <ul className="mt-2 grid gap-1">
              {member.jobs.items.map((j) => (
                <li key={j.code} className="min-w-0">
                  <Link
                    href={`${hrefs.jobs}/${encodeURIComponent(j.code)}`}
                    data-track="home_mx_job"
                    className={ROW_LINK}
                  >
                    <span data-user-content className="block truncate text-sm font-bold">
                      {j.title}
                    </span>
                    <span className="block truncate text-[13px] text-white/80">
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
          <Link href={hrefs.jobs} data-track="home_mx_jobs_all" className={QUIET_LINK}>
            {copy.jobsAll}
          </Link>
        </div>

        <div className={CARD}>
          <CardHeading className={CARD_TITLE}>
            <MessageCircleQuestion aria-hidden="true" className="size-4 shrink-0 text-accent-light" />
            {copy.questionsTitle}
          </CardHeading>
          {member === null ? (
            <div aria-hidden="true" className="mt-3 h-10 rounded-xl bg-white/10" />
          ) : (
            <p className="mt-2 font-heading text-2xl font-extrabold tabular-nums">
              {member.questions.count === 0
                ? null
                : fill(member.questions.more ? copy.questionsMore : copy.questionsCount, {
                    count: nf.format(member.questions.count),
                  })}
              {member.questions.count === 0 ? (
                <span className="block font-sans text-sm font-normal text-white/80">
                  {copy.questionsEmpty}
                </span>
              ) : null}
            </p>
          )}
          <Link href={hrefs.ask} data-track="home_mx_questions" className={QUIET_LINK}>
            {copy.questionsOpen}
          </Link>
        </div>

        <div className={CARD}>
          <CardHeading className={CARD_TITLE}>
            <Package aria-hidden="true" className="size-4 shrink-0 text-accent-light" />
            {copy.partsTitle}
          </CardHeading>
          <ul className="mt-1 grid gap-0.5">
            <li>
              <Link href={hrefs.shop} data-track="home_mx_shop" className={LINK}>
                {copy.partsShop}
              </Link>
            </li>
            <li>
              <Link href={hrefs.orders} data-track="home_mx_orders" className={LINK}>
                {copy.partsOrders}
              </Link>
            </li>
            {hrefs.bulk ? (
              <li>
                <Link href={hrefs.bulk} data-track="home_mx_bulk" className={LINK}>
                  {copy.partsBulk}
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
