'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import type { Permission } from '@mechdost/shared/rbac';
import {
  AdminScopeCities,
  type AdminCityDto,
  type AdminScopeCitiesDto,
} from '@mechdost/shared/admin-config-api';
import { adminApi } from '@/lib/admin-api';
import { portalField, portalFieldBare } from './portal-styles';
import { adminCard } from './admin-ui';

/** The scope could not be read: no cities to offer, and the screens load as before (the API still decides). */
const SCOPE_UNKNOWN: AdminScopeCitiesDto = { all: true, cities: [] };

/**
 * The cities a staff member may act on for `permission` (`GET /admin/scope/cities`, audit batch B 2026-12-02), or
 * `null` while loading. Every city picker of the console uses it, so it lists the role's own cities.
 */
export function useScopeCities(permission: Permission, enabled = true): AdminScopeCitiesDto | null {
  const locale = useLocale();
  const [scope, setScope] = useState<AdminScopeCitiesDto | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    void adminApi(locale, `/admin/scope/cities?permission=${permission}`, AdminScopeCities).then((res) => {
      // On failure the screens go on as before (the all-cities values) and show the API's own error with a retry,
      // instead of waiting forever for the scope (no picker: it has no cities).
      if (live) setScope(res.ok ? res.data : SCOPE_UNKNOWN);
    });
    return () => {
      live = false;
    };
  }, [locale, permission, enabled]);
  return scope;
}

/** The city name in the page's language. */
export const cityLabel = (c: AdminCityDto, locale: string) =>
  locale === 'hi' ? (c.nameHi ?? c.name) : c.name;

/**
 * "All cities" or one city, for the admin screens that can hold a value per city (design 2026-11-15 item 7; spec 15).
 * Lists only the cities this staff member may act on for `permission` (default `settings:write`): an all-cities grant
 * also gets "All cities"; a city-scoped one (city manager) gets its own cities only and starts on the first, so it
 * never lands on a choice the API refuses. `value` is the city code, '' = all cities.
 */
export function CityPicker({
  id,
  value,
  onChange,
  permission = 'settings:write',
  scope: given,
  allowAll = true,
  bare = false,
}: {
  id: string;
  value: string;
  onChange: (code: string) => void;
  permission?: Permission;
  /** The screen already loaded the scope (it waits for it before its first call); `null` = still loading. */
  scope?: AdminScopeCitiesDto | null;
  /** False for values that exist per city only (roadside settings): no "All cities" choice. */
  allowAll?: boolean;
  /** In a toolbar: the choice without a card of its own, its label beside it. */
  bare?: boolean;
}) {
  const t = useTranslations('adminTier2');
  const locale = useLocale();
  const own = useScopeCities(permission, given === undefined);
  const scope = given === undefined ? own : given;
  const first = scope?.cities[0]?.code;
  const offerAll = allowAll && scope?.all === true;
  const mustPick = scope !== null && !offerAll && value === '' && first !== undefined;
  useEffect(() => {
    if (mustPick) onChange(first);
  }, [mustPick, first, onChange]);
  if (!scope || scope.cities.length === 0) return null;
  return (
    <div className={bare ? 'flex items-center gap-2' : adminCard}>
      <label htmlFor={id} className="shrink-0 text-sm font-bold text-ink">
        {t('city_label')}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
        }}
        className={bare ? `${portalFieldBare} max-w-56` : `${portalField} mt-1 w-56`}
      >
        {offerAll ? <option value="">{t('city_all')}</option> : null}
        {scope.cities.map((c) => (
          <option key={c.code} value={c.code}>
            {cityLabel(c, locale)}
          </option>
        ))}
      </select>
    </div>
  );
}
