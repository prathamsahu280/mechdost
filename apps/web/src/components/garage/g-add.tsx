'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { VEHICLE_FUELS } from '@mechdost/shared/account';
import type { VehicleType } from '@mechdost/shared/vehicles';
import { addVehicleToGarage } from '@/lib/garage/add-vehicle';
import { PAINTS, POPULAR, savePaint, vehicleKind } from '@/lib/garage/page-model';
import { GSheet } from './g-sheet';
import { useLoose } from './garage-ui';
import { VehicleArt } from './g-art';
import type { Notice } from './g-sheets';

const TYPES: readonly VehicleType[] = ['2W', '3W', '4W'];
const TYPE_KEY = { '2W': 'g_w2', '3W': 'g_w3', '4W': 'g_w4' } as const;
const OTHER = '__other__';
const YEARS = [2026, 2025, 2024, 2022, 2020, 2018];

/**
 * "Add vehicle": three steps (type and make, model and year and fuel, paint and number plate), then "Park in bay".
 * Popular makes and models are one tap each; "Other" lets the owner type any name. The paint is a look kept on this
 * device. Confetti and the shutter lift come from the page once the vehicle is parked.
 */
export function AddSheet({
  count,
  max,
  onClose,
  onParked,
}: {
  count: number;
  max: number;
  onClose: () => void;
  onParked: (id: string, n: Notice) => void;
}) {
  const t = useTranslations('garage');
  const loose = useLoose();
  const locale = useLocale();
  const [step, setStep] = useState(1);
  const [type, setType] = useState<VehicleType>('2W');
  const [make, setMake] = useState('TVS');
  const [model, setModel] = useState('Jupiter');
  const [year, setYear] = useState(2024);
  const [fuel, setFuel] = useState<(typeof VEHICLE_FUELS)[number]>('petrol');
  const [paint, setPaint] = useState(0);
  const [reg, setReg] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const makes = Object.keys(POPULAR[type]);
  const models = POPULAR[type][make] ?? [];
  const customMake = !makes.includes(make);
  const customModel = !models.includes(model);

  function pickType(next: VehicleType) {
    const m = Object.keys(POPULAR[next])[0] ?? '';
    setType(next);
    setMake(m);
    setModel(POPULAR[next][m]?.[0] ?? '');
  }
  function pickMake(next: string) {
    setMake(next === OTHER ? '' : next);
    setModel(next === OTHER ? '' : (POPULAR[type][next]?.[0] ?? ''));
  }

  const opt = (label: string, on: boolean, click: () => void, key?: string) => (
    <button key={key ?? label} type="button" className="g-opt g-press" aria-pressed={on} onClick={click}>
      {label}
    </button>
  );

  async function park() {
    const y = new Date().getFullYear() + 1;
    if (make.trim().length < 2 || model.trim().length < 1 || year < 1990 || year > y) {
      setError(t('g_addErr', { year: y }));
      return;
    }
    setBusy(true);
    setError(null);
    const res = await addVehicleToGarage(locale, {
      type,
      make: make.trim(),
      model: model.trim(),
      year,
      fuel,
      registration: reg,
    });
    setBusy(false);
    if (!res.ok) {
      setError(
        res.reason === 'full'
          ? t('g_limit', { max })
          : res.reason === 'invalid'
            ? t('g_addFail')
            : t('g_addFail'),
      );
      return;
    }
    savePaint(res.id, paint);
    onParked(res.id, {
      text: t('g_parked', { model: model.trim(), bay: String(count + 1).padStart(2, '0') }),
      confetti: true,
    });
  }

  const body =
    step === 1 ? (
      <>
        <fieldset className="g-field">
          <legend>{t('g_type')}</legend>
          <div className="g-opts">
            {TYPES.map((x) =>
              opt(
                t(TYPE_KEY[x]),
                type === x,
                () => {
                  pickType(x);
                },
                x,
              ),
            )}
          </div>
        </fieldset>
        <fieldset className="g-field">
          <legend>{t('g_make')}</legend>
          <div className="g-opts">
            {makes.map((m) =>
              opt(m, make === m, () => {
                pickMake(m);
              }),
            )}
            {opt(
              t('g_otherName'),
              customMake,
              () => {
                pickMake(OTHER);
              },
              OTHER,
            )}
          </div>
          {customMake ? (
            <input
              aria-label={t('g_make')}
              value={make}
              maxLength={40}
              autoComplete="off"
              onChange={(e) => {
                setMake(e.currentTarget.value);
              }}
            />
          ) : null}
        </fieldset>
      </>
    ) : step === 2 ? (
      <>
        <fieldset className="g-field">
          <legend>{t('g_model')}</legend>
          <div className="g-opts">
            {models.map((m) =>
              opt(m, model === m, () => {
                setModel(m);
              }),
            )}
            {opt(
              t('g_otherName'),
              customModel,
              () => {
                setModel('');
              },
              OTHER,
            )}
          </div>
          {customModel ? (
            <input
              aria-label={t('g_model')}
              value={model}
              maxLength={60}
              autoComplete="off"
              onChange={(e) => {
                setModel(e.currentTarget.value);
              }}
            />
          ) : null}
        </fieldset>
        <fieldset className="g-field">
          <legend>{t('g_year')}</legend>
          <div className="g-opts">
            {YEARS.map((y) =>
              opt(String(y), year === y, () => {
                setYear(y);
              }),
            )}
          </div>
        </fieldset>
        <fieldset className="g-field">
          <legend>{t('g_fuel')}</legend>
          <div className="g-opts">
            {VEHICLE_FUELS.map((f) =>
              opt(
                t(`fuel_${f}`),
                fuel === f,
                () => {
                  setFuel(f);
                },
                f,
              ),
            )}
          </div>
        </fieldset>
      </>
    ) : (
      <>
        <div className="rounded-[20px] border border-(--g-edge) bg-[#0a101c] px-5 pt-2.5">
          <VehicleArt
            kind={vehicleKind({ type, model })}
            paint={PAINTS[paint] ?? PAINTS[0] ?? ['#fff', '#888']}
            id="addpv"
          />
        </div>
        <fieldset className="g-field">
          <legend>{t('g_colour')}</legend>
          <div className="g-opts justify-center">
            {PAINTS.map((p, n) => (
              <button
                key={p[0]}
                type="button"
                className="g-press size-11 rounded-full"
                aria-pressed={paint === n}
                aria-label={loose(`g_paint_${String(n)}`)}
                onClick={() => {
                  setPaint(n);
                }}
                style={{
                  background: `linear-gradient(135deg, ${p[0]}, ${p[1]})`,
                  border: `3px solid ${paint === n ? 'var(--g-text)' : 'transparent'}`,
                }}
              />
            ))}
          </div>
        </fieldset>
        <div className="g-field">
          <label htmlFor="g-add-reg">{t('g_reg')}</label>
          <input
            id="g-add-reg"
            value={reg}
            placeholder="CG 04 AB 1234"
            autoComplete="off"
            maxLength={16}
            onChange={(e) => {
              setReg(e.currentTarget.value.toUpperCase());
            }}
          />
        </div>
      </>
    );

  return (
    <GSheet titleId="g-add-t" onClose={onClose}>
      <div className="g-head">
        <h3 id="g-add-t">{t('g_addTitle')}</h3>
        <span className="g-meta">{t('g_step', { a: step, b: 3 })}</span>
      </div>
      <div className="g-steps" aria-hidden="true">
        {[1, 2, 3].map((k) => (
          <i key={k} data-on={k <= step ? 'true' : 'false'} />
        ))}
      </div>
      {body}
      {error ? (
        <p role="alert" className="g-err">
          {error}
        </p>
      ) : null}
      <button
        type="button"
        disabled={busy}
        className="g-btn g-btn-go g-press"
        onClick={() => {
          if (step < 3) setStep(step + 1);
          else void park();
        }}
      >
        {step < 3 ? t('g_next') : t('g_park')}
      </button>
      {step > 1 ? (
        <button
          type="button"
          className="g-btn g-btn-quiet g-press"
          onClick={() => {
            setStep(step - 1);
          }}
        >
          {t('g_backBtn')}
        </button>
      ) : (
        <button
          type="button"
          data-panel-cancel="garage-add"
          onClick={onClose}
          className="g-btn g-btn-quiet g-press"
        >
          {t('cancel')}
        </button>
      )}
    </GSheet>
  );
}
