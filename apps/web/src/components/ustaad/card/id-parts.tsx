'use client';

import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import type { UstaadLevel } from '@mechdost/shared/ustaad/codes';
import { emblemOf, medalMetal } from '@mechdost/shared/ustaad/medals';
import { UstaadIcon } from '@/components/ustaad/shell/icons';
import { badgeIcon, EmblemShield, MedalDisc } from './medals';

/**
 * Pieces of the navy ID card shared by Me and a member's Profile (redesign approved 2026-11-30, docs/design/
 * ustaad-2026-11-30 § Me, § Profile). The card itself is `.u-id` in `app/[locale]/ustaad/ustaad-id.css`.
 */

/** The level as a metal plate in its emblem metal (Chhotu steel … Master enamel). `onOpen` makes it a button. */
export function RankPlate({
  level,
  name,
  onOpen,
  label,
}: {
  level: UstaadLevel;
  name: string;
  onOpen?: (el: HTMLButtonElement) => void;
  label?: string;
}) {
  const e = emblemOf(level);
  const body = (
    <>
      <EmblemShield level={e.key} size={14} />
      {name}
    </>
  );
  const cls = `u-rank u-metal-${e.metal}`;
  if (!onOpen) return <span className={cls}>{body}</span>;
  return (
    <button
      type="button"
      aria-label={label}
      onClick={(ev) => {
        onOpen(ev.currentTarget);
      }}
      className={`${cls} press`}
    >
      {body}
      <UstaadIcon name="chevronRight" size={14} />
    </button>
  );
}

/** "Verified by MechDost" (or not yet) on the card; the word carries the meaning, the colour only repeats it. */
export function VerifiedChip({ verified }: { verified: boolean }) {
  const t = useTranslations('ustaad.card');
  return (
    <span className={`u-ver${verified ? '' : ' u-ver-not'}`}>
      {verified ? <UstaadIcon name="check" size={14} /> : null}
      {verified ? t('verified') : t('notVerified')}
    </span>
  );
}

/** The counts inside the card: the number above its word, one row (4 on Me, 3–5 on a profile). */
export function IdStats({ stats, label }: { stats: readonly (readonly [string, string])[]; label: string }) {
  return (
    <dl aria-label={label} className="u-id-stats" style={{ ['--n' as string]: String(stats.length) }}>
      {stats.map(([word, value]) => (
        <div key={word}>
          <dt>{word}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The chips of what a mechanic works on. */
export function IdChips({ label, children }: { label: string; children: ReactNode }) {
  return (
    <ul aria-label={label} className="u-id-chips">
      {children}
    </ul>
  );
}

/** Held medals in a small row (a profile card): metal by kind, the name in words for screen readers. */
export function IdMedalRow({
  medals,
  label,
}: {
  medals: readonly { code: string; icon: string; kind: string; name: string }[];
  label: string;
}) {
  if (medals.length === 0) return null;
  return (
    <ul aria-label={label} className="u-id-medals">
      {medals.map((m) => (
        <li key={m.code} title={m.name}>
          <MedalDisc
            metal={medalMetal(m.kind)}
            icon={badgeIcon(m.icon)}
            accent={m.kind === 'level'}
            size={18}
          />
          <span className="sr-only">{m.name}</span>
        </li>
      ))}
    </ul>
  );
}
