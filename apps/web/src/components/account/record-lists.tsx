'use client';

import { ChevronRight, MessagesSquare, Package, Wrench } from 'lucide-react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { formatDate, formatPrice } from '@/lib/format';
import type { IconTone } from '@/lib/icon-tones';
import { useMoreRows, type MoreRows } from '@/lib/paged-rows';
import { loadOrderPage, useOrderRows } from '@/lib/use-order-rows';
import { loadQuotePage, useQuoteRows } from '@/lib/use-quote-rows';
import { loadServicePage, useServiceRows } from '@/lib/use-service-rows';
import { IconTile } from '../ui/icon-tile';
import { SavingLine } from '../savings/saving-line';
import { OrderAgain } from './order-again';
import type { LucideIcon } from 'lucide-react';

/**
 * The customer's record lists (orders, service requests, quotes), shared by the account sections and the Mechanic
 * Network's "My orders" / "My services" pages (founder 2026-12-13), so both show the same rows, "Order again" included.
 * Kept out of account-area.tsx so the network pages do not load the whole account area.
 */
const SECTION_ICON: Record<'orders' | 'services' | 'quotes', { icon: LucideIcon; tone: IconTone }> = {
  orders: { icon: Package, tone: 'blue' },
  services: { icon: Wrench, tone: 'accent' },
  quotes: { icon: MessagesSquare, tone: 'teal' },
};

const quiet =
  'press inline-flex min-h-11 items-center justify-center rounded-button border border-input-border px-5 text-sm font-bold text-ink hover:bg-pill';
const row =
  'flex min-h-14 items-center gap-3 rounded-tile border border-line-card bg-surface p-4 shadow-card hover:bg-pill';

function usePrefix() {
  return useLocale() === 'hi' ? '/hi' : '';
}

function ListSection({
  id,
  title,
  empty,
  section,
  next,
  more,
  children,
}: {
  id: string;
  title: string;
  empty: string | null;
  /** Whose icon the empty state shows. */
  section: keyof typeof SECTION_ICON;
  next: { href: string; label: string; track: string };
  /** Full list only (no `limit`): "Show more" while the API has another page (cursor). */
  more?: { rows: MoreRows; track: string };
  children: ReactNode;
}) {
  const t = useTranslations('account');
  // Empty state = one friendly line plus its single next action (design-system UX rules). Once the list has items,
  // the same action moves to the heading row.
  return (
    <section aria-labelledby={id}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h2 id={id} className="flex min-h-11 items-center font-heading text-xl font-extrabold text-ink">
          {title}
        </h2>
        {empty ? null : (
          <Link href={next.href} data-track={next.track} className={quiet}>
            {next.label}
          </Link>
        )}
      </div>
      {empty ? (
        <div className="mt-3 flex items-center gap-4 rounded-card border border-dashed border-line-card bg-surface p-5">
          <IconTile glyph={SECTION_ICON[section].icon} tone={SECTION_ICON[section].tone} size="md" />
          <div className="min-w-0">
            <p className="text-sm text-muted">{empty}</p>
            <Link
              href={next.href}
              data-track={next.track}
              className="inline-flex min-h-11 items-center text-sm font-bold text-accent-soft-text underline-offset-4 hover:underline"
            >
              {next.label}
              <span aria-hidden="true">&nbsp;→</span>
            </Link>
          </div>
        </div>
      ) : (
        <>
          <ul className="mt-3 space-y-2">{children}</ul>
          {more?.rows.hasMore ? (
            <div className="mt-3 text-center">
              <button
                type="button"
                data-track={more.track}
                aria-disabled={more.rows.busy ? true : undefined}
                onClick={more.rows.load}
                className={quiet}
              >
                {t('listMore')}
              </button>
              {more.rows.failed ? (
                <p role="alert" className="mt-2 text-sm text-muted">
                  {t('listMoreFailed')}
                </p>
              ) : null}
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}

export function OrdersList({ limit }: { limit?: number }) {
  const t = useTranslations('account');
  const o = useTranslations('order');
  const locale = useLocale();
  const prefix = usePrefix();
  const first = useOrderRows();
  const { status } = first;
  const { rows, more } = useMoreRows(first, locale, loadOrderPage);
  const orders = limit === undefined ? rows : rows.slice(0, limit);
  return (
    <ListSection
      id={`orders-${String(limit ?? 'all')}`}
      title={t('nav_orders')}
      empty={
        status === 'loading'
          ? o('api_loading')
          : status === 'error'
            ? o('api_error')
            : orders.length === 0
              ? t('ordersEmpty')
              : null
      }
      section="orders"
      more={limit === undefined ? { rows: more, track: 'account_orders_more' } : undefined}
      next={{ href: `${prefix}/shop`, label: t('shopNow'), track: 'account_next_orders' }}
    >
      {orders.map((order) => (
        <li key={order.code} className="space-y-2">
          <Link href={`${prefix}/orders/${order.code}`} className={row}>
            <Package aria-hidden="true" className="size-5 shrink-0 text-accent" />
            <span className="min-w-0 flex-1">
              <span className="block font-bold text-ink">{order.code}</span>
              <span className="block text-xs text-muted">
                {formatDate(order.placedAt, locale)} ·{' '}
                {order.items === null ? '' : `${t('items', { count: order.items })} · `}
                {formatPrice(order.totalPaise)} · {o(order.statusKey)}
              </span>
              <SavingLine paise={order.savingsPaise} variant="row" />
            </span>
            <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted" />
          </Link>
          {order.reorderable ? <OrderAgain code={order.code} source="list" /> : null}
        </li>
      ))}
    </ListSection>
  );
}

export function ServicesList({ limit }: { limit?: number }) {
  const t = useTranslations('account');
  const r = useTranslations('request');
  const locale = useLocale();
  const prefix = usePrefix();
  const first = useServiceRows();
  const { status } = first;
  const { rows, more } = useMoreRows(first, locale, loadServicePage);
  const requests = limit === undefined ? rows : rows.slice(0, limit);
  return (
    <ListSection
      id={`services-${String(limit ?? 'all')}`}
      title={t('nav_services')}
      empty={
        status === 'loading'
          ? r('api_loading')
          : status === 'error'
            ? r('api_listError')
            : requests.length === 0
              ? t('servicesEmpty')
              : null
      }
      section="services"
      more={limit === undefined ? { rows: more, track: 'account_services_more' } : undefined}
      next={{ href: `${prefix}/workshops`, label: t('bookService'), track: 'account_next_services' }}
    >
      {requests.map((req) => (
        <li key={req.code}>
          <Link href={`${prefix}/service/${req.code}`} className={row}>
            <Wrench aria-hidden="true" className="size-5 shrink-0 text-accent" />
            <span className="min-w-0 flex-1">
              <span className="block font-bold text-ink">{req.code}</span>
              <span className="block text-xs text-muted">
                {req.workshop ?? r('api_workshopPending')} · {r(req.statusKey as 'stage_requested')}
              </span>
            </span>
            <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted" />
          </Link>
        </li>
      ))}
    </ListSection>
  );
}

export function QuotesList({ limit }: { limit?: number }) {
  const t = useTranslations('account');
  const q = useTranslations('quote');
  const locale = useLocale();
  const prefix = usePrefix();
  const first = useQuoteRows();
  const { status } = first;
  const { rows, more } = useMoreRows(first, locale, loadQuotePage);
  const quotes = limit === undefined ? rows : rows.slice(0, limit);
  return (
    <ListSection
      id={`quotes-${String(limit ?? 'all')}`}
      title={t('nav_quotes')}
      empty={
        status === 'loading'
          ? q('api_loading')
          : status === 'error'
            ? q('api_listError')
            : quotes.length === 0
              ? t('quotesEmpty')
              : null
      }
      section="quotes"
      more={limit === undefined ? { rows: more, track: 'account_quotes_more' } : undefined}
      next={{ href: `${prefix}/quotes/new`, label: t('newQuote'), track: 'account_next_quotes' }}
    >
      {quotes.map((quote) => (
        <li key={quote.code}>
          <Link href={`${prefix}/quotes/${quote.code}`} className={row}>
            <MessagesSquare aria-hidden="true" className="size-5 shrink-0 text-accent" />
            <span className="min-w-0 flex-1">
              <span className="block font-bold text-ink">{quote.code}</span>
              <span className="block text-xs text-muted">
                {formatDate(quote.createdAt, locale)} · {q(quote.statusKey)}
              </span>
            </span>
            <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted" />
          </Link>
        </li>
      ))}
    </ListSection>
  );
}
