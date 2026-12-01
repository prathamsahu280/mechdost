'use client';

import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import type { MyCard } from '@mechdost/shared/ustaad/dto/verification';
import { UstaadIcon } from '@/components/ustaad/shell/icons';
import { track } from '@/lib/analytics';
import { localePath } from '@/lib/locale-path';
import { whatsappShareHref } from '@/lib/ustaad/card';
import type { Celebration } from '@mechdost/shared/ustaad/medals';
import { markCelebrated, momentsFor, readCelebrated } from '@/lib/ustaad/celebrations';
import { AvatarPhoto } from '../feed/social-common';
import { LevelSheet } from './level-sheet';
import { PhotoControl } from './photo-control';
import { IdChips, IdStats, RankPlate, VerifiedChip } from './id-parts';
import { EmblemLadder, MedalCase } from './medals';

// The full-screen moment is loaded only when one is due (confetti and rays stay out of the Me bundle).
const CelebrationMoment = lazy(() =>
  import('@/components/ustaad/moments/celebration').then((m) => ({ default: m.CelebrationMoment })),
);

function storageOrNull(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}
import { HelpedNote, MeShortcuts, NextLevelProgress } from './next-level';
import { btnBase, btnFillPrimary, btnOnNavy, btnOutline, panel } from './styles';

/**
 * The ID card (pehchaan): the one bold thing on the screen (design § 3.8; redesign 2026-11-30 § Me). A navy workshop
 * pass: the level as a metal plate (a button that opens the level sheet), verified, the four counts inside the card,
 * what the mechanic works on, and ONE primary action (send my card on WhatsApp).
 */
function IdCard({ card, onLevel }: { card: MyCard; onLevel: (el: HTMLButtonElement) => void }) {
  const t = useTranslations('ustaad.card');
  const locale = useLocale();
  const nf = new Intl.NumberFormat(locale === 'hi' ? 'hi-IN' : 'en-IN');
  const m = card.member;
  const level = t(`level_${m.level}`);
  const joinUrl =
    typeof window === 'undefined' ? '' : `${window.location.origin}${localePath('/ustaad/join', locale)}`;
  return (
    <section aria-label={t('cardLabel')} data-navy-panel className="u-id">
      <div className="u-id-top">
        <span aria-hidden="true" className="u-id-avatar relative overflow-hidden">
          {(m.displayName.trim()[0] ?? '?').toUpperCase()}
          {m.photoMediaId ? <AvatarPhoto mediaId={m.photoMediaId} size={66} /> : null}
        </span>
        <div className="grid min-w-0 gap-1">
          <h2 className="u-id-name">
            <span data-user-content>{m.displayName}</span>
          </h2>
          <p className="u-id-sub">
            <span data-user-content>@{m.handle}</span>
            {' · '}
            {m.showGarage && m.garageName ? <span data-user-content>{m.garageName}</span> : t('garageHidden')}
            {', '}
            <span data-user-content>{locale === 'hi' && m.areaLabelHi ? m.areaLabelHi : m.areaLabel}</span>
          </p>
          <p className="u-id-sub">{t('years', { n: m.yearsClaimed })}</p>
        </div>
      </div>
      <div className="u-id-rankline">
        <RankPlate level={m.level} name={level} label={t('openLevelSheet', { level })} onOpen={onLevel} />
        <VerifiedChip verified={m.verificationState === 'verified'} />
        {m.official ? <span className="u-ver u-ver-not">{t('official')}</span> : null}
      </div>
      <IdStats
        label={t('statsLabel')}
        stats={[
          [t('stat_izzat'), nf.format(card.izzat)],
          [t('stat_followers'), card.followers],
          [t('stat_answers'), nf.format(card.answers)],
          [t('stat_best'), nf.format(card.bestAnswers)],
        ]}
      />
      {m.specialities.length > 0 ? (
        <IdChips label={t('specialities')}>
          {m.specialities.map((sp) => (
            <li key={sp}>
              {/* Speciality names live with the join copy (`ustaad.join.spec_*`). */}
              <SpecName code={sp} />
            </li>
          ))}
        </IdChips>
      ) : null}
      <a
        href={whatsappShareHref(t('shareText'), joinUrl)}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => {
          track('ustaad_card_shared', { channel: 'whatsapp' });
        }}
        className={`${btnBase} ${btnOnNavy}`}
      >
        <UstaadIcon name="whatsapp" size={20} />
        {t('sendCard')}
        <span className="sr-only"> {t('opensNewTab')}</span>
      </a>
    </section>
  );
}

function SpecName({ code }: { code: string }) {
  const t = useTranslations('ustaad.join');
  return <>{t(`spec_${code}` as 'spec_two_wheeler')}</>;
}

/**
 * Me (spec 23 § 5 `/ustaad/me`; UI upgrade U4, design § 3.8): the ID card first, verification progress, the next
 * level in plain numbers (E7) with the level and Izzat sheet, the weekly "you helped N mechanics" note (Q-UI-2), one
 * compact stat row, badges, Learn/Discover shortcuts (Q-UI-1) and the guide replay.
 */
export function MyCardScreen() {
  const t = useTranslations('ustaad.card');
  const locale = useLocale();
  const router = useRouter();
  const [card, setCard] = useState<MyCard | null>(null);
  const [failed, setFailed] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [moments, setMoments] = useState<Celebration[]>([]);
  const opener = useRef<HTMLElement | null>(null);
  const top = useRef<HTMLDivElement>(null);
  const retried = useRef(false);

  const load = useCallback(async () => {
    setFailed(false);
    const api = await import('@/lib/ustaad/identity-api');
    const res = await api.fetchMyCard(locale);
    if (res.ok) {
      setCard(res.data);
      // Real awards and level changes only, each played once on this device.
      setMoments(momentsFor(res.data, readCelebrated(storageOrNull())));
    } else setFailed(true);
  }, [locale]);

  // After Retry the button goes away: put focus on the screen's top so keyboard users keep their place.
  useEffect(() => {
    if (retried.current && (card || failed)) top.current?.focus();
  }, [card, failed]);

  useEffect(() => {
    void load();
  }, [load]);

  if (failed)
    return (
      <div
        ref={top}
        tabIndex={-1}
        role="alert"
        className="grid gap-3 outline-none focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-focus"
      >
        <p className="text-base text-ink">{t('error')}</p>
        <button
          type="button"
          onClick={() => {
            retried.current = true;
            void load();
          }}
          className={`${btnBase} ${btnOutline}`}
        >
          {t('retry')}
        </button>
      </div>
    );
  if (!card)
    return (
      <p role="status" className="text-base text-muted">
        {t('loading')}
      </p>
    );

  const openSheet = (el: HTMLElement, own: boolean) => {
    opener.current = el;
    setSheetOpen(true);
    track('ustaad_level_sheet_opened', { level: card.current, own });
  };
  const verified = card.member.verificationState === 'verified';
  return (
    <div
      ref={top}
      tabIndex={-1}
      // Phone: one column. From 1024 px two columns (founder 2026-11-30: built for mobile AND desktop): who I am and
      // where I stand on the left, what I have earned on the right.
      className="grid gap-6 outline-none focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-focus min-[1024px]:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] min-[1024px]:items-start"
    >
      <div className="grid min-w-0 gap-6">
        <IdCard
          card={card}
          onLevel={(el) => {
            openSheet(el, true);
          }}
        />
        <p className="-mt-3 text-sm text-muted">{t('izzatNote')}</p>
        {/* The optional profile photo (decision 2026-12-01); the admin switch can hide it. */}
        {card.photosEnabled === false ? null : (
          <PhotoControl
            member={card.member}
            onChange={(member) => {
              setCard({ ...card, member });
            }}
          />
        )}
        <Link
          href={localePath('/partners/status', locale)}
          className={`${btnBase} ${verified ? btnOutline : btnFillPrimary}`}
        >
          {verified ? t('seeProgress') : t('getVerified')}
        </Link>
        <HelpedNote n={card.helpedThisWeek} />
        <NextLevelProgress
          card={card}
          emblems={<EmblemLadder card={card} inline />}
          onExplain={() => {
            if (document.activeElement instanceof HTMLElement) openSheet(document.activeElement, true);
          }}
        />
      </div>
      <div className="grid min-w-0 gap-6">
        <MedalCase card={card} />
        <MeShortcuts />
        <section className={`${panel} grid gap-2`}>
          <p className="text-base text-ink">{t('helpBody')}</p>
          <button
            type="button"
            onClick={() => {
              track('ustaad_help_replayed', {});
              void import('@/lib/ustaad/identity-api')
                .then((api) => api.resetOnboarding(locale))
                .finally(() => {
                  router.push(localePath('/ustaad/welcome', locale));
                });
            }}
            className={`${btnBase} ${btnOutline} py-0 leading-5`}
          >
            {t('help')}
          </button>
        </section>
      </div>
      {moments[0] ? (
        <Suspense fallback={null}>
          <CelebrationMoment
            moment={moments[0]}
            badge={
              moments[0].kind === 'badge'
                ? (card.badges.find((b) => moments[0]?.kind === 'badge' && b.code === moments[0].code) ??
                  null)
                : null
            }
            levelName={moments[0].kind === 'level' ? t(`level_${moments[0].level}`) : ''}
            hasMore={moments.length > 1}
            onDone={() => {
              const shown = moments[0];
              if (shown) markCelebrated(storageOrNull(), shown);
              setMoments((m) => m.slice(1));
              top.current?.focus();
            }}
          />
        </Suspense>
      ) : null}
      <LevelSheet
        card={card}
        open={sheetOpen}
        onClose={() => {
          setSheetOpen(false);
          opener.current?.focus();
        }}
      />
    </div>
  );
}
