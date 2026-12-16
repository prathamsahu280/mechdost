'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState, type SyntheticEvent } from 'react';
import {
  AdminGarageSaved,
  AdminPaperRuleList,
  type AdminPaperRuleDto,
  type AdminPaperRuleInput,
} from '@mechdost/shared/garage';
import { adminApi } from '@/lib/admin-api';
import { ApiListState } from './api-list-state';
import { EmptyState, StatusBadge, adminCard } from './admin-ui';
import { focusLater, garageErrorKey } from './admin-garage-shared';
import { portalField, portalPrimary, portalQuiet } from './portal-styles';

const busy = 'aria-disabled:cursor-wait aria-disabled:opacity-60';

/** "30, 7, 1" to [30, 7, 1]; `null` when it is not one to four different whole numbers 1-365, largest first. */
function parseLead(text: string): number[] | null {
  const parts = text
    .split(/[,\s]+/)
    .map((p) => p.trim())
    .filter((p) => p !== '');
  if (parts.length < 1 || parts.length > 4 || !parts.every((p) => /^\d{1,3}$/.test(p))) return null;
  const days = parts.map(Number);
  if (!days.every((d) => d >= 1 && d <= 365)) return null;
  return days.every((d, i) => i === 0 || (days[i - 1] ?? 0) > d) ? days : null;
}

/**
 * Admin → My Garage → Paper reminders (spec 08, 2026-11-29): how many days before a paper's valid-until date owners are
 * reminded (largest first, one to four steps), per paper kind, and whether only commercial vehicles need the paper.
 * The reminder sweep reads these numbers; saving is compare-and-set and audited by the API.
 */
export function AdminGaragePapers({ onNotice }: { onNotice: (text: string) => void }) {
  const t = useTranslations('adminGarage');
  const locale = useLocale();
  const [rules, setRules] = useState<AdminPaperRuleDto[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [code, setCode] = useState('');
  const [editKind, setEditKind] = useState<string | null>(null);
  const load = useCallback(async () => {
    const res = await adminApi(locale, '/admin/garage/paper-rules', AdminPaperRuleList);
    if (res.ok) {
      setRules(res.data.items);
      setState('ready');
    } else {
      setCode(res.code);
      setState('failed');
    }
  }, [locale]);
  useEffect(() => {
    void load();
  }, [load]);

  return (
    <section aria-labelledby="garage-papers-h" className="space-y-3">
      <h3 id="garage-papers-h" className="sr-only">
        {t('tab_papers')}
      </h3>
      <p className="text-sm text-muted">{t('papers_hint')}</p>
      <ApiListState
        loading={state === 'loading'}
        error={state === 'failed' ? code : null}
        count={rules.length}
        empty={<EmptyState title={t('parts_empty')} />}
        onRetry={() => void load()}
      />
      <ul className="space-y-3">
        {rules.map((r) => (
          <li key={r.kind} className={adminCard}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-bold text-ink">{t(`paper_label_${r.kind}`)}</p>
                <p className="mt-1 text-sm text-muted">{t('papers_lead', { days: r.leadDays.join(', ') })}</p>
              </div>
              {r.commercialOnly ? <StatusBadge tone="muted">{t('papers_commercial')}</StatusBadge> : null}
            </div>
            <div className="mt-3">
              <button
                id={`rule-open-${r.kind}`}
                type="button"
                data-track="admin_garage_rule_edit"
                data-disclosure-trigger={`rule-${r.kind}`}
                aria-expanded={editKind === r.kind}
                aria-controls={editKind === r.kind ? `rule-panel-${r.kind}` : undefined}
                onClick={() => {
                  setEditKind(r.kind);
                }}
                className={portalQuiet}
              >
                {t('edit')}
                <span className="sr-only"> {t('edit_sr', { name: t(`paper_label_${r.kind}`) })}</span>
              </button>
            </div>
            {editKind === r.kind ? (
              <RuleForm
                rule={r}
                id={`rule-panel-${r.kind}`}
                onClose={() => {
                  setEditKind(null);
                  focusLater(`rule-open-${r.kind}`);
                }}
                onSaved={() => {
                  setEditKind(null);
                  onNotice(t('saved'));
                  focusLater(`rule-open-${r.kind}`);
                  void load();
                }}
              />
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

function RuleForm({
  rule,
  id,
  onClose,
  onSaved,
}: {
  rule: AdminPaperRuleDto;
  id: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations('adminGarage');
  const locale = useLocale();
  const [lead, setLead] = useState(rule.leadDays.join(', '));
  const [commercial, setCommercial] = useState(rule.commercialOnly);
  const [bad, setBad] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus();
  }, []);
  const name = t(`paper_label_${rule.kind}`);

  const submit = async (e: SyntheticEvent) => {
    e.preventDefault();
    if (saving) return;
    const leadDays = parseLead(lead);
    setBad(leadDays === null);
    if (leadDays === null) return;
    setSaving(true);
    setError('');
    const body: AdminPaperRuleInput = { leadDays, commercialOnly: commercial, expectedVersion: rule.version };
    const res = await adminApi(locale, `/admin/garage/paper-rules/${rule.kind}`, AdminGarageSaved, {
      method: 'PUT',
      body,
    });
    setSaving(false);
    if (res.ok) onSaved();
    else setError(t(garageErrorKey(res.code) as 'err_generic'));
  };

  return (
    <form
      id={id}
      onSubmit={(e) => void submit(e)}
      aria-label={t('edit_title', { name })}
      className="mt-4 space-y-4 rounded-card border border-line-card bg-pill/40 p-4"
    >
      <h4 className="font-heading text-base font-extrabold text-ink">{t('edit_title', { name })}</h4>
      <div>
        <label htmlFor={`${id}-lead`} className="text-sm font-bold text-ink">
          {t('f_lead')}
        </label>
        <input
          ref={input}
          id={`${id}-lead`}
          name="leadDays"
          value={lead}
          inputMode="numeric"
          autoComplete="off"
          aria-invalid={bad ? true : undefined}
          aria-describedby={`${id}-hint${bad ? ` ${id}-err` : ''}`}
          onChange={(e) => {
            setLead(e.target.value);
            setBad(false);
          }}
          className={`${portalField} max-w-xs`}
        />
        <p id={`${id}-hint`} className="mt-1 text-xs text-muted">
          {t('f_lead_hint')}
        </p>
        {bad ? (
          <p id={`${id}-err`} role="alert" className="mt-1 text-sm font-bold text-error">
            {t('err_lead')}
          </p>
        ) : null}
      </div>
      <label className="flex min-h-11 items-center gap-2 text-sm text-ink">
        <input
          type="checkbox"
          checked={commercial}
          onChange={(e) => {
            setCommercial(e.target.checked);
          }}
          className="size-6 shrink-0 accent-[var(--color-accent-button)] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
        />
        {t('f_commercial')}
      </label>
      {error ? (
        <p role="alert" className="text-sm font-bold text-error">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          data-track="admin_garage_rule_save"
          aria-disabled={saving}
          className={`${portalPrimary} ${busy}`}
        >
          {saving ? t('saving') : t('f_save_rule')}
        </button>
        <button
          type="button"
          data-panel-cancel={`rule-${rule.kind}`}
          onClick={onClose}
          className={portalQuiet}
        >
          {t('cancel')}
        </button>
      </div>
    </form>
  );
}
