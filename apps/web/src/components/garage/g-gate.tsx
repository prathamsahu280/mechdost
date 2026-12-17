'use client';

import { BellRing, ClipboardList, Gauge } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { GuestNeeds } from '@/components/ui/guest-needs';
import { VehicleArt } from './g-art';

type Action = { label: string; href: string } | { label: string; onClick: () => void };

/** Muted paint for the waiting scooter in an empty bay (decorative). */
const GHOST: readonly [string, string] = ['#5b6576', '#2f3644'];

/**
 * The states without a garage: signed out, not a customer, could not load (with a retry), and "no vehicle yet".
 * One centred column at every width (live bug 2026-11-29, founder: the signed-out page on a PC was a small card in the
 * top-left corner of the two-column grid). `welcome` (signed out, empty garage) shows the demo's lit empty bay and what
 * the garage keeps; the others show just the card. One title, one line, one action; a failed load never says "sign in".
 */
export function GGate({
  title,
  body,
  action,
  alert = false,
  welcome = false,
  needs,
}: {
  title: string;
  body: string | null;
  action: Action;
  alert?: boolean;
  welcome?: boolean;
  /** "What you will need" for a signed-out guest, shown above the sign-in button. */
  needs?: { title: string; items: readonly string[] };
}) {
  const t = useTranslations('garage');
  const perks = [
    { Icon: Gauge, title: t('g_perkPartsTitle'), body: t('g_perkPartsBody') },
    { Icon: BellRing, title: t('g_perkPapersTitle'), body: t('g_perkPapersBody') },
    { Icon: ClipboardList, title: t('g_perkLogTitle'), body: t('g_perkLogBody') },
  ];
  return (
    <div className="g-gate">
      {welcome ? (
        <div className="g-bay g-bay-empty" aria-hidden="true">
          <div className="g-cone" />
          <div className="g-lamp" />
          <div
            className="g-bayno tabular-nums"
            data-consistency-exempt="decorative 150 px bay numeral (illustration, aria-hidden scene)"
          >
            01
          </div>
          <div className="g-floor" />
          <div className="g-puddle" />
          <div className="g-veh g-veh-ghost">
            <VehicleArt kind="scooter" paint={GHOST} id="gate" />
          </div>
        </div>
      ) : null}
      <section
        className="g-card grid justify-items-center gap-3 py-8 text-center"
        role={alert ? 'alert' : undefined}
      >
        <h2 className="font-heading text-xl font-extrabold tab:text-2xl">{title}</h2>
        {body ? <p className="max-w-md text-sm text-(--g-soft) tab:text-base">{body}</p> : null}
        {needs ? <GuestNeeds title={needs.title} items={needs.items} tone="dark" /> : null}
        {'href' in action ? (
          <Link href={action.href} className="g-btn g-btn-go g-press w-full max-w-xs">
            {action.label}
          </Link>
        ) : (
          <button type="button" onClick={action.onClick} className="g-btn g-btn-go g-press w-full max-w-xs">
            {action.label}
          </button>
        )}
      </section>
      {welcome ? (
        <ul className="g-perks">
          {perks.map(({ Icon, title: pt, body: pb }) => (
            <li key={pt} className="g-card">
              <Icon aria-hidden="true" className="size-5 text-(--g-lamp)" />
              <p className="font-heading font-extrabold">{pt}</p>
              <p className="text-sm text-(--g-soft)">{pb}</p>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
