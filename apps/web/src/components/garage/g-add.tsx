'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { ODOMETER_MAX_KM, type VehicleFuel } from '@mechdost/shared/account';
import type { BodyStyle } from '@mechdost/shared/garage';
import type { VehicleType } from '@mechdost/shared/vehicles';
import { addVehicleToGarage, editVehicleInGarage } from '@/lib/garage/add-vehicle';
import {
  addStepMissing,
  bodyStyleFor,
  fuelsFor,
  devicePaints,
  paintIdAt,
  paintIndex,
  PAINTS,
  POPULAR,
  savePaint,
  vehicleKind,
  vehiclePatch,
  type VehicleFormValues,
  yearOk,
  YEAR_MIN,
} from '@/lib/garage/page-model';
import { GSheet } from './g-sheet';
import { useLoose } from './garage-ui';
import { VehicleArt } from './g-art';
import type { Notice } from './g-sheets';
import type { GarageVehicleDto } from '@/lib/garage/types';

const TYPES: readonly VehicleType[] = ['2W', '3W', '4W'];
const TYPE_KEY = { '2W': 'g_w2', '3W': 'g_w3', '4W': 'g_w4' } as const;
const OTHER = '__other__';
/** The demo's year chips; "Other year" takes any year from 1990 (simulation B9, 2026-11-29). */
const YEARS = [2026, 2025, 2024, 2022, 2020, 2018];
const BODIES: readonly BodyStyle[] = ['scooter', 'motorcycle'];

/**
 * "Add vehicle": three steps (type and make; model, body, year and fuel; paint, number plate and odometer), then
 * "Park in bay". Popular makes and models are one tap each; "Other" lets the owner type any name or year. A
 * two-wheeler says scooter or motorcycle (guessed from the model, changeable): it picks the parts list. Fuels follow
 * the type. The paint is a look kept on this device. Confetti and the shutter lift come from the page.
 * With `editing` it is the same form for an edit (simulation I2: one form for add and edit): filled in, the plate typed
 * fresh only to change it (the page knows its last four only), no odometer (that has its own sheet).
 */
export function AddSheet({
  count,
  max,
  editing,
  onClose,
  onParked,
}: {
  count: number;
  max: number;
  editing?: GarageVehicleDto;
  onClose: () => void;
  onParked: (id: string, n: Notice) => void;
}) {
  const t = useTranslations('garage');
  const loose = useLoose();
  const locale = useLocale();
  const initial: VehicleFormValues | null = editing
    ? {
        type: editing.type,
        make: editing.make,
        model: editing.model,
        variant: editing.variant ?? null,
        year: editing.year,
        fuel: editing.fuel,
        bodyStyle: editing.bodyStyle ?? bodyStyleFor(editing.type, editing.model),
      }
    : null;
  const [step, setStep] = useState<1 | 2 | 3>(1);
  // A new vehicle starts with nothing chosen (founder 2026-11-30, Q-GAR-ADDPRESET): null = not chosen yet. An edit
  // starts from the vehicle's own values. "Other" is its own flag, so an empty typed name is not "not chosen".
  const [type, setType] = useState<VehicleType | null>(initial?.type ?? null);
  const [make, setMake] = useState<string | null>(initial?.make ?? null);
  const [customMake, setCustomMake] = useState(
    () => initial !== null && !Object.keys(POPULAR[initial.type]).includes(initial.make),
  );
  const [model, setModel] = useState<string | null>(initial?.model ?? null);
  const [customModel, setCustomModel] = useState(
    () => initial !== null && !(POPULAR[initial.type][initial.make] ?? []).includes(initial.model),
  );
  const [variant, setVariant] = useState(initial?.variant ?? '');
  const [body, setBody] = useState<BodyStyle | null>(initial ? initial.bodyStyle : null);
  const [year, setYear] = useState<number | null>(initial?.year ?? null);
  const [otherYear, setOtherYear] = useState(
    () => typeof initial?.year === 'number' && !YEARS.includes(initial.year),
  );
  const [fuel, setFuel] = useState<VehicleFuel | null>(initial?.fuel ?? null);
  const [paint, setPaint] = useState(() =>
    editing ? paintIndex(editing.id, editing.colour, devicePaints()[editing.id]) : 0,
  );
  const [reg, setReg] = useState('');
  const [odo, setOdo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const makes = type === null ? [] : Object.keys(POPULAR[type]);
  const models = type === null || make === null ? [] : (POPULAR[type][make] ?? []);
  const odoKm = odo.trim() === '' ? null : Number(odo);
  const odoBad = odoKm !== null && (!Number.isInteger(odoKm) || odoKm < 0 || odoKm > ODOMETER_MAX_KM);
  const missing = step === 3 ? null : addStepMissing(step, { type, make, model, year, fuel });

  // The model picks the body style until the owner changes it; fuels follow the type. A new type clears the make and
  // model (they belong to the type) and a fuel the type does not offer; a new make clears the model. Nothing is guessed.
  function pickModel(next: string, custom: boolean) {
    setModel(next);
    setCustomModel(custom);
    setBody(type === null ? null : bodyStyleFor(type, next));
  }
  function pickType(next: VehicleType) {
    setType(next);
    setMake(null);
    setCustomMake(false);
    setModel(null);
    setCustomModel(false);
    setBody(null);
    if (fuel !== null && !fuelsFor(next).includes(fuel)) setFuel(null);
  }
  function pickMake(next: string) {
    const other = next === OTHER;
    setMake(other ? '' : next);
    setCustomMake(other);
    setModel(null);
    setCustomModel(false);
    setBody(null);
  }

  const opt = (label: string, on: boolean, click: () => void, key?: string) => (
    <button key={key ?? label} type="button" className="g-opt g-press" aria-pressed={on} onClick={click}>
      {label}
    </button>
  );

  async function park() {
    const y = new Date().getFullYear() + 1;
    if (
      type === null ||
      make === null ||
      model === null ||
      year === null ||
      fuel === null ||
      make.trim().length < 2 ||
      model.trim().length < 1 ||
      !yearOk(year) ||
      odoBad
    ) {
      setError(t('g_addErr', { year: y }));
      return;
    }
    setBusy(true);
    setError(null);
    if (editing && initial) {
      const name = `${make.trim()} ${model.trim()}`;
      const saved = await editVehicleInGarage(locale, editing.id, editing.version, {
        ...vehiclePatch(initial, {
          type,
          make: make.trim(),
          model: model.trim(),
          variant: variant.trim() === '' ? null : variant.trim(),
          year,
          fuel,
          bodyStyle: type === '2W' ? body : null,
          registration: reg,
        }),
        ...(paintIdAt(paint) === editing.colour ? {} : { colour: paintIdAt(paint) }),
      });
      setBusy(false);
      if (!saved.ok) {
        setError(t('g_editFail'));
        return;
      }
      savePaint(editing.id, paint);
      onParked(editing.id, { text: t('g_edited', { name }), confetti: false });
      return;
    }
    const res = await addVehicleToGarage(locale, {
      type,
      make: make.trim(),
      model: model.trim(),
      variant: variant.trim() === '' ? null : variant.trim(),
      year,
      fuel,
      registration: reg,
      bodyStyle: type === '2W' ? body : null,
      odometerKm: odoKm,
      colour: paintIdAt(paint),
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.reason === 'full' ? t('g_limit', { max }) : t('g_addFail'));
      return;
    }
    savePaint(res.id, paint);
    onParked(res.id, {
      text: t('g_parked', { model: model.trim(), bay: String(count + 1).padStart(2, '0') }),
      confetti: true,
    });
  }

  const content =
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
        {type === null ? null : (
          <fieldset className="g-field">
            <legend>{t('g_make')}</legend>
            <div className="g-opts">
              {makes.map((m) =>
                opt(m, !customMake && make === m, () => {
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
                value={make ?? ''}
                maxLength={40}
                autoComplete="off"
                onChange={(e) => {
                  setMake(e.currentTarget.value);
                }}
              />
            ) : null}
          </fieldset>
        )}
      </>
    ) : step === 2 ? (
      <>
        <fieldset className="g-field">
          <legend>{t('g_model')}</legend>
          <div className="g-opts">
            {models.map((m) =>
              opt(m, !customModel && model === m, () => {
                pickModel(m, false);
              }),
            )}
            {opt(
              t('g_otherName'),
              customModel,
              () => {
                pickModel('', true);
              },
              OTHER,
            )}
          </div>
          {customModel ? (
            <input
              aria-label={t('g_model')}
              value={model ?? ''}
              maxLength={60}
              autoComplete="off"
              onChange={(e) => {
                pickModel(e.currentTarget.value, true);
              }}
            />
          ) : null}
        </fieldset>
        <div className="g-field">
          <label htmlFor="g-add-variant">{t('g_variant')}</label>
          <input
            id="g-add-variant"
            value={variant}
            maxLength={60}
            autoComplete="off"
            onChange={(e) => {
              setVariant(e.currentTarget.value);
            }}
          />
        </div>
        {type === '2W' ? (
          <fieldset className="g-field">
            <legend>{t('g_body')}</legend>
            <div className="g-opts">
              {BODIES.map((b) =>
                opt(
                  t(`g_body_${b}`),
                  body === b,
                  () => {
                    setBody(b);
                  },
                  b,
                ),
              )}
            </div>
          </fieldset>
        ) : null}
        <fieldset className="g-field">
          <legend>{t('g_year')}</legend>
          <div className="g-opts">
            {YEARS.map((y) =>
              opt(String(y), !otherYear && year === y, () => {
                setOtherYear(false);
                setYear(y);
              }),
            )}
            {opt(
              t('g_otherYear'),
              otherYear,
              () => {
                setOtherYear(true);
                setYear(null);
              },
              'other-year',
            )}
          </div>
          {otherYear ? (
            <input
              aria-label={t('g_year')}
              type="number"
              inputMode="numeric"
              min={YEAR_MIN}
              max={new Date().getFullYear() + 1}
              value={year === null || Number.isNaN(year) ? '' : String(year)}
              onChange={(e) => {
                const v = e.currentTarget.value;
                setYear(v === '' ? Number.NaN : Number(v));
              }}
            />
          ) : null}
        </fieldset>
        <fieldset className="g-field">
          <legend>{t('g_fuel')}</legend>
          <div className="g-opts">
            {(type === null ? [] : fuelsFor(type)).map((f) =>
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
            kind={vehicleKind({ type: type ?? '2W', model: model ?? '', bodyStyle: body })}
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
          <label htmlFor="g-add-reg">
            {editing?.registration ? t('g_regKeep', { plate: editing.registration }) : t('g_reg')}
          </label>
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
        {editing ? null : (
          <div className="g-field">
            <label htmlFor="g-add-odo">{t('g_odoAdd')}</label>
            <input
              id="g-add-odo"
              type="number"
              inputMode="numeric"
              min={0}
              max={ODOMETER_MAX_KM}
              value={odo}
              autoComplete="off"
              aria-describedby="g-add-odo-help"
              aria-invalid={odoBad}
              onChange={(e) => {
                setOdo(e.currentTarget.value);
              }}
            />
            <p id="g-add-odo-help" className="g-meta">
              {t('g_odoAddHelp')}
            </p>
          </div>
        )}
      </>
    );

  return (
    <GSheet titleId="g-add-t" onClose={onClose}>
      <div className="g-head">
        <h3 id="g-add-t">
          {editing ? t('g_editTitle', { name: `${editing.make} ${editing.model}` }) : t('g_addTitle')}
        </h3>
        <span className="g-meta">{t('g_step', { a: step, b: 3 })}</span>
      </div>
      <div className="g-steps" aria-hidden="true">
        {[1, 2, 3].map((k) => (
          <i key={k} data-on={k <= step ? 'true' : 'false'} />
        ))}
      </div>
      {content}
      {error ? (
        <p role="alert" className="g-err">
          {error}
        </p>
      ) : null}
      {missing ? (
        <p id="g-add-missing" className="g-meta" aria-live="polite">
          {t(`g_missing_${missing}`)}
        </p>
      ) : null}
      <button
        type="button"
        disabled={busy}
        aria-disabled={missing ? true : undefined}
        aria-describedby={missing ? 'g-add-missing' : undefined}
        className="g-btn g-btn-go g-press aria-disabled:cursor-not-allowed aria-disabled:opacity-55"
        onClick={() => {
          // Not a disabled button (it stays focusable and says why): a press with a choice missing does nothing.
          if (missing) return;
          if (step === 1) setStep(2);
          else if (step === 2) setStep(3);
          else void park();
        }}
      >
        {step < 3 ? t('g_next') : editing ? t('g_saveEdit') : t('g_park')}
      </button>
      {step > 1 ? (
        <button
          type="button"
          className="g-btn g-btn-quiet g-press"
          onClick={() => {
            setStep(step === 3 ? 2 : 1);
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
