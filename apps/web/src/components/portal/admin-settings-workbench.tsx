'use client';

import { Search } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { Fragment, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { Switch } from '@/components/ui/switch';
import { useHashId } from '@/lib/admin-hash-target';
import { track } from '@/lib/analytics';
import {
  SETTINGS_CATEGORIES,
  matchesQuery,
  type RiskReason,
  type SettingsCategory,
  type SettingsCategoryId,
} from '@/lib/admin-settings-registry';
import { SettingsCards } from './admin-ia/settings-cards';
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
  /** Small tag beside the hint: "Same in every city", "Custom value". */
  badges?: readonly string[];
  /** Extra row content (the city override line with its reset button). */
  extra?: ReactNode;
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

type Via = 'list' | 'select' | 'search';

export function SettingsWorkbench(props: WorkbenchProps) {
  const { items, panels, onChange, onSave, onDiscard, busy, status, focusRequest } = props;
  const t = useTranslations('adminSettings');
  const p = useTranslations('portal');
  const locale = useLocale();
  const prefix = locale === 'hi' ? '/hi' : '';
  const baseId = useId();
  const shell = useTranslations('adminShell');

  const visible = useMemo(
    () =>
      SETTINGS_CATEGORIES.filter(
        (c) => items.some((i) => i.category === c.id) || panels.some((x) => x.category === c.id),
      ),
    [items, panels],
  );
  const [chosen, setChosen] = useState<SettingsCategoryId | null>(null);
  const [query, setQuery] = useState('');
  const [pendingFocus, setPendingFocus] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  // `?cat=orders` opens that category once it exists (the API's settings arrive after the first paint), and again when the
  // search names another one while Settings is open.
  const wantedCat = useSearchParams().get('cat');
  const deepLink = useRef<string | null>(null);
  useEffect(() => {
    if (wantedCat === null || deepLink.current === wantedCat) return;
    const found = visible.find((c) => c.id === wantedCat);
    if (found) {
      deepLink.current = wantedCat;
      setQuery('');
      setChosen(found.id);
    }
  }, [visible, wantedCat]);

  // The header search links to one setting (`#api-setting-<key>`, founder 2026-12-06): open its category once the
  // settings have loaded; the admin frame then scrolls to it (`useHashTarget`).
  const wantedHash = useHashId();
  const hashDone = useRef<{ id: string } | null>(null);
  useEffect(() => {
    if (wantedHash === null || hashDone.current === wantedHash) return;
    const item = items.find((i) => i.id === wantedHash.id);
    if (!item) return;
    hashDone.current = wantedHash;
    deepLink.current = item.category;
    setQuery('');
    setChosen(item.category);
  }, [wantedHash, items]);

  const active = visible.find((c) => c.id === chosen)?.id ?? visible[0]?.id ?? null;
  const searching = query.trim() !== '';

  const matchItem = (i: SettingItem) => matchesQuery(`${i.label} ${i.help} ${i.hint} ${i.id}`, query);
  const matchPanel = (x: SettingsPanel) => matchesQuery(`${x.title} ${x.help}`, query);
  const shownItems = searching ? items.filter(matchItem) : items.filter((i) => i.category === active);
  const shownPanels = searching ? panels.filter(matchPanel) : panels.filter((x) => x.category === active);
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
  const hits = (c: SettingsCategoryId) =>
    items.filter((i) => i.category === c && matchItem(i)).length +
    panels.filter((x) => x.category === c && matchPanel(x)).length;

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
    setChosen(item.category);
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
  }, [pendingFocus, active, query]);

  function pick(id: SettingsCategoryId, via: Via) {
    deepLink.current = id;
    setQuery('');
    setChosen(id);
    // The address keeps the category (a refresh or a shared link opens it) without a navigation.
    try {
      window.history.replaceState(null, '', `?cat=${id}`);
    } catch {
      // The address bar is a convenience only.
    }
    track('admin_settings_nav', { category: id, via });
  }

  function requestSave() {
    if (dirty.length === 0 || busy) return;
    if (risky.length > 0) setConfirming(true);
    else onSave();
  }

  return (
    <section aria-labelledby={`${baseId}-title`} className="space-y-4">
      <div className="sr-only">
        <h2 id={`${baseId}-title`}>{props.title}</h2>
        <p>{props.lead}</p>
      </div>
      {props.headerActions}
      {props.toolbar}

      <div className="grid gap-4">
        <div className="min-w-0 space-y-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {props.scope}
            <label htmlFor={`${baseId}-search`} className="sr-only">
              {t('search_label')}
            </label>
            <div className="relative min-w-0 flex-1 basis-56">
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

          <div className="tab:hidden">
            <label htmlFor={`${baseId}-cat`} className="sr-only">
              {t('nav_select')}
            </label>
            <select
              id={`${baseId}-cat`}
              value={searching ? '' : (active ?? '')}
              onChange={(e) => {
                const id = visible.find((c) => c.id === e.target.value)?.id;
                if (id) pick(id, 'select');
              }}
              className="min-h-11 w-full rounded-input border border-input-border bg-surface px-3 text-[15px] font-bold text-ink"
            >
              {searching ? <option value="">{t('search_results', { count: resultCount })}</option> : null}
              {visible.map((c) => (
                <option key={c.id} value={c.id}>
                  {t(`cat_${c.id}`)}
                  {dirtyIn(c.id) > 0 ? ` (${String(dirtyIn(c.id))})` : ''}
                </option>
              ))}
            </select>
          </div>

          <nav aria-label={t('nav_label')} className="hidden max-w-full min-w-0 tab:block">
            {/* From 1200 px a row per area with its name in front, so the names stand under each other. */}
            <div className="no-scrollbar relative flex gap-2 overflow-x-auto pb-1 min-[1200px]:grid min-[1200px]:grid-cols-[auto_minmax(0,1fr)] min-[1200px]:gap-x-3 min-[1200px]:gap-y-1 min-[1200px]:overflow-visible min-[1200px]:pb-0">
              {SETTINGS_AREAS.map((area) => {
                const inArea = visible.filter((c) => area.categories.includes(c.id));
                if (inArea.length === 0) return null;
                return (
                  <Fragment key={area.id}>
                    <span
                      id={`${baseId}-area-${area.id}`}
                      className="sr-only text-xs font-bold text-muted min-[1200px]:not-sr-only min-[1200px]:leading-11 min-[1200px]:pointer-fine:leading-8"
                    >
                      {shell(`area_${area.id}`)}
                    </span>
                    <ul
                      aria-labelledby={`${baseId}-area-${area.id}`}
                      className="flex shrink-0 gap-2 min-[1200px]:shrink min-[1200px]:flex-wrap min-[1200px]:gap-1"
                    >
                      {inArea.map((c) => (
                        <li key={c.id} className="shrink-0">
                          <button
                            type="button"
                            aria-current={!searching && c.id === active ? 'true' : undefined}
                            onClick={() => {
                              pick(c.id, 'list');
                            }}
                            className={`press flex min-h-11 items-center gap-2 rounded-button px-5 text-left text-sm font-bold whitespace-nowrap focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus min-[1200px]:px-3 min-[1200px]:pointer-fine:min-h-8 ${
                              !searching && c.id === active
                                ? 'bg-accent-soft text-accent-soft-text'
                                : searching && hits(c.id) === 0
                                  ? 'text-muted hover:bg-pill'
                                  : 'text-ink hover:bg-pill'
                            }`}
                          >
                            <c.icon aria-hidden="true" className="size-5 shrink-0" />
                            <span className="min-w-0 flex-1">{t(`cat_${c.id}`)}</span>
                            {searching && hits(c.id) > 0 ? (
                              <StatusBadge tone="neutral">{hits(c.id)}</StatusBadge>
                            ) : null}
                            {dirtyIn(c.id) > 0 ? (
                              <span
                                className="rounded-pill bg-warning-bg px-2 text-xs text-warning"
                                title={t('bar_dirty', { count: dirtyIn(c.id) })}
                              >
                                <span className="sr-only">{t('bar_dirty', { count: dirtyIn(c.id) })}</span>
                                <span aria-hidden="true">{dirtyIn(c.id)}</span>
                              </span>
                            ) : null}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </Fragment>
                );
              })}
            </div>
          </nav>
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
          ) : (
            <CategoryHeading category={visible.find((c) => c.id === active)} prefix={prefix} />
          )}
          {props.readOnly && props.readOnlyNote ? (
            <p role="note" className="rounded-tile bg-pill px-4 py-3 text-sm text-ink">
              {props.readOnlyNote}
            </p>
          ) : null}
          <fieldset disabled={props.readOnly === true} className="m-0 min-w-0 border-0 p-0">
            <Rows
              items={shownItems}
              panels={shownPanels}
              grouped={searching}
              onChange={onChange}
              baseId={baseId}
            />
          </fieldset>
          {props.footer}
        </div>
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

function CategoryHeading({ category, prefix }: { category: SettingsCategory | undefined; prefix: string }) {
  const t = useTranslations('adminSettings');
  if (!category) return null;
  const link = category.link;
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
      <div className="min-w-0">
        <h3 className="flex items-center gap-2 font-heading text-lg font-extrabold text-ink">
          <category.icon aria-hidden="true" className="size-5 shrink-0 text-accent-soft-text" />
          {t(`cat_${category.id}`)}
        </h3>
        <p className="mt-0.5 max-w-prose text-sm text-muted">{t(`cat_${category.id}_help`)}</p>
      </div>
      {link ? (
        <PortalNavLink
          href={`${prefix}/admin/${link.section}`}
          className="inline-flex min-h-11 items-center text-sm font-bold text-accent-soft-text underline-offset-4 hover:underline"
        >
          {t(`link_${link.section}`)}
        </PortalNavLink>
      ) : null}
    </div>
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
  const changed = item.value !== item.saved;
  const helpId = `${baseId}-${item.id}-help`;
  const errorId = `${baseId}-${item.id}-error`;
  const describedBy = `${helpId}${item.error ? ` ${errorId}` : ''}`;
  return (
    <li className="grid gap-3 py-4 tab:grid-cols-[minmax(0,1fr)_auto] tab:items-start tab:gap-6">
      <div className="min-w-0">
        <label htmlFor={item.id} className="text-[15px] font-bold text-ink">
          {item.label}
        </label>
        <p id={helpId} className="mt-0.5 text-sm text-muted">
          {item.help}
        </p>
        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
          <span>{item.hint}</span>
          {item.badges?.map((b) => (
            <span key={b} className="rounded-pill bg-pill px-2 py-0.5 font-bold text-ink">
              {b}
            </span>
          ))}
          {changed ? <StatusBadge tone="warning">{t('changed')}</StatusBadge> : null}
        </p>
        {item.extra}
        {item.error ? (
          <p id={errorId} className="mt-1 text-xs font-bold text-error">
            {item.error}
          </p>
        ) : null}
      </div>
      <div className="tab:pt-0.5">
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
