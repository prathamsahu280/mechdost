'use client';

import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, type ReactNode } from 'react';
import type { MyCard } from '@mechdost/shared/ustaad/dto/verification';
import { UstaadIcon } from '@/components/ustaad/shell/icons';
import { track } from '@/lib/analytics';
import { localePath } from '@/lib/locale-path';
import { helpedBand, nextLevelProgress } from '@/lib/ustaad/card';
import { btnBase, btnOutline, panel, sectionH } from './styles';

/**
 * "Next level in plain numbers" (E7, design § 3.8): the next step's closest rule group, each row as a real
 * `<progress>` with the numbers in words ("17/25 · 8 more"). Rules the card has no number for show their text only.
 */
export function NextLevelProgress({
  card,
  onExplain,
  emblems,
}: {
  card: MyCard;
  onExplain: () => void;
  /** The emblem ladder, shown inside the panel under its heading (redesign 2026-11-30 § Me). */
  emblems?: ReactNode;
}) {
  const t = useTranslations('ustaad.card');
  const locale = useLocale();
  const nf = new Intl.NumberFormat(locale === 'hi' ? 'hi-IN' : 'en-IN');
  const next = nextLevelProgress(card);
  const explain = (
    <button type="button" onClick={onExplain} className={`${btnBase} ${btnOutline} justify-self-start`}>
      {t('howCounted')}
    </button>
  );
  if (!next)
    return (
      <section aria-labelledby="ustaad-next" className={`${panel} grid gap-3`}>
        <h2 id="ustaad-next" className={sectionH}>
          {t('ladderTitle')}
        </h2>
        {emblems}
        <p className="text-base text-ink">{card.current === 'master' ? t('topLevel') : t('verifyFirst')}</p>
        {explain}
      </section>
    );
  return (
    <section aria-labelledby="ustaad-next" className={`${panel} grid gap-4`}>
      <h2 id="ustaad-next" className={sectionH}>
        {t('nextLevel', { level: t(`level_${next.level}`) })}
      </h2>
      {emblems}
      <ul className="grid gap-4">
        {next.rows.map((r) => {
          const label = t(`rule_${r.key}`, { n: r.need });
          if (r.have === null || r.left === null)
            return (
              <li key={r.key} className="text-base text-ink">
                {t('ruleTextOnly', { rule: label })}
              </li>
            );
          const id = `ustaad-next-${r.key}`;
          return (
            <li key={r.key} className="grid gap-2">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <label htmlFor={id} className="text-base font-bold text-ink">
                  {label}
                </label>
                <span className="text-sm tabular-nums text-ink">
                  {nf.format(Math.min(r.have, r.need))}/{nf.format(r.need)}
                  {r.left > 0 ? (
                    <b className="ml-2 text-ink">{t('more', { n: nf.format(r.left) })}</b>
                  ) : (
                    <span className="ml-2 text-success">
                      <UstaadIcon name="check" size={16} />
                    </span>
                  )}
                </span>
              </div>
              {/* The native progress stays for assistive tech; the bar people see fills once (transform only). */}
              <progress id={id} value={Math.min(r.have, r.need)} max={r.need} className="sr-only">
                {nf.format(r.have)}/{nf.format(r.need)}
              </progress>
              <span className="u-bar" aria-hidden="true">
                <i style={{ ['--p' as string]: String(Math.min(1, r.have / r.need)) }} />
              </span>
            </li>
          );
        })}
      </ul>
      {next.staffReview ? <p className="text-sm text-muted">{t('teamCheck')}</p> : null}
      {explain}
    </section>
  );
}

/** Founder Q-UI-2 (2026-11-27): "You helped N mechanics this week". Hidden at zero; no streaks, no leagues. */
export function HelpedNote({ n }: { n: number }) {
  const t = useTranslations('ustaad.card');
  useEffect(() => {
    const band = helpedBand(n);
    if (band !== '0') track('ustaad_helped_note_seen', { band });
  }, [n]);
  if (n <= 0) return null;
  return (
    <section aria-label={t('helpedWeek', { n })} className="u-helped">
      <b className="u-helped-n" aria-hidden="true">
        {n}
      </b>
      <p className="grid gap-1">
        <strong className="font-heading text-base font-extrabold text-ink" aria-hidden="true">
          {t('helpedNoun', { n })}
        </strong>
        <span className="text-sm text-muted">{t('helpedLead')}</span>
      </p>
    </section>
  );
}

/** Founder Q-UI-1: Learn and Discover leave the dock, so Me links to them. */
export function MeShortcuts() {
  const t = useTranslations('ustaad.card');
  const locale = useLocale();
  const items = [
    { to: 'learn', href: '/ustaad/learn', icon: 'learn', label: t('shortcutLearn') },
    { to: 'discover', href: '/ustaad/discover', icon: 'discover', label: t('shortcutDiscover') },
    { to: 'saved', href: '/ustaad/saved', icon: 'saved', label: t('shortcutSaved') },
    // Founder 2026-12-13: my own orders (with "Order again") and service requests, one tap from Me.
    { to: 'orders', href: '/ustaad/orders', icon: 'orders', label: t('shortcutOrders') },
    { to: 'services', href: '/ustaad/services', icon: 'services', label: t('shortcutServices') },
    // Founder 2026-11-30: my own posts and the posts I liked or found kaam ka sit next to Saved.
    { to: 'my_posts', href: '/ustaad/me/posts', icon: 'doc', label: t('shortcutMyPosts') },
    { to: 'reactions', href: '/ustaad/me/reactions', icon: 'heart', label: t('shortcutReactions') },
  ] as const;
  return (
    <nav aria-labelledby="ustaad-me-shortcuts" className="grid gap-3">
      <h2 id="ustaad-me-shortcuts" className={sectionH}>
        {t('shortcutsH')}
      </h2>
      <ul className="grid gap-3 min-[520px]:grid-cols-2">
        {items.map((it) => (
          <li key={it.to}>
            <Link
              href={localePath(it.href, locale)}
              onClick={() => {
                track('ustaad_me_shortcut', { to: it.to });
              }}
              className={`${btnBase} ${btnOutline} w-full justify-start`}
            >
              <UstaadIcon name={it.icon} size={20} />
              {it.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
