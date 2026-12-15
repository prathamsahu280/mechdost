'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import type { ProfileView } from '@mechdost/shared/ustaad/dto/social';
import { localePath } from '@/lib/locale-path';
import { showsStaffTools, useUstaadStaffCaps } from '@/lib/ustaad/staff';
import { btnPrimary, btnQuiet, card, LoadFailed, LoadingBlock, SampleNote, useCodeLabel } from '../common';
import { IdChips, IdMedalRow, IdStats, RankPlate, VerifiedChip } from '../card/id-parts';
import { UstaadIcon } from '../shell/icons';
import { BestAnswersList } from './best-answers-list';
import { FEED_KEY_PREFIX } from '@/lib/ustaad/social-cache';
import { PostList } from './feed-list';
import { ReportForm } from './post-menu';
import { Sheet } from './sheet';

// Staff tools load only for staff who open them (founder 2026-12-02).
const StaffItemPanel = dynamic(() => import('../staff/staff-panel').then((m) => m.StaffItemPanel));
import { useMemberName, useSocial, useSocialAction, useSocialError } from './social-common';

/**
 * `/ustaad/u/[handle]` (spec 23 § 4 flow 7, § 5; workstream D web): who this mechanic is (name, level, verified,
 * area, what they work on), what the network says about them (helpful and best answers first; followers only when
 * the admin shows counts), the three actions mechanics expect (Follow, Connect, Message) and their posts. Mute, Block
 * and Report sit behind "More" in one sheet. No phone, garage or location is ever shown (SR-34). Messages and the
 * network lists live on their own screens (`/ustaad/messages`, `/ustaad/network`).
 */
export function ProfileScreen({ handle }: { handle: string }) {
  const t = useTranslations('ustaad.social');
  const c = useTranslations('ustaad.card');
  const f = useTranslations('ustaad.feed');
  const l = useTranslations('ustaad.labels');
  const locale = useLocale();
  const codeLabel = useCodeLabel();
  const name = useMemberName();
  const client = useSocialAction();
  const errorText = useSocialError('social');
  const { loaded, reload, sample, set } = useSocial((c) => c.profile(handle), `profile-${handle}`);
  const [status, setStatus] = useState('');
  const [sheet, setSheet] = useState<null | 'menu' | 'report' | 'block' | 'staff'>(null);
  const staffCaps = useUstaadStaffCaps(useLocale());
  const st = useTranslations('ustaad.staff');
  const [gone, setGone] = useState(false);
  const [tab, setTab] = useState<'posts' | 'best' | 'about'>('posts');
  const busy = useRef(false);
  const moreRef = useRef<HTMLButtonElement>(null);
  const sheetBody = useRef<HTMLDivElement>(null);
  const goneRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (sheet === 'report') sheetBody.current?.querySelector<HTMLElement>('input, button, textarea')?.focus();
    else if (sheet === 'block')
      sheetBody.current?.querySelector<HTMLElement>('[data-confirm-cancel]')?.focus();
  }, [sheet]);
  useEffect(() => {
    if (gone) goneRef.current?.focus();
  }, [gone]);
  const href = (p: string) => localePath(p, locale);

  if (loaded.state === 'loading')
    return (
      <>
        <h1 className="sr-only">@{handle}</h1>
        <LoadingBlock />
      </>
    );
  if (gone || (loaded.state === 'error' && loaded.status === 404))
    return (
      <div className={`${card} grid justify-items-center gap-3 text-center`}>
        <h1 className="sr-only">@{handle}</h1>
        <p
          ref={goneRef}
          tabIndex={-1}
          className="text-[16px] text-ink focus-visible:outline-3 focus-visible:outline-focus"
        >
          {gone ? f('blockDone') : t('profileGone')}
        </p>
        <Link href={href('/ustaad')} className={btnPrimary}>
          {f('backToFeed')}
        </Link>
      </div>
    );
  if (loaded.state === 'error')
    return (
      <>
        <h1 className="sr-only">@{handle}</h1>
        <LoadFailed message={errorText(loaded.code)} onRetry={reload} />
      </>
    );
  const p = loaded.data;
  const who = name(p.member);
  const rel = p.relationship;
  const area = locale === 'hi' && p.member.areaLabelHi ? p.member.areaLabelHi : p.member.areaLabel;
  const update = (next: Partial<ProfileView>) => {
    set({ ...p, ...next });
  };

  async function act<T>(
    fn: () => Promise<{ ok: true; data: T } | { ok: false; code: string }>,
    then: (d: T) => void,
  ) {
    if (busy.current) return;
    busy.current = true;
    const r = await fn();
    busy.current = false;
    if (!r.ok) {
      setStatus(errorText(r.code));
      return;
    }
    then(r.data);
  }

  const follow = () =>
    act(
      async () => (await client()).follow(p.member.id, !(rel?.following ?? false)),
      (d) => {
        if (!rel) return;
        update({
          relationship: { ...rel, following: d.following },
          followers: d.followers ?? (p.followers === null ? null : p.followers + (d.following ? 1 : -1)),
        });
      },
    );
  const connect = () =>
    act(
      async () => (await client()).connect(p.member.id),
      (d) => {
        if (!rel) return;
        update({ relationship: { ...rel, connection: { id: d.id, status: d.status, mine: true } } });
        setStatus(t('requested'));
      },
    );
  const mute = () =>
    act(
      async () => (await client()).mute(p.member.id, !(rel?.muted ?? false)),
      (d) => {
        if (!rel) return;
        update({ relationship: { ...rel, muted: d.muted } });
        setSheet(null);
        window.setTimeout(() => {
          setStatus(d.muted ? f('muteDone') : '');
        }, 150);
        moreRef.current?.focus();
      },
    );
  const block = () =>
    act(
      async () => (await client()).block(p.member.id, true),
      () => {
        setSheet(null);
        setGone(true);
      },
    );

  const conn = rel?.connection;
  const sheetRow =
    'press flex min-h-14 w-full items-center gap-3 rounded-xl px-3 text-left text-[16px] font-bold text-ink hover:bg-pill focus-visible:outline-3 focus-visible:outline-focus';
  // Connect sits in "more" with Mute, Block and Report (redesign 2026-11-30: one row Follow, Message, more).
  const connectRow = !rel ? null : conn?.status === 'accepted' ? (
    <li>
      <p className={`${sheetRow} text-muted`}>
        <UstaadIcon name="check" />
        {t('connected')}
      </p>
    </li>
  ) : conn?.status === 'requested' && conn.mine ? (
    <li>
      <p className={`${sheetRow} text-muted`}>
        <UstaadIcon name="users" />
        {t('requested')}
      </p>
    </li>
  ) : conn?.status === 'requested' ? (
    <li>
      <Link href={href('/ustaad/network')} className={sheetRow}>
        <UstaadIcon name="users" />
        {t('acceptConnect')}
      </Link>
    </li>
  ) : (
    <li>
      <button
        type="button"
        onClick={() => {
          setSheet(null);
          moreRef.current?.focus();
          void connect();
        }}
        className={sheetRow}
      >
        <UstaadIcon name="users" />
        {t('connect')}
      </button>
    </li>
  );
  const nf = new Intl.NumberFormat(locale === 'hi' ? 'hi-IN' : 'en-IN');
  const stats: [string, string][] = [
    [c('stat_izzat'), nf.format(p.izzat)],
    ...(p.followers !== null ? ([[t('statFollowers'), nf.format(p.followers)]] as [string, string][]) : []),
    [t('statHelpful'), nf.format(p.helpfulAnswers)],
    [t('statBest'), nf.format(p.bestAnswers)],
  ];
  const medals = p.medals.map((m) => ({ ...m, name: locale === 'hi' ? m.nameHi : m.nameEn }));

  return (
    // Phone: one column. From 1024 px the card and actions stay on the left (sticky) and the posts or about tab on
    // the right (founder 2026-11-30: built for mobile AND desktop).
    <div className="grid gap-4 min-[1024px]:grid-cols-[minmax(0,360px)_minmax(0,1fr)] min-[1024px]:items-start min-[1024px]:gap-6">
      <div className="grid gap-4 min-[1024px]:sticky min-[1024px]:top-24">
        <SampleNote show={sample} />
        {/* The navy ID card (redesign 2026-11-30 § Profile): no phone, garage or exact location ever (SR-34). */}
        <section aria-labelledby="profile-name" data-navy-panel className="u-id">
          <div className="u-id-top">
            <span aria-hidden="true" className="u-id-avatar">
              {(who.trim()[0] ?? '?').toUpperCase()}
            </span>
            <div className="grid min-w-0 gap-1">
              <h1 id="profile-name" className="u-id-name">
                <span data-user-content>{who}</span>
              </h1>
              <p className="u-id-sub">
                <span data-user-content>@{p.member.handle}</span>
                {' · '}
                <span data-user-content={locale === 'hi' && p.member.areaLabelHi ? undefined : true}>
                  {area}
                </span>
              </p>
              {rel?.followsMe ? <p className="u-id-sub">{t('followsYou')}</p> : null}
            </div>
          </div>
          <div className="u-id-rankline">
            <RankPlate level={p.member.level} name={c(`level_${p.member.level}`)} />
            <VerifiedChip verified={p.member.verified} />
          </div>
          <IdStats label={c('statsLabel')} stats={stats} />
          <IdMedalRow label={c('medalsTitle')} medals={medals} />
          {p.specialities.length > 0 ? (
            <IdChips label={t('worksOn')}>
              {p.specialities.map((sp) => (
                <li key={sp}>{codeLabel(sp) ?? sp}</li>
              ))}
            </IdChips>
          ) : null}
        </section>

        {p.mine ? (
          <div className="grid gap-2">
            <p className="text-[15px] text-muted">{t('mine')}</p>
            <Link href={href('/ustaad/me')} className={btnPrimary}>
              <UstaadIcon name="card" />
              {t('myCard')}
            </Link>
          </div>
        ) : rel ? (
          <div className="grid gap-2">
            {/* One row (redesign 2026-11-30): Follow, Message, more; Connect, Mute, Block and Report sit in "more". */}
            <div className="u-actions">
              <button
                type="button"
                onClick={() => void follow()}
                aria-pressed={rel.following}
                className={rel.following ? btnQuiet : btnPrimary}
              >
                <UstaadIcon name={rel.following ? 'check' : 'plus'} />
                {rel.following ? t('following') : t('follow')}
              </button>
              <Link
                href={
                  rel.threadId
                    ? href(`/ustaad/messages/${rel.threadId}`)
                    : href(`/ustaad/messages?to=${p.member.handle}`)
                }
                className={btnQuiet}
              >
                <UstaadIcon name="message" />
                {t('message')}
              </Link>
              <button
                ref={moreRef}
                type="button"
                aria-haspopup="dialog"
                onClick={() => {
                  setSheet('menu');
                }}
                aria-label={t('moreActions')}
                className={`${btnQuiet} px-0`}
              >
                <UstaadIcon name="more" />
              </button>
            </div>
            {!rel.threadId ? <p className="text-sm text-muted">{t('dmNote')}</p> : null}
          </div>
        ) : showsStaffTools(staffCaps) ? (
          // A staff reader (Q-U-STAFF1): no Follow, Message or Connect; the staff tools are the one action.
          <div className="u-actions">
            <button
              ref={moreRef}
              type="button"
              aria-haspopup="dialog"
              data-staff-open
              onClick={() => {
                setSheet('staff');
              }}
              className={btnQuiet}
            >
              <UstaadIcon name="flag" />
              {st('open')}
            </button>
          </div>
        ) : null}
        <p role="status" className="text-sm font-bold text-ink empty:sr-only">
          {status}
        </p>
      </div>

      <div className="grid min-w-0 gap-3">
        <div role="tablist" aria-label={t('profileTabs')} className="u-tabs">
          {(
            [
              ['posts', t('postsTitle')],
              ['best', t('tabBest')],
              ['about', t('tabAbout')],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              id={`profile-tab-${key}`}
              aria-selected={tab === key}
              aria-controls={`profile-panel-${key}`}
              tabIndex={tab === key ? 0 : -1}
              onClick={() => {
                setTab(key);
              }}
              onKeyDown={(e) => {
                if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
                const order = ['posts', 'best', 'about'] as const;
                const step = e.key === 'ArrowRight' ? 1 : order.length - 1;
                const next = order[(order.indexOf(key) + step) % order.length] ?? 'posts';
                setTab(next);
                document.getElementById(`profile-tab-${next}`)?.focus();
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <section
          role="tabpanel"
          id="profile-panel-posts"
          aria-labelledby="profile-tab-posts"
          hidden={tab !== 'posts'}
          className="grid gap-3"
        >
          {tab === 'posts' ? (
            <PostList
              // Coming back to Posts from Best answers or About shows the list at once (cleared by block, mute, delete).
              listKey={`${FEED_KEY_PREFIX}member-${p.member.id}`}
              lastSeen
              load={(cl, cursor) => cl.memberPosts(p.member.id, cursor)}
              empty={<p className={`${card} text-[15px] text-muted`}>{t('noPosts')}</p>}
            />
          ) : null}
        </section>
        <section
          role="tabpanel"
          id="profile-panel-best"
          aria-labelledby="profile-tab-best"
          hidden={tab !== 'best'}
          className="grid gap-3"
        >
          {tab === 'best' ? <BestAnswersList memberId={p.member.id} /> : null}
        </section>
        <section
          role="tabpanel"
          id="profile-panel-about"
          aria-labelledby="profile-tab-about"
          hidden={tab !== 'about'}
          className={`${card} grid gap-3`}
        >
          <dl className="grid gap-3 text-[15px]">
            <div className="grid gap-1">
              <dt className="text-sm font-bold text-muted">{t('aboutArea')}</dt>
              <dd className="flex items-center gap-1 text-ink">
                <UstaadIcon name="pin" size={16} />
                <span data-user-content={locale === 'hi' && p.member.areaLabelHi ? undefined : true}>
                  {area}
                </span>
              </dd>
            </div>
            {p.specialities.length > 0 ? (
              <div className="grid gap-1">
                <dt className="text-sm font-bold text-muted">{t('worksOn')}</dt>
                <dd className="text-ink">{p.specialities.map((sp) => codeLabel(sp) ?? sp).join(', ')}</dd>
              </div>
            ) : null}
            <div className="grid gap-1">
              <dt className="text-sm font-bold text-muted">{t('aboutAnswers')}</dt>
              <dd className="text-ink tabular-nums">
                {t('aboutAnswersLine', {
                  helpful: nf.format(p.helpfulAnswers),
                  best: nf.format(p.bestAnswers),
                  posts: nf.format(p.posts),
                })}
              </dd>
            </div>
            {p.following !== null ? (
              <div className="grid gap-1">
                <dt className="text-sm font-bold text-muted">{t('statFollowing')}</dt>
                <dd className="text-ink tabular-nums">{nf.format(p.following)}</dd>
              </div>
            ) : null}
          </dl>
        </section>
      </div>

      {sheet && (rel || sheet === 'staff') ? (
        <Sheet
          title={
            sheet === 'report'
              ? f('reportTitle')
              : sheet === 'staff'
                ? st('title')
                : sheet === 'block'
                  ? f('block', { name: who })
                  : t('moreActions')
          }
          onClose={() => {
            setSheet(null);
            moreRef.current?.focus();
          }}
        >
          <div ref={sheetBody}>
            {sheet === 'menu' && rel ? (
              <ul className="grid gap-1">
                {connectRow}
                {(
                  [
                    ['bell', rel.muted ? t('unmute') : t('mute'), () => void mute(), false],
                    [
                      'lock',
                      t('block'),
                      () => {
                        setSheet('block');
                      },
                      true,
                    ],
                    [
                      'flag',
                      t('report'),
                      () => {
                        setSheet('report');
                      },
                      false,
                    ],
                  ] as const
                ).map(([icon, label, onClick, danger]) => (
                  <li key={icon}>
                    <button
                      type="button"
                      onClick={onClick}
                      className={`press flex min-h-14 w-full items-center gap-3 rounded-xl px-3 text-left text-[16px] font-bold hover:bg-pill focus-visible:outline-3 focus-visible:outline-focus ${danger ? 'text-error' : 'text-ink'}`}
                    >
                      <UstaadIcon name={icon} />
                      {label}
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
            {sheet === 'menu' && showsStaffTools(staffCaps) ? (
              <button
                type="button"
                data-staff-open
                onClick={() => {
                  setSheet('staff');
                }}
                className="press mt-1 flex min-h-14 w-full items-center gap-3 rounded-xl px-3 text-left text-[16px] font-bold text-ink hover:bg-pill focus-visible:outline-3 focus-visible:outline-focus"
              >
                <UstaadIcon name="flag" />
                {st('open')}
              </button>
            ) : null}
            {sheet === 'staff' ? (
              <StaffItemPanel
                targetType="member"
                targetId={p.member.id}
                onDone={(msg) => {
                  setSheet(null);
                  setStatus(msg);
                  moreRef.current?.focus();
                }}
              />
            ) : null}
            {sheet === 'block' ? (
              <div className="grid gap-4">
                <p className="text-[16px] leading-relaxed text-ink">{f('blockConfirm', { name: who })}</p>
                <div className="flex flex-wrap gap-3">
                  <button type="button" className={btnPrimary} onClick={() => void block()}>
                    {f('block', { name: who })}
                  </button>
                  <button
                    type="button"
                    data-confirm-cancel
                    className={btnQuiet}
                    onClick={() => {
                      setSheet('menu');
                    }}
                  >
                    {l('cancel')}
                  </button>
                </div>
              </div>
            ) : null}
            {sheet === 'report' ? (
              <ReportForm
                targetType="member"
                targetId={p.member.id}
                onDone={(msg) => {
                  setSheet(null);
                  setStatus(msg);
                  moreRef.current?.focus();
                }}
              />
            ) : null}
          </div>
        </Sheet>
      ) : null}
    </div>
  );
}
