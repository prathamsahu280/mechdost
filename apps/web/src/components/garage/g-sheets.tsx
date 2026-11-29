'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { formatPrice } from '@/lib/format';
import {
  FINE_RUPEES,
  paperOfKind,
  shopCategory,
  shopHref,
  typicalCostRupees,
  inSentence,
} from '@/lib/garage/page-model';
import type { GarageVehicleDto, PaperDto } from '@/lib/garage/types';
import type { GarageActions } from '@/lib/garage/use-garage';
import { todayIst } from '@/lib/garage/view';
import { paperSavedNoticeKey } from '@/lib/garage/paper-notice';
import { GSheet } from './g-sheet';
import { useDateLabel, useLoose, useNumber, usePartName, usePrefix } from './garage-ui';

export interface Notice {
  text: string;
  confetti: boolean;
}

/** Update the odometer: a big reading, quick +100/+500/+1,000, the typed number, and a milestone when a mark is crossed. */
export function OdometerSheet({
  vehicle,
  actions,
  onClose,
  onDone,
}: {
  vehicle: GarageVehicleDto;
  actions: GarageActions;
  onClose: () => void;
  onDone: (n: Notice) => void;
}) {
  const t = useTranslations('garage');
  const fmt = useNumber();
  const [val, setVal] = useState(String(vehicle.odometerKm));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const n = Math.floor(Number(val));

  async function save(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!Number.isFinite(n) || n < vehicle.odometerKm || n > 999_999) {
      setError(t('odoErr', { km: fmt(vehicle.odometerKm) }));
      return;
    }
    setBusy(true);
    const ok = await actions.odometer(vehicle.id, n);
    setBusy(false);
    if (!ok) {
      setError(t('saveError'));
      return;
    }
    const step = vehicle.type === '4W' ? 10_000 : 5000;
    const crossed =
      Math.floor(n / step) > Math.floor(vehicle.odometerKm / step) ? Math.floor(n / step) * step : null;
    onDone(
      crossed === null
        ? { text: t('g_odoSaved', { km: fmt(n) }), confetti: false }
        : { text: t('g_milestone', { km: fmt(crossed) }), confetti: true },
    );
  }

  return (
    <GSheet titleId="g-odo-t" onClose={onClose}>
      <form noValidate onSubmit={(e) => void save(e)} className="grid gap-4">
        <h3 id="g-odo-t">{t('odoTitle')}</h3>
        <p>{t('g_odoHelp', { km: fmt(vehicle.odometerKm) })}</p>
        <div className="g-kmread tabular-nums" aria-hidden="true">
          {fmt(Number.isFinite(n) ? n : 0)} <span className="text-lg text-(--g-faint)">km</span>
        </div>
        <div className="g-quick">
          {[100, 500, 1000].map((q) => (
            <button
              key={q}
              type="button"
              className="g-press"
              onClick={() => {
                setVal(String((Number.isFinite(n) ? n : vehicle.odometerKm) + q));
              }}
            >
              +{fmt(q)}
            </button>
          ))}
        </div>
        <div className="g-field">
          <label htmlFor="g-odo-km">{t('g_odoField')}</label>
          <input
            id="g-odo-km"
            inputMode="numeric"
            autoComplete="off"
            value={val}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? 'g-odo-err' : undefined}
            onChange={(e) => {
              setVal(e.currentTarget.value.replace(/[^\d]/g, ''));
            }}
          />
          <span id="g-odo-err" role="alert" className="g-err">
            {error}
          </span>
        </div>
        <button type="submit" disabled={busy} className="g-btn g-btn-go g-press">
          {t('save')}
        </button>
        <button
          type="button"
          data-panel-cancel="garage-odo"
          onClick={onClose}
          className="g-btn g-btn-quiet g-press"
        >
          {t('cancel')}
        </button>
      </form>
    </GSheet>
  );
}

/** A road stop or a "next service" tile: each job in it with its status, why, source and a typical cost. */
export function JobSheet({
  vehicle,
  subjects,
  onClose,
}: {
  vehicle: GarageVehicleDto;
  subjects: string[];
  onClose: () => void;
}) {
  const t = useTranslations('garage');
  const fmt = useNumber();
  const dateLabel = useDateLabel();
  const partName = usePartName();
  const prefix = usePrefix();
  const first = subjects[0] ?? 'service';
  const category = shopCategory(first);
  return (
    <GSheet titleId="g-job-t" onClose={onClose}>
      <h3 id="g-job-t">
        {subjects.map((s) => (s === 'service' ? t('g_job_service') : partName(s))).join(' + ')}
      </h3>
      {subjects.map((s) => {
        const part = vehicle.parts.find((p) => p.code === s);
        const cost = typicalCostRupees(vehicle.type, s);
        const next = vehicle.nextService;
        return (
          <div key={s} className="grid gap-2 rounded-2xl border border-(--g-edge) bg-(--g-panel2) p-3.5">
            <p className="font-bold text-(--g-text)">{s === 'service' ? t('g_job_service') : partName(s)}</p>
            {s === 'service' ? (
              <p className="tabular-nums">
                {next?.dueKm !== undefined && next.dueKm !== null
                  ? t('nextServiceKm', { km: fmt(next.dueKm) })
                  : t('g_noServiceHelp')}
                {next?.dueDate ? ` · ${t('nextServiceOn', { date: dateLabel(next.dueDate) })}` : ''}
              </p>
            ) : part ? (
              <>
                <p>
                  {part.lifeLeftPct === null
                    ? t('g_jobNeverChecked')
                    : t('g_jobLife', { pct: part.lifeLeftPct })}
                </p>
                {part.replaceBy?.km !== undefined && part.replaceBy.km !== null ? (
                  <p className="tabular-nums">{t('replaceByKm', { km: fmt(part.replaceBy.km) })}</p>
                ) : null}
                {part.replaceBy?.date ? (
                  <p>{t('replaceByDate', { date: dateLabel(part.replaceBy.date) })}</p>
                ) : null}
                {part.lastCheckedAt !== null ? (
                  <p className="text-xs text-(--g-faint)">
                    {part.source === 'workshop'
                      ? t('g_jobSource', { name: part.workshopName ?? '' })
                      : t('g_jobSourceOwner')}
                  </p>
                ) : null}
              </>
            ) : null}
            {cost === null ? null : (
              <p className="g-cost">
                <span>
                  {t('g_estCost')} <b className="tabular-nums">{formatPrice(cost * 100)}</b> ·{' '}
                  {t('g_estNote')}
                </span>
              </p>
            )}
          </div>
        );
      })}
      {category ? (
        <Link
          href={shopHref(prefix, vehicle.type, category)}
          data-track="garage_next_shop"
          className="g-btn g-btn-go g-press"
        >
          {t('g_shopFit')}
        </Link>
      ) : (
        <Link
          href={`${prefix}/workshops`}
          data-track="garage_book_service"
          className="g-btn g-btn-go g-press"
        >
          {t('g_book')}
        </Link>
      )}
      <button
        type="button"
        data-panel-cancel="garage-job"
        onClick={onClose}
        className="g-btn g-btn-quiet g-press"
      >
        {t('g_close')}
      </button>
    </GSheet>
  );
}

const DAYS = Array.from({ length: 31 }, (_, k) => k + 1);

/** One scrolling column of the wheel: snaps to a row, keyboard arrows move one row, a click picks a row. */
function Column({
  label,
  items,
  value,
  onPick,
}: {
  label: string;
  items: { v: number; text: string }[];
  value: number;
  onPick: (v: number) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    // Position once the dialog is on screen (a hidden element keeps no scroll position).
    const idx = items.findIndex((i) => i.v === value);
    const frame = requestAnimationFrame(() => {
      if (ref.current) ref.current.scrollTop = Math.max(0, idx) * 40;
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, []);
  return (
    <div
      ref={ref}
      className="g-col"
      tabIndex={0}
      role="listbox"
      aria-label={label}
      onScroll={() => {
        clearTimeout(timer.current);
        timer.current = setTimeout(() => {
          const k = Math.round((ref.current?.scrollTop ?? 0) / 40);
          const it = items[Math.min(items.length - 1, Math.max(0, k))];
          if (it) onPick(it.v);
        }, 70);
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          ref.current?.scrollBy({ top: e.key === 'ArrowDown' ? 40 : -40 });
        }
      }}
    >
      {items.map((it, n) => (
        <div
          key={it.v}
          role="option"
          aria-selected={it.v === value}
          data-sel={it.v === value ? 'true' : 'false'}
          onClick={() => {
            ref.current?.scrollTo({ top: n * 40, behavior: 'smooth' });
          }}
        >
          {it.text}
        </div>
      ))}
    </div>
  );
}

const FINE_OF: Partial<Record<PaperDto['kind'], keyof typeof FINE_RUPEES>> = {
  insurance_tp: 'insurance',
  insurance_od: 'insurance',
  puc: 'puc',
  rc: 'rc',
  licence: 'licence',
};

/** The wheel date picker for a paper: names the fine the law can charge and sets the reminder in one tap. */
export function PaperSheet({
  vehicle,
  kind,
  actions,
  locale,
  onClose,
  onDone,
}: {
  vehicle: GarageVehicleDto;
  kind: PaperDto['kind'];
  actions: GarageActions;
  locale: string;
  onClose: () => void;
  onDone: (n: Notice) => void;
}) {
  const t = useTranslations('garage');
  const loose = useLoose();
  const existing = paperOfKind(vehicle, kind);
  const today = new Date(`${todayIst()}T00:00:00Z`);
  const start = new Date(
    `${existing?.validUntil ?? `${String(today.getUTCFullYear() + 1)}-${todayIst().slice(5)}`}T00:00:00Z`,
  );
  const [sel, setSel] = useState({
    d: start.getUTCDate(),
    m: start.getUTCMonth(),
    y: start.getUTCFullYear(),
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const firstYear = Math.min(today.getUTCFullYear() - 3, sel.y);
  const years = Array.from({ length: 16 }, (_, k) => firstYear + k);
  const months = Array.from({ length: 12 }, (_, m) => ({
    v: m,
    text: new Date(Date.UTC(2026, m, 1)).toLocaleDateString(locale === 'hi' ? 'hi-IN' : 'en-IN', {
      month: 'long',
      timeZone: 'UTC',
    }),
  }));
  const fineKey = FINE_OF[kind];
  const paper = loose(`paper_${kind}`);

  async function save() {
    setBusy(true);
    setError(false);
    const last = new Date(Date.UTC(sel.y, sel.m + 1, 0)).getUTCDate();
    const iso = `${String(sel.y)}-${String(sel.m + 1).padStart(2, '0')}-${String(Math.min(sel.d, last)).padStart(2, '0')}`;
    const ok = await actions.paper(vehicle.id, {
      id: existing?.id ?? null,
      version: existing?.version ?? null,
      kind,
      validUntil: iso,
      issuer: existing?.issuer ?? '',
      last4: existing?.last4 ?? '',
      facts: existing?.facts ?? [],
      photo: null,
    });
    setBusy(false);
    if (ok) onDone({ text: t(paperSavedNoticeKey(vehicle.reminderPrefs)), confetti: false });
    else setError(true);
  }

  return (
    <GSheet titleId="g-paper-t" onClose={onClose}>
      <h3 id="g-paper-t">{t('g_paperQ', { paper })}</h3>
      <div className="g-wheel">
        <Column
          label={t('g_wheelDay')}
          items={DAYS.map((v) => ({ v, text: String(v) }))}
          value={sel.d}
          onPick={(d) => {
            setSel((s) => ({ ...s, d }));
          }}
        />
        <Column
          label={t('g_wheelMonth')}
          items={months}
          value={sel.m}
          onPick={(m) => {
            setSel((s) => ({ ...s, m }));
          }}
        />
        <Column
          label={t('g_wheelYear')}
          items={years.map((v) => ({ v, text: String(v) }))}
          value={sel.y}
          onPick={(y) => {
            setSel((s) => ({ ...s, y }));
          }}
        />
      </div>
      {fineKey ? (
        <p className="g-fine">
          <span aria-hidden="true">⚠</span>
          <span>
            {t('g_fine', { paper: inSentence(paper, locale), fine: formatPrice(FINE_RUPEES[fineKey] * 100) })}
          </span>
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="g-err">
          {t('saveError')}
        </p>
      ) : null}
      <button type="button" disabled={busy} onClick={() => void save()} className="g-btn g-btn-go g-press">
        {t('g_remind')}
      </button>
      <button
        type="button"
        data-panel-cancel="garage-paper"
        onClick={onClose}
        className="g-btn g-btn-quiet g-press"
      >
        {t('cancel')}
      </button>
    </GSheet>
  );
}
