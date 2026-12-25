'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState, type SyntheticEvent } from 'react';
import type { CampaignCreate, CampaignList } from '@mechdost/shared/admin-campaigns-api';
import { IMPORT_CONSENT_BASES } from '@mechdost/shared/whatsapp-campaign';
import { isWhatsAppTemplateKey, whatsAppParamProblem } from '@mechdost/shared/whatsapp';
import { createCampaign } from '@/lib/admin-campaigns-api';
import { readPace, type PaceProblem } from '@/lib/admin-campaigns-view';
import { commonErrorKey, type CommonErrorKey } from '@/lib/api-error-key';
import { adminCard, EmptyState } from '../admin-ui';
import { EVENT_LABEL } from '../notify-labels';
import { portalField, portalPrimary, portalQuiet } from '../portal-styles';
import { drawThenFocus } from './draw-then-focus';
import { PACE_FIELD, PACE_LIMITS, PaceFields, paceText } from './pace-fields';

type Problem = PaceProblem | 'err_title' | 'err_note' | 'err_value';

/** A new campaign as a draft. Nothing here sends anything; the campaign opens afterwards with its next step. */
export function CreateForm({
  data,
  onCancel,
  onMade,
}: {
  data: CampaignList;
  onCancel: () => void;
  onMade: (id: string) => void;
}) {
  const t = useTranslations('adminCampaigns');
  const p = useTranslations('portal');
  const locale = useLocale();
  const id = useId();
  const [first] = data.templates;
  const [title, setTitle] = useState('');
  const [template, setTemplate] = useState(first?.key ?? '');
  const [values, setValues] = useState<Record<string, string>>({});
  const [audience, setAudience] = useState(first?.audiences[0] ?? 'imported_list');
  const [basis, setBasis] = useState<CampaignCreate['consentBasis']>(IMPORT_CONSENT_BASES[0]);
  const [note, setNote] = useState('');
  const [wished, setLanguage] = useState<'en' | 'hi'>('hi');
  const [pace, setPace] = useState(() => paceText({ ...data.defaults, skipDates: [] }));
  const [problem, setProblem] = useState<Problem | null>(null);
  const [failed, setFailed] = useState<CommonErrorKey | null>(null);
  const [busy, setBusy] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);

  const chosen = data.templates.find((x) => x.key === template);
  const params = chosen?.params ?? [];
  // Hindi first, for the mechanics; a message may exist in one language only.
  const languages = (['hi', 'en'] as const).filter((l) => chosen?.languages.includes(l));
  const language = languages.find((l) => l === wished) ?? languages[0] ?? 'hi';
  const label = (key: string) => (isWhatsAppTemplateKey(key) ? p(EVENT_LABEL[key]) : key);

  function refuse(what: Problem, field: string) {
    drawThenFocus(() => {
      setProblem(what);
    }, `${id}-${field}`);
  }

  async function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setFailed(null);
    const name = title.trim();
    if (name.length < 3 || name.length > 80) {
      refuse('err_title', 'title');
      return;
    }
    const empty = params.findIndex((param) => whatsAppParamProblem(values[param] ?? '') !== null);
    if (empty >= 0) {
      refuse('err_value', `value-${String(empty)}`);
      return;
    }
    const why = note.trim();
    if (why.length < 5 || why.length > 300) {
      refuse('err_note', 'note');
      return;
    }
    const read = readPace(pace, PACE_LIMITS);
    if (!read.ok) {
      refuse(read.problem, PACE_FIELD[read.problem]);
      return;
    }
    setProblem(null);
    setBusy(true);
    const res = await createCampaign(locale, {
      title: name,
      template,
      templateValues: Object.fromEntries(params.map((param) => [param, (values[param] ?? '').trim()])),
      audience,
      consentBasis: audience === 'consenting_customers' ? 'marketing_consent' : basis,
      consentNote: why,
      language,
      ...read.pace,
    });
    if (res.ok) {
      onMade(res.data.id);
      return;
    }
    setBusy(false);
    setFailed(commonErrorKey(res.code));
  }

  if (!first)
    return (
      <EmptyState
        title={t('no_template')}
        action={
          <button type="button" className={portalQuiet} onClick={onCancel}>
            {t('back')}
          </button>
        }
      />
    );

  const error = (what: Problem, field: string) =>
    problem === what ? (
      <p id={`${id}-${field}-error`} className="mt-1 text-sm font-bold text-error">
        {t(what, PACE_LIMITS)}
      </p>
    ) : null;
  const invalid = (what: Problem, field: string, hint?: string) => ({
    'aria-invalid': problem === what ? (true as const) : undefined,
    'aria-describedby':
      [hint, problem === what ? `${id}-${field}-error` : undefined].filter(Boolean).join(' ') || undefined,
  });

  return (
    <form
      noValidate
      aria-labelledby={`${id}-heading`}
      onSubmit={(e) => void submit(e)}
      className={`${adminCard} space-y-4`}
    >
      <h3
        ref={heading}
        id={`${id}-heading`}
        tabIndex={-1}
        className="font-heading text-base font-extrabold text-ink"
      >
        {t('new')}
      </h3>
      <div className="grid gap-4 tab:grid-cols-2">
        <div>
          <label htmlFor={`${id}-title`} className="text-sm font-bold text-ink">
            {t('field_title')}
          </label>
          <input
            id={`${id}-title`}
            value={title}
            maxLength={80}
            autoComplete="off"
            {...invalid('err_title', 'title', `${id}-title-hint`)}
            onChange={(e) => {
              setTitle(e.target.value);
            }}
            className={portalField}
          />
          <div id={`${id}-title-hint`} className="mt-1 text-sm text-muted">
            {t('field_title_hint')}
          </div>
          {error('err_title', 'title')}
        </div>
        <Select
          id={`${id}-template`}
          label={t('field_template')}
          value={template}
          options={data.templates.map((x) => [x.key, label(x.key)])}
          onChange={(key) => {
            setTemplate(key);
            setValues({});
            setAudience(data.templates.find((x) => x.key === key)?.audiences[0] ?? 'imported_list');
          }}
        />
        {params.map((param, i) => (
          <div key={param}>
            <label htmlFor={`${id}-value-${String(i)}`} className="text-sm font-bold text-ink">
              {t('field_value', { n: i + 1 })}
            </label>
            <input
              id={`${id}-value-${String(i)}`}
              value={values[param] ?? ''}
              maxLength={60}
              autoComplete="off"
              aria-invalid={
                problem === 'err_value' && whatsAppParamProblem(values[param] ?? '') !== null
                  ? true
                  : undefined
              }
              aria-describedby={problem === 'err_value' ? `${id}-value-error` : undefined}
              onChange={(e) => {
                setValues({ ...values, [param]: e.target.value });
              }}
              className={portalField}
            />
          </div>
        ))}
        {error('err_value', 'value')}
        <Select
          id={`${id}-audience`}
          label={t('field_audience')}
          value={audience}
          options={(chosen?.audiences ?? []).map((a) => [a, t(`audience_${a}`)])}
          onChange={setAudience}
        />
        {audience === 'imported_list' ? (
          <>
            <Select
              id={`${id}-basis`}
              label={t('field_basis')}
              value={basis}
              options={IMPORT_CONSENT_BASES.map((b) => [b, t(`basis_${b}`)])}
              onChange={setBasis}
            />
            <Select
              id={`${id}-language`}
              label={t('field_language')}
              value={language}
              options={languages.map((l) => [l, t(`language_${l}`)])}
              onChange={setLanguage}
            />
          </>
        ) : null}
      </div>
      <div>
        <label htmlFor={`${id}-note`} className="text-sm font-bold text-ink">
          {t('field_note')}
        </label>
        <textarea
          id={`${id}-note`}
          rows={2}
          maxLength={300}
          value={note}
          {...invalid('err_note', 'note', `${id}-note-hint`)}
          onChange={(e) => {
            setNote(e.target.value);
          }}
          className={`${portalField} py-2`}
        />
        <div id={`${id}-note-hint`} className="mt-1 text-sm text-muted">
          {t('field_note_hint')}
        </div>
        {error('err_note', 'note')}
      </div>
      <PaceFields
        id={id}
        value={pace}
        problem={
          problem === 'err_batch' || problem === 'err_hours' || problem === 'err_skip' ? problem : null
        }
        onChange={setPace}
      />
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          aria-disabled={busy}
          data-track="admin_campaign_create"
          className={portalPrimary}
        >
          {busy ? t('working') : t('create')}
        </button>
        <button type="button" data-panel-cancel className={portalQuiet} onClick={onCancel}>
          {t('cancel')}
        </button>
        <p role="alert" className="text-sm font-bold text-error">
          {failed ? p(failed) : ''}
        </p>
      </div>
    </form>
  );
}

function Select<T extends string>({
  id,
  label,
  value,
  options,
  onChange,
}: {
  id: string;
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (value: T) => void;
}) {
  return (
    <div>
      <label htmlFor={id} className="text-sm font-bold text-ink">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => {
          const next = options.find(([v]) => v === e.target.value);
          if (next) onChange(next[0]);
        }}
        className={portalField}
      >
        {options.map(([v, words]) => (
          <option key={v} value={v}>
            {words}
          </option>
        ))}
      </select>
    </div>
  );
}
