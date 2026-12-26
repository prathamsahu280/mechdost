'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { CustomerSearchDto, CustomerViewDto } from '@mechdost/shared/admin-people-api';
import { fetchCustomer, fetchNewestCustomers, searchCustomers } from '@/lib/admin-people-api';
import {
  CONSENT_PURPOSES,
  formatDateTimeIst,
  peopleErrorKey,
  REFUND_STATUSES,
  statusOf,
  TICKET_STATUSES,
  USER_STATUSES,
} from '@/lib/admin-people-view';
import { commonErrorKey } from '@/lib/api-error-key';
import { track } from '@/lib/analytics';
import { formatPrice } from '@/lib/format';
import { ORDER_STATES, SERVICE_REQUEST_STATES } from '@mechdost/shared/state';
import { CustomerBlocks } from './admin-customers-api';
import { EmptyState, StatusBadge, adminCard } from './admin-ui';
import { portalQuiet } from './portal-styles';
import { ApiListState, LoadMore } from './api-list-state';
import { useApiList } from './use-api-list';
import { DataTable, type Column } from './admin-ia/data-table';
import { useOpenRecord } from './admin-ia/open-record';
import { ListFilterBar } from './admin-ia/list-filters';
import { SidePanel } from './admin-ia/side-panel';

/** An account's id as the address may hold it; anything else is not asked for. */
const ACCOUNT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;

/** Fewer typed characters than this are not sent: the search is rate-limited and a short prefix matches too much. */
export const CUSTOMER_SEARCH_MIN = 3;
/** Typing pauses this long before the server is asked. */
const SEARCH_DEBOUNCE_MS = 450;
export const customerSearchReady = (q: string) => q.trim().length >= CUSTOMER_SEARCH_MIN;

/** A found customer; the newest accounts also say whether they have ordered (null: this role may not read orders). */
type CustomerHit = CustomerSearchDto['results'][number] & { ordered?: boolean | null };

/** The results table: name, masked contact, joined date; the name and the kebab open the customer's side panel. */
export function CustomerRows({
  rows,
  caption,
  onOpen,
}: {
  rows: readonly CustomerHit[];
  /** Names the table when it is not the result of a search. */
  caption?: string;
  onOpen: (r: CustomerHit) => void;
}) {
  const t = useTranslations('adminPeople');
  const s = useTranslations('adminShell');
  const locale = useLocale();
  const nameOf = (r: CustomerHit) => r.name ?? t('customer_noName');
  const columns: Column<CustomerHit>[] = [
    {
      id: 'status',
      header: s('colStatus'),
      render: (r) => {
        const k = statusOf(USER_STATUSES, r.status);
        return (
          <StatusBadge tone={k === 'active' ? 'success' : 'warning'} className="whitespace-nowrap">
            {k ? t(`ustatus_${k}`) : r.status}
          </StatusBadge>
        );
      },
    },
    { id: 'name', header: t('customer_colName'), render: (r) => <span data-user-content>{nameOf(r)}</span> },
    {
      id: 'contact',
      header: t('customer_colContact'),
      render: (r) => (
        <span lang="en">
          {[r.phoneMasked, r.emailMasked].filter((v) => v !== null && v !== '').join(' · ')}
        </span>
      ),
    },
    ...(rows.some((r) => typeof r.ordered === 'boolean')
      ? [
          {
            id: 'ordered',
            header: t('customer_colOrdered'),
            render: (r: CustomerHit) => (
              <span className={r.ordered ? 'font-bold' : 'text-muted'}>
                {t(r.ordered ? 'customer_ordered_yes' : 'customer_ordered_no')}
              </span>
            ),
          },
        ]
      : []),
    { id: 'since', header: t('customer_colSince'), render: (r) => formatDateTimeIst(r.createdAt, locale) },
  ];
  return (
    <DataTable
      caption={caption ?? t('customer_tableCaption')}
      rows={rows}
      getKey={(r) => r.id}
      columns={columns}
      identity="name"
      onOpen={onOpen}
      rowLabel={nameOf}
      rowLabelIsUserText
      rowActions={(r) => [
        {
          id: 'open',
          label: t('customer_open'),
          onSelect: () => {
            onOpen(r);
          },
        },
      ]}
    />
  );
}

/**
 * Admin → Customers on the API (real sign-in builds; design 2026-11-15, specs 08/13): find a customer by phone (10
 * digits), email, order / request / ticket code or the start of a name, open one, and see their profile, orders,
 * service requests, tickets, refunds, coins, consents and blocks. The search is the shared filter bar's search box,
 * debounced and answered by the server (never filtered in the browser, never remembered: a phone number is not
 * stored in the page's filter memory). Results sit in the shared table; the customer opens in the side panel.
 * Before a search the newest accounts stand there, a page at a time (founder 2026-12-25: a blank page with a search box).
 * Phone and email are masked (last 4 digits) unless the role holds `customers:read_pii`; an unmasked view is
 * recorded in the audit log and the screen says so.
 */
export function AdminCustomersApi() {
  const t = useTranslations('adminPeople');
  const tc = useTranslations('portal');
  const locale = useLocale();
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<CustomerSearchDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // The open account is in the address (`?open=<id>`, usability stage 3): the admin search leads to it.
  const { open: named, show, close } = useOpenRecord();
  const openId = named !== null && ACCOUNT_ID.test(named) ? named : null;
  const last = useRef<CustomerHit | null>(null);
  // Newest question wins: a slow answer to an older text never replaces a newer one.
  const seq = useRef(0);

  useEffect(() => {
    const q = query.trim();
    if (!customerSearchReady(q)) {
      seq.current += 1;
      setResult(null);
      setError(null);
      setBusy(false);
      return;
    }
    const mine = ++seq.current;
    const timer = window.setTimeout(() => {
      setBusy(true);
      void searchCustomers(locale, q).then((res) => {
        if (mine !== seq.current) return;
        setBusy(false);
        if (!res.ok) {
          setResult(null);
          setError(res.code);
          return;
        }
        setError(null);
        setResult(res.data);
        track('admin_customer_search', { kind: res.data.kind, results: res.data.results.length });
      });
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [query, locale]);

  const newestPage = useCallback(
    async (cursor: string | null) => {
      const res = await fetchNewestCustomers(locale, cursor);
      return res.ok ? { ok: true as const, data: { items: res.data.items, next: res.data.nextCursor } } : res;
    },
    [locale],
  );
  const newest = useApiList<CustomerHit>(newestPage);

  const own = error ? peopleErrorKey(error) : null;
  const hits = result?.results ?? [];
  const current = [...hits, ...newest.items].find((r) => r.id === openId) ?? null;
  if (current) last.current = current;
  const row = current ?? last.current;
  // While the panel closes there is no open id: the last person's name stays.
  const titled = row?.id === (openId ?? row?.id) ? row : null;
  const typed = query.trim();
  const openHit = (r: CustomerHit) => {
    show(r.id);
  };

  return (
    <section aria-labelledby="admin-page-title" className="space-y-4">
      <ListFilterBar
        filters={[]}
        state={{ query, flags: [] }}
        onQuery={setQuery}
        onToggle={() => undefined}
        onClear={() => {
          setQuery('');
        }}
        shown={hits.length}
        total={hits.length}
        searchId="customer-q"
        searchLabel={t('customer_searchLabel')}
        searchPlaceholder={t('customer_searchPlaceholder')}
        describedBy={`customer-q-help${error ? ' customer-q-error' : ''}`}
        hideCount
      />
      <p id="customer-q-help" className="sr-only">
        {t('customer_searchHelp')}
      </p>
      {error ? (
        <p id="customer-q-error" role="alert" className="text-sm font-bold text-error">
          {own ? t(own) : tc(commonErrorKey(error))}
        </p>
      ) : null}
      <p role="status" className={typed.length > 0 ? 'text-sm text-muted' : 'sr-only'}>
        {busy
          ? tc('api_common_loading')
          : result
            ? hits.length === 0
              ? t('customer_none')
              : t('customer_found', { count: hits.length })
            : typed.length > 0
              ? t('customer_typeMore', { count: CUSTOMER_SEARCH_MIN })
              : ''}
      </p>
      {result ? (
        hits.length > 0 ? (
          <CustomerRows rows={hits} onOpen={openHit} />
        ) : null
      ) : (
        <section aria-labelledby="customers-newest" className="space-y-3">
          <h3 id="customers-newest" className="sr-only">
            {t('newest_title')}
          </h3>
          <ApiListState
            loading={newest.loading}
            error={newest.error}
            count={newest.items.length}
            empty={<EmptyState title={t('newest_empty')} hint={t('newest_emptyHint')} />}
            onRetry={() => void newest.reload()}
          />
          {newest.items.length > 0 ? (
            <CustomerRows rows={newest.items} caption={t('newest_title')} onOpen={openHit} />
          ) : null}
          <LoadMore show={newest.next !== null} onClick={() => void newest.loadMore()} />
        </section>
      )}
      <SidePanel
        open={openId !== null}
        onClose={close}
        title={titled ? (titled.name ?? t('customer_noName')) : t('customer_open')}
        titleIsUserText={titled ? titled.name !== null : false}
      >
        {openId ? <CustomerView key={openId} id={openId} /> : null}
      </SidePanel>
    </section>
  );
}

function CustomerView({ id }: { id: string }) {
  const t = useTranslations('adminPeople');
  const tc = useTranslations('portal');
  const locale = useLocale();
  const [data, setData] = useState<CustomerViewDto | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetchCustomer(locale, id);
    if (!res.ok) {
      setError(res.code);
      return;
    }
    setError(null);
    setData(res.data);
  }, [locale, id]);

  useEffect(() => {
    void load();
  }, [load]);

  if (error)
    return (
      <div role="alert" className={`${adminCard} flex flex-wrap items-center gap-3`}>
        <p className="text-sm font-bold text-error">
          {peopleErrorKey(error) ? t('err_noAccount') : tc(commonErrorKey(error))}
        </p>
        <button
          type="button"
          className={portalQuiet}
          onClick={() => {
            setError(null);
            void load();
          }}
        >
          {tc('api_common_retry')}
        </button>
      </div>
    );
  if (!data)
    return (
      <p role="status" className={`${adminCard} text-sm text-muted`}>
        {tc('api_common_loading')}
      </p>
    );

  const p = data.profile;
  const when = (iso: string) => formatDateTimeIst(iso, locale);
  const orderLabel = (v: string) => {
    const k = statusOf(ORDER_STATES, v);
    return k ? t(`ostatus_${k}`) : v;
  };
  const serviceLabel = (v: string) => {
    const k = statusOf(SERVICE_REQUEST_STATES, v);
    return k ? t(`sstatus_${k}`) : v;
  };
  const ticketLabel = (v: string) => {
    const k = statusOf(TICKET_STATUSES, v);
    return k ? t(`tstatus_${k}`) : v;
  };
  const refundLabel = (v: string) => {
    const k = statusOf(REFUND_STATUSES, v);
    return k ? t(`rstatus_${k}`) : v;
  };
  const userStatus = statusOf(USER_STATUSES, p.status);

  return (
    <div className="space-y-4">
      <article className={adminCard} aria-labelledby="customer-name">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h3 id="customer-name" className="font-heading text-lg font-extrabold break-words text-ink">
            <span data-user-content>{p.name ?? t('customer_noName')}</span>
          </h3>
          {userStatus ? (
            <StatusBadge tone={userStatus === 'active' ? 'success' : 'warning'}>
              {t(`ustatus_${userStatus}`)}
            </StatusBadge>
          ) : null}
        </div>
        <dl className="mt-3 grid gap-x-6 gap-y-2 text-sm min-[600px]:grid-cols-2">
          <div>
            <dt className="text-xs font-bold text-muted">{t('customer_phone')}</dt>
            <dd className="text-ink" lang="en">
              {p.phone ?? '—'}{' '}
              <span lang={locale} className="text-xs text-muted">
                {p.phoneVerified ? t('customer_verified') : t('customer_notVerified')}
              </span>
            </dd>
          </div>
          <div>
            <dt className="text-xs font-bold text-muted">{t('customer_email')}</dt>
            <dd className="break-all text-ink" lang="en">
              {p.email ?? '—'}{' '}
              <span lang={locale} className="text-xs text-muted">
                {p.emailVerified ? t('customer_verified') : t('customer_notVerified')}
              </span>
            </dd>
          </div>
          <div>
            <dt className="text-xs font-bold text-muted">{t('customer_language')}</dt>
            <dd className="text-ink">{p.language === 'hi' ? t('customer_langHi') : t('customer_langEn')}</dd>
          </div>
          <div>
            <dt className="text-xs font-bold text-muted">{t('customer_joined')}</dt>
            <dd className="text-ink">{when(p.createdAt)}</dd>
          </div>
        </dl>
        <p className="mt-3 text-xs text-muted">
          {p.masked ? t('customer_maskedNote') : t('customer_auditedNote')}
        </p>
      </article>

      <div className="card-rows grid gap-4 min-[900px]:grid-cols-2">
        <Section
          title={t('customer_orders')}
          items={data.orders}
          empty={t('customer_nothing')}
          hidden={t('customer_noAccess')}
        >
          {data.orders?.map((o) => (
            <li key={o.code} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
              <span lang="en" className="font-bold text-ink">
                {o.code}
              </span>
              <span className="text-muted">
                {orderLabel(o.status)} · {formatPrice(o.totalPaise)} · {when(o.at)}
              </span>
            </li>
          ))}
        </Section>
        <Section
          title={t('customer_services')}
          items={data.serviceRequests}
          empty={t('customer_nothing')}
          hidden={t('customer_noAccess')}
        >
          {data.serviceRequests?.map((r) => (
            <li key={r.code} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
              <span lang="en" className="font-bold text-ink">
                {r.code}
              </span>
              <span className="text-muted">
                {serviceLabel(r.status)} · {when(r.at)}
              </span>
            </li>
          ))}
        </Section>
        <Section
          title={t('customer_tickets')}
          items={data.tickets}
          empty={t('customer_nothing')}
          hidden={t('customer_noAccess')}
        >
          {data.tickets?.map((r) => (
            <li key={r.code} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
              <span lang="en" className="font-bold text-ink">
                {r.code}
              </span>
              <span className="text-muted">
                {ticketLabel(r.status)} · {when(r.at)}
              </span>
            </li>
          ))}
        </Section>
        <Section
          title={t('customer_refunds')}
          items={data.refunds}
          empty={t('customer_nothing')}
          hidden={t('customer_noAccess')}
        >
          {data.refunds?.map((r) => (
            <li key={r.id} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
              <span className="font-bold text-ink">{formatPrice(r.amountPaise)}</span>
              <span className="text-muted">
                {refundLabel(r.status)} · {when(r.at)}
              </span>
            </li>
          ))}
        </Section>
      </div>

      <div className="card-rows grid gap-4 min-[900px]:grid-cols-2">
        <section aria-labelledby="customer-coins" className={adminCard}>
          <h3 id="customer-coins" className="font-heading text-base font-extrabold text-ink">
            {t('customer_coins')}
          </h3>
          {data.coins ? (
            <p data-row="body" className="mt-2 text-sm text-ink">
              {t('customer_coinsLine', { balance: data.coins.balance, earned: data.coins.lifetimeEarned })}
            </p>
          ) : (
            <p data-row="body" className="mt-2 text-sm text-muted">
              {t('customer_noAccess')}
            </p>
          )}
        </section>
        <section aria-labelledby="customer-consents" className={adminCard}>
          <h3 id="customer-consents" className="font-heading text-base font-extrabold text-ink">
            {t('customer_consents')}
          </h3>
          {data.consents.length === 0 ? (
            <p data-row="body" className="mt-2 text-sm text-muted">
              {t('customer_nothing')}
            </p>
          ) : (
            <ul data-row="body" className="mt-2 divide-y divide-line-card">
              {data.consents.map((c) => {
                const purpose = statusOf(CONSENT_PURPOSES, c.purpose);
                return (
                  <li key={c.purpose} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
                    <span className="font-bold text-ink">
                      {purpose ? t(`purpose_${purpose}`) : c.purpose}
                    </span>
                    <span className="text-muted">
                      {c.granted ? t('customer_consentOn') : t('customer_consentOff')} · {when(c.at)}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      <CustomerBlocks userId={p.id} />
    </div>
  );
}

function Section({
  title,
  items,
  empty,
  hidden,
  children,
}: {
  title: string;
  items: readonly unknown[] | null;
  empty: string;
  hidden: string;
  children: React.ReactNode;
}) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className={adminCard}>
      <h3 id={headingId} className="font-heading text-base font-extrabold text-ink">
        {title}
      </h3>
      {items === null ? (
        <p data-row="body" className="mt-2 text-sm text-muted">
          {hidden}
        </p>
      ) : items.length === 0 ? (
        <p data-row="body" className="mt-2 text-sm text-muted">
          {empty}
        </p>
      ) : (
        <ul data-row="body" className="mt-2 divide-y divide-line-card">
          {children}
        </ul>
      )}
    </section>
  );
}
