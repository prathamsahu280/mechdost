'use client';

import Link from 'next/link';
import { useLocale } from 'next-intl';
import { useEffect, useState } from 'react';
import { localePath } from '@/lib/locale-path';
import { initialSocial, rememberSocial } from '@/lib/ustaad/social-cache';
import { UstaadIcon } from './icons';

/**
 * The member's Izzat in the network header on every screen (founder approval 2026-11-30, prototype `.izzat-chip`).
 * The number is the server's (`GET /ustaad/me/card`), remembered for the tab and cleared on sign-out (social-cache).
 * Nothing shows until a real number arrives, and nothing at all for someone who is not a member.
 */
export function IzzatChip({ template }: { template: string }) {
  const locale = useLocale();
  const remembered = initialSocial(locale, 'izzat');
  const [izzat, setIzzat] = useState<number | null>(
    remembered.state === 'ok' && typeof remembered.data === 'number' ? remembered.data : null,
  );
  useEffect(() => {
    let live = true;
    void import('@/lib/ustaad/identity-api')
      .then((api) => api.fetchMyCard(locale))
      .then((r) => {
        if (!live || !r.ok) return;
        rememberSocial(locale, 'izzat', r.data.izzat);
        setIzzat(r.data.izzat);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [locale]);
  if (izzat === null) return null;
  const label = template.replace('{count}', izzat.toLocaleString(locale === 'hi' ? 'hi-IN' : 'en-IN'));
  return (
    <Link
      href={localePath('/ustaad/me', locale)}
      aria-label={label}
      data-track="ustaad_header_izzat"
      className="izzat-chip press inline-flex min-h-11 shrink-0 items-center gap-1 rounded-pill px-3 text-[14px] font-extrabold tabular-nums focus-visible:outline-3 focus-visible:outline-focus"
    >
      <UstaadIcon name="star" size={16} />
      <span aria-hidden="true">{izzat.toLocaleString(locale === 'hi' ? 'hi-IN' : 'en-IN')}</span>
    </Link>
  );
}
