'use client';

import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useRef } from 'react';
import type { UstaadLevel } from '@mechdost/shared/ustaad/codes';
import type { MyCard } from '@mechdost/shared/ustaad/dto/verification';
import { ladderStep } from '@mechdost/shared/ustaad/ladder';
import { UstaadIcon } from '@/components/ustaad/shell/icons';
import { track } from '@/lib/analytics';
import { localePath } from '@/lib/locale-path';
import { ladderState, ruleParts, unlockState } from '@/lib/ustaad/card';
import { btnBase, btnOutline, sheet } from './styles';

type UnlockRow = NonNullable<MyCard['unlocks']>[number];

/** Where an open unlock leads (one link per row at most); the rest are facts, not actions. */
const UNLOCK_LINK: Partial<
  Record<UnlockRow['unlock'], { href: string; label: 'workshopCta' | 'postJobCta' }>
> = {
  open_workshop: { href: '/ustaad/me/workshop', label: 'workshopCta' },
  post_jobs: { href: '/ustaad/jobs/new', label: 'postJobCta' },
};

/**
 * What one ladder step opens (founder 2026-12-08: five levels with unlocks). Each row says in words whether it is open,
 * locked (and at which level it opens) or not switched on yet; the icon only repeats it (colour is never the only cue).
 */
function Unlocks({ card, level, name }: { card: MyCard; level: UstaadLevel; name: string }) {
  const t = useTranslations('ustaad.card');
  const locale = useLocale();
  const rows = (card.unlocks ?? []).filter((u) => u.level === level);
  if (rows.length === 0) return null;
  const verified = card.member.verificationState === 'verified';
  const pct = card.mechanicDiscountBp ? card.mechanicDiscountBp / 100 : null;
  return (
    <ul role="list" aria-label={`${name}: ${t('unlocksTitle')}`} className="mt-2 grid gap-1.5 text-sm">
      {rows.map((u) => {
        const state = unlockState({ current: card.current, verified, level: u.level, on: u.on });
        const link = state === 'open' ? UNLOCK_LINK[u.unlock] : undefined;
        const text =
          u.unlock === 'mechanic_price' && pct !== null
            ? t('unlock_mechanic_price_pct', { pct })
            : t(`unlock_${u.unlock}`);
        return (
          <li key={u.unlock} className="flex flex-wrap items-start gap-2">
            <UstaadIcon name={state === 'open' ? 'check' : 'lock'} size={16} />
            <span className="min-w-0 flex-1">
              <span className={state === 'open' ? 'font-bold text-ink' : 'text-ink'}>{text}</span>{' '}
              <span className="text-muted">
                <span aria-hidden="true">·</span>{' '}
                {state === 'open'
                  ? t('unlockOpen')
                  : state === 'soon'
                    ? t('unlockSoon')
                    : t('unlockLocked', { level: t(`level_${u.level}`) })}
              </span>
            </span>
            {link ? (
              <Link
                href={localePath(link.href, locale)}
                onClick={() => {
                  track('ustaad_unlock_tapped', { unlock: u.unlock, locked: false });
                }}
                className="press inline-flex min-h-11 items-center rounded-button px-2 font-bold text-accent-soft-text underline underline-offset-2 hover:text-ink focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-focus"
              >
                {t(link.label)}
              </Link>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

/** The level ladder with "You are here" and the qualified-follower count (moved into the sheet, design § 3.8). */
function Ladder({ card }: { card: MyCard }) {
  const t = useTranslations('ustaad.card');
  return (
    <section aria-labelledby="ustaad-ladder" className="grid gap-3">
      <h3 id="ustaad-ladder" className="font-heading text-lg font-extrabold text-ink">
        {t('ladderTitle')}
      </h3>
      <p className="text-sm text-muted">{t('ladderLead')}</p>
      <ol className="grid gap-3">
        {/* Step 1, Chhotu: where everyone starts (no rule to meet). */}
        <li
          aria-current={ladderState(card.current, 'apprentice') === 'current' ? 'step' : undefined}
          className={`rounded-card border-2 p-4 ${
            card.current === 'apprentice' ? 'border-accent bg-accent-soft' : 'border-line-card bg-surface'
          }`}
        >
          <div className="flex flex-wrap items-center gap-2">
            <span aria-hidden="true" className="text-lg">
              {card.current === 'apprentice' ? '●' : '✓'}
            </span>
            <span className="sr-only">
              {t(card.current === 'apprentice' ? 'state_current' : 'state_done')}:{' '}
            </span>
            <h4 className="font-heading text-base font-extrabold text-ink">{t('level_apprentice')}</h4>
            {card.current === 'apprentice' ? (
              <span className="rounded-full bg-accent-button px-2.5 py-0.5 text-xs font-bold text-white">
                {t('youAreHere')}
              </span>
            ) : null}
          </div>
          <p className="mt-1 text-sm text-muted">{t('chhotuStart')}</p>
          <Unlocks card={card} level="apprentice" name={t('level_apprentice')} />
        </li>
        {card.ladder.map((step) => {
          const state = ladderState(card.current, step.level);
          return (
            <li
              key={step.level}
              aria-current={state === 'current' ? 'step' : undefined}
              className={`rounded-card border-2 p-4 ${
                state === 'current' ? 'border-accent bg-accent-soft' : 'border-line-card bg-surface'
              }`}
            >
              <div className="flex flex-wrap items-center gap-2">
                <span aria-hidden="true" className="text-lg">
                  {state === 'done' ? '✓' : state === 'current' ? '●' : '○'}
                </span>
                <span className="sr-only">{t(`state_${state}`)}: </span>
                <h4 className="font-heading text-base font-extrabold text-ink">
                  {step.name || t(`level_${step.level}`)}
                </h4>
                {state === 'current' ? (
                  <span className="rounded-full bg-accent-button px-2.5 py-0.5 text-xs font-bold text-white">
                    {t('youAreHere')}
                  </span>
                ) : null}
              </div>
              <ul className="mt-2 grid gap-1 text-sm text-ink">
                {step.groups.map((g, n) => (
                  <li key={n}>
                    {n > 0 ? <b className="mr-1">{t('or')}</b> : null}
                    {ruleParts(g)
                      .map(([k, v]) => t(`rule_${k}`, { n: v }))
                      .join(' + ')}
                  </li>
                ))}
              </ul>
              {step.staffReview ? <p className="mt-1 text-sm text-muted">{t('teamCheck')}</p> : null}
              {step.perk ? (
                <p className="mt-1 text-sm font-bold text-ink">{t('perk', { perk: step.perk })}</p>
              ) : null}
              {step.level === 'naya' && card.member.verificationState !== 'verified' ? (
                <p className="mt-1 text-sm text-ink">{t('unlockNeedsVerify')}</p>
              ) : null}
              <Unlocks card={card} level={step.level} name={step.name || t(`level_${step.level}`)} />
            </li>
          );
        })}
      </ol>
      <p className="text-sm text-ink">
        <b>{t('qualified', { n: card.qualifiedFollowers })}</b> {t('qualifiedHelp')}
      </p>
    </section>
  );
}

/**
 * The level and Izzat explainer (design § 3.8 "level sheet"): one sheet, closes with the Close button, Escape or the
 * backdrop, and focus goes back to the control that opened it (memory "no-reload-feel"). Native `<dialog>` so the
 * page behind is inert while it is open.
 */
export function LevelSheet({ card, open, onClose }: { card: MyCard; open: boolean; onClose: () => void }) {
  const t = useTranslations('ustaad.card');
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      track('ustaad_ladder_opened', { step: ladderStep(card.current), from: 'me' });
    } else if (!open && d.open) d.close();
  }, [open, card.current]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(e) => {
        // A click on the backdrop lands on the dialog element itself.
        if (e.target === e.currentTarget) e.currentTarget.close();
      }}
      className={sheet}
    >
      <div className="grid gap-4">
        <div className="flex items-start justify-between gap-3">
          <h2 id={titleId} className="font-heading text-xl font-extrabold text-ink">
            {t('levelsSheetTitle')}
          </h2>
          <button
            type="button"
            onClick={() => ref.current?.close()}
            className={`${btnBase} ${btnOutline} min-h-11 px-3`}
          >
            <UstaadIcon name="close" size={18} />
            {t('close')}
          </button>
        </div>
        <section aria-label={t('yourStatus')} className="grid gap-1 rounded-card bg-pill p-3">
          <p className="text-sm font-bold text-ink">{t('yourStatus')}</p>
          <p className="text-base text-ink">
            {t(`level_${card.current}`)} · {t('stat_izzat')} {card.izzat} · {t('stat_best')}{' '}
            {card.bestAnswers}
          </p>
        </section>
        <p className="text-sm text-ink">{t('izzatNote')}</p>
        <Ladder card={card} />
      </div>
    </dialog>
  );
}
