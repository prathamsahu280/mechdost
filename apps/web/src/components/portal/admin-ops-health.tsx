'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useId, useRef, useState, type RefObject, type SyntheticEvent } from 'react';
import {
  OPS_GROUPS,
  OpsHealthView,
  OpsMuteSaved,
  OpsSaved,
  type OpsGroup,
  type OpsHealthViewDto,
  type OpsMonitorViewDto,
} from '@mechdost/shared/ops-alerts';
import { adminAnchor } from '@/lib/admin-anchors';
import { adminApi } from '@/lib/admin-api';
import { formatDate } from '@/lib/format';
import type { BadgeTone } from '@/lib/admin-status-tone';
import { ApiError } from './api-list-state';
import { portalField, portalQuiet } from './portal-styles';
import { StatusBadge, adminCard } from './admin-ui';

type State =
  { kind: 'loading' } | { kind: 'failed'; code: string } | { kind: 'ready'; data: OpsHealthViewDto };

const LEVEL_TONE: Record<OpsMonitorViewDto['level'], BadgeTone> = {
  ok: 'success',
  warn: 'warning',
  critical: 'danger',
  unknown: 'muted',
  off: 'muted',
};
const busyClass = 'aria-disabled:cursor-wait aria-disabled:opacity-60';
const MUTE_HOURS = [1, 4, 12, 24, 72] as const;
const PHONE = /^\+[1-9][0-9]{7,14}$/;

const time = (iso: string, locale: string) =>
  `${formatDate(iso, locale)} ${new Date(iso).toLocaleTimeString(locale === 'hi' ? 'hi-IN' : 'en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  })}`;

const num = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 });

/** A reading in words, like the alert itself ("92%", "15 min", "5 days left", "yellow"). */
function useValueText() {
  const t = useTranslations('opsHealth');
  return (m: Pick<OpsMonitorViewDto, 'code' | 'unit'>, value: number | null): string => {
    if (value === null) return t('level_unknown');
    if (m.code === 'db_reachable_state') return value >= 1 ? t('v_db_down') : t('v_db_up');
    if (m.code === 'whatsapp_quality_state')
      return t(`v_quality_${String(Math.min(2, Math.max(0, Math.round(value))))}` as 'v_quality_0');
    switch (m.unit) {
      case 'pct':
        return t('v_pct', { value: num.format(value) });
      case 'seconds':
        return t('v_seconds', { value: num.format(Math.round(value / 60)) });
      case 'days':
        return t('v_days', { value: num.format(Math.floor(value)) });
      case 'ms':
        return t('v_ms', { value: num.format(Math.round(value)) });
      case 'bp':
        return t('v_bp', { value: num.format(value / 100) });
      case 'count':
      case 'state':
        return t('v_count', { value: num.format(value) });
    }
  };
}

/** A threshold as typed by people: seconds are shown and edited in minutes, basis points in percent. */
const toShown = (unit: OpsMonitorViewDto['unit'], v: number) =>
  unit === 'seconds' ? v / 60 : unit === 'bp' ? v / 100 : v;
const fromShown = (unit: OpsMonitorViewDto['unit'], v: number) =>
  Math.round(unit === 'seconds' ? v * 60 : unit === 'bp' ? v * 100 : v);

/**
 * Admin → Usage & limits → System health (founder 2026-12-02; spec 08 "System health"): every monitored item with
 * its level (badge text + colour), reading, thresholds, last check and last alert, grouped. Super admins edit
 * thresholds, mute a check for some hours (audited) and set the WhatsApp numbers; operations managers read. No primary
 * button here: the page's one primary action stays "Check now".
 */
export function AdminOpsHealth() {
  const t = useTranslations('opsHealth');
  const tp = useTranslations('portal');
  const locale = useLocale();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [status, setStatus] = useState('');
  const [retrying, setRetrying] = useState(false);

  const load = useCallback(async () => {
    const res = await adminApi(locale, '/admin/ops-health', OpsHealthView);
    setState(res.ok ? { kind: 'ready', data: res.data } : { kind: 'failed', code: res.code });
  }, [locale]);

  useEffect(() => {
    void load();
  }, [load]);

  const saved = useCallback(() => {
    // Cleared first so a second save in a row is announced again.
    setStatus('');
    window.setTimeout(() => {
      setStatus(t('saved'));
    }, 50);
    void load();
  }, [load, t]);

  const data = state.kind === 'ready' ? state.data : null;
  return (
    <section aria-labelledby="ops-health-h" className="space-y-3" aria-busy={state.kind === 'loading'}>
      <div>
        <h2 id="ops-health-h" className="font-heading text-lg font-extrabold text-ink">
          {t('title')}
        </h2>
        <p className="mt-1 max-w-prose text-sm text-muted">{t('intro')}</p>
      </div>
      <p role="status" className="text-sm font-bold text-ink empty:sr-only">
        {state.kind === 'loading' ? t('loading') : status}
      </p>
      {state.kind === 'failed' ? (
        <div className={`${adminCard} flex flex-wrap items-center gap-3`}>
          <ApiError code={state.code} />
          <button
            type="button"
            aria-disabled={retrying}
            onClick={() => {
              if (retrying) return;
              setRetrying(true);
              void load().finally(() => {
                setRetrying(false);
              });
            }}
            className={`${portalQuiet} ${busyClass}`}
          >
            {tp('api_retry')}
          </button>
        </div>
      ) : null}
      {data ? (
        <>
          <p className="text-sm text-muted">
            {data.workerSeenAt
              ? t('worker_seen', { time: time(data.workerSeenAt, locale) })
              : t('worker_never')}
          </p>
          {!data.config.channels.whatsapp ? (
            <p className="text-sm text-muted">{t('channel_whatsapp_off')}</p>
          ) : null}
          {!data.config.channels.email ? (
            <p className="text-sm text-muted">{t('channel_email_off')}</p>
          ) : null}
          <div className="grid gap-4 desk:grid-cols-2">
            {OPS_GROUPS.map((g) => (
              <GroupCard key={g} group={g} data={data} onSaved={saved} />
            ))}
          </div>
          <Recipients data={data} onSaved={saved} />
          <Recent data={data} />
        </>
      ) : null}
    </section>
  );
}

function GroupCard({
  group,
  data,
  onSaved,
}: {
  group: OpsGroup;
  data: OpsHealthViewDto;
  onSaved: () => void;
}) {
  const t = useTranslations('opsHealth');
  const id = useId();
  const monitors = data.monitors.filter((m) => m.group === group);
  if (monitors.length === 0) return null;
  return (
    <div className={`${adminCard} min-w-0`}>
      <h3 id={`${id}-h`} className="font-heading text-base font-extrabold text-ink">
        {t(`group_${group}`)}
      </h3>
      <ul className="mt-2 divide-y divide-line-card" aria-labelledby={`${id}-h`}>
        {monitors.map((m) => (
          <MonitorRow key={m.code} m={m} canEdit={data.canEdit} onSaved={onSaved} />
        ))}
      </ul>
    </div>
  );
}

function MonitorRow({
  m,
  canEdit,
  onSaved,
}: {
  m: OpsMonitorViewDto;
  canEdit: boolean;
  onSaved: () => void;
}) {
  const t = useTranslations('opsHealth');
  const locale = useLocale();
  const id = useId();
  const valueText = useValueText();
  const [open, setOpen] = useState<'edit' | 'mute' | null>(null);
  const editRef = useRef<HTMLButtonElement>(null);
  const muteRef = useRef<HTMLButtonElement>(null);
  const name = t(`m_${m.code}`);
  const thr = (v: number) => valueText(m, v);
  // After a saved mute (or unmute) the Mute button is swapped for Unmute (and back), so focus goes to Edit, which
  // always stays (a11y review 2026-12-02: focus must not fall to the page).
  const close = (which: 'edit' | 'mute', done: boolean) => {
    setOpen(null);
    (which === 'edit' || done ? editRef : muteRef).current?.focus();
    if (done) onSaved();
  };
  return (
    <li id={adminAnchor.opsMonitor(m.code)} className="py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-bold text-ink">{name}</span>
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-sm tabular-nums text-ink">
            {m.level === 'off' ? '' : valueText(m, m.value)}
          </span>
          <StatusBadge tone={LEVEL_TONE[m.level]}>{t(`level_${m.level}`)}</StatusBadge>
        </span>
      </div>
      <p className="mt-1 text-xs text-muted">
        {m.warn === null
          ? t('thresholds_critical_only', { critical: thr(m.critical) })
          : t('thresholds', { warn: thr(m.warn), critical: thr(m.critical) })}
        {' · '}
        {t('col_checked', { time: m.checkedAt ? time(m.checkedAt, locale) : t('never') })}
        {m.lastAlertAt ? ` · ${t('col_alert', { time: time(m.lastAlertAt, locale) })}` : null}
      </p>
      {m.mutedUntil ? (
        <p className="mt-1 text-xs font-bold text-ink">
          {t('level_muted', { time: time(m.mutedUntil, locale) })}
        </p>
      ) : null}
      {canEdit ? (
        <div className="mt-2 flex flex-wrap gap-2">
          <button
            ref={editRef}
            type="button"
            data-track="admin_ops_monitor_edit"
            aria-expanded={open === 'edit'}
            aria-controls={open === 'edit' ? `${id}-edit` : undefined}
            onClick={() => {
              setOpen((v) => (v === 'edit' ? null : 'edit'));
            }}
            className={portalQuiet}
          >
            {t('edit')}
            <span className="sr-only"> {name}</span>
          </button>
          {m.mutedUntil ? (
            <UnmuteButton
              m={m}
              name={name}
              onDone={() => {
                editRef.current?.focus();
                onSaved();
              }}
            />
          ) : (
            <button
              ref={muteRef}
              type="button"
              data-track="admin_ops_monitor_mute_open"
              aria-expanded={open === 'mute'}
              aria-controls={open === 'mute' ? `${id}-mute` : undefined}
              onClick={() => {
                setOpen((v) => (v === 'mute' ? null : 'mute'));
              }}
              className={portalQuiet}
            >
              {t('mute')}
              <span className="sr-only"> {name}</span>
            </button>
          )}
        </div>
      ) : null}
      {open === 'edit' ? (
        <ThresholdForm
          id={`${id}-edit`}
          m={m}
          name={name}
          onClose={(done) => {
            close('edit', done);
          }}
        />
      ) : null}
      {open === 'mute' ? (
        <MuteForm
          id={`${id}-mute`}
          m={m}
          name={name}
          onClose={(done) => {
            close('mute', done);
          }}
        />
      ) : null}
    </li>
  );
}

function ThresholdForm({
  id,
  m,
  name,
  onClose,
}: {
  id: string;
  m: OpsMonitorViewDto;
  name: string;
  onClose: (saved: boolean) => void;
}) {
  const t = useTranslations('opsHealth');
  const locale = useLocale();
  const valueText = useValueText();
  const [warn, setWarn] = useState(m.warn === null ? '' : String(toShown(m.unit, m.warn)));
  const [critical, setCritical] = useState(String(toShown(m.unit, m.critical)));
  const [enabled, setEnabled] = useState(m.enabled);
  const [error, setError] = useState<{ field: 'warn' | 'critical' | 'form'; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const warnRef = useRef<HTMLInputElement>(null);
  const critRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    warnRef.current?.focus();
  }, []);

  const submit = async (e: SyntheticEvent) => {
    e.preventDefault();
    if (saving) return;
    const parse = (s: string) => (s.trim() === '' ? null : Number(s.trim().replace(',', '.')));
    const w = parse(warn);
    const c = parse(critical);
    if (c === null || !Number.isFinite(c) || c < 0) {
      setError({ field: 'critical', text: t('err_number') });
      critRef.current?.focus();
      return;
    }
    if (w !== null && (!Number.isFinite(w) || w < 0)) {
      setError({ field: 'warn', text: t('err_number') });
      warnRef.current?.focus();
      return;
    }
    if (w !== null && (m.direction === 'above' ? w >= c : w <= c)) {
      setError({ field: 'warn', text: t('err_order') });
      warnRef.current?.focus();
      return;
    }
    setSaving(true);
    setError(null);
    const res = await adminApi(locale, '/admin/ops-health/monitors', OpsSaved, {
      method: 'PUT',
      body: {
        code: m.code,
        warn: w === null ? null : fromShown(m.unit, w),
        critical: fromShown(m.unit, c),
        enabled,
        expectedVersion: m.settingsVersion,
      },
    });
    setSaving(false);
    if (res.ok) onClose(true);
    else setError({ field: 'form', text: res.status === 409 ? t('err_stale') : t('err_save') });
  };

  const unitHint =
    m.unit === 'seconds' ? ` (${t('unit_min')})` : m.unit === 'bp' || m.unit === 'pct' ? ' (%)' : '';
  const field = (
    which: 'warn' | 'critical',
    value: string,
    set: (v: string) => void,
    ref: RefObject<HTMLInputElement | null>,
  ) => (
    <div>
      <label htmlFor={`${id}-${which}`} className="block text-sm font-bold text-ink">
        {t(which === 'warn' ? 'warn_label' : 'critical_label')}
        {unitHint}
        <span className="sr-only"> {name}</span>
      </label>
      <input
        ref={ref}
        id={`${id}-${which}`}
        name={which}
        inputMode="decimal"
        autoComplete="off"
        value={value}
        aria-invalid={error?.field === which ? true : undefined}
        aria-describedby={`${id}-hint${error?.field === which ? ` ${id}-${which}-err` : ''}`}
        onChange={(e) => {
          set(e.target.value);
          setError(null);
        }}
        className={`${portalField} max-w-36 scroll-my-24`}
      />
      {error?.field === which ? (
        <p id={`${id}-${which}-err`} role="alert" className="mt-1 text-sm font-bold text-error">
          {error.text}
        </p>
      ) : null}
    </div>
  );

  return (
    <form
      id={id}
      noValidate
      onSubmit={(e) => {
        void submit(e);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !e.nativeEvent.isComposing) {
          e.stopPropagation();
          onClose(false);
        }
      }}
      className="mt-3 space-y-3 rounded-card border border-line-card bg-bg p-3"
    >
      <div className="flex flex-wrap gap-3">
        {field('warn', warn, setWarn, warnRef)}
        {field('critical', critical, setCritical, critRef)}
      </div>
      <p id={`${id}-hint`} className="text-xs text-muted">
        {t('default_hint', {
          warn: m.defaultWarn === null ? t('none') : valueText(m, m.defaultWarn),
          critical: valueText(m, m.defaultCritical),
        })}{' '}
        {t('warn_none_hint')}
      </p>
      <label className="flex min-h-11 items-center gap-2 text-sm text-ink">
        <input
          type="checkbox"
          name="enabled"
          checked={enabled}
          onChange={(e) => {
            setEnabled(e.target.checked);
          }}
          className="size-6 shrink-0 accent-[var(--color-accent-button)] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
        />
        {t('enabled_label')}
      </label>
      {error?.field === 'form' ? (
        <p role="alert" className="text-sm font-bold text-error">
          {error.text}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          data-track="admin_ops_monitor_save"
          aria-disabled={saving}
          className={`${portalQuiet} ${busyClass}`}
        >
          {saving ? t('saving') : t('save')}
        </button>
        <button
          type="button"
          onClick={() => {
            onClose(false);
          }}
          className={portalQuiet}
        >
          {t('cancel')}
        </button>
      </div>
    </form>
  );
}

function MuteForm({
  id,
  m,
  name,
  onClose,
}: {
  id: string;
  m: OpsMonitorViewDto;
  name: string;
  onClose: (saved: boolean) => void;
}) {
  const t = useTranslations('opsHealth');
  const locale = useLocale();
  const [hours, setHours] = useState<number>(4);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const selectRef = useRef<HTMLSelectElement>(null);
  useEffect(() => {
    selectRef.current?.focus();
  }, []);
  const submit = async (e: SyntheticEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError('');
    const res = await adminApi(locale, '/admin/ops-health/mute', OpsMuteSaved, {
      method: 'PUT',
      body: { code: m.code, hours, expectedVersion: m.settingsVersion },
    });
    setSaving(false);
    if (res.ok) onClose(true);
    else setError(res.status === 409 ? t('err_stale') : t('err_save'));
  };
  return (
    <form
      id={id}
      noValidate
      onSubmit={(e) => {
        void submit(e);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !e.nativeEvent.isComposing) {
          e.stopPropagation();
          onClose(false);
        }
      }}
      className="mt-3 flex flex-wrap items-end gap-2 rounded-card border border-line-card bg-bg p-3"
    >
      <div>
        <label htmlFor={`${id}-hours`} className="block text-sm font-bold text-ink">
          {t('mute_for')}
          <span className="sr-only"> {name}</span>
        </label>
        <select
          ref={selectRef}
          id={`${id}-hours`}
          name="hours"
          value={hours}
          onChange={(e) => {
            setHours(Number(e.target.value));
          }}
          className={`${portalField} max-w-40`}
        >
          {MUTE_HOURS.map((h) => (
            <option key={h} value={h}>
              {t('mute_hours', { count: h })}
            </option>
          ))}
        </select>
      </div>
      <button
        type="submit"
        data-track="admin_ops_monitor_mute"
        aria-disabled={saving}
        className={`${portalQuiet} ${busyClass}`}
      >
        {saving ? t('saving') : t('mute')}
      </button>
      <button
        type="button"
        onClick={() => {
          onClose(false);
        }}
        className={portalQuiet}
      >
        {t('cancel')}
      </button>
      {error ? (
        <p role="alert" className="basis-full text-sm font-bold text-error">
          {error}
        </p>
      ) : null}
    </form>
  );
}

function UnmuteButton({ m, name, onDone }: { m: OpsMonitorViewDto; name: string; onDone: () => void }) {
  const t = useTranslations('opsHealth');
  const locale = useLocale();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <>
      <button
        type="button"
        data-track="admin_ops_monitor_unmute"
        aria-disabled={busy}
        onClick={() => {
          if (busy) return;
          setBusy(true);
          setError('');
          void adminApi(locale, '/admin/ops-health/mute', OpsMuteSaved, {
            method: 'PUT',
            body: { code: m.code, hours: 0, expectedVersion: m.settingsVersion },
          }).then((res) => {
            setBusy(false);
            if (res.ok) onDone();
            else setError(res.status === 409 ? t('err_stale') : t('err_save'));
          });
        }}
        className={`${portalQuiet} ${busyClass}`}
      >
        {t('unmute')}
        <span className="sr-only"> {name}</span>
      </button>
      {error ? (
        <p role="alert" className="basis-full text-sm font-bold text-error">
          {error}
        </p>
      ) : null}
    </>
  );
}

function Recipients({ data, onSaved }: { data: OpsHealthViewDto; onSaved: () => void }) {
  const t = useTranslations('opsHealth');
  const locale = useLocale();
  const id = useId();
  const [numbers, setNumbers] = useState(data.config.whatsapp.join('\n'));
  const [level, setLevel] = useState(data.config.whatsappMinLevel);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const submit = async (e: SyntheticEvent) => {
    e.preventDefault();
    if (saving) return;
    const list = numbers
      .split(/[\n,]/)
      .map((n) => n.replace(/[\s-]/g, ''))
      .filter((n) => n !== '');
    const bad = list.find((n) => !PHONE.test(n));
    if (bad || list.length > 5) {
      setError(bad ? t('err_phone', { number: bad }) : t('err_phones_count'));
      areaRef.current?.focus();
      return;
    }
    setSaving(true);
    setError('');
    const res = await adminApi(locale, '/admin/ops-health/recipients', OpsSaved, {
      method: 'PUT',
      body: { whatsapp: list, whatsappMinLevel: level, expectedVersion: data.config.version },
    });
    setSaving(false);
    if (res.ok) onSaved();
    else setError(res.status === 409 ? t('err_stale') : t('err_save'));
  };
  return (
    <div className={adminCard}>
      <h3 className="font-heading text-base font-extrabold text-ink">{t('recipients_title')}</h3>
      <p className="mt-1 max-w-prose text-sm text-muted">{t('recipients_intro')}</p>
      <p className="mt-1 text-sm text-muted">
        {t('env_recipients', { whatsapp: data.config.envWhatsapp, email: data.config.envEmail })}
      </p>
      {data.canEdit ? (
        <form
          noValidate
          onSubmit={(e) => {
            void submit(e);
          }}
          className="mt-3 space-y-3"
        >
          <div>
            <label htmlFor={`${id}-wa`} className="block text-sm font-bold text-ink">
              {t('whatsapp_label')}
            </label>
            <textarea
              ref={areaRef}
              id={`${id}-wa`}
              name="whatsapp"
              rows={3}
              autoComplete="off"
              spellCheck={false}
              inputMode="tel"
              value={numbers}
              aria-describedby={`${id}-wa-hint${error ? ` ${id}-wa-err` : ''}`}
              aria-invalid={error ? true : undefined}
              onChange={(e) => {
                setNumbers(e.target.value);
                setError('');
              }}
              className={`${portalField} max-w-xs font-mono`}
            />
            <p id={`${id}-wa-hint`} className="mt-1 text-xs text-muted">
              {t('whatsapp_hint')}
            </p>
            {error ? (
              <p id={`${id}-wa-err`} role="alert" className="mt-1 text-sm font-bold text-error">
                {error}
              </p>
            ) : null}
          </div>
          <div>
            <label htmlFor={`${id}-lvl`} className="block text-sm font-bold text-ink">
              {t('whatsapp_level_label')}
            </label>
            <select
              id={`${id}-lvl`}
              name="whatsappMinLevel"
              value={level}
              onChange={(e) => {
                setLevel(e.target.value === 'warn' ? 'warn' : 'critical');
              }}
              className={`${portalField} max-w-56`}
            >
              <option value="critical">{t('whatsapp_level_critical')}</option>
              <option value="warn">{t('whatsapp_level_warn')}</option>
            </select>
          </div>
          <button
            type="submit"
            data-track="admin_ops_recipients_save"
            aria-disabled={saving}
            className={`${portalQuiet} ${busyClass}`}
          >
            {saving ? t('saving') : t('save')}
          </button>
        </form>
      ) : (
        <>
          <p className="mt-2 text-sm text-ink">
            {data.config.whatsapp.length > 0 ? data.config.whatsapp.join(', ') : t('outcome_no_recipients')}
          </p>
          <p className="mt-1 text-xs text-muted">{t('read_only')}</p>
        </>
      )}
    </div>
  );
}

function Recent({ data }: { data: OpsHealthViewDto }) {
  const t = useTranslations('opsHealth');
  const locale = useLocale();
  return (
    <div className={adminCard}>
      <h3 className="font-heading text-base font-extrabold text-ink">{t('recent_title')}</h3>
      {data.recent.length === 0 ? (
        <p className="mt-2 text-sm text-muted">{t('recent_empty')}</p>
      ) : (
        <ul className="mt-2 divide-y divide-line-card">
          {data.recent.map((r) => (
            <li
              key={`${r.code}-${r.at}`}
              className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
            >
              <span className="min-w-0">
                <span className="font-bold text-ink">{t(`m_${r.code}`)}</span>
                <span className="block text-xs text-muted">
                  {time(r.at, locale)} ·{' '}
                  {t('outcome_line', {
                    whatsapp: t(`outcome_${r.whatsapp}` as 'outcome_sent'),
                    email: t(`outcome_${r.email}` as 'outcome_sent'),
                  })}
                </span>
              </span>
              <StatusBadge
                tone={
                  r.kind === 'resolve'
                    ? 'success'
                    : r.kind === 'suppressed'
                      ? 'muted'
                      : r.level === 'critical'
                        ? 'danger'
                        : 'warning'
                }
              >
                {r.kind === 'alert' && r.level ? t(`level_${r.level}`) : t(`kind_${r.kind}`)}
              </StatusBadge>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
