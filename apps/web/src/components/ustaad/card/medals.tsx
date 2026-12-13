'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import type { MyCard } from '@mechdost/shared/ustaad/dto/verification';
import {
  EMBLEM_LADDER,
  emblemOf,
  medalMetal,
  specialityMetal,
  type EmblemKey,
  type MedalMetal,
} from '@mechdost/shared/ustaad/medals';
import { UstaadIcon, type UstaadIconName } from '@/components/ustaad/shell/icons';
import { track } from '@/lib/analytics';
import { sectionH } from './styles';

/** Badge `icon` codes (admin data) → line icons; an unknown code falls back to a medal. */
const BADGE_ICONS: Record<string, UstaadIconName> = {
  battery: 'battery',
  bike: 'bike',
  hand: 'hand',
  bolt: 'bolt',
  camera: 'camera',
  question: 'question',
  reply: 'reply',
  star: 'star',
};
export function badgeIcon(code: string): UstaadIconName {
  return BADGE_ICONS[code] ?? 'medal';
}

const EMBLEM_ICONS: Record<EmblemKey, UstaadIconName> = {
  chhotu: 'sprout',
  naya: 'gauge',
  pakka: 'wrench',
  bada: 'shield',
  master: 'crown',
};

/**
 * One medal: ribbon, metal rim and enamel centre (decision 2026-11-30). `metal` null = not earned yet: the same disc in
 * greys with a lock in the middle (founder 2026-12-13), so it can never pass for an earned one. Level badges get the
 * orange enamel, the rest navy.
 */
export function MedalDisc({
  metal,
  icon,
  accent = false,
  shine = false,
  size = 24,
}: {
  metal: MedalMetal | null;
  icon: UstaadIconName;
  accent?: boolean;
  shine?: boolean;
  size?: number;
}) {
  const cls = metal ? `u-m-${metal}${accent ? ' u-en-accent' : ''}` : '';
  return (
    <>
      <span className="u-rib" aria-hidden="true" />
      <span className={`u-disc ${cls}${shine ? ' u-shine' : ''}`} aria-hidden="true">
        <UstaadIcon name={metal ? icon : 'lock'} size={size} />
      </span>
    </>
  );
}

/** A level emblem (shield) in its approved metal. */
export function EmblemShield({ level, size = 18 }: { level: EmblemKey; size?: number }) {
  const step = EMBLEM_LADDER.find((e) => e.key === level) ?? EMBLEM_LADDER[0];
  return (
    <span className={`u-shield u-metal-${step?.metal ?? 'steel'}`} aria-hidden="true">
      <UstaadIcon name={EMBLEM_ICONS[level]} size={size} />
    </span>
  );
}

/**
 * The emblem ladder on Me: Chhotu steel → Naya bronze → Pakka silver → Bada gold → Master enamel, the member's step lit
 * with "You", steps reached in metal, steps ahead as outlines. Each step is named in words (colour never the only cue).
 */
export function EmblemLadder({ card, inline = false }: { card: MyCard; inline?: boolean }) {
  const t = useTranslations('ustaad.card');
  const now = emblemOf(card.current).index;
  return (
    <section
      aria-labelledby={inline ? undefined : 'ustaad-emblems'}
      aria-label={inline ? t('emblemsTitle') : undefined}
      className="grid gap-3"
    >
      {/* Inline (inside the next-level panel on Me, redesign 2026-11-30) the panel heading names the section. */}
      {inline ? null : (
        <h2 id="ustaad-emblems" className={sectionH}>
          {t('emblemsTitle')}
        </h2>
      )}
      <ol className="u-emblems">
        {EMBLEM_LADDER.map((e, i) => {
          const name = t(`emblem_${e.key}`);
          const state = i < now ? 'done' : i === now ? 'now' : 'next';
          const label =
            state === 'now'
              ? t('emblemLabelNow', { level: name })
              : state === 'done'
                ? t('emblemLabelDone', { level: name })
                : t('emblemLabelNext', { level: name });
          return (
            <li key={e.key} className={`u-emb u-emb-${state}`} aria-label={label}>
              {state === 'next' ? (
                <span className="u-shield" aria-hidden="true">
                  <UstaadIcon name={EMBLEM_ICONS[e.key]} size={18} />
                </span>
              ) : (
                <EmblemShield level={e.key} size={state === 'now' ? 22 : 18} />
              )}
              <span aria-hidden="true">{name}</span>
              {state === 'now' ? (
                <span className="u-emb-you" aria-hidden="true">
                  {t('emblemYou')}
                </span>
              ) : null}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/**
 * The medal case (founder 2026-11-30: "more flashy … rewarding"): held badges as metal medals (level gold, speciality
 * silver, fun bronze), not-yet ones greyed out with a lock, the words "Not earned yet", the rule and, where the rule
 * counts, real progress from the award job's facts. Tapping a held medal plays the shine.
 */
export function MedalCase({ card }: { card: MyCard }) {
  const t = useTranslations('ustaad.card');
  const locale = useLocale();
  const nf = new Intl.NumberFormat(locale === 'hi' ? 'hi-IN' : 'en-IN');
  const [shining, setShining] = useState<string | null>(null);
  const held = card.badges.filter((b) => b.held).length;
  // Held first (the reward), then the closest not-yet ones.
  const order = [...card.badges].sort((a, b) => {
    if (a.held !== b.held) return a.held ? -1 : 1;
    const pa = a.progress ? progressPercent(a.progress) : 0;
    const pb = b.progress ? progressPercent(b.progress) : 0;
    return pb - pa;
  });
  if (card.badges.length === 0 && card.specialities.length === 0) return null;
  return (
    <section aria-labelledby="ustaad-badges" className="grid gap-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="ustaad-badges" className={sectionH}>
          {t('medalsTitle')}
        </h2>
        <p className="text-sm text-muted">
          {t('medalsEarned', { n: nf.format(held), total: nf.format(card.badges.length) })}
        </p>
      </div>
      <ul className="u-medals">
        {card.specialities.map((sp) => (
          <li key={`spec-${sp.code}`} className="min-w-0">
            <SpecialityMedal sp={sp} nf={nf} />
          </li>
        ))}
        {order.map((b) => {
          const metal = b.held ? medalMetal(b.kind) : null;
          return (
            <li key={b.code} className="min-w-0">
              {/* Earned medals are buttons (the tap plays the shine); a locked one does nothing, so it is plain content with no tab stop (a11y review 2026-12-13). The visible words are the name (WCAG 2.5.3). */}
              {b.held ? (
                <button
                  type="button"
                  onClick={() => {
                    setShining(null);
                    // Next frame so a second tap restarts the sweep.
                    requestAnimationFrame(() => {
                      setShining(b.code);
                    });
                    track('ustaad_medal_tapped', { badge: b.code });
                  }}
                  className="u-medal press w-full"
                >
                  <MedalDisc
                    metal={metal}
                    icon={badgeIcon(b.icon)}
                    accent={b.kind === 'level'}
                    shine={shining === b.code}
                  />
                  <span className="u-medal-name">
                    {b.name}
                    {b.held ? <span className="sr-only">, {t('medalEarned')}</span> : null}
                  </span>
                  {b.held && metal ? (
                    <span className={`u-tier u-tier-${metal}`}>{t(`metal_${metal}`)}</span>
                  ) : (
                    <span className="u-medal-state">{t('medalLocked')}</span>
                  )}
                  {!b.held && b.progress ? (
                    <>
                      <span className="u-prog" aria-hidden="true">
                        <i style={{ width: `${String(progressPercent(b.progress))}%` }} />
                      </span>
                      <span className="text-xs font-bold tabular-nums text-ink">
                        {t('medalProgress', {
                          have: nf.format(b.progress.have),
                          need: nf.format(b.progress.need),
                        })}
                      </span>
                    </>
                  ) : null}
                  <span className="u-medal-rule">{b.rule}</span>
                </button>
              ) : (
                <div className="u-medal u-medal-locked w-full">
                  <MedalDisc
                    metal={metal}
                    icon={badgeIcon(b.icon)}
                    accent={b.kind === 'level'}
                    shine={shining === b.code}
                  />
                  <span className="u-medal-name">
                    {b.name}
                    {b.held ? <span className="sr-only">, {t('medalEarned')}</span> : null}
                  </span>
                  {b.held && metal ? (
                    <span className={`u-tier u-tier-${metal}`}>{t(`metal_${metal}`)}</span>
                  ) : (
                    <span className="u-medal-state">{t('medalLocked')}</span>
                  )}
                  {!b.held && b.progress ? (
                    <>
                      <span className="u-prog" aria-hidden="true">
                        <i style={{ width: `${String(progressPercent(b.progress))}%` }} />
                      </span>
                      <span className="text-xs font-bold tabular-nums text-ink">
                        {t('medalProgress', {
                          have: nf.format(b.progress.have),
                          need: nf.format(b.progress.need),
                        })}
                      </span>
                    </>
                  ) : null}
                  <span className="u-medal-rule">{b.rule}</span>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Progress as a whole percent, clamped to 0-100 (a zero `need` reads 0). */
function progressPercent(p: { have: number; need: number }): number {
  return p.need > 0 ? Math.min(100, Math.max(0, Math.round((p.have / p.need) * 100))) : 0;
}

/** Speciality icon by code (vehicle or work); an unknown code shows a wrench. */
const SPEC_ICONS: Record<string, UstaadIconName> = {
  battery: 'battery',
  electrical: 'bolt',
  two_wheeler: 'bike',
};

/**
 * A declared speciality as a medal (spec 23 § 9.3; approved prototype): Shuru bronze, Pakka silver, Mahir gold, with
 * real progress to the next step (best answers on questions of that code, and distinct askers for Mahir).
 */
function SpecialityMedal({ sp, nf }: { sp: MyCard['specialities'][number]; nf: Intl.NumberFormat }) {
  const t = useTranslations('ustaad.card');
  const j = useTranslations('ustaad.join');
  const metal = specialityMetal(sp.step);
  const name = j(`spec_${sp.code}` as 'spec_two_wheeler');
  const step = t(`step_${sp.step}`);
  const next = sp.next;
  return (
    <div className="u-medal w-full">
      <MedalDisc metal={metal} icon={SPEC_ICONS[sp.code] ?? 'wrench'} />
      <span className="u-medal-name">{t('specMedalName', { name, step })}</span>
      <span className={`u-tier u-tier-${metal}`}>{t(`metal_${metal}`)}</span>
      {next ? (
        <>
          <span className="u-prog" aria-hidden="true">
            <i style={{ width: `${String(Math.min(100, Math.round((sp.best / next.best) * 100)))}%` }} />
          </span>
          <span className="u-medal-rule">
            {t('specNext', {
              have: nf.format(sp.best),
              need: nf.format(next.best),
              step: t(`step_${next.step}`),
            })}
            {next.askers > 0 ? (
              <>
                {' · '}
                {t('specAskers', { have: nf.format(sp.askers), need: nf.format(next.askers) })}
              </>
            ) : null}
          </span>
        </>
      ) : (
        <span className="u-medal-rule">{t('specTop')}</span>
      )}
    </div>
  );
}
