'use client';

import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState, type ChangeEvent, type SyntheticEvent } from 'react';
import { track } from '@/lib/analytics';
import type { GarageVehicleDto, PaperDto, PaperFactDto, PaperKind } from '@/lib/garage/types';
import type { GarageActions } from '@/lib/garage/use-garage';
import { PAPER_ORDER, maskedNumber, paperAction, sortPapers, todayIst } from '@/lib/garage/view';
import { wheelFromIso, wheelIso, type WheelDate } from '@/lib/garage/date-wheel';
import { DateWheel } from './g-date-wheel';
import {
  Chip,
  card,
  field,
  primary,
  quiet,
  useDateLabel,
  useLoose,
  usePrefix,
  focusOpener,
  useFocusFirst,
} from './garage-ui';

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const FACT_FIELDS: Partial<Record<PaperKind, readonly string[]>> = {
  insurance_tp: ['insured_value', 'ncb_pct', 'premium'],
  insurance_od: ['insured_value', 'ncb_pct', 'premium'],
};

function PaperCard({
  vehicleId,
  paper,
  actions,
  onEdit,
}: {
  vehicleId: string;
  paper: PaperDto;
  actions: GarageActions;
  onEdit: (kind: PaperKind) => void;
}) {
  const t = useTranslations('garage');
  const prefix = usePrefix();
  const dateLabel = useDateLabel();
  const loose = useLoose();
  const [copyError, setCopyError] = useState(false);
  const [copyUrl, setCopyUrl] = useState<string | null>(null);
  const action = paperAction(paper.kind, paper.status);
  const masked = maskedNumber(paper.last4);
  const days = paper.daysLeft;

  async function viewCopy() {
    // The signed link (10 minutes) is fetched on tap and shown as a plain link that opens in a new tab: no popup to be
    // blocked, and this page never navigates (no-reload rule).
    const url = await actions.copyUrl(vehicleId, paper);
    setCopyUrl(url);
    setCopyError(!url);
    track('click', { id: 'garage_paper_copy', path: window.location.pathname });
  }

  let chipText = t(`chip_paper_${paper.status}`);
  if (paper.status === 'watch' && days !== null) {
    chipText = t('paperDaysLeft', { days });
  } else if (paper.status === 'due' && days !== null) {
    chipText = days === 0 ? t('chip_paper_due') : t('paperExpiredAgo', { days: -days });
  }

  return (
    <li className={card}>
      <div className="flex items-start justify-between gap-3">
        <h4 className="font-heading text-base font-extrabold text-ink">{t(`paper_${paper.kind}`)}</h4>
        <Chip status={paper.status}>{chipText}</Chip>
      </div>
      {paper.status === 'add' ? <p className="mt-2 text-sm text-muted">{t('paperAddHelp')}</p> : null}
      {paper.status === 'not_needed' ? (
        <p className="mt-2 text-sm text-muted">{t('paperNotNeeded')}</p>
      ) : null}
      <dl className="mt-3 space-y-1 text-sm">
        {paper.validUntil ? (
          <div className="flex justify-between gap-3">
            <dt className="text-muted">{t('validUntilLabel')}</dt>
            <dd className="font-bold text-ink">{dateLabel(paper.validUntil)}</dd>
          </div>
        ) : null}
        {paper.issuer ? (
          <div className="flex justify-between gap-3">
            <dt className="text-muted">{t('issuerLabel')}</dt>
            <dd className="text-right text-ink">{paper.issuer}</dd>
          </div>
        ) : null}
        {masked ? (
          <div className="flex justify-between gap-3">
            <dt className="text-muted">{t('numberLabel')}</dt>
            <dd className="font-mono text-ink">{masked}</dd>
          </div>
        ) : null}
        {paper.facts.map((f) => (
          <div key={f.code} className="flex justify-between gap-3">
            <dt className="text-muted">{loose.has(`fact_${f.code}`) ? loose(`fact_${f.code}`) : f.code}</dt>
            <dd className="text-right text-ink">
              {loose.has(`factValue_${f.value}`) ? loose(`factValue_${f.value}`) : f.value}
            </dd>
          </div>
        ))}
      </dl>
      <div className="mt-4 flex flex-wrap gap-2">
        {action === 'book_puc' ? (
          <Link
            href={`${prefix}/workshops`}
            onClick={() => {
              track('click', { id: 'garage_book_puc', path: window.location.pathname });
            }}
            className={primary}
          >
            {t('action_book_puc')}
          </Link>
        ) : null}
        {action !== null && action !== 'book_puc' ? (
          <button
            type="button"
            data-disclosure-trigger={`garage-paper-${paper.kind}`}
            onClick={() => {
              onEdit(paper.kind);
            }}
            className={action === 'renew' || action === 'add' ? primary : quiet}
          >
            {t(`action_${action}`)}
          </button>
        ) : null}
        {paper.hasCopy && copyUrl ? (
          <a href={copyUrl} target="_blank" rel="noopener noreferrer" className={quiet}>
            {t('openCopy')}
          </a>
        ) : paper.hasCopy ? (
          <button type="button" onClick={() => void viewCopy()} className={quiet}>
            {t('viewCopy')}
          </button>
        ) : null}
      </div>
      {copyError ? (
        <p role="alert" className="mt-2 text-sm font-bold text-error">
          {t('copyError')}
        </p>
      ) : null}
    </li>
  );
}

function PaperForm({
  vehicle,
  kind,
  actions,
  onClose,
}: {
  vehicle: GarageVehicleDto;
  kind: PaperKind;
  actions: GarageActions;
  onClose: () => void;
}) {
  const t = useTranslations('garage');
  const formRef = useFocusFirst<HTMLFormElement>();
  const loose = useLoose();
  const existing = vehicle.papers.find((p) => p.kind === kind);
  const locale = useLocale();
  const thisYear = Number(todayIst().slice(0, 4));
  // The same wheel as the vitals sheet (R2-5, 2026-11-30): a new paper starts a year from today.
  const [date, setDate] = useState<WheelDate>(() =>
    wheelFromIso(existing?.validUntil ?? `${String(thisYear + 1)}-${todayIst().slice(5)}`),
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const key = `garage-paper-${kind}`;

  useEffect(() => {
    if (!photo) {
      setPreview(null);
      return undefined;
    }
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [photo]);

  function onPhoto(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null;
    if (file && (!file.type.startsWith('image/') || file.size > MAX_PHOTO_BYTES)) {
      setError(t('photoErr'));
      setPhoto(null);
      e.target.value = '';
      return;
    }
    setError(null);
    setPhoto(file);
  }

  async function onSubmit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const text = (k: string) => {
      const v = data.get(k);
      return typeof v === 'string' ? v.trim() : '';
    };
    const validUntil = text('validUntil');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(validUntil)) {
      setError(t('paperErrDate'));
      return;
    }
    const last4 = text('last4')
      .replace(/[^A-Za-z0-9]/g, '')
      .slice(-4)
      .toUpperCase();
    const facts: PaperFactDto[] = (FACT_FIELDS[kind] ?? [])
      .map((code) => ({ code, value: text(`fact_${code}`) }))
      .filter((f) => f.value !== '');
    setBusy(true);
    const ok = await actions.paper(vehicle.id, {
      id: existing?.id ?? null,
      version: existing?.version ?? null,
      kind,
      validUntil,
      issuer: text('issuer').slice(0, 60),
      last4,
      facts,
      photo,
    });
    setBusy(false);
    if (ok) {
      track('click', { id: 'garage_paper_saved', path: window.location.pathname });
      onClose();
    } else setError(t('saveError'));
  }

  return (
    <form
      ref={formRef}
      noValidate
      onSubmit={(e) => void onSubmit(e)}
      aria-labelledby={`${key}-title`}
      className={`${card} space-y-4`}
    >
      <h3 id={`${key}-title`} className="font-heading text-lg font-extrabold text-ink">
        {t('paperFormTitle', { name: t(`paper_${kind}`) })}
      </h3>
      <div>
        <p id={`${key}-date`} className="text-sm font-bold text-ink">
          {t('validUntilField')}
        </p>
        <p id={`${key}-date-help`} className="text-xs text-muted">
          {t('validUntilHelp')}
        </p>
        <div className="mt-2">
          <DateWheel
            value={date}
            onChange={setDate}
            locale={locale}
            firstYear={Math.min(thisYear - 3, date.y)}
            labelledBy={`${key}-date`}
          />
        </div>
        <input type="hidden" name="validUntil" value={wheelIso(date)} />
      </div>
      <div className="grid gap-4 tab:grid-cols-2">
        <div>
          <label htmlFor={`${key}-issuer`} className="text-sm font-bold text-ink">
            {t('issuerField')}
          </label>
          <input
            id={`${key}-issuer`}
            name="issuer"
            maxLength={60}
            defaultValue={existing?.issuer ?? ''}
            className={field}
          />
        </div>
        <div>
          <label htmlFor={`${key}-last4`} className="text-sm font-bold text-ink">
            {t('last4Field')}
          </label>
          <input
            id={`${key}-last4`}
            name="last4"
            maxLength={4}
            autoComplete="off"
            defaultValue={existing?.last4 ?? ''}
            className={field}
          />
        </div>
        {(FACT_FIELDS[kind] ?? []).map((code) => (
          <div key={code}>
            <label htmlFor={`${key}-${code}`} className="text-sm font-bold text-ink">
              {loose(`fact_${code}`)}
            </label>
            <input
              id={`${key}-${code}`}
              name={`fact_${code}`}
              maxLength={30}
              defaultValue={existing?.facts.find((f) => f.code === code)?.value ?? ''}
              className={field}
            />
          </div>
        ))}
      </div>
      <div>
        <label htmlFor={`${key}-photo`} className="text-sm font-bold text-ink">
          {t('photoField')}
        </label>
        <input
          id={`${key}-photo`}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={onPhoto}
          className="mt-1 block min-h-11 w-full text-sm text-ink file:mr-3 file:min-h-11 file:rounded-button file:border file:border-input-border file:bg-surface file:px-4 file:text-sm file:font-bold file:text-ink"
        />
        {preview ? (
          // A local blob preview of the file the person just picked: next/image cannot optimise it.
          <img
            src={preview}
            alt={t('photoPreviewAlt')}
            className="mt-2 max-h-48 rounded-tile border border-line-card"
          />
        ) : null}
      </div>
      <p className="rounded-tile bg-info-bg p-3 text-sm text-info">{t('digilockerNote')}</p>
      {error ? (
        <p role="alert" className="text-sm font-bold text-error">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className={primary}>
          {t('save')}
        </button>
        <button type="button" data-panel-cancel={key} onClick={onClose} className={quiet}>
          {t('cancel')}
        </button>
      </div>
    </form>
  );
}

/** Papers: one card per kind (days left, valid until, masked numbers, key facts, one action) and the add/edit form. */
export function GaragePapers({ vehicle, actions }: { vehicle: GarageVehicleDto; actions: GarageActions }) {
  const t = useTranslations('garage');
  const [editing, setEditing] = useState<PaperKind | null>(null);
  const papers = sortPapers(vehicle.papers);
  const missing = PAPER_ORDER.filter(
    (k) => !papers.some((p) => p.kind === k) && k !== 'fitness' && k !== 'permit' && k !== 'insurance_od',
  );
  const all: PaperDto[] = sortPapers([
    ...papers,
    ...missing.map((kind): PaperDto => ({
      id: null,
      version: null,
      kind,
      status: 'add',
      validUntil: null,
      daysLeft: null,
      issuer: null,
      last4: null,
      facts: [],
      hasCopy: false,
    })),
  ]);
  return (
    <div className="space-y-4">
      {editing ? (
        <PaperForm
          key={editing}
          vehicle={vehicle}
          kind={editing}
          actions={actions}
          onClose={() => {
            setEditing(null);
            focusOpener(`garage-paper-${editing}`);
          }}
        />
      ) : null}
      <ul className="grid gap-3 tab:grid-cols-2">
        {all.map((p) => (
          <PaperCard key={p.kind} vehicleId={vehicle.id} paper={p} actions={actions} onEdit={setEditing} />
        ))}
      </ul>
      <p className="text-xs text-muted">{t('digilockerNote')}</p>
    </div>
  );
}
