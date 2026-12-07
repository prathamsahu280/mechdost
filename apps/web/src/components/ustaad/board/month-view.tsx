'use client';

import { Trophy } from 'lucide-react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { MonthWinner, MyMonthAward } from '@mechdost/shared/ustaad/dto/recognition';
import { track } from '@/lib/analytics';
import { localePath } from '@/lib/locale-path';
import { answerMyAward, fetchMyAward, fetchWinners, monthWords } from '@/lib/ustaad/recognition';
import { LoadFailed, LoadingBlock, btnPrimary, btnQuiet, card } from '../common';
import { Avatar, LiveNote, MoreButton } from '../messages/shared';
import { MemberOnly } from '../staff/read-only';

/**
 * Ustaads of the Month (founder 2026-12-08; spec 23 § 9.8): the member's own award with their answer about showing
 * their name and photo (changeable here any time), then past winners newest first. A winner who has not said yes
 * shows as initials, no photo and no profile link.
 */
export function MonthView() {
  const t = useTranslations('ustaad.month');
  const locale = useLocale();
  const listHead = useRef<HTMLHeadingElement>(null);
  const [items, setItems] = useState<MonthWinner[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(false);
    const r = await fetchWinners(locale);
    if (!r.ok) {
      setError(true);
      return;
    }
    setItems(r.data.items);
    setNext(r.data.nextCursor);
    track('ustaad_month_history_viewed', { winners: r.data.items.length });
  }, [locale]);

  useEffect(() => {
    void load();
  }, [load]);

  async function loadMore() {
    if (!next || !items) return null;
    setBusy(true);
    setMoreError(null);
    const r = await fetchWinners(locale, next);
    setBusy(false);
    if (!r.ok) {
      setMoreError(r.code);
      return null;
    }
    setItems([...items, ...r.data.items]);
    setNext(r.data.nextCursor);
    return { added: r.data.items.length, ended: r.data.nextCursor === null };
  }

  return (
    <div className="mx-auto grid max-w-2xl grid-cols-1 gap-5">
      <header className="grid gap-1">
        <h1 className="font-heading text-[clamp(24px,5vw,32px)] font-extrabold tracking-[-0.02em] text-ink">
          {t('history_title')}
        </h1>
        <p className="text-[15px] leading-relaxed text-muted">{t('history_intro')}</p>
      </header>
      <MemberOnly>
        <MyAwardCard always />
      </MemberOnly>
      {error ? (
        <LoadFailed message={t('history_error')} onRetry={() => void load()} />
      ) : items === null ? (
        <LoadingBlock />
      ) : items.length === 0 ? (
        <div className={`${card} grid gap-3`}>
          <p className="text-[15px] text-ink">{t('history_empty')}</p>
          <Link href={localePath('/ustaad/ask', locale)} className={`${btnPrimary} justify-self-start`}>
            {t('history_answer')}
          </Link>
        </div>
      ) : (
        <section aria-labelledby="ustaad-month-list" className="grid gap-3">
          <h2
            id="ustaad-month-list"
            ref={listHead}
            tabIndex={-1}
            className="sr-only focus-visible:not-sr-only focus-visible:outline-3 focus-visible:outline-focus"
          >
            {t('history_title')}
          </h2>
          {/* role=list: Safari drops list semantics when the bullets are removed (a11y review 2026-12-08). */}
          <ul role="list" className="grid gap-2">
            {items.map((w) => (
              <WinnerRow key={w.awardId} w={w} />
            ))}
          </ul>
          <MoreButton
            next={next}
            busy={busy}
            moreError={moreError}
            loadMore={loadMore}
            endFocus={listHead}
            label={t('history_more')}
            track="ustaad_month_more"
          />
        </section>
      )}
    </div>
  );
}

function WinnerRow({ w }: { w: MonthWinner }) {
  const t = useTranslations('ustaad.month');
  const locale = useLocale();
  const name = locale === 'hi' && w.shownNameHi ? w.shownNameHi : w.shownName;
  const city = locale === 'hi' && w.city.nameHi ? w.city.nameHi : w.city.name;
  return (
    <li className={`${card} flex items-center gap-3`}>
      <Avatar name={name} photoMediaId={w.photoMediaId} />
      <div className="grid min-w-0 flex-1 gap-0.5">
        <p className="font-heading text-[16px] font-extrabold break-words text-ink">
          <span data-user-content>{name}</span>
        </p>
        <p className="text-sm text-muted">{t('winner_of', { month: monthWords(w.month, locale), city })}</p>
      </div>
      <Trophy aria-hidden="true" className="size-6 shrink-0 text-accent-soft-text" />
    </li>
  );
}

/**
 * The winner's card (network home and the winners page): Coins line, the question about showing name and photo with
 * two answers of equal weight (DPDP: consent is a free choice), and afterwards the current answer with one button to
 * change it. On home it shows only while the answer is still open (`always` = false).
 */
export function MyAwardCard({ always = false }: { always?: boolean }) {
  const t = useTranslations('ustaad.month');
  const locale = useLocale();
  const [award, setAward] = useState<MyMonthAward['award']>(null);
  const [note, setNote] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  // Answered here: the card stays (with the saved note) so the answer is announced and focus has a place to go.
  const [answered, setAnswered] = useState(false);
  const head = useRef<HTMLHeadingElement>(null);
  const shown = useRef(false);

  useEffect(() => {
    let live = true;
    void fetchMyAward(locale).then((r) => {
      if (live && r.ok) setAward(r.data.award);
    });
    return () => {
      live = false;
    };
  }, [locale]);

  useEffect(() => {
    if (!award || shown.current || award.consent !== 'asked') return;
    shown.current = true;
    track('ustaad_month_winner_card_shown', {});
  }, [award]);

  if (!award || (!always && !answered && award.consent !== 'asked')) return null;

  async function answer(granted: boolean) {
    if (!award || busy) return;
    setBusy(true);
    setFailed(false);
    const r = await answerMyAward(locale, award.id, granted, award.version);
    setBusy(false);
    if (!r.ok || !r.data.award) {
      setFailed(true);
      return;
    }
    setAward(r.data.award);
    setAnswered(true);
    setNote(granted ? t('consent_saved_yes') : t('consent_saved_no'));
    requestAnimationFrame(() => head.current?.focus());
  }

  const month = monthWords(award.month, locale);
  return (
    <section aria-labelledby="ustaad-my-award" className={`${card} grid gap-3 border-accent`}>
      <h2
        id="ustaad-my-award"
        ref={head}
        tabIndex={-1}
        className="flex items-center gap-2 focus-visible:outline-3 focus-visible:outline-focus font-heading text-[18px] font-extrabold text-ink"
      >
        <Trophy aria-hidden="true" className="size-6 shrink-0 text-accent-soft-text" />
        {t('card_title', { month })}
      </h2>
      {award.coins > 0 ? (
        <p className="text-[15px] text-ink">{t('card_coins', { coins: award.coins })}</p>
      ) : null}
      {award.consent === 'asked' ? (
        <>
          <p className="text-[15px] text-ink">{t('card_ask')}</p>
          <p className="text-sm text-muted">{t('card_initials')}</p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={btnQuiet}
              aria-disabled={busy}
              onClick={() => void answer(true)}
              data-track="ustaad_month_consent_yes"
            >
              {t('consent_yes')}
            </button>
            <button
              type="button"
              className={btnQuiet}
              aria-disabled={busy}
              onClick={() => void answer(false)}
              data-track="ustaad_month_consent_no"
            >
              {t('consent_no')}
            </button>
          </div>
        </>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-[15px] text-ink">
            {award.consent === 'granted' ? t('consent_now_yes') : t('consent_now_no')}
          </p>
          <button
            type="button"
            className={btnQuiet}
            aria-disabled={busy}
            onClick={() => void answer(award.consent !== 'granted')}
            data-track="ustaad_month_consent_change"
          >
            {award.consent === 'granted' ? t('consent_change_to_no') : t('consent_change_to_yes')}
          </button>
        </div>
      )}
      <LiveNote text={note} />
      <LiveNote tone="error" text={failed ? t('consent_error') : null} />
    </section>
  );
}
