'use client';

import { ArrowUpRight, Star } from 'lucide-react';
import Link from 'next/link';
import { INTENT } from '@/lib/intent-link';
import { useEffect, useState } from 'react';
import { useSession } from '@/demo/session-state';
import { DATA_MODE } from '@/lib/data-mode';
import { localePath } from '@/lib/locale-path';

export interface MechanicsMemberCopy {
  eyebrow: string;
  title: string;
  body: string;
  /** "{izzat} Izzat": the number is formatted here, the words come from the locale file. */
  izzat: string;
  open: string;
}

/**
 * The home page's Mechanic Network card for a signed-in MEMBER (founder 2026-11-30). It asks the network for the
 * member's card once (`fetchMyCard`, the same call as the network header's Izzat chip): an answer means a member and
 * shows "Open Mechanic Network" with their real Izzat (hidden at 0); a refusal means not a member and shows nothing,
 * so customers are never nagged. Signed-out visitors never get here (the server-rendered pitch is theirs). Demo mode
 * has no network membership, so it shows nothing.
 */
export function MechanicsMemberCard({ locale, copy }: { locale: string; copy: MechanicsMemberCopy }) {
  const session = useSession();
  const signedIn = session !== null;
  const [izzat, setIzzat] = useState<number | null>(null);
  const [member, setMember] = useState(false);

  useEffect(() => {
    if (!signedIn || DATA_MODE !== 'api') return;
    let live = true;
    void import('@/lib/ustaad/identity-api')
      .then((api) => api.fetchMyCard(locale))
      .then((r) => {
        if (!live || !r.ok) return;
        setMember(true);
        setIzzat(r.data.izzat);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [signedIn, locale]);

  if (!signedIn || !member) return null;
  const number =
    izzat !== null && izzat > 0
      ? new Intl.NumberFormat(locale === 'hi' ? 'hi-IN' : 'en-IN').format(izzat)
      : null;
  return (
    <section
      aria-labelledby="mechanics-member-title"
      className="mt-10 flex flex-wrap items-center justify-between gap-4 rounded-hero bg-navy p-6 text-white shadow-card tab:mt-12 tab:p-8"
    >
      <div className="min-w-0">
        <p className="text-xs font-bold tracking-wide text-white/75">{copy.eyebrow}</p>
        <h2 id="mechanics-member-title" className="mt-1 font-heading text-2xl font-extrabold">
          {copy.title}
        </h2>
        <p className="mt-1 text-sm text-white/80">{copy.body}</p>
        {number ? (
          <p className="mt-3 inline-flex items-center gap-2 rounded-pill bg-white/10 px-3 py-1 text-sm font-bold tabular-nums">
            <Star aria-hidden="true" className="size-4 shrink-0 text-brass" />
            {copy.izzat.replace('{izzat}', number)}
          </p>
        ) : null}
      </div>
      <Link
        {...INTENT}
        href={localePath('/ustaad', locale)}
        data-track="home_mechanics_open"
        className="press inline-flex min-h-11 items-center gap-2 rounded-button bg-accent-button px-5 text-sm font-bold text-white transition-colors duration-200 hover:bg-accent-button-hover focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-white"
      >
        <span>{copy.open}</span>
        <ArrowUpRight aria-hidden="true" className="size-4 shrink-0" strokeWidth={2.5} />
      </Link>
    </section>
  );
}
