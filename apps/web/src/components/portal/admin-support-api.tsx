'use client';

import { MessageCircle } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { DataTable, type Column } from './admin-ia/data-table';
import { ListFilterBar, rowMatches, useListFilters, type FlagFilter } from './admin-ia/list-filters';
import { RecordMissing, useNamedRecord, useOpenRecord } from './admin-ia/open-record';
import { SidePanel } from './admin-ia/side-panel';
import { QuietQueue } from './admin-ia/quiet-queue';
import { partHref, useSectionParts, useSubSections } from './admin-ia/sub-sections';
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
  SUPPORT_BODY_MAX,
  SupportInbox,
  SupportInboxTicket,
  SupportReplied,
  SupportStatusChanged,
  type SupportInboxItemDto,
  type SupportInboxTicketDto,
} from '@mechdost/shared/support-api';
import {
  CannedReplyList,
  SupportAgentList,
  SupportAssigned,
  SupportConfirmed,
  type CannedReply,
  type SupportAgentDto,
} from '@mechdost/shared/support-inbox';
import { adminApi } from '@/lib/admin-api';
import { commonErrorKey, type CommonErrorKey } from '@/lib/api-error-key';
import { track } from '@/lib/analytics';
import { formatDate } from '@/lib/format';
import {
  bodyError,
  inboxItemOf,
  inboxSla,
  isActive,
  supportErrorKey,
  threadFromApi,
  type SupportErrorKey,
} from '@/lib/support-view';
import { CannedRepliesEditor } from './admin-canned-replies-api';
import { StaffRefundApi } from '@/components/support/staff-refund-api';
import { TicketThread, useTicketLabels } from '@/components/support/ticket-thread';
import { AdminHeaderActions } from './admin-page-header';
import { portalField, portalPrimary, portalQuiet } from './portal-styles';
import { EmptyState, StatusBadge, adminCard } from './admin-ui';

type Problem = { ns: 'support'; key: SupportErrorKey } | { ns: 'portal'; key: CommonErrorKey };

function problemOf(code: string): Problem {
  const key = supportErrorKey(code);
  return key ? { ns: 'support', key } : { ns: 'portal', key: commonErrorKey(code) };
}

/**
 * Admin → Support inbox on the API (spec 09; real sign-in builds, loaded by `admin-support.tsx`). The API answers
 * in the staff member's cities, earliest reply deadline first. Opening a request loads its conversation (internal
 * notes included); staff reply or add a note, and resolve or reopen it through the ticket state machine.
 */
export function AdminSupportApi() {
  const t = useTranslations('support');
  const p = useTranslations('portal');
  const locale = useLocale();
  // Active and done are the section's declared parts (`?tab=active|done`).
  useSectionParts([
    { id: 'active', label: t('filter_active') },
    { id: 'done', label: t('filter_done') },
  ]);
  const part = useSubSections().active;
  const filter: 'active' | 'done' = part === 'done' ? 'done' : 'active';
  const filterDefs = useMemo<FlagFilter[]>(
    () => [
      { id: 'mine', label: t('assignFilter_me') },
      { id: 'unassigned', label: t('assignFilter_unassigned') },
      { id: 'overdue', label: t('filter_overdue') },
      { id: 'whatsapp', label: t('filter_whatsapp') },
    ],
    [t],
  );
  const filters = useListFilters('support', filterDefs);
  const flags = filters.state.flags;
  // "Mine" and "Not assigned" are answered by the API (the viewer's id is not known here); the rest filter the page.
  const assignee: 'all' | 'me' | 'unassigned' = flags.includes('mine')
    ? 'me'
    : flags.includes('unassigned')
      ? 'unassigned'
      : 'all';
  const [agents, setAgents] = useState<SupportAgentDto[]>([]);
  const [canned, setCanned] = useState<{ replies: CannedReply[]; canEdit: boolean }>({
    replies: [],
    canEdit: false,
  });
  const [items, setItems] = useState<SupportInboxItemDto[] | null>(null);
  const [error, setError] = useState<CommonErrorKey | null>(null);
  const { open: openCode, show, close } = useOpenRecord();

  // The remembered chips come one render after the first, so two answers are on their way: only the newest may write.
  const seq = useRef(0);
  const load = useCallback(async () => {
    const mine = ++seq.current;
    const query = assignee === 'all' ? '' : `&assignee=${assignee}`;
    const res = await adminApi(locale, `/admin/support/tickets?view=${filter}${query}`, SupportInbox);
    if (mine !== seq.current) return;
    if (!res.ok) {
      setError(commonErrorKey(res.code));
      return;
    }
    setError(null);
    setItems(res.data.tickets);
  }, [locale, filter, assignee]);

  useEffect(() => {
    void load();
  }, [load]);

  const loadCanned = useCallback(async () => {
    const res = await adminApi(locale, '/admin/support/canned-replies', CannedReplyList);
    if (res.ok) setCanned(res.data);
  }, [locale]);

  // The agents and canned replies change rarely: loaded once per visit, not per request.
  useEffect(() => {
    void (async () => {
      const res = await adminApi(locale, '/admin/support/agents', SupportAgentList);
      if (res.ok) setAgents(res.data.agents);
    })();
    void loadCanned();
  }, [locale, loadCanned]);

  const visible = (items ?? []).filter(
    (i) =>
      supportMatchesFlags(i, flags) &&
      rowMatches(
        `${i.code} ${i.customerName ?? ''} ${i.orderCode ?? ''} ${i.serviceCode ?? ''}`,
        filters.state,
      ),
  );
  // "Mine" and "Not assigned" are remembered and answered by the API: a request that Home or the bell names is often in neither.
  const { record, missing, acted } = useNamedRecord<SupportInboxItemDto>({
    open: openCode,
    close,
    inList: (items ?? []).find((i) => i.code === openCode) ?? null,
    settled: items !== null && error === null,
    fetchOne: async (code) => {
      const res = await adminApi(
        locale,
        `/admin/support/tickets/${encodeURIComponent(code)}`,
        SupportInboxTicket,
      );
      return res.ok ? inboxItemOf(res.data) : null;
    },
    staysOpen: (i) => isActive(i.status) === (filter === 'active'),
  });
  const changed = async () => {
    await load();
    acted();
  };
  const next = visible[0];
  const openTicket = (code: string, id: string) => {
    track('click', { id, path: window.location.pathname });
    show(code);
  };

  return (
    <section aria-labelledby="admin-page-title" className="space-y-4">
      <AdminHeaderActions
        menu={[
          {
            id: 'refresh',
            label: t('refresh'),
            onSelect: () => {
              track('click', { id: 'admin_support_refresh', path: window.location.pathname });
              void load();
            },
          },
        ]}
      >
        {next ? (
          <button
            type="button"
            onClick={() => {
              openTicket(next.code, 'admin_support_open_next');
            }}
            className={portalPrimary}
          >
            {t('openNext')}
          </button>
        ) : null}
      </AdminHeaderActions>
      {/* "Mine" and "Not assigned" are answered by the API: with one of them on, an empty list is not an empty inbox. */}
      {(items?.length ?? 0) > 0 || (items !== null && assignee !== 'all') ? (
        <ListFilterBar
          filters={filterDefs}
          state={filters.state}
          onQuery={filters.setQuery}
          onToggle={filters.toggle}
          onClear={filters.clear}
          shown={visible.length}
          total={items?.length ?? 0}
        />
      ) : null}
      <RecordMissing missing={missing} />
      {canned.canEdit ? <CannedRepliesEditor replies={canned.replies} onChanged={loadCanned} /> : null}
      {error ? (
        <div role="alert" className={`${adminCard} space-y-3`}>
          <p className="text-sm font-bold text-error">{p(error)}</p>
          <button
            type="button"
            className={portalQuiet}
            onClick={() => {
              setError(null);
              void load();
            }}
          >
            {p('api_common_retry')}
          </button>
        </div>
      ) : items === null ? (
        <p role="status" className="rounded-card border border-line-card bg-surface p-5 text-sm text-muted">
          {p('api_common_loading')}
        </p>
      ) : items.length === 0 ? (
        filter === 'active' && assignee === 'all' ? (
          <QuietQueue
            queue="support"
            history={(tab) =>
              tab === 'done'
                ? {
                    name: t('filter_done'),
                    href: partHref(locale === 'hi' ? '/hi' : '', 'support', 'done'),
                  }
                : null
            }
          />
        ) : (
          <EmptyState title={t('inboxEmpty')} />
        )
      ) : visible.length > 0 ? (
        <InboxRows
          rows={visible}
          onOpen={(i) => {
            openTicket(i.code, 'admin_support_open');
          }}
        />
      ) : null}
      <TicketPanel
        item={record}
        agents={agents}
        canned={canned.replies}
        onClose={close}
        onChanged={changed}
      />
    </section>
  );
}

/** True when the ticket has every property the active filter chips name (assignee is answered by the API). */
export function supportMatchesFlags(item: SupportInboxItemDto, flags: readonly string[]): boolean {
  return flags.every((f) => {
    if (f === 'overdue') return inboxSla(item) !== 'ok';
    if (f === 'whatsapp') return item.channel === 'whatsapp';
    if (f === 'unassigned') return item.assignee === null;
    return true;
  });
}

/** The inbox table: status and deadline, the request, the customer, what it is about, when it came in. */
export function InboxRows({
  rows,
  onOpen,
}: {
  rows: readonly SupportInboxItemDto[];
  onOpen: (item: SupportInboxItemDto) => void;
}) {
  const t = useTranslations('support');
  const s = useTranslations('adminShell');
  const locale = useLocale();
  const labels = useTicketLabels();
  const columns: Column<SupportInboxItemDto>[] = [
    {
      id: 'status',
      header: s('colStatus'),
      render: (item) => {
        const sla = inboxSla(item);
        return (
          <span className="inline-flex flex-wrap items-center gap-1">
            <StatusBadge tone="neutral">{labels.status(item.status)}</StatusBadge>
            {sla === 'ok' ? null : (
              <StatusBadge tone="danger">
                {t(sla === 'ack_overdue' ? 'overdueAck' : 'overdueResolve')}
              </StatusBadge>
            )}
          </span>
        );
      },
    },
    {
      id: 'ticket',
      header: t('colTicket'),
      nowrap: true,
      render: (item) => (
        <span>
          {item.channel === 'whatsapp' ? (
            <MessageCircle aria-hidden="true" className="mr-1 inline size-4 align-[-0.2em]" />
          ) : null}
          {item.code}
        </span>
      ),
    },
    {
      id: 'customer',
      header: t('colCustomer'),
      render: (item) => (
        <span data-user-content>
          {item.customerName ?? t('customerUnknown')}
          {item.isGuest ? <span className="ms-2 text-xs text-muted">({t('guestTag')})</span> : null}
        </span>
      ),
    },
    {
      id: 'about',
      header: t('colAbout'),
      render: (item) => `${labels.kind(item.kind)} · ${item.orderCode ?? item.serviceCode ?? '-'}`,
    },
    { id: 'age', header: s('colAge'), render: (item) => formatDate(item.createdAt, locale) },
  ];
  return (
    <DataTable
      caption={t('tableCaption')}
      rows={rows}
      getKey={(i) => i.code}
      columns={columns}
      identity="ticket"
      onOpen={onOpen}
      rowLabel={(i) => i.code}
      rowActions={(i) => [
        {
          id: 'open',
          label: s('openDetails'),
          onSelect: () => {
            onOpen(i);
          },
        },
      ]}
    />
  );
}

/**
 * One request in the side panel: its conversation, assignee, deletion confirmation and the staff reply form. The panel
 * stays mounted so Esc, the X and the backdrop return focus to the row that opened it; the sticky footer carries the
 * reply, resolve and "waiting for the customer" actions.
 */
function TicketPanel({
  item,
  ...rest
}: {
  item: SupportInboxItemDto | null;
  agents: readonly SupportAgentDto[];
  canned: readonly CannedReply[];
  onClose: () => void;
  onChanged: () => Promise<void>;
}) {
  // The last opened request stays mounted (closed) so the dialog's focus return still has a dialog to leave.
  const last = useRef<SupportInboxItemDto | null>(null);
  if (item) last.current = item;
  const shown = item ?? last.current;
  return shown ? <TicketSession key={shown.code} item={shown} open={item !== null} {...rest} /> : null;
}

function TicketSession({
  item,
  open,
  agents,
  canned,
  onClose,
  onChanged,
}: {
  item: SupportInboxItemDto;
  open: boolean;
  agents: readonly SupportAgentDto[];
  canned: readonly CannedReply[];
  onClose: () => void;
  onChanged: () => Promise<void>;
}) {
  const t = useTranslations('support');
  const tt = useTranslations('supportThread');
  const p = useTranslations('portal');
  const locale = useLocale();
  const labels = useTicketLabels();
  const [ticket, setTicket] = useState<SupportInboxTicketDto | null>(null);
  const [loadError, setLoadError] = useState<CommonErrorKey | null>(null);
  const [reply, setReply] = useState('');
  const [internal, setInternal] = useState(false);
  const [error, setError] = useState<Problem | null>(null);
  const [busy, setBusy] = useState(false);
  const field = `inbox-${item.code}`;

  const loadThread = useCallback(async () => {
    const res = await adminApi(locale, `/admin/support/tickets/${item.code}`, SupportInboxTicket);
    if (!res.ok) {
      setLoadError(commonErrorKey(res.code));
      return;
    }
    setLoadError(null);
    setTicket(res.data);
  }, [locale, item.code]);

  useEffect(() => {
    if (open) void loadThread();
  }, [open, loadThread]);

  async function refresh() {
    await Promise.all([loadThread(), onChanged()]);
  }

  async function onSubmit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const local = bodyError(reply, SUPPORT_BODY_MAX);
    if (local) {
      setError({ ns: 'support', key: local });
      document.getElementById(field)?.focus();
      return;
    }
    setBusy(true);
    const res = await adminApi(locale, `/admin/support/tickets/${item.code}/messages`, SupportReplied, {
      method: 'POST',
      body: { body: reply.trim(), internal },
    });
    setBusy(false);
    if (!res.ok) {
      setError(problemOf(res.code));
      return;
    }
    setError(null);
    setReply('');
    track('support_ticket', {
      action: internal ? 'internal_note' : 'staff_reply',
      kind: item.kind,
      channel: item.channel,
    });
    await refresh();
  }

  async function assign(assigneeId: string | null) {
    const version = ticket?.version ?? item.version;
    setBusy(true);
    const res = await adminApi(locale, `/admin/support/tickets/${item.code}/assign`, SupportAssigned, {
      method: 'POST',
      body: { assigneeId, version },
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.code === 'FORBIDDEN' ? { ns: 'support', key: 'api_err_assignee' } : problemOf(res.code));
      await refresh();
      return;
    }
    setError(null);
    track('support_ticket', { action: 'assigned', kind: item.kind, channel: item.channel });
    await refresh();
  }

  function insertCanned(key: string) {
    const picked = canned.find((r) => r.key === key);
    if (!picked) return;
    // The text of the viewer's language goes into the box; the agent edits it before sending.
    const text = locale === 'hi' ? picked.bodyHi : picked.bodyEn;
    setReply((current) =>
      current.trim()
        ? `${current.trim()}

${text}`
        : text,
    );
    track('support_ticket', { action: 'canned_inserted', kind: item.kind, channel: item.channel });
    document.getElementById(field)?.focus();
  }

  async function confirmDeletion() {
    const version = ticket?.version ?? item.version;
    setBusy(true);
    const res = await adminApi(
      locale,
      `/admin/support/tickets/${item.code}/deletion/confirm`,
      SupportConfirmed,
      {
        method: 'POST',
        body: { version },
      },
    );
    setBusy(false);
    if (!res.ok) {
      setError(
        res.code === 'FORBIDDEN' ? { ns: 'support', key: 'err_FORBIDDEN_DELETION' } : problemOf(res.code),
      );
      await refresh();
      return;
    }
    setError(null);
    track('support_ticket', { action: 'deletion_confirmed', kind: item.kind, channel: item.channel });
    await refresh();
  }

  async function move(to: 'resolved' | 'in_review' | 'awaiting_customer') {
    const version = ticket?.version ?? item.version;
    setBusy(true);
    const res = await adminApi(locale, `/admin/support/tickets/${item.code}/status`, SupportStatusChanged, {
      method: 'POST',
      body: { to, version },
    });
    setBusy(false);
    if (!res.ok) {
      setError(problemOf(res.code));
      await refresh();
      return;
    }
    setError(null);
    track('support_ticket', { action: 'status', to, channel: item.channel });
    await refresh();
  }

  const status = ticket?.status ?? item.status;
  const errorText = error
    ? error.ns === 'support'
      ? t(error.key, { max: SUPPORT_BODY_MAX })
      : p(error.key)
    : null;

  const footer: ReactNode =
    status === 'closed' || ticket === null ? null : (
      <>
        <button type="submit" form={`${field}-form`} disabled={busy} className={portalPrimary}>
          {t('sendStaff')}
        </button>
        <button
          type="button"
          disabled={busy}
          className={portalQuiet}
          onClick={() => {
            void move(status === 'resolved' ? 'in_review' : 'resolved');
          }}
        >
          {t(status === 'resolved' ? 'reopen' : 'resolve')}
        </button>
        {status === 'open' || status === 'in_review' ? (
          <button
            type="button"
            disabled={busy}
            className={portalQuiet}
            onClick={() => {
              void move('awaiting_customer');
            }}
          >
            {t('waitingMove')}
          </button>
        ) : null}
      </>
    );

  return (
    <SidePanel
      open={open}
      onClose={onClose}
      title={`${labels.kind(item.kind)} · ${item.code}`}
      footer={footer}
    >
      <div id={`${field}-body`} className="space-y-3">
        <p className="text-sm text-ink" data-user-content>
          {item.customerName ?? t('customerUnknown')}
          {item.isGuest ? <span className="ms-2 text-xs text-muted">({t('guestTag')})</span> : null}
          {item.channel === 'whatsapp' ? (
            <span className="ms-2 text-xs text-muted">· {t('viaWhatsApp')}</span>
          ) : null}
        </p>
        {loadError ? (
          <p role="alert" className="text-sm font-bold text-error">
            {p(loadError)}
          </p>
        ) : ticket === null ? (
          <p role="status" className="text-sm text-muted">
            {p('api_common_loading')}
          </p>
        ) : (
          <>
            {ticket.issueCode ? (
              <p className="text-xs font-bold text-muted">
                {tt('issueBadge', { issue: tt(`issue_${ticket.issueCode}`) })}
              </p>
            ) : null}
            <p className="text-sm text-ink" data-user-content>
              {t('customerLine', { name: ticket.staff.customerName ?? t('customerUnknown') })}
              {ticket.staff.customerPhoneMasked ? ` · ${ticket.staff.customerPhoneMasked}` : ''}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor={`${field}-assignee`} className="text-xs font-bold text-muted">
                {t('assigneeLabel')}
              </label>
              <select
                id={`${field}-assignee`}
                disabled={busy || status === 'closed'}
                value={ticket.staff.assignee?.id ?? ''}
                onChange={(e) => {
                  void assign(e.target.value === '' ? null : e.target.value);
                }}
                className={`${portalField} w-auto min-w-48`}
              >
                <option value="">{t('assigneeNone')}</option>
                {agents.map((a) => (
                  <option key={a.id} value={a.id} data-user-content>
                    {a.name ?? a.id}
                  </option>
                ))}
              </select>
            </div>
            {ticket.kind === 'deletion_request' ? (
              <div className="space-y-2 rounded-lg bg-private-bg p-3 text-sm text-private">
                <p>{t('deletionConfirmHelp')}</p>
                {ticket.staff.deletionConfirmedAt ? (
                  <p className="font-bold">
                    {t('deletionConfirmedAt', { date: formatDate(ticket.staff.deletionConfirmedAt, locale) })}
                  </p>
                ) : (
                  <button
                    type="button"
                    disabled={busy || status === 'closed'}
                    className={portalQuiet}
                    onClick={() => {
                      void confirmDeletion();
                    }}
                  >
                    {t('deletionConfirmBtn')}
                  </button>
                )}
              </div>
            ) : null}
            <TicketThread ticket={threadFromApi(ticket)} viewer="staff" />
            <StaffRefundApi code={ticket.code} refund={ticket.refund} onDone={refresh} />
          </>
        )}
        {status === 'closed' || ticket === null ? null : (
          <form
            id={`${field}-form`}
            onSubmit={(e) => {
              void onSubmit(e);
            }}
            noValidate
          >
            <label htmlFor={field} className="text-xs font-bold text-muted">
              {t('staffReplyLabel')}
            </label>
            {canned.length > 0 ? (
              <div className="mb-2">
                <label htmlFor={`${field}-canned`} className="text-xs font-bold text-muted">
                  {t('cannedLabel')}
                </label>
                <select
                  id={`${field}-canned`}
                  value=""
                  onChange={(e) => {
                    insertCanned(e.target.value);
                  }}
                  className={portalField}
                >
                  <option value="">{t('cannedNone')}</option>
                  {canned.map((r) => (
                    <option key={r.key} value={r.key}>
                      {locale === 'hi' ? r.titleHi : r.titleEn}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-xs text-muted">{t('cannedHint')}</p>
              </div>
            ) : null}
            <textarea
              id={field}
              rows={3}
              maxLength={SUPPORT_BODY_MAX}
              value={reply}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${field}-error` : undefined}
              onChange={(e) => {
                setReply(e.target.value);
              }}
              className={`${portalField} py-2`}
            />
            {item.channel === 'whatsapp' && !internal ? (
              <p className="mt-1 text-xs text-muted">{t('whatsAppNote')}</p>
            ) : null}
            <label className="mt-2 inline-flex min-h-11 items-center gap-2 text-sm text-ink">
              <input
                type="checkbox"
                checked={internal}
                onChange={(e) => {
                  setInternal(e.target.checked);
                }}
                className="size-6 shrink-0 accent-[var(--color-accent-button)]"
              />
              {t('internalToggle')}
            </label>
            {errorText ? (
              <p id={`${field}-error`} role="alert" className="mt-1 text-sm font-bold text-error">
                {errorText}
              </p>
            ) : null}
          </form>
        )}
      </div>
    </SidePanel>
  );
}
