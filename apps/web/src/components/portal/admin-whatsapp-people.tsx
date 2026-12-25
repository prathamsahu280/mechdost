'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { WhatsappPeople, WhatsappPerson } from '@mechdost/shared/admin-whatsapp-api';
import { WA_PEOPLE_FILTERS, type WaPeopleFilter } from '@mechdost/shared/whatsapp-report';
import { formatCount } from '@/lib/admin-analytics-view';
import { formatDateTimeIst } from '@/lib/format';
import { DataTable, type Column } from './admin-ia/data-table';
import { AdminToolbar } from './admin-page-header';
import { EmptyState, StatusBadge } from './admin-ui';
import { ApiListState, LoadMore } from './api-list-state';
import { useApiList } from './use-api-list';
import { useMessageType } from './use-message-type';

/** `+919812345621` as people read it aloud. A masked number stays as it came. */
const spoken = (phone: string) => phone.replace(/^\+91(\d{5})(\d{5})$/, '+91 $1 $2');

/**
 * The people behind the counts: one line per number, whoever was last in touch first. The API decides who sees numbers in full and
 * names (super admins), masks them for everybody else, and answers with nobody when the list is switched off in the settings. This
 * screen only shows what came.
 */
export function AdminWhatsappPeople({ from, to }: { from: string; to: string }) {
  const w = useTranslations('adminWhatsapp');
  const [filter, setFilter] = useState<WaPeopleFilter>('all');
  const [access, setAccess] = useState<WhatsappPeople['access'] | null>(null);
  return (
    // No named region of its own: the table below is one, with the same name.
    <div className="min-w-0 space-y-3">
      <div>
        <h3 className="font-heading text-base font-extrabold text-ink">{w('people_title')}</h3>
        {access === 'full' || access === 'masked' ? (
          <div className="mt-1 max-w-prose text-sm text-muted">{w(`people_${access}`)}</div>
        ) : null}
      </div>
      {access === 'off' ? (
        <EmptyState title={w('off_title')} hint={w('off_hint')} />
      ) : (
        <>
          <AdminToolbar label={w('filter_label')}>
            {WA_PEOPLE_FILTERS.map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={filter === f}
                data-track={`admin_whatsapp_people_${f}`}
                onClick={() => {
                  setFilter(f);
                }}
                // Chosen = its own fill and a heavier word, so not by colour alone (no tick, founder 2026-12-13).
                className={`press min-h-11 rounded-button px-5 text-sm ${
                  filter === f
                    ? 'bg-accent-soft font-extrabold text-accent-soft-text'
                    : 'bg-pill font-bold text-ink'
                }`}
              >
                {w(`filter_${f}`)}
              </button>
            ))}
          </AdminToolbar>
          {filter === 'sent' || filter === 'both' ? (
            <p className="text-sm text-muted">{w('filter_reached_note')}</p>
          ) : null}
          <PeopleList
            key={`${filter} ${from} ${to}`}
            from={from}
            to={to}
            filter={filter}
            onAccess={setAccess}
          />
        </>
      )}
    </div>
  );
}

function PeopleList({
  from,
  to,
  filter,
  onAccess,
}: {
  from: string;
  to: string;
  filter: WaPeopleFilter;
  onAccess: (access: WhatsappPeople['access']) => void;
}) {
  const w = useTranslations('adminWhatsapp');
  const locale = useLocale();
  const uid = useId();
  const [full, setFull] = useState(false);
  const fetchPage = useCallback(
    async (cursor: string | null) => {
      const { fetchWhatsappPeople } = await import('@/lib/admin-whatsapp-api');
      const res = await fetchWhatsappPeople(locale, { from, to, filter }, cursor);
      if (!res.ok) return res;
      setFull(res.data.access === 'full');
      onAccess(res.data.access);
      return {
        ok: true as const,
        data: { items: res.data.items, next: res.data.nextCursor },
      };
    },
    [locale, from, to, filter, onAccess],
  );
  const { items, loading, error, next, reload, loadMore } = useApiList<WhatsappPerson>(fetchPage);

  /**
   * The button leaves with the last page, and the focus with it: whoever pressed it goes on from the count above the list. The page
   * stays where it is, because the new rows stand where the button was.
   */
  const pressed = useRef(false);
  useEffect(() => {
    if (!pressed.current) return;
    pressed.current = false;
    if (next === null && document.activeElement === document.body)
      document.getElementById(`${uid}-shown`)?.focus({ preventScroll: true });
  }, [items, next, uid]);

  return (
    <div className="min-w-0 space-y-3">
      <p id={`${uid}-shown`} tabIndex={-1} role="status" className="text-sm font-bold text-ink">
        {loading || items.length === 0 ? '' : w('people_shown', { count: items.length })}
      </p>
      <ApiListState
        loading={loading}
        error={error}
        count={items.length}
        empty={<EmptyState title={w('people_empty')} />}
        onRetry={() => void reload()}
      />
      {items.length > 0 ? <PeopleRows full={full} items={items} /> : null}
      <LoadMore
        show={next !== null}
        onClick={() => {
          pressed.current = true;
          void loadMore();
        }}
      />
    </div>
  );
}

/** The rows of one answer (pure; rendered in apps/web/test/admin-whatsapp.test.ts). */
export function PeopleRows({ full, items }: { full: boolean; items: readonly WhatsappPerson[] }) {
  const w = useTranslations('adminWhatsapp');
  const locale = useLocale();
  const typeOf = useMessageType();
  const count = (id: string, header: string, of: (p: WhatsappPerson) => number): Column<WhatsappPerson> => ({
    id,
    header,
    numeric: true,
    render: (p) => (
      <span className={of(p) === 0 ? 'text-muted' : undefined}>{formatCount(of(p), locale)}</span>
    ),
  });
  const columns: Column<WhatsappPerson>[] = [
    {
      id: 'person',
      header: w('col_person'),
      render: (p) => (
        <div className="tab:min-w-44">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span translate="no" className="font-bold whitespace-nowrap tabular-nums">
              {spoken(p.phone)}
            </span>
            {p.staff ? <StatusBadge tone="neutral">{w('team')}</StatusBadge> : null}
          </div>
          <div className="text-sm font-normal text-muted">
            {p.name ? (
              <span data-user-content className="[overflow-wrap:anywhere] text-ink">
                {p.name}
              </span>
            ) : (
              w(p.account ? (full ? 'no_name' : 'has_account') : 'no_account')
            )}
          </div>
        </div>
      ),
    },
    {
      id: 'updates',
      header: w('col_updates'),
      numeric: true,
      render: (p) => (
        <>
          <span className={p.sent === 0 ? 'text-muted' : undefined}>{formatCount(p.sent, locale)}</span>{' '}
          {p.failed > 0 ? (
            <span className="block text-xs whitespace-nowrap text-error">
              {w('row_failed', { count: p.failed })}
            </span>
          ) : null}
        </>
      ),
    },
    count('wrote', w('col_wrote'), (p) => p.received),
    count('answered', w('col_answered'), (p) => p.answered),
    { id: 'first', header: w('col_first'), render: (p) => formatDateTimeIst(p.firstAt, locale) },
    { id: 'last', header: w('col_last'), render: (p) => formatDateTimeIst(p.lastAt, locale) },
    {
      id: 'lastType',
      header: w('col_lastType'),
      render: ({ last }) => (last.by === 'us' ? typeOf(last.template).name : w(`last_${last.kind}`)),
    },
  ];
  return (
    <div data-list-whole>
      <DataTable
        caption={w('people_title')}
        rows={items}
        getKey={(p) => p.id}
        columns={columns}
        identity="person"
      />
    </div>
  );
}
