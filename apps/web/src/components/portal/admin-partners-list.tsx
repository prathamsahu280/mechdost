'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AdminMechanicList, type AdminMechanicDto } from '@mechdost/shared/admin-partners-api';
import { AdminShopList, type AdminShopRowDto } from '@mechdost/shared/shop-api';
import type { AdminWorkshop } from '@mechdost/shared/service-api';
import { listingStage } from '@mechdost/shared/workshop-listing';
import { adminApi } from '@/lib/admin-api';
import { istDayTime } from '@/lib/admin-shop-form';
import { track } from '@/lib/analytics';
import { useAdminPanels } from '@/lib/use-admin-permissions';
import { ADMIN_MECHANIC_RSA, type AdminMechanicRsaList } from './admin-mechanic-roadside';
import { MechanicRow } from './admin-partners-api';
import { ActivateShopButton } from './admin-shop-activate';
import { ShopManager } from './admin-shops-api';
import { StatusBadge } from './admin-ui';
import { AdminHeaderActions } from './admin-page-header';
import { useAdminWorkshops, WorkshopEditor, WorkshopRow } from './admin-workshops-api';
import { DataTable, type Column } from './admin-ia/data-table';
import { ListFilterBar, rowMatches, useListFilters, type FlagFilter } from './admin-ia/list-filters';
import { RecordMissing, useOpenRecord } from './admin-ia/open-record';
import { SidePanel } from './admin-ia/side-panel';
import { ApiListState, LoadMore } from './api-list-state';
import { portalPrimary } from './portal-styles';
import { useApiList } from './use-api-list';

/**
 * Admin → Partners → list, on the shared filter bar, table and side panel (spec 08 "Admin shell"). One table for the
 * three partner kinds the API lists (shops, workshops, mechanics); the row opens the kind's existing detail card
 * unchanged (profile, coverage, products, pause / suspend / reactivate with a reason, portal access, history), so every
 * action, version and permission check stays where it was. Delivery agents have their own section.
 */
export type PartnerKind = 'shop' | 'workshop' | 'mechanic';
export type PartnerStatus = 'pending' | 'approved' | 'paused' | 'suspended';

export interface PartnerListRow {
  key: string;
  kind: PartnerKind;
  id: string;
  name: string;
  place: string;
  pincode: string | null;
  status: PartnerStatus;
  /** An approved workshop customers cannot see yet, and whose turn it is (founder 2026-12-25). */
  listing?: 'owner' | 'decide' | 'check' | 'publish';
}

/** Kind chips combine as "either", status chips as "either"; the two groups narrow each other. */
export const PARTNER_FLAGS = ['kind_shop', 'kind_workshop', 'kind_mechanic', 'pending', 'paused'] as const;

const KIND_FLAGS = ['kind_shop', 'kind_workshop', 'kind_mechanic'] as const;

export function partnerMatches(row: PartnerListRow, flags: readonly string[]): boolean {
  const kinds = KIND_FLAGS.filter((f) => flags.includes(f));
  if (kinds.length > 0 && !kinds.some((f) => f === `kind_${row.kind}`)) return false;
  const wantsPending = flags.includes('pending');
  const wantsPaused = flags.includes('paused');
  if (wantsPending || wantsPaused) {
    const hit =
      (wantsPending &&
        (row.status === 'pending' || (row.listing !== undefined && row.listing !== 'owner'))) ||
      (wantsPaused && (row.status === 'paused' || row.status === 'suspended'));
    if (!hit) return false;
  }
  return true;
}

export const shopRow = (s: AdminShopRowDto, locale: string): PartnerListRow => ({
  key: `shop:${s.id}`,
  kind: 'shop',
  id: s.id,
  name: locale === 'hi' && s.nameHi ? s.nameHi : s.name,
  place: locale === 'hi' && s.addressLineHi ? s.addressLineHi : s.addressLine,
  pincode: s.pincode,
  status: s.status,
});

/** The stage of a workshop that is on its way to the customers; none for a live or a stopped one. */
function onItsWay(w: AdminWorkshop): Pick<PartnerListRow, 'listing'> {
  const stage = w.listing ? listingStage({ ...w, ...w.listing }) : 'live';
  return stage === 'live' || stage === 'stopped' ? {} : { listing: stage };
}

export const workshopRow = (w: AdminWorkshop, locale: string): PartnerListRow => ({
  key: `workshop:${w.id}`,
  kind: 'workshop',
  id: w.id,
  name: locale === 'hi' && w.nameHi ? w.nameHi : w.name,
  place: locale === 'hi' && w.areaHi ? w.areaHi : w.area,
  pincode: w.pincode,
  status: w.status,
  ...onItsWay(w),
});

export const mechanicRow = (m: AdminMechanicDto): PartnerListRow => ({
  key: `mechanic:${m.code}`,
  kind: 'mechanic',
  id: m.code,
  name: m.name,
  place: '',
  pincode: m.pincode,
  status: m.standing,
});

const STATUS_TONE: Record<PartnerStatus, string> = {
  pending: 'pending',
  approved: 'active',
  paused: 'paused',
  suspended: 'suspended',
};

/** The partners table: status, name, kind, place and PIN; the kebab opens the same panel as the name. */
export function PartnerRows({
  rows,
  onOpen,
}: {
  rows: readonly PartnerListRow[];
  onOpen: (r: PartnerListRow) => void;
}) {
  const t = useTranslations('portal');
  const s = useTranslations('adminShell');
  const columns: Column<PartnerListRow>[] = [
    {
      id: 'status',
      header: s('colStatus'),
      render: (r) =>
        r.listing ? (
          <StatusBadge tone={r.listing === 'owner' ? 'muted' : 'warning'}>
            {t(`wsl_row_${r.listing}`)}
          </StatusBadge>
        ) : (
          <StatusBadge code={STATUS_TONE[r.status]}>{t(`partnersStatus_${r.status}`)}</StatusBadge>
        ),
    },
    {
      id: 'name',
      header: t('partners_colName'),
      render: (r) => <span data-user-content>{r.name}</span>,
    },
    { id: 'kind', header: t('partners_colKind'), render: (r) => t(`partnersKind_${r.kind}`) },
    {
      id: 'place',
      header: t('partners_colPlace'),
      render: (r) => <span data-user-content>{r.place}</span>,
    },
    { id: 'pin', header: t('partners_colPin'), render: (r) => r.pincode ?? '—' },
  ];
  return (
    <DataTable
      caption={t('partners_tableCaption')}
      rows={rows}
      getKey={(r) => r.key}
      columns={columns}
      identity="name"
      onOpen={onOpen}
      rowLabel={(r) => r.name}
      rowActions={(r) => [
        {
          id: 'open',
          label: t('partners_open'),
          onSelect: () => {
            onOpen(r);
          },
        },
      ]}
    />
  );
}

const MECHANIC_PATH = '/admin/mechanics';

export function AdminPartnersList() {
  const t = useTranslations('portal');
  const locale = useLocale();
  const panels = useAdminPanels('partners');
  const hasShops = panels.includes('shops');
  const hasWorkshops = panels.includes('workshops');
  const hasMechanics = panels.includes('mechanics');

  const shopPage = useCallback(
    async (cursor: string | null) => {
      if (!hasShops) return { ok: true as const, data: { items: [] as AdminShopRowDto[], next: null } };
      const q = new URLSearchParams({ limit: '100' });
      if (cursor) q.set('cursor', cursor);
      const res = await adminApi(locale, `/admin/shops?${q.toString()}`, AdminShopList);
      return res.ok ? { ok: true as const, data: { items: res.data.items, next: res.data.nextCursor } } : res;
    },
    [locale, hasShops],
  );
  const shops = useApiList(shopPage);
  const { load: workshopLoad, reload: reloadWorkshops } = useAdminWorkshops();
  const [mechanics, setMechanics] = useState<AdminMechanicDto[]>([]);
  const [rsa, setRsa] = useState<AdminMechanicRsaList['profiles']>({});
  const [mechanicsError, setMechanicsError] = useState<string | null>(null);
  const reloadMechanics = useCallback(async () => {
    if (!hasMechanics) return;
    const [list, profiles] = await Promise.all([
      adminApi(locale, MECHANIC_PATH, AdminMechanicList),
      adminApi(locale, `${MECHANIC_PATH}/roadside`, ADMIN_MECHANIC_RSA),
    ]);
    if (list.ok) {
      setMechanics(list.data.mechanics);
      setMechanicsError(null);
    } else setMechanicsError(list.code);
    if (profiles.ok) setRsa(profiles.data.profiles);
  }, [locale, hasMechanics]);
  useEffect(() => {
    void reloadMechanics();
  }, [reloadMechanics]);

  const workshops = useMemo(
    () => (hasWorkshops && workshopLoad.kind === 'ok' ? workshopLoad.workshops : []),
    [hasWorkshops, workshopLoad],
  );
  const all = useMemo<PartnerListRow[]>(
    () => [
      ...shops.items.map((s) => shopRow(s, locale)),
      ...workshops.map((w) => workshopRow(w, locale)),
      ...mechanics.map(mechanicRow),
    ],
    [shops.items, workshops, mechanics, locale],
  );
  const filterDefs = useMemo<FlagFilter[]>(
    () => [
      ...(hasShops ? [{ id: 'kind_shop', label: t('partnersFilter_kind_shop') }] : []),
      ...(hasWorkshops ? [{ id: 'kind_workshop', label: t('partnersFilter_kind_workshop') }] : []),
      ...(hasMechanics ? [{ id: 'kind_mechanic', label: t('partnersFilter_kind_mechanic') }] : []),
      { id: 'pending', label: t('partnersFilter_pending') },
      { id: 'paused', label: t('partnersFilter_paused') },
    ],
    [t, hasShops, hasWorkshops, hasMechanics],
  );
  const filters = useListFilters('partners', filterDefs);
  const shown = all.filter(
    (r) =>
      partnerMatches(r, filters.state.flags) &&
      rowMatches(`${r.name} ${r.place} ${r.pincode ?? ''} ${r.id}`, filters.state),
  );

  const [open, setOpen] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState(false);
  const last = useRef<PartnerListRow | null>(null);
  // A row on Home, a hint after an approval: `?open=<id>` names a partner of this list.
  const { open: named, close: closeNamed } = useOpenRecord();
  const forget = () => {
    if (named !== null) closeNamed();
  };
  const inList = named === null ? null : (all.find((r) => r.id === named) ?? null);
  const settled = !shops.loading && workshopLoad.kind !== 'loading' && (inList !== null || !shops.next);
  // A named shop further down than the loaded page (the admin search): the next pages are loaded until it is there.
  const { next: moreShops, loading: shopsLoading, error: shopsError, loadMore } = shops;
  useEffect(() => {
    if (named !== null && inList === null && moreShops && !shopsLoading && !shopsError) void loadMore();
  }, [named, inList, moreShops, shopsLoading, shopsError, loadMore]);
  const current = all.find((r) => r.key === open) ?? (creating ? null : inList);
  if (current) last.current = current;
  const refresh = useCallback(async () => {
    await Promise.all([shops.reload(), reloadWorkshops(), reloadMechanics()]);
  }, [shops, reloadWorkshops, reloadMechanics]);
  const openRow = (key: string, id: string) => {
    track('click', { id, path: window.location.pathname });
    setEditing(false);
    setCreating(false);
    forget();
    setOpen(key);
  };
  const close = () => {
    forget();
    setOpen(null);
    setCreating(false);
    setEditing(false);
  };
  const first = shown.find((r) => r.status === 'pending') ?? shown[0];
  const loading = shops.loading || workshopLoad.kind === 'loading';
  const error = shops.error ?? (workshopLoad.kind === 'error' ? workshopLoad.code : mechanicsError);

  const shopRowData = current?.kind === 'shop' ? shops.items.find((s) => s.id === current.id) : undefined;
  const workshopData = current?.kind === 'workshop' ? workshops.find((w) => w.id === current.id) : undefined;
  const mechanicData =
    current?.kind === 'mechanic' ? mechanics.find((m) => m.code === current.id) : undefined;
  const shownRow = current ?? last.current;

  return (
    <div className="space-y-4">
      <AdminHeaderActions
        menu={[
          ...(first
            ? [
                {
                  id: 'next',
                  label: t('partners_reviewNext'),
                  onSelect: () => {
                    openRow(first.key, 'admin_partners_review_next');
                  },
                },
              ]
            : []),
          {
            id: 'refresh',
            label: t('partners_refresh'),
            onSelect: () => {
              track('click', { id: 'admin_partners_refresh', path: window.location.pathname });
              void refresh();
            },
          },
        ]}
      >
        {hasWorkshops ? (
          <button
            type="button"
            data-disclosure-trigger="workshop-new"
            onClick={() => {
              track('click', { id: 'admin_partners_add_workshop', path: window.location.pathname });
              forget();
              setOpen(null);
              setCreating(true);
            }}
            className={portalPrimary}
          >
            {t('ws_api_add')}
          </button>
        ) : null}
      </AdminHeaderActions>
      <ListFilterBar
        filters={filterDefs}
        state={filters.state}
        onQuery={filters.setQuery}
        onToggle={filters.toggle}
        onClear={filters.clear}
        shown={shown.length}
        total={all.length}
        searchPlaceholder={t('partners_searchPlaceholder')}
      />
      <RecordMissing missing={named !== null && settled && inList === null} />
      <ApiListState
        loading={loading}
        error={error}
        count={shown.length}
        empty={all.length === 0 ? t('partners_none') : t('partners_noMatch')}
        onRetry={() => void refresh()}
      />
      {shown.length > 0 ? (
        <PartnerRows
          rows={shown}
          onOpen={(r) => {
            openRow(r.key, 'admin_partners_open');
          }}
        />
      ) : null}
      <LoadMore show={Boolean(shops.next)} onClick={() => void shops.loadMore()} />

      <SidePanel
        open={creating || current !== null}
        onClose={close}
        // Esc first leaves the workshop editor (or the create form); a second Esc closes the panel.
        onEscape={() => {
          if (!editing) return false;
          setEditing(false);
          return true;
        }}
        title={creating ? t('ws_api_add') : (shownRow?.name ?? '')}
        footer={
          shopRowData?.status === 'pending' ? (
            <ActivateShopButton shopId={shopRowData.id} version={shopRowData.version} onActivated={refresh} />
          ) : undefined
        }
      >
        {creating ? (
          <WorkshopEditor
            original={null}
            onCancel={close}
            onSaved={async () => {
              close();
              await reloadWorkshops();
            }}
          />
        ) : null}
        {!creating && shownRow && current ? (
          <div className="space-y-3">
            <p className="flex flex-wrap items-center gap-2 text-sm text-muted">
              <StatusBadge code={STATUS_TONE[shownRow.status]}>
                {t(`partnersStatus_${shownRow.status}`)}
              </StatusBadge>
              <span>{t(`partnersKind_${shownRow.kind}`)}</span>
              {shopRowData ? (
                <>
                  <span>
                    {shopRowData.openNow ? t('shops_api_openNow') : t('shops_api_closedNow')}
                    {shopRowData.busy && shopRowData.busyUntil
                      ? ` · ${t('shops_api_busy')} ${istDayTime(shopRowData.busyUntil, locale)}`
                      : ''}
                  </span>
                  <span>{t('shops_api_pinCount', { count: shopRowData.coveragePincodes })}</span>
                  <span>{t('shops_api_onSale', { count: shopRowData.offersOnSale })}</span>
                </>
              ) : null}
            </p>
            {shopRowData ? <ShopManager shopId={shopRowData.id} onChanged={refresh} /> : null}
            {workshopData && editing ? (
              <WorkshopEditor
                original={workshopData}
                onCancel={() => {
                  setEditing(false);
                }}
                onSaved={async () => {
                  setEditing(false);
                  await reloadWorkshops();
                }}
              />
            ) : null}
            {workshopData && !editing ? (
              <WorkshopRow
                workshop={workshopData}
                onEdit={() => {
                  setEditing(true);
                }}
                onChanged={reloadWorkshops}
              />
            ) : null}
            {mechanicData ? (
              <ul>
                <MechanicRow
                  mechanic={mechanicData}
                  onSaved={reloadMechanics}
                  onDone={() => undefined}
                  rsa={rsa[mechanicData.code]}
                  onRsaChanged={reloadMechanics}
                />
              </ul>
            ) : null}
          </div>
        ) : null}
      </SidePanel>
    </div>
  );
}
