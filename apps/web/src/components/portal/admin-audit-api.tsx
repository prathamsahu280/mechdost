'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState, type SyntheticEvent } from 'react';
import type { AuditRowDto } from '@mechdost/shared/admin-people-api';
import { fetchAudit, filledFilters, type AuditQuery } from '@/lib/admin-people-api';
import { formatDateTimeIst, peopleErrorKey } from '@/lib/admin-people-view';
import { commonErrorKey } from '@/lib/api-error-key';
import { track } from '@/lib/analytics';
import { diffJson } from '@/lib/audit-diff';
import { ACTION_CODES, ENTITY_CODES, auditLabel, type AuditDict } from '@/lib/audit-label';
import { isUstaadAction, ustaadAuditKind } from '@/lib/ustaad-audit-labels';
import { portalField, portalFieldBare, portalPrimary, portalQuiet } from './portal-styles';
import { adminCard } from './admin-ui';

const EMPTY: AuditQuery = { entity: '', entityId: '', code: '', actor: '', action: '', from: '', to: '' };
/** A field with its label beside it, in the row above the log; on a phone each takes a line. */
const INLINE = 'flex w-full items-center gap-2 tab:w-auto';
const INLINE_FIELD = `${portalFieldBare} tab:w-auto`;
const text = (v: FormDataEntryValue | null) => (typeof v === 'string' ? v : '');

/** The locale wording of audit codes (`adminPeople.auditWord` per token, `auditAction` per whole code). */
function useAuditDict(): AuditDict {
  const t = useTranslations('adminPeople');
  return {
    word: (token) =>
      t.has(`auditWord.${token}` as 'auditWord.order') ? t(`auditWord.${token}` as 'auditWord.order') : null,
    action: (key) =>
      t.has(`auditAction.${key}` as 'auditAction.shop_went_live')
        ? t(`auditAction.${key}` as 'auditAction.shop_went_live')
        : null,
  };
}

/** A code as a label in the page language; an unworded one stays as stored, in code style. */
function CodeLabel({ code, dict }: { code: string; dict: AuditDict }) {
  const u = useTranslations('ustaad.console');
  // Ustaad moderation codes (`ustaad.remove`, `ustaad.verification.approved`…) read as in Admin → Ustaad (SIM-B15).
  if (isUstaadAction(code)) return <>{u(`audit_${ustaadAuditKind(code)}`)}</>;
  const { text, known } = auditLabel(code, dict);
  return known ? <>{text}</> : <code lang="en">{text}</code>;
}

/**
 * Admin → Audit log (real sign-in builds; design 2026-11-15, spec 13): who changed what and when, newest first.
 * Filters: entity, entity id or order/request/ticket code, actor, action and an IST date range. Read-only; each
 * row opens to its reason and a before/after list (contact details inside are masked by the API, always). The
 * latest entries load at once; "Load more" follows the cursor.
 */
export function AdminAuditApi() {
  const t = useTranslations('adminPeople');
  const tc = useTranslations('portal');
  const s = useTranslations('adminShell');
  const locale = useLocale();
  const [more, setMore] = useState(false);
  const [query, setQuery] = useState<AuditQuery>(EMPTY);
  const [rows, setRows] = useState<AuditRowDto[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const formRef = useRef<HTMLFormElement>(null);

  const run = useCallback(
    async (q: AuditQuery, after?: string) => {
      setLoading(true);
      const res = await fetchAudit(locale, q, after);
      setLoading(false);
      if (!res.ok) {
        setError(res.code);
        return;
      }
      setError(null);
      setRows((prev) => (after ? [...prev, ...res.data.rows] : res.data.rows));
      setCursor(res.data.nextCursor);
      if (!after)
        track('admin_audit_search', {
          filters: filledFilters(q),
          results: res.data.rows.length,
        });
    },
    [locale],
  );

  useEffect(() => {
    void run(EMPTY);
  }, [run]);

  function onSearch(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const q: AuditQuery = {
      entity: text(f.get('entity')),
      entityId: text(f.get('entityId')),
      code: text(f.get('code')),
      actor: text(f.get('actor')),
      action: text(f.get('action')),
      from: text(f.get('from')),
      to: text(f.get('to')),
    };
    setQuery(q);
    void run(q);
  }

  function onlyActor(actor: string) {
    const q = { ...query, actor };
    setQuery(q);
    // The person stands in the folded part: open it, so the filter is seen.
    setMore(true);
    const input = formRef.current?.elements.namedItem('actor');
    if (input instanceof HTMLInputElement) input.value = actor;
    void run(q);
  }

  const dict = useAuditDict();
  const own = error ? peopleErrorKey(error) : null;
  // In the row above the log a label stands beside its field, in the folded part above it.
  const field = (
    name: keyof AuditQuery,
    label: string,
    extra: { type?: string; max?: number; inline?: boolean } = {},
  ) => (
    <div className={extra.inline ? INLINE : undefined}>
      <label htmlFor={`audit-${name}`} className="shrink-0 text-sm font-bold text-ink">
        {label}
      </label>
      <input
        id={`audit-${name}`}
        name={name}
        type={extra.type ?? 'text'}
        autoComplete="off"
        spellCheck={false}
        maxLength={extra.max ?? 80}
        className={extra.inline ? INLINE_FIELD : portalField}
        defaultValue={query[name]}
      />
    </div>
  );

  const choice = (name: 'entity' | 'action', label: string, codes: readonly string[], inline = false) => {
    const options = codes
      .map((code) => ({ code, text: auditLabel(code, dict).text }))
      .sort((a, b) => a.text.localeCompare(b.text, locale));
    return (
      <div className={inline ? INLINE : undefined}>
        <label htmlFor={`audit-${name}`} className="shrink-0 text-sm font-bold text-ink">
          {label}
        </label>
        <select
          id={`audit-${name}`}
          name={name}
          className={inline ? `${INLINE_FIELD} tab:max-w-36` : portalField}
          defaultValue={query[name]}
        >
          <option value="">{t('audit_any')}</option>
          {options.map((o) => (
            <option key={o.code} value={o.code}>
              {o.text}
            </option>
          ))}
        </select>
      </div>
    );
  };

  return (
    <section aria-labelledby="admin-page-title" className="space-y-4">
      <form
        ref={formRef}
        onSubmit={onSearch}
        noValidate
        role="search"
        // One row over the log (founder 2026-12-25: seven fields pushed the first entry to 396 px of his 575); the rest folds.
        className="space-y-3 nav:mb-2"
      >
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 nav:gap-x-2">
          {choice('action', t('audit_action'), ACTION_CODES, true)}
          {field('from', t('audit_from'), { type: 'date', max: 10, inline: true })}
          {field('to', t('audit_to'), { type: 'date', max: 10, inline: true })}
          <button type="submit" disabled={loading} className={`${portalPrimary} nav:!px-3`}>
            {t('audit_search')}
          </button>
          <button
            type="button"
            data-track="admin_audit_more"
            aria-expanded={more}
            aria-controls="audit-more"
            className={`${portalQuiet} nav:!px-3`}
            onClick={() => {
              setMore((m) => !m);
            }}
          >
            {s('moreFilters')}
          </button>
          {filledFilters(query) > 0 ? (
            <button
              type="button"
              className={portalQuiet}
              onClick={() => {
                formRef.current?.reset();
                setQuery(EMPTY);
                void run(EMPTY);
              }}
            >
              {t('audit_reset')}
            </button>
          ) : null}
        </div>
        {/* Folded, not gone: what is typed here is part of the search all the same. */}
        <div
          id="audit-more"
          hidden={!more}
          className={
            more ? `${adminCard} grid gap-3 min-[600px]:grid-cols-2 min-[1000px]:grid-cols-4` : undefined
          }
        >
          {choice('entity', t('audit_entity'), ENTITY_CODES)}
          {field('entityId', t('audit_entityId'))}
          {field('code', t('audit_code'), { max: 40 })}
          {field('actor', t('audit_actor'), { max: 40 })}
        </div>
      </form>

      {error ? (
        <div role="alert" className={`${adminCard} flex flex-wrap items-center gap-3`}>
          <p className="text-sm font-bold text-error">{own ? t(own) : tc(commonErrorKey(error))}</p>
          <button
            type="button"
            className={portalQuiet}
            onClick={() => {
              void run(query);
            }}
          >
            {tc('api_common_retry')}
          </button>
        </div>
      ) : null}

      {loading && rows.length === 0 ? (
        <p role="status" className="text-sm text-muted">
          {tc('api_common_loading')}
        </p>
      ) : null}
      {!loading && !error && rows.length === 0 ? (
        <div className={adminCard}>
          <p className="text-sm text-muted">{t('audit_none')}</p>
        </div>
      ) : null}

      {rows.length > 0 ? (
        <ul className="space-y-2">
          {rows.map((r) => (
            <AuditRow key={r.id} row={r} dict={dict} onOnlyActor={onlyActor} />
          ))}
        </ul>
      ) : null}
      {cursor ? (
        <button
          type="button"
          disabled={loading}
          className={portalQuiet}
          onClick={() => {
            void run(query, cursor);
          }}
        >
          {t('audit_more')}
        </button>
      ) : null}
      <p className="text-xs text-muted">{t('audit_maskedNote')}</p>
    </section>
  );
}

function AuditRow({
  row: r,
  dict,
  onOnlyActor,
}: {
  row: AuditRowDto;
  dict: AuditDict;
  onOnlyActor: (actor: string) => void;
}) {
  const t = useTranslations('adminPeople');
  const locale = useLocale();
  const lines = diffJson(r.before, r.after);
  return (
    <li className={`${adminCard} !p-0`}>
      <details className="group">
        <summary className="flex min-h-11 cursor-pointer flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3">
          <span className="min-w-0 text-sm font-bold break-words text-ink">
            <CodeLabel code={r.action} dict={dict} />
          </span>
          <span className="text-xs text-muted">{formatDateTimeIst(r.at, locale)}</span>
          <span className="w-full text-xs break-all text-muted">
            <CodeLabel code={r.entity} dict={dict} />
            {r.entityId ? (
              <>
                {' · '}
                <span lang="en">{r.entityId}</span>
              </>
            ) : null}
            {' · '}
            {r.actorUserId ? (
              <span data-user-content>{r.actorName ?? t('audit_actorUnknown')}</span>
            ) : (
              t('audit_system')
            )}
          </span>
        </summary>
        <div className="space-y-2 border-t border-line-card px-4 py-3 text-sm">
          {r.reason ? (
            <p className="text-ink">
              <span className="font-bold">{t('audit_reasonLabel')}</span>{' '}
              <span data-user-content>{r.reason}</span>
            </p>
          ) : null}
          {lines.length === 0 ? (
            <p className="text-muted">{t('audit_noChanges')}</p>
          ) : (
            <ul className="space-y-1">
              {lines.map((l) => (
                <li key={l.path} className="rounded-lg bg-surface-alt px-3 py-2">
                  <p className="text-xs font-bold text-ink">
                    <span className="mr-2 rounded-pill bg-pill px-2 py-0.5 text-muted">
                      {t(`audit_${l.kind}`)}
                    </span>
                    {l.path === '' ? t('audit_wholeValue') : <code lang="en">{l.path}</code>}
                  </p>
                  <p className="mt-1 font-mono text-xs break-all text-ink" lang="en">
                    {l.before !== null ? <span className="text-muted">{l.before}</span> : null}
                    {l.before !== null && l.after !== null ? ' → ' : null}
                    {l.after !== null ? <span>{l.after}</span> : null}
                  </p>
                </li>
              ))}
            </ul>
          )}
          {r.actorUserId ? (
            <button
              type="button"
              className={portalQuiet}
              onClick={() => {
                if (r.actorUserId) onOnlyActor(r.actorUserId);
              }}
            >
              {t('audit_onlyActor')}
            </button>
          ) : null}
        </div>
      </details>
    </li>
  );
}
