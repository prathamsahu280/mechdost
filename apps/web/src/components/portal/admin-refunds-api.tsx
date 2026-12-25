'use client';

import { useLocale, useTranslations } from 'next-intl';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type SyntheticEvent,
} from 'react';
import {
  ADMIN_REFUND_VIEWS,
  type AdminRefund,
  type AdminRefundView,
  type RefundDestinationInput,
} from '@mechdost/shared/refunds-api';
import { REFUND_REJECT_REASONS, type RefundRejectReason } from '@mechdost/shared/state';
import { track } from '@/lib/analytics';
import { formatDate, formatPrice } from '@/lib/format';
import {
  REFUND_FLAGS,
  refundMatchesFlag,
  type RefundFlag,
  isRefundReference,
  refundErrorKey,
  refundFailureKey,
} from '@/lib/refund-views';
import { DataTable, type Column } from './admin-ia/data-table';
import { ListFilterBar, rowMatches, useListFilters, type FlagFilter } from './admin-ia/list-filters';
import type { MenuAction } from './admin-ia/more-menu';
import { RecordMissing, useNamedRecord, useOpenRecord } from './admin-ia/open-record';
import { SidePanel } from './admin-ia/side-panel';
import { QuietQueue } from './admin-ia/quiet-queue';
import { partHref, useSectionParts, useSubSections } from './admin-ia/sub-sections';
import { AdminHeaderActions } from './admin-page-header';
import { useDisclosureFocus } from '@/lib/use-disclosure-focus';
import { portalField, portalPrimary, portalQuiet } from './portal-styles';
import { RefundSettleForm } from './refund-settle-form';
import { EmptyState, StatusBadge } from './admin-ui';

type List =
  | { kind: 'loading' }
  | { kind: 'error'; code: string }
  | { kind: 'ok'; items: AdminRefund[]; nextCursor: string | null };

const POLL_MS = 20_000;
/** A refund has no code of its own: Home names it by its id. */
const REFUND_ID = /^[0-9a-f]{8}-[0-9a-f-]{27}$/i;
const click = (id: string) => {
  track('click', { id, path: window.location.pathname });
};

/**
 * Admin refund queue on the API (real sign-in; spec 05, decision 2026-11-15 "All need approval"): every refund waits
 * here. One primary action per refund: finance approves it (not the person who asked), or declines it with a reason
 * code. A cash-on-delivery refund, once approved, is paid by hand: finance sees the payout details, pays, and records
 * the UTR. Every change sends the refund's `version`; a 409 reloads it. Refreshes every 20 s.
 *
 * Page anatomy (spec 08 "Admin shell"): header with one primary action ("Review next") and a More menu, the shared
 * filter bar, the shared table with a row kebab, and the refund's detail in the side panel with a sticky action
 * footer. The refund views are the section's declared parts (`?tab=<view>`).
 */
export function RefundQueueApi() {
  const t = useTranslations('refunds');
  const locale = useLocale();
  useSectionParts(ADMIN_REFUND_VIEWS.map((v) => ({ id: v, label: t(`view_${v}`) })));
  const part = useSubSections().active;
  const view: AdminRefundView = ADMIN_REFUND_VIEWS.find((v) => v === part) ?? 'waiting';
  const [list, setList] = useState<List>({ kind: 'loading' });
  const [counts, setCounts] = useState<{ waiting: number; overdue: number } | null>(null);
  const { open: selected, show, close } = useOpenRecord();
  const filterDefs = useMemo<FlagFilter[]>(
    () => REFUND_FLAGS.map((id) => ({ id, label: t(`filter_${id}`) })),
    [t],
  );
  const filters = useListFilters('refunds', filterDefs);

  const load = useCallback(
    async (cursor?: string) => {
      const { fetchRefunds } = await import('@/lib/refunds-api');
      const res = await fetchRefunds(locale, view, cursor);
      if (!res.ok) {
        setList({ kind: 'error', code: res.code });
        return;
      }
      setCounts(res.data.counts);
      setList((prev) =>
        cursor && prev.kind === 'ok'
          ? { kind: 'ok', items: [...prev.items, ...res.data.items], nextCursor: res.data.nextCursor }
          : { kind: 'ok', items: res.data.items, nextCursor: res.data.nextCursor },
      );
    },
    [locale, view],
  );

  useEffect(() => {
    setList({ kind: 'loading' });
  }, [view]);

  useEffect(() => {
    void load();
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, POLL_MS);
    return () => {
      window.clearInterval(id);
    };
  }, [load]);

  const all = list.kind === 'ok' ? list.items : [];
  const visible = all.filter(
    (r) =>
      filters.state.flags.every((f) => refundMatchesFlag(r, f as RefundFlag)) &&
      rowMatches(
        `${r.orderCode ?? ''} ${r.groupCode} ${formatPrice(r.amountPaise)} ${t(`status_${r.status}`)} ${t(`source_${r.source}`)}`,
        filters.state,
      ),
  );
  const { record, missing, acted } = useNamedRecord<AdminRefund>({
    open: selected,
    close,
    // Home names the refund; a notice only knows the order it belongs to, and its address carries the right view.
    inList:
      selected === null
        ? null
        : (all.find((i) => i.id === selected) ??
          all.find((i) => i.groupCode === selected || i.orderCode === selected) ??
          null),
    settled: list.kind === 'ok',
    // A checkout can have several refunds: the panel is bound to the one it opened.
    idOf: (r) => r.id,
    show,
    fetchOne: async (id) => {
      if (!REFUND_ID.test(id)) return null;
      const { fetchRefund } = await import('@/lib/refunds-api');
      const res = await fetchRefund(locale, id);
      return res.ok ? res.data : null;
    },
  });
  const replace = async (next: AdminRefund) => {
    setList((prev) =>
      prev.kind === 'ok' ? { ...prev, items: prev.items.map((i) => (i.id === next.id ? next : i)) } : prev,
    );
    await load();
    acted();
  };
  const nextCursor = list.kind === 'ok' ? list.nextCursor : null;
  const next = visible[0];
  const hasNext = nextCursor !== null;
  const open = (id: string, trigger: string) => {
    click(trigger);
    show(id);
  };
  const menu: MenuAction[] = [
    {
      id: 'refresh',
      label: t('refresh'),
      onSelect: () => {
        click('admin_refund_refresh');
        void load();
      },
    },
    ...(hasNext
      ? [
          {
            id: 'more',
            label: t('loadMore'),
            onSelect: () => {
              click('admin_refund_load_more');
              if (nextCursor) void load(nextCursor);
            },
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-4">
      <AdminHeaderActions menu={menu}>
        {next ? (
          <button
            type="button"
            onClick={() => {
              open(next.id, 'admin_refund_review_next');
            }}
            className={portalPrimary}
          >
            {t('reviewNext')}
          </button>
        ) : null}
      </AdminHeaderActions>
      {counts && counts.waiting + counts.overdue > 0 ? (
        <p className="text-sm text-muted" role="status">
          {t('waitingCount', { count: counts.waiting, overdue: counts.overdue })}
        </p>
      ) : null}
      {all.length > 0 ? (
        <ListFilterBar
          filters={filterDefs}
          state={filters.state}
          onQuery={filters.setQuery}
          onToggle={filters.toggle}
          onClear={filters.clear}
          shown={visible.length}
          total={all.length}
        />
      ) : null}
      <RecordMissing missing={missing} />
      {list.kind === 'loading' ? (
        <p role="status" className="text-sm text-muted">
          {t('loading')}
        </p>
      ) : null}
      {list.kind === 'error' ? (
        <div className="flex flex-wrap items-center gap-3">
          <p role="alert" className="text-sm font-bold text-ink">
            {t(refundErrorKey(list.code))}
          </p>
          <button type="button" onClick={() => void load()} className={portalQuiet}>
            {t('retry')}
          </button>
        </div>
      ) : null}
      {list.kind === 'ok' && all.length === 0 ? (
        view === 'waiting' ? (
          <QuietQueue
            queue="refunds"
            history={(tab) => {
              const to = ADMIN_REFUND_VIEWS.find((v) => v === tab && v !== view);
              return to
                ? { name: t(`view_${to}`), href: partHref(locale === 'hi' ? '/hi' : '', 'refunds', to) }
                : null;
            }}
          />
        ) : (
          <EmptyState title={t('empty')} />
        )
      ) : null}
      {visible.length > 0 ? (
        <RefundRows
          rows={visible}
          onOpen={(r) => {
            open(r.id, 'admin_refund_open');
          }}
        />
      ) : null}
      {hasNext ? (
        <button
          type="button"
          onClick={() => {
            if (nextCursor) void load(nextCursor);
          }}
          className={portalQuiet}
        >
          {t('loadMore')}
        </button>
      ) : null}
      <RefundPanel
        refund={record}
        onClose={close}
        onChanged={(next) => {
          void replace(next);
        }}
      />
    </div>
  );
}

/**
 * The refund table: status, the order, the amount (right-aligned), where it came from, how long ago it was asked;
 * the row kebab opens the same side panel (every money action stays inside the panel, never one click from a list).
 */
export function RefundRows({
  rows,
  onOpen,
}: {
  rows: readonly AdminRefund[];
  onOpen: (r: AdminRefund) => void;
}) {
  const t = useTranslations('refunds');
  const s = useTranslations('adminShell');
  const locale = useLocale();
  const columns: Column<AdminRefund>[] = [
    {
      id: 'status',
      header: s('colStatus'),
      render: (r) => (
        <span className="inline-flex flex-wrap items-center gap-1">
          <StatusBadge code={r.status === 'approved' ? 'in_progress' : r.status}>
            {t(`status_${r.status}`)}
          </StatusBadge>
          {r.overdue ? <StatusBadge tone="danger">{t('overdueBadge')}</StatusBadge> : null}
        </span>
      ),
    },
    { id: 'order', header: t('order'), nowrap: true, render: (r) => r.orderCode ?? r.groupCode },
    {
      id: 'amount',
      header: t('amount'),
      numeric: true,
      render: (r) => <span className="font-bold">{formatPrice(r.amountPaise)}</span>,
    },
    { id: 'source', header: t('sourceLabel'), render: (r) => t(`source_${r.source}`) },
    { id: 'asked', header: s('colAge'), render: (r) => formatDate(r.requestedAt, locale) },
  ];
  return (
    <DataTable
      caption={t('tableCaption')}
      rows={rows}
      getKey={(r) => r.id}
      columns={columns}
      identity="order"
      onOpen={onOpen}
      rowLabel={(r) => r.orderCode ?? r.groupCode}
      rowActions={(r) => [
        {
          id: 'open',
          label: t(`rowAction_${r.status === 'requested' ? 'review' : 'open'}`),
          onSelect: () => {
            onOpen(r);
          },
        },
      ]}
    />
  );
}

function RefundPanel({
  refund,
  onClose,
  onChanged,
}: {
  refund: AdminRefund | null;
  onClose: () => void;
  onChanged: (next: AdminRefund) => void;
}) {
  const t = useTranslations('refunds');
  const locale = useLocale();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<'approved' | 'declined' | 'paid' | 'settled' | null>(null);
  const [settling, setSettling] = useState(false);
  const settleOpener = useRef<HTMLButtonElement>(null);
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState<RefundRejectReason>('not_eligible');
  const [reference, setReference] = useState('');
  const [destination, setDestination] = useState<RefundDestinationInput | null>(null);
  const id = refund?.id ?? null;
  // Closing the decline step returns focus to its opener, which is replaced while the step is open.
  useDisclosureFocus(declining && id ? `reject-${id}` : null);

  // A different refund (or none) starts from a clean panel.
  useEffect(() => {
    setBusy(false);
    setError(null);
    setMessage(null);
    setSettling(false);
    setDeclining(false);
    setReason('not_eligible');
    setReference('');
    setDestination(null);
  }, [id]);

  const run = async (
    r: AdminRefund,
    action: 'approve' | 'reject' | 'markPaid',
    done: 'approved' | 'declined' | 'paid',
  ) => {
    setBusy(true);
    setError(null);
    const api = await import('@/lib/refunds-api');
    const res =
      action === 'approve'
        ? await api.approveRefund(locale, r.id, r.version)
        : action === 'reject'
          ? await api.rejectRefund(locale, r.id, { version: r.version, reasonCode: reason })
          : await api.markRefundPaid(locale, r.id, { version: r.version, reference: reference.trim() });
    setBusy(false);
    if (!res.ok) {
      setError(res.code);
      // A refund that changed meanwhile is reloaded so the next try uses its current version.
      if (res.code === 'STALE_REFUND' || res.code === 'NOT_PENDING') {
        const fresh = await api.fetchRefund(locale, r.id);
        if (fresh.ok) onChanged(fresh.data);
      }
      return;
    }
    setMessage(done);
    setDeclining(false);
    onChanged(res.data);
  };

  const showDestination = async (r: AdminRefund) => {
    click('admin_refund_show_destination');
    setError(null);
    const { fetchRefundDestination } = await import('@/lib/refunds-api');
    const res = await fetchRefundDestination(locale, r.id);
    if (res.ok) setDestination(res.data);
    else setError(res.code);
  };

  const submitPaid = (e: SyntheticEvent) => {
    e.preventDefault();
    if (!refund) return;
    if (!isRefundReference(reference)) {
      setError('REFUND_REFERENCE');
      return;
    }
    click('admin_refund_mark_paid');
    void run(refund, 'markPaid', 'paid');
  };

  const closeSettle = () => {
    setSettling(false);
    // Focus goes back to the button that opened the form (a form opened by a button can always be closed).
    window.setTimeout(() => settleOpener.current?.focus(), 0);
  };

  const manualApproved = refund?.mode === 'bank_upi' && refund.status === 'approved';
  let footer: ReactNode = null;
  if (refund?.status === 'requested' && refund.canApprove) {
    footer = declining ? (
      <>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            click('admin_refund_reject');
            void run(refund, 'reject', 'declined');
          }}
          className={portalPrimary}
        >
          {t('rejectConfirm')}
        </button>
        <button
          data-panel-cancel={`reject-${refund.id}`}
          type="button"
          onClick={() => {
            setDeclining(false);
          }}
          className={portalQuiet}
        >
          {t('rejectKeep')}
        </button>
      </>
    ) : (
      <>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            click('admin_refund_approve');
            void run(refund, 'approve', 'approved');
          }}
          className={portalPrimary}
        >
          {busy ? t('approveBusy') : t('approve')}
        </button>
        <button
          data-disclosure-trigger={`reject-${refund.id}`}
          type="button"
          onClick={() => {
            setDeclining(true);
          }}
          className={portalQuiet}
        >
          {t('reject')}
        </button>
      </>
    );
  } else if (refund?.status === 'needs_reconciliation' && refund.canSettle && !settling) {
    footer = (
      <button
        ref={settleOpener}
        data-testid="refund-settle-open"
        type="button"
        onClick={() => {
          click('admin_refund_settle_open');
          setSettling(true);
        }}
        className={portalPrimary}
      >
        {t('settleOpen')}
      </button>
    );
  } else if (manualApproved) {
    footer = (
      <button type="submit" form="refund-pay-form" disabled={busy} className={portalPrimary}>
        {busy ? t('markPaidBusy') : t('markPaid')}
      </button>
    );
  }

  return (
    <SidePanel
      open={refund !== null}
      onClose={onClose}
      title={refund ? `${formatPrice(refund.amountPaise)} · ${t(`status_${refund.status}`)}` : t('title')}
      footer={footer}
      onEscape={() => {
        if (!declining) return false;
        setDeclining(false);
        return true;
      }}
    >
      {refund ? (
        <RefundBody
          refund={refund}
          destination={destination}
          message={message}
          error={error}
          settling={settling}
          declining={declining}
          reason={reason}
          onReason={setReason}
          reference={reference}
          onReference={setReference}
          onShowDestination={() => void showDestination(refund)}
          onSubmitPaid={submitPaid}
          onChanged={onChanged}
          onCloseSettle={closeSettle}
          onSettled={(next) => {
            setSettling(false);
            setMessage('settled');
            onChanged(next);
          }}
        />
      ) : null}
    </SidePanel>
  );
}

function RefundBody({
  refund,
  destination,
  message,
  error,
  settling,
  declining,
  reason,
  onReason,
  reference,
  onReference,
  onShowDestination,
  onSubmitPaid,
  onChanged,
  onCloseSettle,
  onSettled,
}: {
  refund: AdminRefund;
  destination: RefundDestinationInput | null;
  message: 'approved' | 'declined' | 'paid' | 'settled' | null;
  error: string | null;
  settling: boolean;
  declining: boolean;
  reason: RefundRejectReason;
  onReason: (r: RefundRejectReason) => void;
  reference: string;
  onReference: (v: string) => void;
  onShowDestination: () => void;
  onSubmitPaid: (e: SyntheticEvent) => void;
  onChanged: (next: AdminRefund) => void;
  onCloseSettle: () => void;
  onSettled: (next: AdminRefund) => void;
}) {
  const t = useTranslations('refunds');
  const locale = useLocale();
  const manualApproved = refund.mode === 'bank_upi' && refund.status === 'approved';
  return (
    <div>
      <dl className="grid gap-x-6 gap-y-2 text-sm">
        <div>
          <dt className="text-muted">{t('order')}</dt>
          <dd className="font-bold text-ink">{refund.orderCode ?? refund.groupCode}</dd>
        </div>
        <div>
          <dt className="text-muted">{t(`source_${refund.source}`)}</dt>
          <dd className="font-bold text-ink">{t(`reason_${refund.reasonCode}`)}</dd>
        </div>
        <div>
          <dt className="text-muted">{t('asked', { date: formatDate(refund.requestedAt, locale) })}</dt>
          <dd className="font-bold text-ink">
            {refund.requestedBy ? t('requestedByStaff') : t('requestedBySystem')}
          </dd>
        </div>
        <div>
          <dt className="text-muted">{t('modeLabel')}</dt>
          <dd className="font-bold text-ink">{t(`mode_${refund.mode}`)}</dd>
        </div>
        {refund.note ? (
          <div>
            <dt className="text-muted">{t('note')}</dt>
            <dd className="text-ink" data-user-content>
              {refund.note}
            </dd>
          </div>
        ) : null}
        {refund.providerRefundId ? (
          <div>
            <dt className="text-muted">{t('providerRefund')}</dt>
            <dd className="font-mono text-ink">{refund.providerRefundId}</dd>
          </div>
        ) : null}
      </dl>
      {refund.overdue ? <p className="mt-3 text-sm font-bold text-ink">{t('overdueNote')}</p> : null}
      {refund.status === 'needs_reconciliation' ? (
        <p className="mt-3 text-sm font-bold text-ink">
          {t('reconcileNote', { reason: t(refundFailureKey(refund.failureCode ?? '')) })}
        </p>
      ) : null}
      {refund.providerReportedPaise ? (
        <p className="mt-3 text-sm text-ink">
          {t('reportedNote', { amount: formatPrice(refund.providerReportedPaise) })}
        </p>
      ) : null}
      {refund.status === 'failed' ? (
        <p className="mt-3 text-sm text-ink">
          {t('failureNote', { reason: t(refundFailureKey(refund.failureCode ?? '')) })}
        </p>
      ) : null}
      {refund.status === 'rejected' && refund.rejectReasonCode ? (
        <p className="mt-3 text-sm text-ink">{t(`rejectReason_${refund.rejectReasonCode}`)}</p>
      ) : null}
      {refund.settleReasonCode ? (
        <p className="mt-3 text-sm text-ink">
          {t('settledBy', { reason: t(`settleReason_${refund.settleReasonCode}`) })}
        </p>
      ) : null}
      {refund.creditNote ? (
        <p className="mt-3 text-sm font-bold text-ink">
          {t('creditNote', {
            number: refund.creditNote.number,
            amount: formatPrice(refund.creditNote.totalPaise),
          })}
        </p>
      ) : null}
      {refund.manualReference ? (
        <p className="mt-3 text-sm font-bold text-ink">
          <span>{t('paidWith')}</span> <span data-user-content>{refund.manualReference}</span>
        </p>
      ) : null}
      {refund.destinationMasked && !destination ? (
        <p className="mt-3 text-sm text-ink">{t('destinationMasked', { value: refund.destinationMasked })}</p>
      ) : null}
      {destination ? (
        <p className="mt-3 text-sm font-bold text-ink">
          {destination.kind === 'upi'
            ? t('destinationUpi', { value: destination.upiId })
            : t('destinationBank', {
                name: destination.accountName,
                number: destination.accountNumber,
                ifsc: destination.ifsc,
              })}
        </p>
      ) : null}

      {refund.status === 'requested' && !refund.canApprove ? (
        <p className="mt-5 text-sm font-bold text-ink">{t('fourEyes')}</p>
      ) : null}
      {refund.status === 'requested' && refund.canApprove && declining ? (
        <div className="mt-5">
          <label className="block text-sm font-bold text-ink">
            {t('rejectReasonLabel')}
            <select
              value={reason}
              onChange={(e) => {
                onReason(e.target.value as RefundRejectReason);
              }}
              className={portalField}
            >
              {REFUND_REJECT_REASONS.map((r) => (
                <option key={r} value={r}>
                  {t(`rejectReason_${r}`)}
                </option>
              ))}
            </select>
          </label>
          <p className="mt-1 text-xs text-muted">{t('rejectNote')}</p>
        </div>
      ) : null}

      {refund.status === 'needs_reconciliation' ? (
        refund.canSettle ? (
          settling ? (
            <div className="mt-5">
              <RefundSettleForm
                refund={refund}
                onClose={onCloseSettle}
                onStale={onChanged}
                onSettled={onSettled}
              />
            </div>
          ) : null
        ) : (
          <p className="mt-5 text-sm font-bold text-ink">{t('settleFourEyes')}</p>
        )
      ) : null}

      {manualApproved ? (
        <form id="refund-pay-form" onSubmit={onSubmitPaid} className="mt-5" noValidate>
          <h3 className="font-heading text-base font-extrabold text-ink">{t('payTitle')}</h3>
          <p className="mt-1 text-sm text-muted">{t('payIntro')}</p>
          {refund.requestedBy ? <p className="mt-1 text-sm text-muted">{t('ownerOverrideNote')}</p> : null}
          {!destination ? (
            <button type="button" onClick={onShowDestination} className={`${portalQuiet} mt-3`}>
              {t('showDestination')}
            </button>
          ) : null}
          <label className="mt-3 block text-sm font-bold text-ink">
            {t('referenceLabel')}
            <input
              value={reference}
              onChange={(e) => {
                onReference(e.target.value);
              }}
              autoComplete="off"
              maxLength={35}
              aria-invalid={error === 'REFUND_REFERENCE' ? true : undefined}
              aria-describedby="refund-reference-hint"
              className={portalField}
            />
          </label>
          <p id="refund-reference-hint" className="mt-1 text-xs text-muted">
            {t('referenceHint')}
          </p>
        </form>
      ) : null}

      {message ? (
        <p role="status" className="mt-4 text-sm font-bold text-ink">
          {t(message)}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="mt-4 text-sm font-bold text-ink">
          {t(refundErrorKey(error))}
        </p>
      ) : null}
    </div>
  );
}
