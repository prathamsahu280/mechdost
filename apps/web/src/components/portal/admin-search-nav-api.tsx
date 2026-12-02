'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useState, type SyntheticEvent } from 'react';
import { AdminSearchNav, AdminSearchNavSaved } from '@mechdost/shared/admin-config-api';
import { SITE_DESTINATIONS, isSiteDestinationId } from '@mechdost/shared/site-nav';
import {
  cleanSearchNavOverrides,
  readSearchNavOverrides,
  type SearchNavCustom,
  type SearchNavEntryOverride,
  type SearchNavOverrides,
  type SearchNavProblem,
} from '@mechdost/shared/site-nav-overrides';
import { adminApi } from '@/lib/admin-api';
import { track } from '@/lib/analytics';
import { commonErrorKey, type CommonErrorKey } from '@/lib/api-error-key';
import { adminCard } from './admin-ui';
import { LoadState } from './admin-site-api';
import { portalField, portalPrimary, portalQuiet } from './portal-styles';

/**
 * Admin → Layout → "Search: pages and features" (founder 2026-12-02; hard rule 8): which of the site's pages the
 * header search offers, their names in English and Hindi, extra search words, and the admin's own links inside the
 * site. One document, compare-and-set, live within a minute (the website's cache tag `site-layout`). Real sign-in only.
 */
type Status = 'idle' | 'busy' | 'saved' | CommonErrorKey | SearchNavProblem;
const PROBLEMS: readonly SearchNavProblem[] = [
  'shape',
  'too_many',
  'custom_id',
  'custom_duplicate',
  'custom_href',
  'custom_title',
];
const isProblem = (v: string): v is SearchNavProblem => PROBLEMS.some((x) => x === v);

const words = (s: string): string[] =>
  s
    .split(/[,،]/u)
    .map((w) => w.trim())
    .filter(Boolean);

export function SearchNavApi() {
  const locale = useLocale();
  const [view, setView] = useState<{ value: SearchNavOverrides; version: number | null } | null>(null);
  const [error, setError] = useState<CommonErrorKey | null>(null);

  const load = useCallback(async () => {
    const res = await adminApi(locale, '/admin/site/search-destinations', AdminSearchNav);
    if (!res.ok) {
      setError(commonErrorKey(res.code));
      return;
    }
    setError(null);
    setView({ value: readSearchNavOverrides(res.data.value), version: res.data.version });
  }, [locale]);

  useEffect(() => {
    void load();
  }, [load]);

  return view ? (
    <SearchNavForm key={String(view.version)} view={view} onChanged={load} />
  ) : (
    <LoadState
      error={error}
      onRetry={() => {
        setError(null);
        void load();
      }}
    />
  );
}

function SearchNavForm({
  view,
  onChanged,
}: {
  view: { value: SearchNavOverrides; version: number | null };
  onChanged: () => Promise<void>;
}) {
  const t = useTranslations('adminSearchNav');
  const s = useTranslations('siteSearch');
  const p = useTranslations('portal');
  const locale = useLocale();
  const [entries, setEntries] = useState<Record<string, SearchNavEntryOverride>>(view.value.entries);
  const [custom, setCustom] = useState<SearchNavCustom[]>(view.value.custom);
  // Keyword fields keep what is typed (commas and all) and are split only on save.
  const [kw, setKw] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      Object.entries(view.value.entries).map(([id, e]) => [id, (e.keywords ?? []).join(', ')]),
    ),
  );
  const [customKw, setCustomKw] = useState<string[]>(() =>
    view.value.custom.map((c) => c.keywords.join(', ')),
  );
  const [status, setStatus] = useState<Status>('idle');

  const patch = (id: string, change: Partial<SearchNavEntryOverride>) => {
    setStatus('idle');
    setEntries((all) => ({ ...all, [id]: { ...all[id], ...change } }));
  };
  const patchCustom = (i: number, change: Partial<SearchNavCustom>) => {
    setStatus('idle');
    setCustom((all) => all.map((c, j) => (j === i ? { ...c, ...change } : c)));
  };

  async function onSubmit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const checked = cleanSearchNavOverrides({
      entries: Object.fromEntries(
        SITE_DESTINATIONS.map((d) => [d.id, { ...entries[d.id], keywords: words(kw[d.id] ?? '') }]),
      ),
      custom: custom.map((c, i) => ({ ...c, keywords: words(customKw[i] ?? '') })),
    });
    if (!checked.ok) {
      setStatus(checked.problem);
      return;
    }
    setStatus('busy');
    const res = await adminApi(locale, '/admin/site/search-destinations', AdminSearchNavSaved, {
      method: 'PUT',
      body: { value: checked.value, version: view.version },
    });
    if (!res.ok) {
      const problem =
        typeof res.details === 'object' && res.details !== null && 'problem' in res.details
          ? String(res.details.problem)
          : '';
      setStatus(isProblem(problem) ? problem : commonErrorKey(res.code));
      return;
    }
    setStatus('saved');
    track('admin_site_change', {
      area: 'search_nav',
      action: 'publish',
      fields: Object.keys(checked.value.entries).length + checked.value.custom.length,
    });
    await onChanged();
  }

  const message =
    status === 'idle' || status === 'busy'
      ? ''
      : status === 'saved'
        ? t('saved')
        : isProblem(status)
          ? t(`problem_${status}`)
          : p(status);

  return (
    <form
      onSubmit={(e) => {
        void onSubmit(e);
      }}
      className={`${adminCard} space-y-6`}
      aria-labelledby="search-nav-title"
      noValidate
    >
      <div>
        <h2 id="search-nav-title" className="font-heading text-base font-extrabold text-ink">
          {t('title')}
        </h2>
        <p className="mt-1 text-sm text-muted">{t('lead')}</p>
      </div>

      <fieldset>
        <legend className="text-sm font-bold text-ink">{t('builtIn')}</legend>
        <ul className="mt-2 divide-y divide-line rounded-tile border border-line-card">
          {SITE_DESTINATIONS.map((d) => {
            const e = entries[d.id] ?? {};
            const title = isSiteDestinationId(d.id) ? s(`dest_${d.id}`) : d.id;
            return (
              <li key={d.id}>
                <details className="group">
                  <summary className="flex min-h-12 cursor-pointer items-center gap-3 px-4 py-2 text-sm">
                    <span className="min-w-0 flex-1 font-bold text-ink">{title}</span>
                    {e.hidden ? (
                      <span className="rounded-pill bg-pill px-2 py-0.5 text-xs font-bold text-muted">
                        {t('hiddenTag')}
                      </span>
                    ) : null}
                  </summary>
                  <div className="grid gap-3 px-4 pb-4 tab:grid-cols-2">
                    <label className="flex min-h-11 items-center gap-2 text-sm font-bold text-ink tab:col-span-2">
                      <input
                        type="checkbox"
                        checked={e.hidden !== true}
                        onChange={(ev) => {
                          patch(d.id, { hidden: !ev.target.checked });
                        }}
                        className="size-5 accent-[var(--color-accent)]"
                      />
                      {t('shown')}
                    </label>
                    <label className="text-sm font-bold text-ink">
                      {t('titleEn')}
                      <input
                        className={portalField}
                        maxLength={60}
                        value={e.titleEn ?? ''}
                        placeholder={locale === 'en' ? t('titleDefault', { title }) : ''}
                        onChange={(ev) => {
                          patch(d.id, { titleEn: ev.target.value });
                        }}
                      />
                    </label>
                    <label className="text-sm font-bold text-ink">
                      {t('titleHi')}
                      <input
                        className={portalField}
                        maxLength={60}
                        lang="hi"
                        value={e.titleHi ?? ''}
                        placeholder={locale === 'hi' ? t('titleDefault', { title }) : ''}
                        onChange={(ev) => {
                          patch(d.id, { titleHi: ev.target.value });
                        }}
                      />
                    </label>
                    <label className="text-sm font-bold text-ink tab:col-span-2">
                      {t('keywords')}
                      <input
                        className={portalField}
                        value={kw[d.id] ?? ''}
                        aria-describedby={`kw-help-${d.id}`}
                        onChange={(ev) => {
                          setStatus('idle');
                          setKw((all) => ({ ...all, [d.id]: ev.target.value }));
                        }}
                      />
                      <span id={`kw-help-${d.id}`} className="mt-1 block text-xs font-normal text-muted">
                        {t('keywordsHelp')}
                      </span>
                    </label>
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
      </fieldset>

      <fieldset>
        <legend className="text-sm font-bold text-ink">{t('custom')}</legend>
        {custom.length === 0 ? <p className="mt-2 text-sm text-muted">{t('customEmpty')}</p> : null}
        <ul className="mt-2 space-y-3">
          {custom.map((c, i) => (
            <li key={i} className="grid gap-3 rounded-tile border border-line-card p-4 tab:grid-cols-2">
              <label className="text-sm font-bold text-ink">
                {t('customId')}
                <input
                  className={portalField}
                  maxLength={31}
                  value={c.id}
                  onChange={(ev) => {
                    patchCustom(i, { id: ev.target.value });
                  }}
                />
              </label>
              <label className="text-sm font-bold text-ink">
                {t('customPath')}
                <input
                  className={portalField}
                  maxLength={200}
                  value={c.href}
                  inputMode="url"
                  onChange={(ev) => {
                    patchCustom(i, { href: ev.target.value });
                  }}
                />
              </label>
              <label className="text-sm font-bold text-ink">
                {t('titleEn')}
                <input
                  className={portalField}
                  maxLength={60}
                  value={c.titleEn}
                  onChange={(ev) => {
                    patchCustom(i, { titleEn: ev.target.value });
                  }}
                />
              </label>
              <label className="text-sm font-bold text-ink">
                {t('titleHi')}
                <input
                  className={portalField}
                  maxLength={60}
                  lang="hi"
                  value={c.titleHi}
                  onChange={(ev) => {
                    patchCustom(i, { titleHi: ev.target.value });
                  }}
                />
              </label>
              <label className="text-sm font-bold text-ink tab:col-span-2">
                {t('keywords')}
                <input
                  className={portalField}
                  value={customKw[i] ?? ''}
                  onChange={(ev) => {
                    setStatus('idle');
                    setCustomKw((all) => all.map((k, j) => (j === i ? ev.target.value : k)));
                  }}
                />
              </label>
              <div className="tab:col-span-2">
                <button
                  type="button"
                  className={portalQuiet}
                  onClick={() => {
                    setStatus('idle');
                    setCustom((all) => all.filter((_, j) => j !== i));
                    setCustomKw((all) => all.filter((_, j) => j !== i));
                  }}
                >
                  {t('customRemove')}
                </button>
              </div>
            </li>
          ))}
        </ul>
        {custom.length < 20 ? (
          <button
            type="button"
            className={`${portalQuiet} mt-3`}
            data-track="admin_search_nav_add"
            onClick={() => {
              setStatus('idle');
              setCustom((all) => [...all, { id: '', href: '/', titleEn: '', titleHi: '', keywords: [] }]);
              setCustomKw((all) => [...all, '']);
            }}
          >
            {t('customAdd')}
          </button>
        ) : null}
      </fieldset>

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className={portalPrimary} disabled={status === 'busy'}>
          {t('save')}
        </button>
        <p
          role="status"
          className={`text-sm font-bold ${status === 'saved' ? 'text-success' : 'text-error'}`}
        >
          {message}
        </p>
      </div>
    </form>
  );
}
