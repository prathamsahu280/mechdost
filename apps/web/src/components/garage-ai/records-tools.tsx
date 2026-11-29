'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import type {
  GarageAiAnswerDto,
  GarageAiPaperSuggestionDto,
  GarageAiSummaryDto,
} from '@mechdost/shared/garage-ai';
import { garageAiApi } from './api';
import { AiBadge, aiField, aiPrimary, RunStatus, Section, useRun } from './ui';

type Locale = 'en' | 'hi';
interface Props {
  vehicleId: string;
  locale: Locale;
}

/** Features 2 and 3 of the first batch: the plain summary of the records, and questions answered only from them. */
export function SummaryAndAsk({ vehicleId, locale }: Props) {
  const t = useTranslations('garageAiTools');
  const g = useTranslations('garageAi');
  const summary = useRun<GarageAiSummaryDto>();
  const ask = useRun<GarageAiAnswerDto>();
  const [question, setQuestion] = useState('');
  return (
    <>
      <Section id="ga-summary" title={t('summaryTitle')}>
        <button
          type="button"
          className={aiPrimary}
          disabled={summary.state.phase === 'busy'}
          data-track="garage_ai_summary_run"
          onClick={() => {
            void summary.run(() => garageAiApi.summary(locale, vehicleId));
          }}
        >
          {t('summaryRun')}
        </button>
        <RunStatus state={summary.state} working={t('working')} />
        {summary.state.phase === 'done' ? (
          <div className="mt-3">
            <AiBadge />
            {summary.state.data.status === 'ok' ? (
              <ul className="mt-3 space-y-2 text-sm text-ink">
                {summary.state.data.sentences.map((s) => (
                  <li key={s.text}>
                    {s.text}{' '}
                    <span className="text-xs text-muted">
                      ({g('sources')}: {s.recordIds.length})
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-sm text-ink">
                {summary.state.data.status === 'no_records' ? g('summaryNoRecords') : g('summaryNotGrounded')}
              </p>
            )}
          </div>
        ) : null}
      </Section>
      <Section id="ga-ask" title={t('askTitle')} intro={t('askHint')}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (question.trim().length >= 2)
              void ask.run(() => garageAiApi.ask(locale, vehicleId, question.trim()));
          }}
        >
          <label className="sr-only" htmlFor="ga-ask-q">
            {t('askTitle')}
          </label>
          <input
            id="ga-ask-q"
            className={aiField}
            maxLength={300}
            placeholder={g('askPlaceholder')}
            value={question}
            onChange={(e) => {
              setQuestion(e.target.value);
            }}
          />
          <button
            type="submit"
            className={`${aiPrimary} mt-3`}
            disabled={ask.state.phase === 'busy' || question.trim().length < 2}
            data-track="garage_ai_ask_send"
          >
            {g('ask')}
          </button>
        </form>
        <RunStatus state={ask.state} working={t('asking')} />
        {ask.state.phase === 'done' ? (
          <div className="mt-3">
            <AiBadge />
            <p className="mt-3 text-sm text-ink">
              {ask.state.data.status === 'not_in_records'
                ? g('notFound')
                : ask.state.data.status === 'refused_diagnosis'
                  ? g('refusedDiagnosis')
                  : ask.state.data.answer}
            </p>
            {ask.state.data.citedRecordIds.length > 0 ? (
              <p className="mt-1 text-xs text-muted">
                {g('sources')}: {ask.state.data.citedRecordIds.length}
              </p>
            ) : null}
          </div>
        ) : null}
      </Section>
    </>
  );
}

const FIELDS = ['kind', 'validFrom', 'validUntil', 'issuer', 'numberLast4'] as const;

/** Feature 1 of the first batch: a paper photo read into a SUGGESTION. Nothing is saved from here. */
export function PaperRead({ vehicleId, locale }: Props) {
  const t = useTranslations('garageAiTools');
  const loose = t as unknown as (key: string) => string;
  const { state, run } = useRun<GarageAiPaperSuggestionDto>();
  const [file, setFile] = useState<File | null>(null);
  return (
    <Section id="ga-paper" title={t('paperTitle')} intro={t('paperHint')}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (file) void run(() => garageAiApi.readPaper(locale, vehicleId, file));
        }}
      >
        <label className="block text-sm font-bold text-ink" htmlFor="ga-paper-file">
          {t('addFile')}
        </label>
        <input
          id="ga-paper-file"
          type="file"
          accept="image/*"
          capture="environment"
          className={aiField}
          onChange={(e) => {
            setFile(e.target.files?.[0] ?? null);
          }}
        />
        <button
          type="submit"
          className={`${aiPrimary} mt-4`}
          disabled={!file || state.phase === 'busy'}
          data-track="garage_ai_paper_read"
        >
          {t('paperRun')}
        </button>
      </form>
      <RunStatus state={state} working={t('working')} />
      {state.phase === 'done' ? (
        <div className="mt-4">
          <AiBadge />
          <p className="mt-3 text-sm font-bold text-ink">{t('paperResult')}</p>
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            {FIELDS.map((f) => {
              const value = state.data[f];
              const review = state.data.needsReview.includes(f);
              return (
                <div key={f} className="contents">
                  <dt className="text-muted">{loose(`paperField_${f}`)}</dt>
                  <dd className={review ? 'font-bold text-error' : 'text-ink'}>
                    {review || value === null ? t('paperNeedsCheck') : value}
                  </dd>
                </div>
              );
            })}
          </dl>
        </div>
      ) : null}
    </Section>
  );
}
