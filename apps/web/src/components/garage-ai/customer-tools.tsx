'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import type {
  GarageAiPhotoCheckDto,
  GarageAiQuoteCheckDto,
  GarageAiUpsellNoteDto,
  QuoteVerdict,
} from '@mechdost/shared/garage-ai-tools';
import { formatPrice } from '@/lib/format';
import { garageAiApi } from './api';
import { AiBadge, aiField, aiPrimary, CopyButton, RunStatus, Section, useRun } from './ui';

type Locale = 'en' | 'hi';
interface Props {
  vehicleId: string;
  locale: Locale;
}

const NUMBER = new Intl.NumberFormat('en-IN');

/** Notes from the person's own records about one quoted line; each says where it comes from. */
export function UpsellNotes({ notes }: { notes: GarageAiUpsellNoteDto[] }) {
  const t = useTranslations('garageAiTools');
  if (notes.length === 0) return null;
  return (
    <div className="mt-2 rounded-input bg-pill p-3 text-sm text-ink">
      <p className="font-bold">{t('upsellTitle')}</p>
      <ul className="mt-1 list-disc space-y-1 ps-5">
        {notes.map((n) => (
          <li key={`${n.reason}-${n.recordId}`}>
            {n.reason === 'recently_done'
              ? n.params.kmAgo !== null
                ? t('upsellRecentlyKm', { days: n.params.daysAgo ?? 0, km: NUMBER.format(n.params.kmAgo) })
                : t('upsellRecently', { days: n.params.daysAgo ?? 0 })
              : n.reason === 'checked_good'
                ? t('upsellChecked', { days: n.params.daysAgo ?? 0, pct: n.params.lifeLeftPct ?? 0 })
                : t('upsellNotDue', { km: NUMBER.format(n.params.kmLeft ?? 0) })}
          </li>
        ))}
      </ul>
      <p className="mt-1 text-xs text-muted">{t('upsellNote')}</p>
    </div>
  );
}

type VerdictKey = 'verdictWithin' | 'verdictAbove' | 'verdictBelow' | 'verdictNoPrice' | 'verdictNotEnough';
function verdictText(t: (key: VerdictKey) => string, v: QuoteVerdict): string {
  switch (v) {
    case 'within':
      return t('verdictWithin');
    case 'above':
      return t('verdictAbove');
    case 'below':
      return t('verdictBelow');
    case 'no_price':
      return t('verdictNoPrice');
    case 'not_enough_data':
      return t('verdictNotEnough');
  }
}

/** Feature 1 (and the notes of feature 2): a quote as text, photo or PDF, compared line by line. */
export function QuoteCheck({ vehicleId, locale }: Props) {
  const t = useTranslations('garageAiTools');
  const { state, run } = useRun<GarageAiQuoteCheckDto>();
  const [text, setText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const can = file !== null || text.trim().length >= 3;
  return (
    <Section id="ga-quote" title={t('quoteTitle')} intro={t('quoteIntro')}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!can) return;
          void run(() =>
            file
              ? garageAiApi.quoteFile(locale, vehicleId, file)
              : garageAiApi.quoteText(locale, vehicleId, text),
          );
        }}
      >
        <label className="block text-sm font-bold text-ink" htmlFor="ga-quote-text">
          {t('quotePaste')}
        </label>
        <textarea
          id="ga-quote-text"
          className={`${aiField} py-2`}
          rows={4}
          maxLength={4000}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
          }}
        />
        <label className="mt-3 block text-sm font-bold text-ink" htmlFor="ga-quote-file">
          {t('addFilePdf')}
        </label>
        <input
          id="ga-quote-file"
          type="file"
          accept="image/*,application/pdf"
          className={aiField}
          onChange={(e) => {
            setFile(e.target.files?.[0] ?? null);
          }}
        />
        <button
          type="submit"
          className={`${aiPrimary} mt-4`}
          disabled={!can || state.phase === 'busy'}
          data-track="garage_ai_quote_check"
        >
          {t('quoteRun')}
        </button>
      </form>
      <RunStatus state={state} working={t('working')} />
      {state.phase === 'done' ? (
        <div className="mt-4">
          <AiBadge />
          {state.data.status === 'no_lines' ? (
            <p className="mt-3 text-sm text-ink">{t('quoteNoLines')}</p>
          ) : (
            <ul className="mt-3 space-y-4">
              {state.data.lines.map((l, i) => (
                <li
                  key={`${l.description}-${String(i)}`}
                  className="border-t border-line pt-3 first:border-0 first:pt-0"
                >
                  <p className="font-bold text-ink">{l.description}</p>
                  <p className="text-sm text-muted">
                    {t('quoteQty', { qty: l.qty })}
                    {l.unitPaise !== null ? ` · ${t('quotePrice', { price: formatPrice(l.unitPaise) })}` : ''}
                  </p>
                  <p className="mt-1 text-sm font-bold text-ink">{verdictText(t, l.verdict)}</p>
                  {l.typical ? (
                    <p className="text-sm text-muted">
                      {t('typicalRange', {
                        low: formatPrice(l.typical.lowPaise),
                        high: formatPrice(l.typical.highPaise),
                        median: formatPrice(l.typical.medianPaise),
                        count: l.typical.sample,
                      })}
                    </p>
                  ) : null}
                  <UpsellNotes notes={l.upsell} />
                  {l.verdict === 'above' || l.upsell.length > 0 ? (
                    <div className="mt-2">
                      <CopyButton
                        text={t('quoteAskMessage', { line: l.description })}
                        trackId="garage_ai_quote_copy_question"
                      />
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
          <p className="mt-4 text-xs text-muted">{t('quoteFooter')}</p>
        </div>
      ) : null}
    </Section>
  );
}

/** Feature 4 (customer): one part photo, in words that never say a part is good. */
export function PhotoCheck({ vehicleId, locale }: Props) {
  const t = useTranslations('garageAiTools');
  const { state, run } = useRun<GarageAiPhotoCheckDto>();
  const [family, setFamily] = useState('tyre');
  const [file, setFile] = useState<File | null>(null);
  return (
    <Section id="ga-photo" title={t('photoTitle')} intro={t('photoIntro')}>
      <PhotoForm
        idPrefix="ga-photo"
        family={family}
        onFamily={setFamily}
        onFile={setFile}
        busy={state.phase === 'busy'}
        canRun={file !== null}
        onRun={() => {
          if (file) void run(() => garageAiApi.photo(locale, vehicleId, family, file));
        }}
      />
      <RunStatus state={state} working={t('working')} />
      {state.phase === 'done' ? <PhotoResult result={state.data} /> : null}
    </Section>
  );
}

export function PhotoForm({
  idPrefix,
  family,
  onFamily,
  onFile,
  busy,
  canRun,
  onRun,
}: {
  idPrefix: string;
  family: string;
  onFamily: (f: string) => void;
  onFile: (f: File | null) => void;
  busy: boolean;
  canRun: boolean;
  onRun: () => void;
}) {
  const t = useTranslations('garageAiTools');
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onRun();
      }}
    >
      <label className="block text-sm font-bold text-ink" htmlFor={`${idPrefix}-family`}>
        {t('photoPart')}
      </label>
      <select
        id={`${idPrefix}-family`}
        className={aiField}
        value={family}
        onChange={(e) => {
          onFamily(e.target.value);
        }}
      >
        <option value="tyre">{t('familyTyre')}</option>
        <option value="brake">{t('familyBrake')}</option>
        <option value="battery_terminal">{t('familyBatteryTerminal')}</option>
      </select>
      <label className="mt-3 block text-sm font-bold text-ink" htmlFor={`${idPrefix}-file`}>
        {t('addFile')}
      </label>
      <input
        id={`${idPrefix}-file`}
        type="file"
        accept="image/*"
        capture="environment"
        className={aiField}
        onChange={(e) => {
          onFile(e.target.files?.[0] ?? null);
        }}
      />
      <p className="mt-3 text-xs text-muted">{t('photoLimits')}</p>
      <button
        type="submit"
        className={`${aiPrimary} mt-4`}
        disabled={!canRun || busy}
        data-track={`${idPrefix}_run`}
      >
        {t('photoRun')}
      </button>
    </form>
  );
}

export function PhotoResult({
  result,
}: {
  result: {
    verdict: 'looks_worn' | 'looks_fine' | 'cannot_tell';
    observations: string[];
    signalId: string | null;
  };
}) {
  const t = useTranslations('garageAiTools');
  const loose = t as unknown as (k: string) => string;
  return (
    <div className="mt-4">
      <AiBadge />
      <p className="mt-3 text-base font-bold text-ink">
        {result.verdict === 'looks_worn'
          ? t('verdictLooksWorn')
          : result.verdict === 'looks_fine'
            ? t('verdictLooksFine')
            : t('verdictCannotTell')}
      </p>
      <ul className="mt-1 list-disc ps-5 text-sm text-ink">
        {result.observations.map((o) => (
          <li key={o}>{loose(`obs_${o}`)}</li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-muted">
        {t('estimated')}
        {result.signalId ? ` · ${t('photoSaved')}` : ''}
      </p>
    </div>
  );
}
