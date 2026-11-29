'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useState } from 'react';
import { USTAAD_SEGMENT_CODES } from '@mechdost/shared/ustaad/codes';
import { ReachCityListDto, type ReachCityRow } from '@mechdost/shared/ustaad/dto/admin';
import { SPONSORED_LABEL } from '@mechdost/shared/ustaad/social-rules';
import { adminApi } from '@/lib/admin-api';
import { adminMessage } from '@/lib/admin-ustaad-view';
import { splitIds, type TableForm } from '@/lib/admin-ustaad-tables';

/**
 * SIM-G15: who sees a promotion (cities and vehicle types; none ticked = everyone) and how its card will look.
 * The picks live in the form as comma-separated ids and codes, so the save sends them with the other fields.
 */
export function PromotionTargeting({
  form,
  setForm,
}: {
  form: TableForm;
  setForm: (next: TableForm) => void;
}) {
  const t = useTranslations('ustaad.admin');
  const locale = useLocale();
  const id = useId();
  const [cities, setCities] = useState<ReachCityRow[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    void adminApi(locale, '/admin/ustaad/reach-cities', ReachCityListDto).then((res) => {
      if (!live) return;
      if (res.ok) setCities(res.data.cities);
      else setFailed(true);
    });
    return () => {
      live = false;
    };
  }, [locale]);

  const toggle = (field: 'cityIds' | 'segmentCodes', value: string, on: boolean) => {
    const current = splitIds(form[field]);
    const next = on ? [...new Set([...current, value])] : current.filter((x) => x !== value);
    setForm({ ...form, [field]: next.join(',') });
  };
  const chosenCities = splitIds(form.cityIds);
  const chosenSegments = splitIds(form.segmentCodes);

  return (
    <div className="space-y-3 tab:col-span-2">
      <div>
        <p className="text-sm font-bold text-ink">{t('p_who')}</p>
        <p id={`${id}-help`} className="text-xs text-muted">
          {t('p_who_help')}
        </p>
      </div>
      <fieldset aria-describedby={`${id}-help`} className="space-y-1">
        <legend className="text-sm font-bold text-ink">{t('p_cities')}</legend>
        {failed ? (
          <p role="alert" className="text-sm font-bold text-error">
            {t('p_cities_error')}
          </p>
        ) : cities === null ? (
          <div className="skeleton h-9 rounded-card" aria-hidden="true" />
        ) : (
          <div className="flex flex-wrap gap-x-4">
            {cities.map((city) => (
              <label key={city.cityId} className="flex min-h-11 items-center gap-2 text-sm text-ink">
                <input
                  type="checkbox"
                  className="size-5"
                  checked={chosenCities.includes(city.cityId)}
                  onChange={(e) => {
                    toggle('cityIds', city.cityId, e.target.checked);
                  }}
                />
                <span data-user-content>{locale === 'hi' && city.nameHi ? city.nameHi : city.name}</span>
              </label>
            ))}
          </div>
        )}
      </fieldset>
      <fieldset aria-describedby={`${id}-help`} className="space-y-1">
        <legend className="text-sm font-bold text-ink">{t('p_vehicles')}</legend>
        <div className="flex flex-wrap gap-x-4">
          {USTAAD_SEGMENT_CODES.map((code) => (
            <label key={code} className="flex min-h-11 items-center gap-2 text-sm text-ink">
              <input
                type="checkbox"
                className="size-5"
                checked={chosenSegments.includes(code)}
                onChange={(e) => {
                  toggle('segmentCodes', code, e.target.checked);
                }}
              />
              {t(adminMessage(`e_segment_${code}`))}
            </label>
          ))}
        </div>
      </fieldset>
    </div>
  );
}

/** The card a member will see, in each language, built from the form as it is now (nothing is saved or sent). */
export function PromotionPreview({ form }: { form: TableForm }) {
  const t = useTranslations('ustaad.admin');
  const id = useId();
  const card = (lang: 'en' | 'hi') => {
    const title = (form[lang === 'en' ? 'titleEn' : 'titleHi'] ?? '').trim();
    const body = (form[lang === 'en' ? 'bodyEn' : 'bodyHi'] ?? '').trim();
    return (
      <section aria-labelledby={`${id}-${lang}`} className="space-y-1">
        <h5 id={`${id}-${lang}`} className="text-xs font-bold text-muted">
          {t(lang === 'en' ? 'p_preview_en' : 'p_preview_hi')}
        </h5>
        {title === '' ? (
          <p className="rounded-card border border-dashed border-line-card p-4 text-sm text-muted">
            {t('p_preview_empty')}
          </p>
        ) : (
          // The card itself is in the language it shows (a screen reader reads it as that language).
          <div lang={lang} className="grid gap-2 rounded-card border border-line-card bg-surface p-4">
            <p className="text-xs font-extrabold text-warning">{SPONSORED_LABEL[lang]}</p>
            <p className="font-heading text-lg font-extrabold text-ink" data-user-content>
              {title}
            </p>
            {body !== '' ? (
              <p className="text-[15px] leading-relaxed text-muted" data-user-content>
                {body}
              </p>
            ) : null}
          </div>
        )}
      </section>
    );
  };
  return (
    <div className="space-y-2 tab:col-span-2" role="group" aria-labelledby={`${id}-title`}>
      <p id={`${id}-title`} className="text-sm font-bold text-ink">
        {t('p_preview')}
      </p>
      <p className="text-xs text-muted">{t('p_preview_note')}</p>
      <div className="grid gap-3 tab:grid-cols-2">
        {card('en')}
        {card('hi')}
      </div>
    </div>
  );
}
