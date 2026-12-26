'use client';

import { Check, Store, Timer } from 'lucide-react';
import { ASSIGNMENT_DECLINE_REASONS, type AssignmentDeclineReason } from '@mechdost/shared/state';
import dynamic from 'next/dynamic';
import { useLocale, useTranslations } from 'next-intl';
import { useState, type SyntheticEvent } from 'react';
import { localizeShop, productNameFor } from '@/demo/i18n/localize';
import { findShop } from '@/demo/shops';
import {
  DELIVERY_CODE_MAX_ATTEMPTS,
  ORDER_STAGES,
  confirmDeliveryWithCode,
  respondToOrder,
  isClosed,
  routingState,
  shopAdvanceOrder,
  useOrders,
  type DemoOrder,
} from '@/demo/store';
import { track } from '@/lib/analytics';
import { DELIVERY_CODE_LENGTH } from '@/lib/auth/auto-submit-code';
import { useAutoSubmitCode } from '@/lib/auth/use-auto-submit-code';
import { formatDate, formatPrice } from '@/lib/format';
import { ShopAgreement } from './agreement-cards';

import { ShopPrices } from './shop-prices';
import { useShopAccount } from './shop/shop-frame';
import type { ShopTab } from '@/lib/shop-portal-view';

import { useNow } from './use-now';
import { portalCard, portalPrimary, portalQuiet, portalField, portalFieldBare } from './portal-styles';
import { offerLeftParams } from '@/lib/offer-time';
import { GstInvoiceLine } from '@/components/commerce/gst-invoice-line';
import { useDemoShopDelivery } from '@/components/delivery/demo-shop-delivery';
import { ShopDeliveryModeCard, ShopDeliveryPanel } from '@/components/delivery/shop-delivery';
import { IconTile } from '../ui/icon-tile';
import { brandToShow } from '@/lib/product-name';

/** Real sign-in: the tabs read and act through the API; demo builds never load them (Stream C2, 2026-11-14). */
const loading = () => <div className="skeleton h-96 rounded-card" aria-hidden="true" />;
const ShopTodayApi = dynamic(() => import('./shop-portal-api').then((m) => m.ShopTodayApi), {
  ssr: false,
  loading,
});
const ShopOrdersTabApi = dynamic(() => import('./shop-orders-tab-api').then((m) => m.ShopOrdersTabApi), {
  ssr: false,
  loading,
});
const ShopStockApi = dynamic(() => import('./shop-tabs-api').then((m) => m.ShopStockApi), {
  ssr: false,
  loading,
});
const ShopNumbersApi = dynamic(() => import('./shop-tabs-api').then((m) => m.ShopNumbersApi), {
  ssr: false,
  loading,
});
const ShopMyShopApi = dynamic(() => import('./shop-tabs-api').then((m) => m.ShopMyShopApi), {
  ssr: false,
  loading,
});

/**
 * Shop portal (spec 07; tabs since the partner portals UI upgrade, design 2026-11-27 § 5): orders MechDost routed to
 * this shop with an accept timer, then pack → deliver. The frame (guard, strip, tabs, demo gate) lives in the layout;
 * this renders one tab's body. Big tap targets: shop owners use phones.
 */
export function ShopPortal({ tab }: { tab: ShopTab }) {
  const account = useShopAccount();
  if (!account) return null;
  if (account.api) {
    if (tab === 'orders') return <ShopOrdersTabApi />;
    if (tab === 'stock') return <ShopStockApi />;
    if (tab === 'numbers') return <ShopNumbersApi />;
    if (tab === 'profile') return <ShopMyShopApi />;
    return <ShopTodayApi />;
  }
  if (tab === 'numbers') return <ApiOnly />;
  return <ShopOrders shopSlug={account.slug} tab={tab} />;
}

function ApiOnly() {
  const t = useTranslations('partnerShop');
  return (
    <p className="rounded-card border border-dashed border-line-card bg-surface p-6 text-center text-sm text-muted">
      {t('api_only')}
    </p>
  );
}

function ShopOrders({ shopSlug, tab }: { shopSlug: string; tab: ShopTab }) {
  const t = useTranslations('portal');
  const locale = useLocale();
  const now = useNow();
  const found = findShop(shopSlug);
  const shop = found ? localizeShop(found, locale) : undefined;
  const orders = useOrders().filter((o) => o.shop?.slug === shopSlug);
  const offered = orders.filter((o) => routingState(o, now) === 'awaiting_shop');
  // Offers that ran out on this shop — still waiting for the admin, or already rerouted — stay visible, so the shop
  // knows it missed them (QA 2026-11-14, U12: they vanished).
  const missed = useOrders()
    .filter(
      (o) =>
        (o.shop?.slug === shopSlug &&
          o.shop.status === 'offered' &&
          new Date(o.shop.expiresAt).getTime() < now) ||
        (o.declined ?? []).some((d) => d.slug === shopSlug && d.reason === 'timeout'),
    )
    .slice(0, 10);
  const active = orders.filter(
    (o) => o.shop?.status === 'accepted' && !isClosed(o) && o.stage < ORDER_STAGES.length - 1,
  );
  // Delivered orders stay listed, newest first (lifecycle QA 2026-11-14, 5: they vanished after the code).
  const delivered = orders
    .filter((o) => o.shop?.status === 'accepted' && !isClosed(o) && o.stage === ORDER_STAGES.length - 1)
    .toSorted((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 10);

  if (tab === 'stock') return found ? <ShopPrices shop={found} /> : null;
  if (tab === 'orders')
    return (
      <section aria-labelledby="delivered-title">
        <h2 id="delivered-title" className="font-heading text-xl font-extrabold text-ink">
          {t('shopDelivered')} <span className="text-muted tabular-nums">({delivered.length})</span>
        </h2>
        {delivered.length === 0 ? (
          <p className="mt-3 text-sm text-muted">{t('shopDeliveredNone')}</p>
        ) : (
          <ul className="mt-3 grid gap-3 nav:grid-cols-2">
            {delivered.map((o) => (
              <li key={o.code} className={portalCard}>
                <OrderLines order={o} showBusiness />
              </li>
            ))}
          </ul>
        )}
      </section>
    );
  if (tab === 'profile')
    return (
      <>
        {shop ? (
          <section className="blueprint rounded-card p-6 text-white shadow-card">
            <h2 className="flex items-center gap-3 font-heading text-2xl font-extrabold">
              <IconTile glyph={Store} tone="plum" size="sm" />
              {shop.name}
            </h2>
            <p className="mt-1 text-sm text-white/80">
              {shop.area} · {shop.pincode}
            </p>
            <p className="mt-3 text-sm font-bold">
              {t('shopStats', {
                rate: shop.acceptance,
                minutes: shop.acceptMinutes,
                rating: shop.rating.toFixed(1),
              })}
            </p>
          </section>
        ) : null}
        <ShopAgreement shopSlug={shopSlug} />
        <ShopDeliveryModeCard shopId={shopSlug} isOwner />
      </>
    );

  return (
    <>
      <section aria-labelledby="offered-title">
        <h2 id="offered-title" className="font-heading text-xl font-extrabold text-ink">
          {t('offered')} <span className="text-muted tabular-nums">({offered.length})</span>
        </h2>
        {offered.length === 0 ? (
          <p className="mt-3 text-sm text-muted">{t('noneOffered')}</p>
        ) : (
          <ul className="mt-3 grid gap-3 nav:grid-cols-2">
            {offered.map((o) => (
              <li key={o.code}>
                <OfferedOrder order={o} shopSlug={shopSlug} now={now} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="active-title">
        <h2 id="active-title" className="font-heading text-xl font-extrabold text-ink">
          {t('active')}
        </h2>
        {active.length === 0 ? (
          <p className="mt-3 text-sm text-muted">{t('noneActive')}</p>
        ) : (
          <ul
            data-consistency-exempt="active orders show different blocks per stage (packed, out for delivery), they are not one repeated card"
            className="mt-3 grid gap-3 nav:grid-cols-2"
          >
            {active.map((o) => (
              <li key={o.code}>
                <ActiveOrder order={o} shopSlug={shopSlug} />
              </li>
            ))}
          </ul>
        )}
      </section>

      {missed.length > 0 ? (
        <section aria-labelledby="missed-title">
          <h2 id="missed-title" className="font-heading text-xl font-extrabold text-ink">
            {t('shopMissed')} <span className="text-muted tabular-nums">({missed.length})</span>
          </h2>
          <p className="mt-1 text-sm text-muted">{t('shopMissedNote')}</p>
          <ul className="mt-3 grid gap-3 nav:grid-cols-2">
            {missed.map((o) => (
              <li key={o.code} className={portalCard}>
                <OrderLines order={o} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}

/**
 * `showBusiness`: the buyer's GSTIN and business name are customer details, shared with the shop only once it has
 * accepted the order (as in `repo/shop-orders.ts`; final review 2026-11-13).
 */
function OrderLines({ order, showBusiness = false }: { order: DemoOrder; showBusiness?: boolean }) {
  const t = useTranslations('portal');
  const a = useTranslations('account');
  const locale = useLocale();
  return (
    <>
      <p className="font-heading text-lg font-extrabold text-ink">{order.code}</p>
      <p className="text-xs text-muted">
        {formatDate(order.createdAt, locale)} ·{' '}
        {t('orderMeta', {
          items: a('items', { count: order.lines.length }),
          total: formatPrice(order.totalPaise),
          pin: order.customer.pincode,
        })}
      </p>
      {showBusiness ? (
        <GstInvoiceLine business={order.business} className="mt-1 text-xs font-bold text-ink" />
      ) : null}
      <ul className="mt-3 divide-y divide-line text-sm">
        {order.lines.map((l) => (
          <li key={l.slug} className="flex justify-between gap-3 py-2">
            <span className="min-w-0 text-ink">
              <span className="font-bold">
                {brandToShow(l.brand, productNameFor(l.slug, l.name, locale))}
              </span>{' '}
              {productNameFor(l.slug, l.name, locale)}
            </span>
            <span className="shrink-0 font-bold text-ink tabular-nums">× {l.qty}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

function OfferedOrder({ order, shopSlug, now }: { order: DemoOrder; shopSlug: string; now: number }) {
  const t = useTranslations('portal');
  const a = useTranslations('account');
  const [declining, setDeclining] = useState(false);
  // No reason is chosen for the shop (QA 2026-11-14, U2; rule 16: a code nobody picked is bad data).
  const [reason, setReason] = useState<AssignmentDeclineReason | ''>('');
  const [missing, setMissing] = useState(false);
  const minutes = Math.max(
    0,
    Math.ceil(((order.shop ? new Date(order.shop.expiresAt).getTime() : now) - now) / 60_000),
  );

  return (
    <article className={`${portalCard} border-accent-button/50`}>
      <p className="mb-2 inline-flex items-center gap-2 rounded-pill bg-warning-bg px-3 py-1 text-xs font-extrabold text-warning">
        {/* Line icon, not the stopwatch emoji: in an inline-flex pill its trailing space collapsed (visual review 2026-11-30). */}
        <Timer aria-hidden="true" className="size-4 shrink-0" />
        {t('expiresIn', offerLeftParams(minutes))}
      </p>
      <OrderLines order={order} />
      {declining ? (
        <div className="mt-4 space-y-3">
          <label htmlFor={`reason-${order.code}`} className="text-sm font-bold text-ink">
            {t('declineReason')}
          </label>
          <select
            id={`reason-${order.code}`}
            value={reason}
            aria-invalid={missing ? true : undefined}
            aria-describedby={missing ? `reason-${order.code}-error` : undefined}
            onChange={(e) => {
              setReason(ASSIGNMENT_DECLINE_REASONS.find((r) => r === e.target.value) ?? '');
              setMissing(false);
            }}
            className={portalField}
          >
            <option value="">{t('reasonChoose')}</option>
            {ASSIGNMENT_DECLINE_REASONS.map((r) => (
              <option key={r} value={r}>
                {t(`reason_${r}`)}
              </option>
            ))}
          </select>
          {missing ? (
            <p id={`reason-${order.code}-error`} className="text-xs font-bold text-error">
              {t('reasonRequired')}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                if (!reason) {
                  setMissing(true);
                  document.getElementById(`reason-${order.code}`)?.focus();
                  return;
                }
                respondToOrder(order.code, shopSlug, false, reason);
                track('click', { id: 'shop_order_declined', path: window.location.pathname });
              }}
              className={portalPrimary}
            >
              {t('decline')}
            </button>
            <button
              data-panel-cancel={`decline-${order.code}`}
              type="button"
              onClick={() => {
                setDeclining(false);
              }}
              className={portalQuiet}
            >
              {a('cancel')}
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              respondToOrder(order.code, shopSlug, true);
              track('click', { id: 'shop_order_accepted', path: window.location.pathname });
            }}
            className={`${portalPrimary} min-h-12 flex-1 gap-2`}
          >
            <Check aria-hidden="true" className="size-4 shrink-0" />
            {t('accept')}
          </button>
          <button
            data-disclosure-trigger={`decline-${order.code}`}
            type="button"
            onClick={() => {
              setDeclining(true);
            }}
            className={`${portalQuiet} min-h-12`}
          >
            {t('decline')}
          </button>
        </div>
      )}
    </article>
  );
}

function ActiveOrder({ order, shopSlug }: { order: DemoOrder; shopSlug: string }) {
  const t = useTranslations('portal');
  const o = useTranslations('order');
  const stage = ORDER_STAGES[order.stage] ?? 'confirmed';
  // Agent-delivered order (spec 24): from packed on, MechDost's delivery partner takes it (ready → pickup code).
  const delivery = useDemoShopDelivery(order.code, shopSlug);
  return (
    <article className={portalCard}>
      <p className="mb-2 inline-flex rounded-pill bg-success-bg px-3 py-1 text-xs font-extrabold text-success">
        {o(`stage_${stage}`)}
      </p>
      <OrderLines order={order} showBusiness />
      {delivery?.mode === 'agent' && stage !== 'confirmed' ? (
        <ShopDeliveryPanel
          orderCode={order.code}
          orderVersion={0}
          delivery={delivery}
          shopSlug={shopSlug}
          onChanged={() => undefined}
        />
      ) : stage === 'shipped' ? (
        <DeliveryCodeForm order={order} shopSlug={shopSlug} />
      ) : (
        <button
          type="button"
          onClick={() => {
            shopAdvanceOrder(order.code, shopSlug);
          }}
          className={`${portalPrimary} mt-4 w-full`}
        >
          {stage === 'confirmed' ? t('markPacked') : t('markShipped')}
        </button>
      )}
    </article>
  );
}

/**
 * Proof of delivery: the delivery person asks the customer for their 4-digit code and enters it here. Only the
 * right code marks the order delivered; 5 wrong codes lock it and support takes over.
 */
function DeliveryCodeForm({ order, shopSlug }: { order: DemoOrder; shopSlug: string }) {
  const t = useTranslations('portal');
  const [error, setError] = useState<string | null>(null);
  const locked = (order.delivery?.attempts ?? 0) >= DELIVERY_CODE_MAX_ATTEMPTS;
  const inputId = `delivery-code-${order.code}`;
  // Checked by itself at 4 digits (user, 2026-11-25); the button stays as the fallback. A wrong code stays selected.
  const {
    value: code,
    checking,
    inputProps,
    claimManual,
  } = useAutoSubmitCode({
    length: DELIVERY_CODE_LENGTH,
    autoComplete: 'off',
    submit: (value, auto) => {
      check(value, auto);
      return undefined;
    },
  });

  function onSubmit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!claimManual()) return;
    check(code, false);
  }

  function check(value: string, auto: boolean) {
    if (!/^\d{4}$/.test(value)) {
      setError(t('deliveryCodeFormat'));
      return;
    }
    track('code_submitted', { kind: 'delivery', auto, path: window.location.pathname });
    const result = confirmDeliveryWithCode(order.code, shopSlug, value);
    if (result.ok) {
      track('click', { id: 'shop_delivery_confirmed', path: window.location.pathname });
      return;
    }
    track('click', { id: 'shop_delivery_code_wrong', path: window.location.pathname });
    setError(
      result.reason === 'wrong'
        ? t('deliveryCodeWrong', { left: result.attemptsLeft })
        : result.reason === 'locked'
          ? t('deliveryCodeLocked')
          : t('deliveryCodeNotOut'),
    );
  }

  if (locked) {
    return (
      <p role="alert" className="mt-4 rounded-lg bg-warning-bg p-3 text-sm font-bold text-warning">
        {t('deliveryCodeLocked')}
      </p>
    );
  }

  return (
    <form noValidate onSubmit={onSubmit} className="mt-4">
      <label htmlFor={inputId} className="text-sm font-bold text-ink">
        {t('deliveryCodeLabel')}
      </label>
      <p id={`${inputId}-hint`} className="text-xs text-muted">
        {t('deliveryCodeHint')}
      </p>
      <p role="status" className="sr-only">
        {checking ? t('deliveryCodeChecking') : ''}
      </p>
      <div className="mt-2 flex flex-col gap-2 min-[420px]:flex-row">
        <input
          id={inputId}
          {...inputProps}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${inputId}-error` : `${inputId}-hint`}
          className={`${portalFieldBare} w-full min-[420px]:w-32 text-center font-heading text-xl font-extrabold tracking-[0.4em] tabular-nums`}
        />
        <button
          type="submit"
          className={`${portalPrimary} min-h-11 w-full min-[420px]:w-auto min-[420px]:flex-1`}
        >
          {t('deliveryConfirm')}
        </button>
      </div>
      {error ? (
        <p id={`${inputId}-error`} role="alert" className="mt-2 text-sm font-bold text-error">
          {error}
        </p>
      ) : null}
    </form>
  );
}
