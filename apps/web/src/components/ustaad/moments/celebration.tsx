'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useMemo, useRef } from 'react';
import type { Celebration } from '@mechdost/shared/ustaad/medals';
import { emblemOf, medalMetal } from '@mechdost/shared/ustaad/medals';
import { badgeIcon, EmblemShield, MedalDisc } from '@/components/ustaad/card/medals';
import { UstaadIcon } from '@/components/ustaad/shell/icons';
import { track } from '@/lib/analytics';
import { localePath } from '@/lib/locale-path';
import { whatsappShareHref } from '@/lib/ustaad/card';

export interface MomentBadge {
  code: string;
  name: string;
  icon: string;
  kind: string;
}

const CONFETTI = ['#e0a526', '#ea5728', '#ffffff', '#8ea3bd', '#f6c453'];

/**
 * Full-screen celebration (founder 2026-11-30: "full screen just like in the preview"): a medal earned or a level
 * reached, each a real award from the API. A native modal `<dialog>`: focus moves to Done, stays inside, Escape and Done
 * close it; the page behind is inert. Confetti and rays are decoration (aria-hidden) and stop with reduced motion.
 */
export function CelebrationMoment({
  moment,
  badge,
  levelName,
  hasMore,
  onDone,
}: {
  moment: Celebration;
  badge: MomentBadge | null;
  levelName: string;
  hasMore: boolean;
  onDone: () => void;
}) {
  const t = useTranslations('ustaad.card');
  const locale = useLocale();
  const ref = useRef<HTMLDialogElement>(null);
  const done = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (!d.open) d.showModal();
    done.current?.focus();
    track(
      'ustaad_moment_shown',
      moment.kind === 'badge'
        ? { kind: 'badge', badge: moment.code }
        : { kind: 'level', level: moment.level },
    );
    return () => {
      if (d.open) d.close();
    };
  }, [moment]);

  // Same pieces on every render of one moment (no reflow of the confetti on a state change).
  const pieces = useMemo(
    () =>
      Array.from({ length: 36 }, (_, i) => ({
        left: `${String((i * 37) % 100)}%`,
        dx: `${String(((i * 53) % 120) - 60)}px`,
        rot: `${String(360 + ((i * 97) % 360))}deg`,
        delay: `${String((i % 12) * 70)}ms`,
        color: CONFETTI[i % CONFETTI.length] ?? '#e0a526',
      })),
    [],
  );

  const joinUrl =
    typeof window === 'undefined' ? '' : `${window.location.origin}${localePath('/mechanics', locale)}`;
  const isBadge = moment.kind === 'badge';
  const title = isBadge
    ? t('momentBadgeTitle', { name: badge?.name ?? '' })
    : t('momentLevelTitle', { level: levelName });
  const shareText = isBadge
    ? t('momentShareBadge', { name: badge?.name ?? '' })
    : t('momentShareLevel', { level: levelName });
  const emblem = moment.kind === 'level' ? emblemOf(moment.level).key : null;

  return (
    <dialog
      ref={ref}
      aria-labelledby="u-cel-title"
      onCancel={(e) => {
        e.preventDefault();
        onDone();
      }}
      className="u-cel m-0 h-dvh max-h-none w-screen max-w-none border-0 p-0 backdrop:bg-transparent"
    >
      <span className="u-cel-rays" aria-hidden="true" />
      <span className="u-confetti" aria-hidden="true">
        {pieces.map((p, i) => (
          <i
            key={i}
            style={
              {
                left: p.left,
                background: p.color,
                animationDelay: p.delay,
                '--dx': p.dx,
                '--rot': p.rot,
              } as React.CSSProperties
            }
          />
        ))}
      </span>
      <div className="u-cel-inner">
        <div className="u-cel-medal">
          {isBadge && badge ? (
            <MedalDisc
              metal={medalMetal(badge.kind)}
              icon={badgeIcon(badge.icon)}
              accent={badge.kind === 'level'}
              shine
              size={48}
            />
          ) : emblem ? (
            <EmblemShield level={emblem} size={44} />
          ) : null}
        </div>
        <p className="u-cel-kicker">{isBadge ? t('momentBadgeKicker') : t('momentLevelKicker')}</p>
        <h2 id="u-cel-title" className="u-cel-title">
          {title}
        </h2>
        {isBadge ? null : <p className="u-cel-body">{t('momentLevelBody')}</p>}
        <div className="u-cel-actions">
          <a
            href={whatsappShareHref(shareText, joinUrl)}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => {
              track('ustaad_moment_shared', { kind: moment.kind });
            }}
            className="press inline-flex min-h-12 items-center justify-center gap-2 rounded-button bg-white px-5 font-bold text-navy focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            <UstaadIcon name="whatsapp" size={20} />
            {t('momentShare')}
            <span className="sr-only"> {t('opensNewTab')}</span>
          </a>
          <button
            ref={done}
            type="button"
            onClick={onDone}
            className="press inline-flex min-h-12 items-center justify-center rounded-button border border-white/40 px-5 font-bold text-white focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            {hasMore ? t('momentNext') : t('momentDone')}
          </button>
        </div>
      </div>
    </dialog>
  );
}
