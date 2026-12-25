'use client';
import { CircleCheck, Store, Timer, Truck } from 'lucide-react';
import dynamic from 'next/dynamic';

import {
  OrderChanged,
  OrderRouted,
  RoutingOrder,
  RoutingQueue,
  type RankedShopDto,
  type RoutingOrderDto,
  type RoutingQueueItemDto,
} from '@mechdost/shared/order-views';
import {
  ASSIGNMENT_GIVE_UP_REASONS,
  ORDER_REJECT_REASONS,
  PERSON_CANCEL_REASONS,
} from '@mechdost/shared/state';
import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useRef, useState, type SyntheticEvent } from 'react';
import { adminApi, type ResponseSchema } from '@/lib/admin-api';
import { track } from '@/lib/analytics';
import type { BadgeTone } from '@/lib/admin-status-tone';
import { formatDate, formatPrice } from '@/lib/format';
import {
  adminActions,
  closedGroup,
  historyReasonKey,
  routeEmptyReason,
  routeSuggestions,
  shopStageKey,
  type AdminGroup,
} from '@/lib/order-views';
import { deadlineView, istDayTime } from '@/lib/admin-shop-form';
import { ApiError, ApiListState, LoadMore } from './api-list-state';
import { useNow } from './use-now';
import { DataTable, type Column } from './admin-ia/data-table';
import { ListFilterBar, rowMatches, useListFilters, type FlagFilter } from './admin-ia/list-filters';
import { RecordMissing, useNamedRecord, useOpenRecord } from './admin-ia/open-record';
import { SidePanel } from './admin-ia/side-panel';
import { QuietQueue } from './admin-ia/quiet-queue';
import { Part, partHref, useSectionParts } from './admin-ia/sub-sections';
import { AdminHeaderActions } from './admin-page-header';
import { StatusBadge } from './admin-ui';
import { useDisclosureFocus } from '@/lib/use-disclosure-focus';
import { portalField, portalPrimary, portalQuiet } from './portal-styles';
import { offerLeftParams } from '@/lib/offer-time';
import { useNoticeRefresh } from '../notices/use-notice-refresh';
import { useApiList, type ApiList } from './use-api-list';

/** The delivery jobs of an agent-delivered order (spec 24), loaded only where an order shows it. */
const OrderDeliveryTimeline = dynamic(
  () => import('../delivery/admin-delivery').then((m) => m.OrderDeliveryTimeline),
  { ssr: false },
);

const POLL_MS = 30_000;
/** Why nobody can be offered the order (QA 2026-11-16, bug 8): the `portal` key per reason. */
const NO_SHOP_KEY = {
  none_cover: 'noShopCover',
  none_stock: 'noShopStock',
  all_tried: 'noShopUntried',
} as const;
type View = 'needs_routing' | 'awaiting_shop' | 'in_progress' | 'closed';

/**
 * Admin → Orders on the API (spec 04/08, real sign-in only; loaded by `admin-console.tsx` with a dynamic import):
 * the routing queue in the staff member's cities, oldest first. Orders to route show the API's ranked shops (paused,
 * suspended, busy and already-tried shops are never offered) with one-click routing; offers show their timer; staff
 * can reject unrouted orders with a reason code and a customer message, cancel with a reason code, and confirm a
 * delivery without the customer's code (audited). Every change sends the order `version`; lists reload after each
 * action and the open queues poll every 30 s.
 */
/** The queue's tone (user ruling 2026-11-25): waiting amber, in progress blue, delivered green, rejected red, cancelled grey. */
const QUEUE_TONE: Record<AdminGroup, BadgeTone> = {
  needs: 'warning',
  awaiting: 'warning',
  done: 'info',
  delivered: 'success',
  rejected: 'danger',
  cancelled: 'muted',
  returned: 'warning',
};

/** The queue's real filter dimensions: courier orders outside the delivery area, sell on order, offered before, agent delivery. */
export const ORDER_FLAGS = ['remote', 'sellOnOrder', 'retried', 'agent'] as const;

/** Chips narrow further (every chosen chip must hold). */
export function orderMatches(i: RoutingQueueItemDto, flags: readonly string[]): boolean {
  if (flags.includes('remote') && i.remote !== true) return false;
  if (flags.includes('sellOnOrder') && i.sellOnOrder !== true) return false;
  if (flags.includes('retried') && i.attempts === 0) return false;
  if (flags.includes('agent') && i.deliveryMode !== 'agent') return false;
  return true;
}

/** The order an address names. A notice about a new checkout names the checkout; its first order is meant. */
export function orderNamed(items: readonly RoutingQueueItemDto[], code: string): RoutingQueueItemDto | null {
  return items.find((i) => i.code === code) ?? items.find((i) => i.code.startsWith(`${code}-`)) ?? null;
}

export function OrderRoutingApi() {
  const t = useTranslations('portal');
  const locale = useLocale();
  const page = useCallback(
    (view: View) => async (cursor: string | null) => {
      const q = new URLSearchParams({ view, locale: locale === 'hi' ? 'hi' : 'en' });
      if (cursor) q.set('cursor', cursor);
      const res = await adminApi(locale, `/admin/orders?${q.toString()}`, RoutingQueue);
      return res.ok ? { ok: true as const, data: { items: res.data.items, next: res.data.nextCursor } } : res;
    },
    [locale],
  );
  const needsPage = useCallback((c: string | null) => page('needs_routing')(c), [page]);
  const awaitingPage = useCallback((c: string | null) => page('awaiting_shop')(c), [page]);
  const progressPage = useCallback((c: string | null) => page('in_progress')(c), [page]);
  const closedPage = useCallback((c: string | null) => page('closed')(c), [page]);
  const filterDefs = useMemo<FlagFilter[]>(
    () => ORDER_FLAGS.map((id) => ({ id, label: t(`orderFilter_${id}`) })),
    [t],
  );
  const filters = useListFilters('orders', filterDefs);
  const needs = useApiList(needsPage, POLL_MS);
  const awaiting = useApiList(awaitingPage, POLL_MS);
  const progress = useApiList(progressPage);
  const closed = useApiList(closedPage);
  const { open, show, close } = useOpenRecord();
  const refresh = useCallback(async () => {
    await Promise.all([needs.reload(), awaiting.reload(), progress.reload(), closed.reload()]);
  }, [needs, awaiting, progress, closed]);
  // New orders to route and shops that declined, timed out or gave an order back arrive through the bell (spec 10).
  useNoticeRefresh(
    ['staff.order_needs_routing', 'staff.shop_declined', 'staff.shop_timed_out', 'staff.shop_gave_up'],
    refresh,
  );

  const shown = (items: RoutingQueueItemDto[]) =>
    items.filter(
      (i) =>
        orderMatches(i, filters.state.flags) &&
        rowMatches(`${i.code} ${i.pincode} ${i.offer?.shop ?? ''}`, filters.state),
    );
  const groups: { key: AdminGroup; list: ApiList<RoutingQueueItemDto>; items: RoutingQueueItemDto[] }[] = [
    { key: 'needs', list: needs, items: shown(needs.items) },
    { key: 'awaiting', list: awaiting, items: shown(awaiting.items) },
    { key: 'done', list: progress, items: shown(progress.items) },
    ...(['delivered', 'rejected', 'cancelled', 'returned'] as const).map((key) => ({
      key,
      list: closed,
      items: shown(closed.items.filter((i) => closedGroup(i.status) === key)),
    })),
  ];
  const everything = [...needs.items, ...awaiting.items, ...progress.items, ...closed.items];
  const { record, missing, acted } = useNamedRecord<RoutingQueueItemDto>({
    open,
    close,
    inList: open === null ? null : orderNamed(everything, open),
    settled: [needs, awaiting, progress, closed].every((l) => !l.loading && !l.error),
    // Each queue loads fifty orders: one further down is asked for by its code.
    fetchOne: async (code) => {
      const q = new URLSearchParams({ code, locale: locale === 'hi' ? 'hi' : 'en' });
      const res = await adminApi(locale, `/admin/orders?${q.toString()}`, RoutingQueue);
      return res.ok ? orderNamed(res.data.items, code) : null;
    },
    // A checkout can have several orders: the panel is bound to the one it opened.
    idOf: (o) => o.code,
    show,
    // Whatever was done to it, an order stays on this screen: in another queue.
    staysOpen: () => true,
  });
  const changed = async () => {
    await refresh();
    acted();
  };
  const openOrder = (code: string, id: string) => {
    track('click', { id, path: window.location.pathname });
    show(code);
  };

  // The queues are the section's parts (tabs); the address `?tab=<queue>` opens one, else the first with work.
  useSectionParts(
    groups.map((g) => ({
      id: g.key,
      label: t(`queue_${g.key}`),
      count: g.list.loading ? null : g.items.length,
    })),
    groups.find((g) => g.items.length > 0)?.key ?? null,
  );
  const first = groups[0]?.items[0];
  // Nothing to route: the first queue that has an order is the way on.
  const other = groups.find((g) => g.key !== 'needs' && g.list.items.length > 0 && g.items.length > 0);
  const past = other
    ? {
        history: {
          name: t(`queue_${other.key}`),
          href: partHref(locale === 'hi' ? '/hi' : '', 'orders', other.key),
        },
      }
    : {};

  return (
    <div className="space-y-4">
      <AdminHeaderActions
        menu={[
          {
            id: 'refresh',
            label: t('orders_refresh'),
            onSelect: () => {
              track('click', { id: 'admin_orders_refresh', path: window.location.pathname });
              void refresh();
            },
          },
        ]}
      >
        {first ? (
          <button
            type="button"
            onClick={() => {
              openOrder(first.code, 'admin_orders_route_next');
            }}
            className={portalPrimary}
          >
            {t('orders_routeNext')}
          </button>
        ) : null}
      </AdminHeaderActions>
      {everything.length > 0 ? (
        <ListFilterBar
          filters={filterDefs}
          state={filters.state}
          onQuery={filters.setQuery}
          onToggle={filters.toggle}
          onClear={filters.clear}
          shown={groups.reduce((n, g) => n + g.items.length, 0)}
          total={groups.reduce((n, g) => n + g.list.items.length, 0)}
        />
      ) : null}
      <RecordMissing missing={missing} />
      {groups.map(({ key, list, items }) => (
        <Part key={key} id={key}>
          <section aria-labelledby={`queue-${key}`} className="space-y-3">
            <h3 id={`queue-${key}`} className="sr-only">
              {t(`queue_${key}`)}
            </h3>
            <ApiListState
              loading={list.loading}
              error={list.error}
              count={items.length}
              empty={
                key === 'needs' && list.items.length === 0 ? (
                  <QuietQueue queue="orders" {...past} />
                ) : (
                  t('emptyQueue')
                )
              }
              onRetry={() => void list.reload()}
            />
            {items.length > 0 ? (
              <OrderRows
                rows={items}
                group={key}
                onOpen={(o) => {
                  openOrder(o.code, 'admin_orders_open');
                }}
              />
            ) : null}
            {/* The closed view is shared by three lists: its "Load more" sits under the last one only. */}
            {key === 'needs' || key === 'awaiting' || key === 'done' || key === 'returned' ? (
              <LoadMore show={Boolean(list.next)} onClick={() => void list.loadMore()} />
            ) : null}
          </section>
        </Part>
      ))}
      <OrderPanel item={record} onClose={close} onChanged={changed} />
    </div>
  );
}

/** Which queue a status belongs to (the same split as the queues above). */
function groupOf(status: string): AdminGroup {
  if (status === 'placed' || status === 'needs_rerouting') return 'needs';
  if (status === 'awaiting_shop') return 'awaiting';
  return closedGroup(status) ?? 'done';
}

/** The orders table: status, order, PIN, items and total (right-aligned), when it was placed; the kebab opens the panel. */
export function OrderRows({
  rows,
  group,
  onOpen,
}: {
  rows: readonly RoutingQueueItemDto[];
  group: AdminGroup;
  onOpen: (o: RoutingQueueItemDto) => void;
}) {
  const t = useTranslations('portal');
  const s = useTranslations('adminShell');
  const locale = useLocale();
  const columns: Column<RoutingQueueItemDto>[] = [
    {
      id: 'status',
      header: s('colStatus'),
      render: (o) => (
        <span className="inline-flex flex-wrap items-center gap-1">
          <StatusBadge tone={QUEUE_TONE[group]}>{t(`queue_${group}`)}</StatusBadge>
          {o.remote ? <StatusBadge tone="warning">{t('remoteTag')}</StatusBadge> : null}
          {o.sellOnOrder ? <StatusBadge tone="info">{t('sellOnOrderTag')}</StatusBadge> : null}
        </span>
      ),
    },
    { id: 'code', header: t('orders_colOrder'), nowrap: true, render: (o) => o.code },
    { id: 'pin', header: t('orders_colPin'), render: (o) => o.pincode },
    ...(group === 'awaiting'
      ? [{ id: 'shop', header: t('orders_colShop'), render: (o: RoutingQueueItemDto) => o.offer?.shop ?? '' }]
      : []),
    { id: 'items', header: t('orders_colItems'), numeric: true, render: (o) => String(o.items) },
    { id: 'total', header: t('orders_colTotal'), numeric: true, render: (o) => formatPrice(o.totalPaise) },
    { id: 'placed', header: t('orders_colPlaced'), render: (o) => formatDate(o.placedAt, locale) },
  ];
  return (
    <DataTable
      caption={t('orders_tableCaption')}
      rows={rows}
      getKey={(o) => o.code}
      columns={columns}
      identity="code"
      onOpen={onOpen}
      rowLabel={(o) => o.code}
      rowActions={(o) => [
        {
          id: 'open',
          label: t('orders_open'),
          onSelect: () => {
            onOpen(o);
          },
        },
      ]}
    />
  );
}

/** The last opened order stays mounted (closed) so the dialog's focus return still has a dialog to leave. */
function OrderPanel({
  item,
  onClose,
  onChanged,
}: {
  item: RoutingQueueItemDto | null;
  onClose: () => void;
  onChanged: () => Promise<void>;
}) {
  const last = useRef<RoutingQueueItemDto | null>(null);
  if (item) last.current = item;
  const shown = item ?? last.current;
  return shown ? (
    <RoutingCard
      key={shown.code}
      item={shown}
      detailed={groupOf(shown.status) === 'needs' || groupOf(shown.status) === 'awaiting'}
      open={item !== null}
      onClose={onClose}
      onChanged={onChanged}
    />
  ) : null;
}

function RoutingCard({
  item,
  detailed,
  open,
  onClose,
  onChanged,
}: {
  item: RoutingQueueItemDto;
  detailed: boolean;
  open: boolean;
  onClose: () => void;
  onChanged: () => Promise<void>;
}) {
  const t = useTranslations('portal');
  const g = useTranslations('shopGiveUp');
  const a = useTranslations('account');
  const ord = useTranslations('order');
  const locale = useLocale();
  const now = useNow();
  const [detail, setDetail] = useState<RoutingOrderDto | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState<'cancel' | 'reject' | null>(null);
  // Closing a form returns focus to its footer button (the button stays on screen, so the browser does not).
  useDisclosureFocus(form ? `${form}-${item.code}` : null);
  const can = adminActions(item.status, item.deliveryMode);
  const version = detail?.version ?? item.version;

  // Items, offer history and ranked shops come with the order itself; loaded for the open queues only.
  useEffect(() => {
    if (!detailed) return;
    const alive: { current: boolean } = { current: true };
    void (async () => {
      const res = await adminApi(
        locale,
        `/admin/orders/${item.code}?locale=${locale === 'hi' ? 'hi' : 'en'}`,
        RoutingOrder,
      );
      if (!alive.current) return;
      if (res.ok) {
        setDetail(res.data);
        setDetailError(null);
      } else setDetailError(res.code);
    })();
    return () => {
      alive.current = false;
    };
  }, [detailed, item.code, item.version, locale]);

  async function act(path: string, body: unknown, tracked: () => void): Promise<boolean> {
    setBusy(true);
    const schema: ResponseSchema<unknown> = path === 'route' ? OrderRouted : OrderChanged;
    const res = await adminApi(locale, `/admin/orders/${item.code}/${path}`, schema, {
      method: 'POST',
      body,
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.code);
      await onChanged();
      return false;
    }
    setError(null);
    tracked();
    await onChanged();
    return true;
  }

  const suggestions = detail ? routeSuggestions(detail.shops) : [];
  const stage = item.status;

  // The footer holds the two ways to end an order; their forms open in the body (one at a time).
  const footer =
    can.cancel || can.reject ? (
      <>
        {can.cancel ? (
          <button
            aria-expanded={form === 'cancel'}
            data-disclosure-trigger={`cancel-${item.code}`}
            type="button"
            onClick={() => {
              setForm(form === 'cancel' ? null : 'cancel');
            }}
            className={portalQuiet}
          >
            {t('cancelOrder')}
          </button>
        ) : null}
        {can.reject ? (
          <button
            aria-expanded={form === 'reject'}
            data-disclosure-trigger={`reject-${item.code}`}
            type="button"
            onClick={() => {
              setForm(form === 'reject' ? null : 'reject');
            }}
            className={portalQuiet}
          >
            {t('reject')}
          </button>
        ) : null}
      </>
    ) : null;

  return (
    <SidePanel
      open={open}
      onClose={onClose}
      title={item.code}
      footer={footer}
      onEscape={() => {
        if (form === null) return false;
        setForm(null);
        return true;
      }}
    >
      <div aria-busy={busy || undefined}>
        <p className="flex flex-wrap items-center gap-1">
          <StatusBadge tone="muted">{t(`queue_${groupOf(item.status)}`)}</StatusBadge>
          {item.remote ? <StatusBadge tone="warning">{t('remoteTag')}</StatusBadge> : null}
          {item.sellOnOrder ? <StatusBadge tone="info">{t('sellOnOrderTag')}</StatusBadge> : null}
        </p>
        {item.sellOnOrder && detailed ? <p className="text-xs text-muted">{t('sellOnOrderHint')}</p> : null}
        <p className="text-xs text-muted">
          {formatDate(item.placedAt, locale)} ·{' '}
          {t('orderMeta', {
            items: a('items', { count: item.items }),
            total: formatPrice(item.totalPaise),
            pin: item.pincode,
          })}
        </p>
        {detail ? (
          <p className="mt-2 text-sm text-ink">
            {detail.items.map((l) => `${l.title} × ${String(l.qty)}`).join(', ')}
          </p>
        ) : null}
        {detailError ? (
          <div className="mt-2">
            <ApiError code={detailError} />
          </div>
        ) : null}

        {(detail?.history ?? [])
          .filter((h) => h.status === 'given_up')
          .map((h) => {
            const code = ASSIGNMENT_GIVE_UP_REASONS.find((r) => r === h.giveUpReason);
            return (
              <p key={`gu-${h.shop}-${h.offeredAt}`} className="mt-2 text-xs font-bold text-warning">
                {g('adminGaveUp', { shop: h.shop, reason: code ? g(`reason_${code}`) : g('reason_other') })}
              </p>
            );
          })}
        {(detail?.history ?? [])
          .filter((h) => h.status === 'declined' || h.status === 'expired')
          .map((h) => (
            <p key={`${h.shop}-${h.offeredAt}`} className="mt-2 text-xs font-bold text-warning">
              {t('declinedBy', { shop: h.shop, reason: t(historyReasonKey(h) as 'reason_declined') })}
            </p>
          ))}

        {stage === 'awaiting_shop' && item.offer ? (
          <p className="mt-3 rounded-lg bg-warning-bg p-3 text-sm font-bold text-warning">
            <Timer aria-hidden="true" className="mr-1 inline size-4 align-[-0.2em]" />
            {t('offeredTo', { shop: item.offer.shop })} ·{' '}
            {(() => {
              // Routed while the shop was closed: the offer waits for its opening (+ grace), so show that time.
              const d = deadlineView(item.offer.expiresAt, now);
              return d.kind === 'minutes'
                ? t('expiresIn', offerLeftParams(d.minutes))
                : t('shops_api_waitsUntil', { time: istDayTime(d.at, locale) });
            })()}
          </p>
        ) : null}
        {['confirmed', 'packed', 'shipped', 'delivered'].includes(stage) ? (
          <p className="mt-3 rounded-lg bg-success-bg p-3 text-sm font-bold text-success">
            <CircleCheck aria-hidden="true" className="mr-1 inline size-4 align-[-0.2em]" />
            {ord(shopStageKey(stage))}
          </p>
        ) : null}
        {stage === 'rejected' || stage === 'cancelled' ? (
          <p className="mt-3 rounded-lg bg-pill p-3 text-sm text-muted">{t(`queue_${stage}`)}</p>
        ) : null}
        {['packed', 'ready_for_pickup', 'out_for_delivery', 'delivered', 'returned'].includes(stage) ? (
          <OrderDeliveryTimeline orderCode={item.code} />
        ) : null}
        {can.override ? (
          <DeliveryOverride
            code={item.code}
            busy={busy}
            onSubmit={(reason) =>
              act('deliver-override', { reason, version }, () => {
                track('click', { id: 'admin_delivery_override', path: window.location.pathname });
              })
            }
          />
        ) : null}

        {error ? (
          <div className="mt-3">
            <ApiError code={error} />
          </div>
        ) : null}

        {can.route && detail ? (
          <div className="mt-4">
            <h3 className="text-xs font-extrabold text-muted">{t('suggestions')}</h3>
            {suggestions.length === 0 ? (
              <p className="mt-2 text-sm font-bold text-warning">
                {t(NO_SHOP_KEY[routeEmptyReason(detail.shops)])}
              </p>
            ) : null}
            <ul className="mt-2 space-y-2">
              {suggestions.map((s, i) => (
                <li
                  key={s.shopId}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-tile border border-line-card p-3"
                >
                  <span className="min-w-0 text-sm">
                    <span className="font-bold text-ink">
                      <Store aria-hidden="true" className="mr-1 inline size-4 align-[-0.2em]" />
                      {s.name}
                    </span>
                    {i === 0 ? (
                      <StatusBadge tone="success" className="ml-2">
                        {t('recommended')}
                      </StatusBadge>
                    ) : null}
                    {/* Working hours (user 2026-11-14): open shops are ranked first; a closed one can still take it. */}
                    <StatusBadge tone={s.openNow ? 'success' : 'muted'} className="ml-2">
                      {s.openNow || !s.opensAt
                        ? t('shops_api_openNow')
                        : t('shops_api_closedOpens', { time: istDayTime(s.opensAt, locale) })}
                    </StatusBadge>
                    <ShopFacts shop={s} sellOnOrder={detail.sellOnOrder === true} />
                  </span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void act('route', { shopId: s.shopId, version }, () => {
                        track('click', { id: 'admin_order_routed', path: window.location.pathname });
                      })
                    }
                    data-consistency-exempt="label carries the shop name and wraps on two lines"
                    className={i === 0 ? portalPrimary : portalQuiet}
                  >
                    {t('routeTo', { shop: s.name })}
                  </button>
                </li>
              ))}
            </ul>
            {suggestions.some((s) => !s.openNow) ? (
              <p className="mt-2 text-xs text-muted">{t('shops_api_closedRouteNote')}</p>
            ) : null}
          </div>
        ) : null}

        {can.cancel && form === 'cancel' ? (
          <ReasonForm
            kind="cancel"
            code={item.code}
            onClose={() => {
              setForm(null);
            }}
            busy={busy}
            onSubmit={(reasonCode) =>
              act('cancel', { reasonCode, version }, () => {
                const code = PERSON_CANCEL_REASONS.find((r) => r === reasonCode);
                if (code) track('order_cancel_submitted', { code: item.code, by: 'staff', reasonCode: code });
              })
            }
          />
        ) : null}
        {can.reject && form === 'reject' ? (
          <ReasonForm
            kind="reject"
            code={item.code}
            onClose={() => {
              setForm(null);
            }}
            busy={busy}
            onSubmit={(reasonCode, message) =>
              act('reject', { reasonCode, message, version }, () => {
                track('click', { id: 'admin_order_rejected', path: window.location.pathname });
              })
            }
          />
        ) : null}
      </div>
    </SidePanel>
  );
}

function ShopFacts({ shop, sellOnOrder }: { shop: RankedShopDto; sellOnOrder: boolean }) {
  const t = useTranslations('portal');
  const g = useTranslations('shopGiveUp');
  const facts = [
    shop.distanceKm === null ? null : t('api_distanceKm', { km: shop.distanceKm.toFixed(1) }),
    // Sell on order: no stock to count; say whether the shop lists the brand or category (admin may pick any).
    sellOnOrder
      ? shop.suggested === false
        ? t('sellOnOrderNotCarry')
        : t('sellOnOrderCarries')
      : t('api_stockItems', { n: shop.stockedItems, total: shop.totalItems }),
    shop.acceptanceRate === null
      ? t('api_acceptanceNew')
      : t('api_acceptanceRate', { rate: Math.round(shop.acceptanceRate * 100) }),
    shop.gaveUpBefore ? g('adminGaveUpBefore') : null,
  ].filter((f): f is string => f !== null);
  return <span className="block text-xs text-muted">{facts.join(' · ')}</span>;
}

/**
 * Exception path for proof of delivery: the customer cannot give the code (phone dead, code lost, locked after
 * 5 wrong tries). Staff confirm only with a written reason, which the API audits.
 */
function DeliveryOverride({
  code,
  busy,
  onSubmit,
}: {
  code: string;
  busy: boolean;
  onSubmit: (reason: string) => Promise<boolean>;
}) {
  const t = useTranslations('portal');
  const [open, setOpen] = useState(false);
  const [error, setError] = useState(false);
  const fieldId = `override-${code}`;

  async function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const reason = new FormData(e.currentTarget).get('reason');
    if (typeof reason !== 'string' || reason.trim().length < 5) {
      setError(true);
      document.getElementById(fieldId)?.focus();
      return;
    }
    if (await onSubmit(reason.trim())) setOpen(false);
  }

  return (
    <div className="mt-3 rounded-lg bg-pill p-3 text-sm">
      <p className="text-ink">
        <Truck aria-hidden="true" className="mr-1 inline size-4 align-[-0.2em]" />
        {t('api_outForDelivery')}
      </p>
      {open ? (
        <form noValidate onSubmit={(e) => void submit(e)} className="mt-2">
          <label htmlFor={fieldId} className="text-sm font-bold text-ink">
            {t('overrideReason')}
          </label>
          <input
            id={fieldId}
            name="reason"
            maxLength={300}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${fieldId}-error` : undefined}
            onChange={() => {
              setError(false);
            }}
            className={portalField}
          />
          {error ? (
            <p id={`${fieldId}-error`} role="alert" className="mt-1 text-sm font-bold text-error">
              {t('overrideReasonError')}
            </p>
          ) : null}
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="submit" disabled={busy} className={portalQuiet}>
              {t('overrideConfirm')}
            </button>
            <button
              type="button"
              data-panel-cancel={fieldId}
              onClick={() => {
                setOpen(false);
                setError(false);
              }}
              className={portalQuiet}
            >
              {t('cancel')}
            </button>
          </div>
        </form>
      ) : (
        <button
          data-disclosure-trigger={fieldId}
          type="button"
          onClick={() => {
            setOpen(true);
          }}
          className="mt-1 inline-flex min-h-11 items-center font-bold text-accent-soft-text underline-offset-4 hover:underline"
        >
          {t('overrideOpen')}
        </button>
      )}
    </div>
  );
}

/** Cancel (reason code) or reject (reason code + customer message); no reason is ever preselected (rule 16). */
function ReasonForm({
  kind,
  code,
  busy,
  onClose,
  onSubmit,
}: {
  kind: 'cancel' | 'reject';
  code: string;
  busy: boolean;
  onClose: () => void;
  onSubmit: (reasonCode: string, message: string) => Promise<boolean>;
}) {
  const t = useTranslations('portal');
  const a = useTranslations('account');
  const ord = useTranslations('order');
  const [noReason, setNoReason] = useState(false);
  const [shortNote, setShortNote] = useState(false);
  const options: (readonly [string, string])[] =
    kind === 'cancel'
      ? PERSON_CANCEL_REASONS.map((r) => [r, ord(`cancelReason_${r}`)] as const)
      : ORDER_REJECT_REASONS.map((r) => [r, ord(`rejectReason_${r}`)] as const);
  const selectId = `${kind}-reason-${code}`;
  const noteId = `reject-${code}`;

  async function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const picked = options.find(([r]) => r === data.get('reasonCode'))?.[0];
    if (!picked) {
      setNoReason(true);
      document.getElementById(selectId)?.focus();
      return;
    }
    const message = data.get('message');
    const note = typeof message === 'string' ? message.trim() : '';
    if (kind === 'reject' && note.length < 10) {
      setShortNote(true);
      document.getElementById(noteId)?.focus();
      return;
    }
    if (await onSubmit(picked, note)) onClose();
  }

  return (
    <form noValidate onSubmit={(e) => void submit(e)} className="mt-4 space-y-2">
      <label htmlFor={selectId} className="text-sm font-bold text-ink">
        {kind === 'cancel' ? t('cancelReason') : t('rejectReason')}
      </label>
      <select
        id={selectId}
        name="reasonCode"
        defaultValue=""
        aria-invalid={noReason ? true : undefined}
        aria-describedby={noReason ? `${selectId}-error` : undefined}
        onChange={() => {
          setNoReason(false);
        }}
        className={portalField}
      >
        <option value="">{t('reasonChoose')}</option>
        {options.map(([r, label]) => (
          <option key={r} value={r}>
            {label}
          </option>
        ))}
      </select>
      {noReason ? (
        <p id={`${selectId}-error`} className="text-xs font-bold text-error">
          {t('reasonRequired')}
        </p>
      ) : null}
      {kind === 'reject' ? (
        <>
          <label htmlFor={noteId} className="text-sm font-bold text-ink">
            {t('rejectMessage')}
          </label>
          <textarea
            id={noteId}
            name="message"
            rows={3}
            maxLength={500}
            aria-invalid={shortNote ? true : undefined}
            aria-describedby={shortNote ? `${noteId}-error` : undefined}
            onChange={() => {
              setShortNote(false);
            }}
            className={`${portalField} py-2`}
          />
          {shortNote ? (
            <p id={`${noteId}-error`} className="text-xs font-bold text-error">
              {t('rejectMessageShort')}
            </p>
          ) : null}
        </>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className={portalPrimary}>
          {kind === 'cancel' ? t('cancelConfirm', { code }) : t('rejectSend')}
        </button>
        <button data-panel-cancel={`${kind}-${code}`} type="button" onClick={onClose} className={portalQuiet}>
          {a('cancel')}
        </button>
      </div>
    </form>
  );
}
