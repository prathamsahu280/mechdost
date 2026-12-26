'use client';

import { ChevronLeft, Search } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { Switch } from '@/components/ui/switch';
import { useHashId } from '@/lib/admin-hash-target';
import { helpParts } from '@/lib/admin-settings-view';
import { track } from '@/lib/analytics';
import {
  SETTINGS_CATEGORIES,
  categoryFor,
  matchesQuery,
  type RiskReason,
  type SettingsCategory,
  type SettingsCategoryId,
} from '@/lib/admin-settings-registry';
import { SettingsCards } from './admin-ia/settings-cards';
import { TitleSwitch } from './admin-ia/title-switch';
import { PortalNavLink } from './portal-nav-link';
import { SETTINGS_AREAS } from './admin-ia/trees';
import { portalPrimary, portalQuiet } from './portal-styles';
import { StatusBadge, adminCard } from './admin-ui';

/**
 * Admin → Settings, the screen around the settings (design 2026-11-24, spec 08). Groups every setting into the
 * categories of `admin-settings-registry`, with a category list (select on phones, tabs on tablets, a side list on
 * wide screens), a search over names and descriptions, one row per setting (label, one-line help, current value, unit
 * and range), a sticky save bar with the unsaved count, Discard and a confirm step for risky changes.
 *
 * It owns no data: the demo and the API editors (`admin-settings.tsx`) hand in the items, the values being edited and
 * the save/discard actions, so each keeps its own validation and calls.
 */
export interface SettingItem {
  /** Unique; also the input's DOM id. */
  id: string;
  category: SettingsCategoryId;
  label: string;
  help: string;
  /** `phones`: a list of numbers typed as "+91…, +91…" (e.g. the WhatsApp AI test numbers). */
  kind: 'number' | 'switch' | 'phones';
  /** Text before the input (₹). */
  prefix?: string;
  /** Text after the input (minutes, days...). */
  unit?: string;
  /** The value being edited ('true' / 'false' for a switch). */
  value: string;
  /** The saved value in the same form; differs from `value` = an unsaved change. */
  saved: string;
  /** One line under the help: range, default. */
  hint: string;
  error?: string;
  /** Shown in an empty number input (a setting that may be left empty). */
  placeholder?: string;
  /** Small tag beside the hint: "Same in every city", "Custom value". Behind "More". */
  badges?: readonly string[];
  /** More of the same, behind "More" (where a city's value comes from). */
  extra?: ReactNode;
  /** The one line under the help, only when the saved value is not the default ("Changed, default: Off"), with its reset. */
  note?: ReactNode;
  /** Set when saving this edit needs a second look (computed by the editor from the typed value). */
  risk?: RiskReason | null;
}

export interface SettingsPanel {
  id: string;
  category: SettingsCategoryId;
  title: string;
  help: string;
  node: ReactNode;
}

export interface SettingsStatus {
  tone: 'ok' | 'error' | 'muted';
  text: string;
}

export interface WorkbenchProps {
  title: string;
  lead: string;
  /** Under the heading: the demo note, the city picker. */
  toolbar?: ReactNode;
  /** What the values apply to (all cities or one), beside the search. */
  scope?: ReactNode;
  /** Whether the choice of `scope` stands on this view (null = the list of categories). */
  scopeFor?: (category: SettingsCategoryId | null) => boolean;
  /** The person went to another view themselves. */
  onView?: (category: SettingsCategoryId | null) => void;
  headerActions?: ReactNode;
  items: readonly SettingItem[];
  panels: readonly SettingsPanel[];
  /** Replaces the settings while they load or fail to load. */
  placeholder?: ReactNode;
  onChange: (id: string, value: string) => void;
  onSave: () => void;
  onDiscard: () => void;
  busy: boolean;
  status: SettingsStatus | null;
  /** Ask to show and focus one item (the first invalid field); `n` makes a repeat request count. */
  focusRequest: { id: string; n: number } | null;
  /** Below the list: recent changes / audit link. */
  footer?: ReactNode;
  /**
   * The person may read but not save (no `settings:write`, audit batch B 2026-12-02): every field is disabled and the
   * save bar never opens; `readOnlyNote` says why once.
   */
  readOnly?: boolean;
  readOnlyNote?: string;
}

type Via = 'list' | 'select';

export function SettingsWorkbench(props: WorkbenchProps) {
  const { items, panels, onChange, onSave, onDiscard, busy, status, focusRequest } = props;
  const t = useTranslations('adminSettings');
  const p = useTranslations('portal');
  const locale = useLocale();
  const prefix = locale === 'hi' ? '/hi' : '';
  const baseId = useId();

  const visible = useMemo(
    () =>
      SETTINGS_CATEGORIES.filter(
        (c) => items.some((i) => i.category === c.id) || panels.some((x) => x.category === c.id),
      ),
    [items, panels],
  );
  const [query, setQuery] = useState('');
  const [pendingFocus, setPendingFocus] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const root = useRef<HTMLElement>(null);

  // The address says where one is (`?cat=orders`; without it the list of categories): a link, the header search, Back and
  // a refresh all land the same way.
  const cat = useSearchParams().get('cat');
  const loading = Boolean(props.placeholder);
  const activeId = categoryFor(
    cat,
    (loading ? SETTINGS_CATEGORIES : visible).map((c) => c.id),
  );
  const active = SETTINGS_CATEGORIES.find((c) => c.id === activeId);
  useEffect(() => {
    setQuery('');
  }, [cat]);

  // The header search links to one setting (`#api-setting-<key>`, founder 2026-12-06): open its category once the
  // settings have loaded; the admin frame then scrolls to it (`useHashTarget`).
  const wantedHash = useHashId();
  const hashDone = useRef<{ id: string } | null>(null);
  useEffect(() => {
    if (wantedHash === null || hashDone.current === wantedHash) return;
    const item = items.find((i) => i.id === wantedHash.id);
    if (!item) return;
    hashDone.current = wantedHash;
    setQuery('');
    if (item.category !== activeId) window.history.replaceState(null, '', `?cat=${item.category}#${item.id}`);
  }, [wantedHash, items, activeId]);

  const searching = query.trim() !== '';

  const matchItem = (i: SettingItem) => matchesQuery(`${i.label} ${i.help} ${i.hint} ${i.id}`, query);
  const matchPanel = (x: SettingsPanel) => matchesQuery(`${x.title} ${x.help}`, query);
  const shownItems = searching ? items.filter(matchItem) : items.filter((i) => i.category === activeId);
  const shownPanels = searching ? panels.filter(matchPanel) : panels.filter((x) => x.category === activeId);
  const resultCount = shownItems.length + shownPanels.length;

  const dirty = items.filter((i) => i.value !== i.saved);

  // The save bar appears with the first change, stays while saving and for a few seconds after a result (an error
  // stays until the next edit), and is gone otherwise: it never sits over the page with nothing to do.
  const [flash, setFlash] = useState(false);
  useEffect(() => {
    if (!status) {
      setFlash(false);
      return;
    }
    setFlash(true);
    if (status.tone === 'error') return;
    const timer = window.setTimeout(() => {
      setFlash(false);
    }, 5000);
    return () => {
      window.clearTimeout(timer);
    };
  }, [status]);
  const barOpen = !props.readOnly && (dirty.length > 0 || busy || flash);
  const risky = dirty.filter((i) => i.risk);
  const dirtyIn = (c: SettingsCategoryId) => dirty.filter((i) => i.category === c).length;

  // Search usage, counted once the person pauses typing (never the words).
  useEffect(() => {
    if (!searching) return;
    const timer = window.setTimeout(() => {
      track('admin_settings_search', { results: resultCount });
    }, 900);
    return () => {
      window.clearTimeout(timer);
    };
  }, [searching, resultCount, query]);

  // Leaving with unsaved edits asks first (browser prompt), as in any form.
  const hasUnsaved = items.some((i) => i.value !== i.saved);
  useEffect(() => {
    if (!hasUnsaved) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
    };
  }, [hasUnsaved]);

  // Show and focus a requested field (an invalid one after Save), whichever category it is in.
  useEffect(() => {
    if (!focusRequest) return;
    const item = items.find((i) => i.id === focusRequest.id);
    if (!item) return;
    setQuery('');
    if (item.category !== activeId) window.history.replaceState(null, '', `?cat=${item.category}`);
    setPendingFocus(item.id);
    // Only a new request moves focus, not every change of the items.
  }, [focusRequest]);
  useEffect(() => {
    if (!pendingFocus) return;
    const el = document.getElementById(pendingFocus);
    if (el) {
      el.focus();
      setPendingFocus(null);
    }
  }, [pendingFocus, activeId, query]);

  // Choosing is where the focus goes too: into the category, and back to its row in the list.
  const landOn = useRef<string | null>(null);
  useEffect(() => {
    const selector = landOn.current;
    if (!selector) return;
    landOn.current = null;
    root.current?.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true });
  }, [activeId]);

  /**
   * From the list a category is a step (Back returns to the list); between categories the address is replaced, so Back does
   * not walk through every one that was looked at.
   */
  function go(id: SettingsCategoryId | null, how: 'push' | 'replace', via?: Via) {
    setQuery('');
    props.onView?.(id);
    landOn.current = id ? '[data-settings-switch] button' : `[data-settings-category="${activeId ?? ''}"]`;
    const url = id ? `?cat=${id}` : window.location.pathname;
    if (how === 'push') window.history.pushState(null, '', url);
    else window.history.replaceState(null, '', url);
    window.scrollTo(0, 0);
    if (id && via) track('admin_settings_nav', { category: id, via });
  }

  function requestSave() {
    if (dirty.length === 0 || busy) return;
    if (risky.length > 0) setConfirming(true);
    else onSave();
  }

  return (
    <section ref={root} aria-labelledby={`${baseId}-title`} className="space-y-1">
      <div className="sr-only">
        <h2 id={`${baseId}-title`}>{props.title}</h2>
        <p>{props.lead}</p>
      </div>
      {props.headerActions}
      {props.toolbar}

      {/* One row: the way back, where one is, what it applies to and the search. */}
      <div data-settings-top className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {active ? (
          <>
            <a
              href={`${prefix}/admin/settings`}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey) return;
                e.preventDefault();
                go(null, 'push');
              }}
              className="press inline-flex min-h-11 items-center gap-1 rounded-button pr-2 text-sm font-bold text-accent-soft-text hover:underline focus-visible:outline-3 focus-visible:outline-focus"
            >
              <ChevronLeft aria-hidden="true" className="size-4 shrink-0" />
              {t('back_to_list')}
            </a>
            {/* A heading may not hold a menu’s box, so the role says it. */}
            <div role="heading" aria-level={3} data-settings-switch className="min-w-0">
              <TitleSwitch
                heading
                label={t('other_categories')}
                current={t(`cat_${active.id}`)}
                actions={visible
                  .filter((c) => c.id !== active.id)
                  .map((c) => ({
                    id: c.id,
                    label:
                      dirtyIn(c.id) > 0 ? `${t(`cat_${c.id}`)} (${String(dirtyIn(c.id))})` : t(`cat_${c.id}`),
                    onSelect: () => {
                      go(c.id, 'replace', 'select');
                    },
                  }))}
              />
            </div>
          </>
        ) : null}
        {props.scope && props.scopeFor?.(activeId) ? props.scope : null}
        <label htmlFor={`${baseId}-search`} className="sr-only">
          {t('search_label')}
        </label>
        <div className="relative min-w-0 flex-1 basis-48">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted"
          />
          <input
            id={`${baseId}-search`}
            type="search"
            value={query}
            autoComplete="off"
            spellCheck={false}
            placeholder={t('search_placeholder')}
            onChange={(e) => {
              setQuery(e.target.value);
            }}
            className="min-h-11 w-full rounded-input border border-input-border bg-surface pr-3 pl-10 text-[15px] text-ink placeholder:text-muted"
          />
        </div>
      </div>

      <div className="min-w-0 space-y-4">
        {props.placeholder}
        {searching ? (
          <p role="status" className="text-sm font-bold text-ink">
            {resultCount === 0
              ? t.rich('search_none', {
                  query: query.trim(),
                  q: (chunks) => <span data-user-content>{chunks}</span>,
                })
              : t('search_results', { count: resultCount })}
          </p>
        ) : null}
        {props.readOnly && props.readOnlyNote ? (
          <p role="note" className="rounded-tile bg-pill px-4 py-3 text-sm text-ink">
            {props.readOnlyNote}
          </p>
        ) : null}
        {!searching && !active ? (
          loading ? null : (
            <CategoryList
              categories={visible}
              dirtyIn={dirtyIn}
              onOpen={(id) => {
                go(id, 'push', 'list');
              }}
            />
          )
        ) : loading ? null : (
          <fieldset disabled={props.readOnly === true} className="m-0 min-w-0 border-0 p-0">
            <Rows
              items={shownItems}
              panels={shownPanels}
              grouped={searching}
              onChange={onChange}
              baseId={baseId}
            />
          </fieldset>
        )}
        {!searching && active?.link ? (
          <PortalNavLink
            href={`${prefix}/admin/${active.link.section}`}
            className="mr-4 inline-flex min-h-11 items-center text-sm font-bold text-accent-soft-text underline-offset-4 hover:underline"
          >
            {t(`link_${active.link.section}`)}
          </PortalNavLink>
        ) : null}
        {props.footer}
      </div>

      <div
        aria-hidden="true"
        className={`transition-[height] duration-200 motion-reduce:transition-none ${barOpen ? 'h-32 tab:h-24' : 'h-0'}`}
      />
      <div className="sticky bottom-[calc(84px+env(safe-area-inset-bottom))] z-30 h-0 nav:bottom-4">
        <div
          role="group"
          aria-label={t('bar_label')}
          className={`absolute inset-x-0 bottom-0 flex flex-wrap items-center gap-3 rounded-card border border-line-card bg-surface px-4 py-3 shadow-float min-[1200px]:left-[246px] transition-[opacity,transform,visibility] duration-200 motion-reduce:transition-none ${
            barOpen
              ? 'visible translate-y-0 opacity-100'
              : 'pointer-events-none invisible translate-y-4 opacity-0'
          }`}
        >
          <p
            role="status"
            className={`min-w-0 basis-full text-sm font-bold tab:flex-1 tab:basis-0 ${
              dirty.length > 0 && status?.tone !== 'error'
                ? 'text-ink'
                : status?.tone === 'error'
                  ? 'text-error'
                  : 'text-success'
            }`}
          >
            {dirty.length > 0 && status?.tone !== 'error'
              ? t('bar_dirty', { count: dirty.length })
              : (status?.text ?? '')}
          </p>
          <button
            type="button"
            disabled={dirty.length === 0 || busy}
            onClick={() => {
              track('admin_settings_discard', { fields: dirty.length });
              onDiscard();
            }}
            className={`${portalQuiet} flex-1 tab:flex-none`}
          >
            {t('bar_discard')}
          </button>
          <button
            type="button"
            disabled={dirty.length === 0 || busy}
            onClick={requestSave}
            className={`${portalPrimary} flex-1 tab:flex-none`}
          >
            {busy ? p('api_common_saving') : p('site_save')}
          </button>
        </div>
      </div>

      <ConfirmRisky
        open={confirming}
        risky={risky}
        onCancel={() => {
          track('admin_settings_confirm', { outcome: 'cancelled', risky: risky.length });
          setConfirming(false);
        }}
        onConfirm={() => {
          track('admin_settings_confirm', { outcome: 'saved', risky: risky.length });
          setConfirming(false);
          onSave();
        }}
      />
    </section>
  );
}

/** Settings without a category: only the categories, under their four areas, each with one sentence. */
function CategoryList({
  categories,
  dirtyIn,
  onOpen,
}: {
  categories: readonly SettingsCategory[];
  dirtyIn: (id: SettingsCategoryId) => number;
  onOpen: (id: SettingsCategoryId) => void;
}) {
  const t = useTranslations('adminSettings');
  const shell = useTranslations('adminShell');
  const baseId = useId();
  return (
    <nav aria-label={t('nav_label')} className={`${adminCard} !mt-3 !p-2`}>
      <div className="grid gap-x-6 gap-y-2 tab:grid-cols-2">
        {SETTINGS_AREAS.map((area) => {
          const inArea = categories.filter((c) => area.categories.includes(c.id));
          if (inArea.length === 0) return null;
          return (
            <div key={area.id} className="min-w-0">
              <h3 id={`${baseId}-${area.id}`} className="px-2 text-xs font-bold text-muted">
                {shell(`area_${area.id}`)}
              </h3>
              <ul aria-labelledby={`${baseId}-${area.id}`}>
                {inArea.map((c) => (
                  <li key={c.id}>
                    <a
                      href={`?cat=${c.id}`}
                      data-settings-category={c.id}
                      onClick={(e) => {
                        if (e.metaKey || e.ctrlKey || e.shiftKey) return;
                        e.preventDefault();
                        onOpen(c.id);
                      }}
                      className="press flex min-h-11 items-center gap-3 rounded-button px-2 hover:bg-pill focus-visible:outline-3 focus-visible:outline-focus"
                    >
                      <c.icon aria-hidden="true" className="size-5 shrink-0 text-accent-soft-text" />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-bold text-ink">{t(`cat_${c.id}`)}</span>
                        <span className="block text-[13px] leading-[18px] text-muted">
                          {t(`cat_${c.id}_help`)}
                        </span>
                      </span>
                      {dirtyIn(c.id) > 0 ? (
                        <StatusBadge tone="warning">{t('bar_dirty', { count: dirtyIn(c.id) })}</StatusBadge>
                      ) : null}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </nav>
  );
}

function Rows({
  items,
  panels,
  grouped,
  onChange,
  baseId,
}: {
  items: readonly SettingItem[];
  panels: readonly SettingsPanel[];
  /** Search results: a small heading per category. */
  grouped: boolean;
  onChange: (id: string, value: string) => void;
  baseId: string;
}) {
  const t = useTranslations('adminSettings');
  const order = SETTINGS_CATEGORIES.filter(
    (c) => items.some((i) => i.category === c.id) || panels.some((x) => x.category === c.id),
  );
  if (order.length === 0) {
    return (
      <div className={`${adminCard} text-center`}>
        <p className="text-sm text-muted">{t('empty')}</p>
      </div>
    );
  }
  return (
    <>
      {order.map((c) => {
        const own = items.filter((i) => i.category === c.id);
        return (
          <div key={c.id} className="space-y-4">
            {grouped ? (
              <h3 className="flex items-center gap-2 font-heading text-base font-extrabold text-ink">
                <c.icon aria-hidden="true" className="size-5 shrink-0 text-accent-soft-text" />
                {t(`cat_${c.id}`)}
              </h3>
            ) : null}
            {own.length > 0 ? (
              <SettingsCards
                items={own}
                renderRow={(item) => <Row key={item.id} item={item} onChange={onChange} baseId={baseId} />}
              />
            ) : null}
            {panels
              .filter((x) => x.category === c.id)
              .map((x) => (
                <div key={x.id}>{x.node}</div>
              ))}
          </div>
        );
      })}
    </>
  );
}

function Row({
  item,
  onChange,
  baseId,
}: {
  item: SettingItem;
  onChange: (id: string, value: string) => void;
  baseId: string;
}) {
  const t = useTranslations('adminSettings');
  const unsaved = item.value !== item.saved;
  const [more, setMore] = useState(false);
  const labelId = `${baseId}-${item.id}-label`;
  const helpId = `${baseId}-${item.id}-help`;
  const moreId = `${baseId}-${item.id}-more`;
  const errorId = `${baseId}-${item.id}-error`;
  // A reader hears the folded facts too (range, default): a hidden element still describes.
  const describedBy = `${helpId} ${moreId}${item.error ? ` ${errorId}` : ''}`;
  const [sentence, rest] = helpParts(item.help);
  return (
    <li
      data-setting-row
      className="grid gap-2 py-3 tab:grid-cols-[minmax(0,1fr)_auto] tab:items-center tab:gap-6"
    >
      <div className="min-w-0">
        <label id={labelId} htmlFor={item.id} className="text-[15px] font-bold text-ink">
          {item.label}
        </label>
        {/* Whole when it fits two lines; a longer one is cut after the second, shown whole by "More" and read out in full.
            A long help therefore starts with a short sentence of its own, so no number is ever cut (audit 2026-12-26). */}
        <p data-ia-keep className="flex items-end gap-1 text-sm text-muted">
          <span id={helpId} className={more ? 'min-w-0' : 'line-clamp-2 min-w-0'}>
            {sentence}
          </span>
          <button
            type="button"
            aria-expanded={more}
            aria-controls={moreId}
            aria-describedby={labelId}
            onClick={() => {
              setMore((v) => !v);
            }}
            // The settings are disabled for a reader without the right to save; reading more is not saving.
            className="inline-flex min-h-6 shrink-0 items-center rounded-button px-1 text-xs font-bold text-accent-soft-text underline underline-offset-4 focus-visible:outline-3 focus-visible:outline-focus"
          >
            {t(more ? 'less' : 'more')}
          </button>
        </p>
        {item.note ? (
          <p className="mt-1 flex flex-wrap items-center gap-2 text-xs font-bold text-ink">{item.note}</p>
        ) : null}
        {unsaved ? (
          <p className="mt-1">
            <StatusBadge tone="warning">{t('unsaved')}</StatusBadge>
          </p>
        ) : null}
        <div id={moreId} hidden={!more} className="mt-1 space-y-1 text-xs text-muted">
          {rest ? (
            <p data-ia-keep className="text-sm">
              {rest}
            </p>
          ) : null}
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>{item.hint}</span>
            {item.badges?.map((b) => (
              <span key={b} className="rounded-pill bg-pill px-2 py-0.5 font-bold text-ink">
                {b}
              </span>
            ))}
          </p>
          {item.extra}
        </div>
        {item.error ? (
          <p id={errorId} className="mt-1 text-xs font-bold text-error">
            {item.error}
          </p>
        ) : null}
      </div>
      <div>
        {item.kind === 'switch' ? (
          <Switch
            id={item.id}
            checked={item.value === 'true'}
            describedBy={describedBy}
            onText={t('on')}
            offText={t('off')}
            onChange={(v) => {
              onChange(item.id, v ? 'true' : 'false');
            }}
          />
        ) : item.kind === 'phones' ? (
          <input
            id={item.id}
            type="text"
            name={item.id}
            // Full keyboard: phone keypads have no comma (a11y review 2026-12-06).
            inputMode="text"
            autoComplete="off"
            spellCheck={false}
            value={item.value}
            placeholder={item.placeholder}
            aria-invalid={item.error ? true : undefined}
            aria-describedby={describedBy}
            onChange={(e) => {
              // Kept as typed: the parser explains what is wrong instead of silently dropping characters.
              onChange(item.id, e.target.value);
            }}
            className="min-h-11 w-full scroll-mb-32 rounded-input border border-input-border bg-surface px-3 tabular-nums text-[15px] font-bold text-ink aria-[invalid=true]:border-error tab:w-72"
          />
        ) : (
          <div
            data-focus-host
            className="flex min-h-11 w-fit items-center gap-2 rounded-input border border-input-border bg-surface px-3 has-[[aria-invalid=true]]:border-error has-[input:focus-visible]:border-[var(--color-focus-field)]"
          >
            {item.prefix ? (
              <span aria-hidden="true" className="text-sm font-bold text-muted">
                {item.prefix}
              </span>
            ) : null}
            <input
              id={item.id}
              inputMode="numeric"
              autoComplete="off"
              spellCheck={false}
              value={item.value}
              placeholder={item.placeholder}
              aria-invalid={item.error ? true : undefined}
              aria-describedby={describedBy}
              onChange={(e) => {
                onChange(item.id, e.target.value.replace(/\D/g, ''));
              }}
              style={{ borderRadius: 0 }}
              className="min-h-10 w-24 scroll-mb-32 bg-transparent text-right tabular-nums text-[15px] font-bold text-ink focus-visible:outline-none"
            />
            {item.unit ? <span className="text-sm text-muted">{item.unit}</span> : null}
          </div>
        )}
      </div>
    </li>
  );
}

/** The risky edits of one save, each with the reason it needs a second look. */
function ConfirmRisky({
  open,
  risky,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  risky: readonly SettingItem[];
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const t = useTranslations('adminSettings');
  return (
    <ConfirmDialog
      open={open}
      title={t('confirm_title')}
      lead={t('confirm_lead')}
      confirmLabel={t('confirm_save')}
      backLabel={t('confirm_back')}
      onCancel={onCancel}
      onConfirm={onConfirm}
    >
      <ul className="space-y-2">
        {risky.map((item) =>
          item.risk ? (
            <li key={item.id} className="rounded-tile bg-warning-bg p-3 text-sm text-warning">
              <span className="font-bold">{item.label}</span>
              <span className="block">{t(item.risk)}</span>
            </li>
          ) : null,
        )}
      </ul>
    </ConfirmDialog>
  );
}

/**
 * One native `<dialog>` (focus trapped, Escape closes, focus returns to the button that opened it): a title, a line,
 * optional detail, "Go back" and the confirming button. Never stacked; the settings screen has only this one.
 */
export function ConfirmDialog({
  open,
  title,
  lead,
  confirmLabel,
  backLabel,
  onCancel,
  onConfirm,
  children,
}: {
  open: boolean;
  title: string;
  lead: string;
  confirmLabel: string;
  backLabel: string;
  onCancel: () => void;
  onConfirm: () => void;
  children?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
      className="m-auto w-[min(92vw,30rem)] rounded-card bg-surface p-0 text-ink shadow-dialog backdrop:bg-black/60"
    >
      <div className="space-y-4 p-5">
        <h3 id={titleId} className="font-heading text-lg font-extrabold">
          {title}
        </h3>
        <p className="text-sm text-muted">{lead}</p>
        {children}
        <div className="flex flex-wrap justify-end gap-3">
          <button type="button" onClick={onCancel} className={portalQuiet}>
            {backLabel}
          </button>
          <button type="button" onClick={onConfirm} className={portalPrimary}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}
