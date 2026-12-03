'use client';

import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { localePath } from '@/lib/locale-path';
import { AdminScopeCities, type AdminCityDto } from '@mechdost/shared/admin-config-api';
import { adminApi } from '@/lib/admin-api';
import { track } from '@/lib/analytics';
import {
  setUstaadStaffCity,
  useUstaadStaffCity,
  useUstaadStaffReader,
} from '@/lib/ustaad/staff-reader-state';

/**
 * Member-only controls (founder 2026-12-03, Q-U-STAFF1): a staff reader browses the real network but never acts as a
 * member, so Create, like, save, answer, follow, message and apply are not drawn for them (hidden, not disabled: there
 * is nothing they could do with them). The API refuses those calls anyway (403 `USTAAD_STAFF_READ_ONLY`).
 */
export function MemberOnly({ children, staff = null }: { children: ReactNode; staff?: ReactNode }) {
  return useUstaadStaffReader() ? <>{staff}</> : <>{children}</>;
}

/**
 * A member's own page opened by a staff reader (Create, Me, Messages, Saved, My network, area): one card, one next
 * action (back to the network home, which staff read). Same shape as the gate's card and `btnPrimary` in common.tsx
 * (not imported: common.tsx imports this file).
 */
export function StaffMemberOnlyCard() {
  const t = useTranslations('ustaad.shell');
  const locale = useLocale();
  return (
    <div
      data-staff-member-only
      className="mx-auto grid max-w-2xl justify-items-center gap-3 rounded-2xl border border-line-card bg-surface p-4 text-center shadow-card tab:p-5"
    >
      <h1 className="font-heading text-xl font-extrabold text-ink">{t('staffMemberOnlyTitle')}</h1>
      <p className="text-[15px] text-muted">{t('staffMemberOnlyBody')}</p>
      <Link
        href={localePath('/ustaad', locale)}
        data-track="ustaad_staff_read_home"
        className="press inline-flex min-h-12 items-center justify-center gap-2 rounded-button bg-accent-button px-6 text-[15px] leading-tight font-bold text-white hover:bg-accent-button-hover focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-focus"
      >
        {t('staffMemberOnlyAction')}
      </Link>
    </div>
  );
}

/**
 * The one slim note above a network page for a staff reader: words, never colour alone; one next action (the community
 * console). Moderation itself is in each post's, comment's and profile's ⋯ menu / "Staff tools".
 */
export function StaffReadBanner() {
  const t = useTranslations('ustaad.shell');
  const locale = useLocale();
  return (
    <p
      role="note"
      data-staff-read
      className="mb-4 flex min-h-11 flex-wrap items-center gap-x-2 gap-y-1 rounded-xl bg-info-bg px-4 py-2 text-sm text-info"
    >
      <span className="font-bold">{t('staffReadTitle')}</span>
      <span>{t('staffReadBody')}</span>
      <Link
        href={localePath('/admin/ustaad', locale)}
        data-track="ustaad_staff_read_console"
        className="inline-flex min-h-11 items-center font-bold underline underline-offset-2 focus-visible:outline-3 focus-visible:outline-focus"
      >
        {t('staffReadConsole')}
      </Link>
      <StaffCityPicker />
    </p>
  );
}

/**
 * The city of the city lists (Jobs, Top posts, Discover tags) for a staff reader with more than one city (Q-U-STAFF2;
 * the API checks the code against their scope). Hidden for one-city staff.
 */
function StaffCityPicker() {
  const t = useTranslations('ustaad.shell');
  const locale = useLocale();
  const id = useId();
  const [cities, setCities] = useState<AdminCityDto[]>([]);
  const picked = useUstaadStaffCity();
  useEffect(() => {
    // The admin city picker's own hook is not reused: it needs the admin message namespaces (network pages load none).
    let live = true;
    void adminApi(locale, '/admin/scope/cities?permission=ustaad:read', AdminScopeCities).then((res) => {
      if (live && res.ok) setCities(res.data.cities);
    });
    return () => {
      live = false;
    };
  }, [locale]);
  if (cities.length < 2) return null;
  return (
    <span className="inline-flex items-center gap-2">
      <label htmlFor={id} className="font-bold">
        {t('staffCityLabel')}
      </label>
      <select
        id={id}
        value={picked ?? cities[0]?.code ?? ''}
        onChange={(e) => {
          setUstaadStaffCity(e.target.value);
          track('ustaad_staff_read_city', {});
        }}
        className="min-h-11 rounded-[8px] border border-input-border bg-surface px-3 text-sm text-ink focus-visible:outline-3 focus-visible:outline-focus"
      >
        {cities.map((c) => (
          <option key={c.code} value={c.code}>
            {locale === 'hi' ? (c.nameHi ?? c.name) : c.name}
          </option>
        ))}
      </select>
    </span>
  );
}
