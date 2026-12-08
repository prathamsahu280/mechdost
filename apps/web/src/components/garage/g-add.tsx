'use client';

import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';
import { ODOMETER_MAX_KM, type VehicleFuel } from '@mechdost/shared/account';
import type { BodyStyle } from '@mechdost/shared/garage';
import type { VehicleFace } from '@mechdost/shared/garage/vehicle-photo-codes';
import { yearChoices, type VehicleIndexItem, type VehicleScope } from '@mechdost/shared/vehicle-index';
import type { VehicleType } from '@mechdost/shared/vehicles';
import { addVehicleToGarage, editVehicleInGarage } from '@/lib/garage/add-vehicle';
import {
  bodyStyleFor,
  fuelsFor,
  devicePaints,
  paintIdAt,
  paintIndex,
  PAINTS,
  savePaint,
  vehicleKind,
  vehiclePatch,
  type VehicleFormValues,
  yearOk,
} from '@/lib/garage/page-model';
import { track } from '@/lib/analytics';
import { DATA_MODE } from '@/lib/data-mode';
import { fetchVehicleIndex } from '@/lib/vehicle-index-api';
import { uploadVehiclePhoto } from '@/lib/garage/vehicle-photo-api';
import { customFromQuery } from '@mechdost/shared/vehicle-index';
import { GSheet } from './g-sheet';
import { AddedMoment } from './g-added';
import { motionSwitchOn } from '@/lib/motion';
import { useLoose } from './garage-ui';
import { GFind, pickHasPhoto, VehicleName, type FindPick } from './g-find';
import { hasCataloguePhoto, kindOfBody, VehicleThumb } from './g-thumb';
import { OwnPhotoPick } from './g-own-photo';
import type { Notice } from './g-sheets';
import type { GarageVehicleDto } from '@/lib/garage/types';
import { trackPickCompleted } from '../vehicles/vehicle-picker';

const TYPES: readonly VehicleType[] = ['2W', '3W', '4W'];
const TYPE_KEY = { '2W': 'g_w2', '3W': 'g_w3', '4W': 'g_w4' } as const;
const BODIES: readonly BodyStyle[] = ['scooter', 'motorcycle'];

type Step = 'find' | 'confirm' | 'custom';

/** The vehicle chosen on FIND (a catalogue model) or typed on CUSTOM (or the one being edited). */
interface Chosen {
  item: VehicleIndexItem | null;
  type: VehicleType;
  make: string;
  model: string;
  body: BodyStyle | null;
  custom: boolean;
}

const bodyOfItem = (i: VehicleIndexItem): BodyStyle | null =>
  i.type !== '2W' ? null : i.body === 'motorcycle' ? 'motorcycle' : 'scooter';

/**
 * "Add vehicle" v2 (founder 2026-12-08: "improve the ui of add vehicles"; design 2026-12-08 § 1): two screens.
 * FIND: one search over make and model (or a popular tile); "Can't find it? Add it yourself" opens CUSTOM (type, body,
 * make, model). CONFIRM: the big picture, year chips of that model, fuel only when the model has more than one,
 * "More details (optional)" (variant, paint, plate, odometer) and "Add your photo (optional)", then "Park in bay"
 * (the only primary button, in a footer that stays on screen). A missing year is said only after a press of Park.
 * Full height on phones, a 760 px dialog on desktop. An edit opens CONFIRM directly; "Change" goes back to FIND.
 * The 4C "Vehicle added" moment and the page's confetti and shutter stay as before.
 */
export function AddSheet({
  count,
  max,
  editing,
  photosOn,
  ownPhotos,
  onClose,
  onParked,
}: {
  count: number;
  max: number;
  editing?: GarageVehicleDto;
  /** Admin switch `garage.vehicle_photos_enabled`: catalogue photos in thumbnails. */
  photosOn: boolean;
  /** Admin switch `garage.own_photos_enabled` (and real data mode): "Add your photo". */
  ownPhotos: boolean;
  onClose: () => void;
  onParked: (id: string, n: Notice) => void;
}) {
  const t = useTranslations('garage');
  const loose = useLoose();
  const locale = useLocale();
  const base = useId();
  const opened = useRef(Date.now());
  const parked = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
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
  const [step, setStep] = useState<Step>(editing ? 'confirm' : 'find');
  const [index, setIndex] = useState<VehicleIndexItem[]>([]);
  const [indexState, setIndexState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<VehicleScope>('all');
  const [chosen, setChosen] = useState<Chosen | null>(
    initial
      ? {
          item: null,
          type: initial.type,
          make: initial.make,
          model: initial.model,
          body: initial.bodyStyle,
          custom: false,
        }
      : null,
  );
  // CUSTOM's own fields (type is null until chosen: Q-GAR-ADDPRESET, nothing preset).
  const [cType, setCType] = useState<VehicleType | null>(null);
  const [cBody, setCBody] = useState<BodyStyle | null>(null);
  const [cMake, setCMake] = useState('');
  const [cModel, setCModel] = useState('');
  const [cTried, setCTried] = useState(false);
  // CONFIRM.
  const [year, setYear] = useState<number | null>(initial?.year ?? null);
  const [otherYear, setOtherYear] = useState(false);
  const [fuel, setFuel] = useState<VehicleFuel | null>(initial?.fuel ?? null);
  const [details, setDetails] = useState(false);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [variant, setVariant] = useState(initial?.variant ?? '');
  const [paint, setPaint] = useState(() =>
    editing ? paintIndex(editing.id, editing.colour, devicePaints()[editing.id]) : 0,
  );
  const [paintTouched, setPaintTouched] = useState(false);
  const [reg, setReg] = useState('');
  const [odo, setOdo] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);
  const [face, setFace] = useState<VehicleFace>('left');
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<false | 'park' | 'photo'>(false);
  const [added, setAdded] = useState<{ id: string; notice: Notice; plate: string; name: string } | null>(
    null,
  );

  const loadIndex = () => {
    setIndexState('loading');
    void fetchVehicleIndex().then((r) => {
      if (r.ok) {
        setIndex(r.items);
        setIndexState('ready');
      } else setIndexState('error');
    });
  };
  useEffect(loadIndex, []);
  useEffect(() => {
    track('garage_add_step', { step });
    // Focus follows the step (the heading on CONFIRM, the search on FIND, the first choice on CUSTOM).
    if (step === 'confirm') heading.current?.focus();
    else document.querySelector<HTMLElement>('.g-sheet [data-autofocus], .g-sheet fieldset .g-opt')?.focus();
  }, [step]);
  // Closing without parking is an abandon (spec 12), once.
  const close = () => {
    if (!parked.current && !editing)
      track('garage_add_abandon', {
        step,
        ms_open: Math.min(86_400_000, Date.now() - opened.current),
      });
    onClose();
  };

  const thisYear = new Date().getFullYear();
  const choices = yearChoices(chosen?.item ?? null, thisYear);
  const yearMax = chosen?.item ? choices.max : thisYear + 1;
  const fuels: readonly VehicleFuel[] =
    chosen?.item && chosen.item.fuels.length > 0 ? chosen.item.fuels : fuelsFor(chosen?.type ?? '2W');
  const fuelAuto = fuels.length === 1 ? (fuels[0] ?? null) : null;
  const fuelNow = fuel !== null && fuels.includes(fuel) ? fuel : fuelAuto;
  const odoKm = odo.trim() === '' ? null : Number(odo);
  const odoBad = odoKm !== null && (!Number.isInteger(odoKm) || odoKm < 0 || odoKm > ODOMETER_MAX_KM);
  const yearBad = year === null || Number.isNaN(year) || !yearOk(year) || year > yearMax;
  const missing: 'year' | 'fuel' | null = yearBad ? 'year' : fuelNow === null ? 'fuel' : null;

  function choose(c: Chosen, y: number | null = null) {
    setChosen(c);
    setYear(y);
    setOtherYear(false);
    setFuel(null);
    setTried(false);
    setError(null);
    setStep('confirm');
  }

  function onFind(p: FindPick) {
    if (p.kind === 'item') {
      const { item } = p;
      track('vehicle_search_pick', {
        source: p.source,
        rank: p.rank,
        type: item.type,
        body: item.body,
        hasPhoto: pickHasPhoto(item, photosOn),
        queryLen: Math.min(100, query.trim().length),
      });
      choose({
        item,
        type: item.type,
        make: item.make,
        model: item.name,
        body: bodyOfItem(item),
        custom: false,
      });
      return;
    }
    const pre = customFromQuery(p.query, index);
    const type = p.scope === 'all' ? pre.type : p.scope;
    track('vehicle_custom_started', { type, fromQuery: p.query.trim() !== '' });
    setCType(type);
    setCBody(type === '2W' ? bodyStyleFor('2W', pre.model) : null);
    setCMake(pre.make);
    setCModel(pre.model);
    setCTried(false);
    setStep('custom');
  }

  const customMissing =
    cType === null
      ? 'type'
      : cType === '2W' && cBody === null
        ? 'body'
        : cMake.trim().length < 2
          ? 'customMake'
          : cModel.trim().length < 1
            ? 'customModel'
            : null;

  async function park() {
    setTried(true);
    if (!chosen || missing || odoBad || year === null || fuelNow === null) {
      if (!missing && odoBad) {
        // The odometer sits under "More details": open it and take the person to the field with its message.
        setDetails(true);
        window.requestAnimationFrame(() => {
          document.getElementById(`${base}-odo`)?.focus();
        });
      }
      if (missing === 'fuel')
        document.querySelector<HTMLElement>(`#${CSS.escape(base)}-fuels button`)?.focus();
      if (missing === 'year')
        (
          document.getElementById(`${base}-oy`) ??
          document.querySelector<HTMLElement>(`#${CSS.escape(base)}-years button`)
        )?.focus();
      return;
    }
    const y = year;
    const f = fuelNow;
    setBusy('park');
    setError(null);
    const make = chosen.make.trim();
    const model = chosen.model.trim();
    const catalogue =
      DATA_MODE === 'api'
        ? chosen.item
          ? { makeId: chosen.item.makeId, modelId: chosen.item.id, custom: false }
          : chosen.custom
            ? { makeId: null, modelId: null, custom: true }
            : undefined
        : undefined;
    if (editing && initial) {
      const saved = await editVehicleInGarage(locale, editing.id, editing.version, {
        ...vehiclePatch(initial, {
          type: chosen.type,
          make,
          model,
          variant: variant.trim() === '' ? null : variant.trim(),
          year: y,
          fuel: f,
          bodyStyle: chosen.type === '2W' ? chosen.body : null,
          registration: reg,
        }),
        ...(paintIdAt(paint) === editing.colour ? {} : { colour: paintIdAt(paint) }),
        ...(catalogue && (make !== initial.make || model !== initial.model) ? { catalogue } : {}),
      });
      setBusy(false);
      if (!saved.ok) {
        setError(t('g_editFail'));
        return;
      }
      parked.current = true;
      savePaint(editing.id, paint);
      onParked(editing.id, { text: t('g_edited', { name: `${make} ${model}` }), confetti: false });
      return;
    }
    const res = await addVehicleToGarage(locale, {
      type: chosen.type,
      make,
      model,
      variant: variant.trim() === '' ? null : variant.trim(),
      year: y,
      fuel: f,
      registration: reg,
      bodyStyle: chosen.type === '2W' ? chosen.body : null,
      odometerKm: odoKm,
      colour: paintIdAt(paint),
      ...(catalogue ? { catalogue } : {}),
    });
    if (!res.ok) {
      setBusy(false);
      setError(res.reason === 'full' ? t('g_limit', { max }) : t('g_addFail'));
      return;
    }
    parked.current = true;
    trackPickCompleted('garage', {
      type: chosen.type,
      makeId: chosen.item?.makeId ?? null,
      modelId: chosen.item?.id ?? null,
      make,
      model,
      year: y,
      fuel: f,
      custom: chosen.custom,
      savedVehicleId: null,
    });
    track('garage_add_done', {
      withYear: true,
      withPlate: reg.trim() !== '',
      withOdo: odoKm !== null,
      withColour: paintTouched,
      custom: chosen.custom,
      picture: photo
        ? 'own_pending'
        : hasCataloguePhoto(chosen.item?.slug ?? null, photosOn)
          ? 'catalogue'
          : 'silhouette',
    });
    savePaint(res.id, paint);
    let text = t('g_parked', { model, bay: String(count + 1).padStart(2, '0') });
    if (photo && ownPhotos) {
      setBusy('photo');
      const up = await uploadVehiclePhoto(locale, res.id, photo, face);
      if (!up.ok) {
        track('vehicle_photo_upload_failed', { code: up.code });
        const why =
          up.code === 'rate_limited'
            ? t('g_photoLimit')
            : up.code === 'blocked'
              ? t('g_photoBlocked')
              : up.code === 'busy'
                ? t('g_photoBusy')
                : t('g_photoFail');
        text = `${text}. ${why}`;
      }
    }
    setBusy(false);
    const notice: Notice = { text, confetti: true };
    if (motionSwitchOn('vehicleAdded'))
      setAdded({ id: res.id, notice, name: `${make} ${model}`, plate: reg.trim().toUpperCase() });
    else onParked(res.id, notice);
  }

  if (added) {
    const go = () => {
      onParked(added.id, added.notice);
    };
    return (
      <GSheet titleId="g-add-t" onClose={go}>
        <AddedMoment name={added.name} plate={added.plate} onContinue={go} />
      </GSheet>
    );
  }

  const opt = (label: string, on: boolean, click: () => void, key?: string, id?: string) => (
    <button
      key={key ?? label}
      id={id}
      type="button"
      className="g-opt g-press"
      aria-pressed={on}
      onClick={click}
    >
      {label}
    </button>
  );
  const title = editing ? t('g_editTitle', { name: `${editing.make} ${editing.model}` }) : t('g_addTitle');
  const back =
    step === 'find' ? null : (
      <button
        type="button"
        className="g-link-btn g-press"
        onClick={() => {
          setStep(step === 'confirm' && chosen?.custom ? 'custom' : 'find');
        }}
      >
        <ChevronLeft aria-hidden="true" className="size-5" />
        {t('g_backBtn')}
      </button>
    );
  const head = (
    <div className="g-add-head">
      {back ?? <span />}
      <h3 id="g-add-t" ref={heading} tabIndex={-1} data-autofocus={step === 'confirm' ? '' : undefined}>
        {step === 'custom' ? t('g_customTitle') : title}
      </h3>
      <button
        type="button"
        className="g-icon-btn g-press"
        data-panel-cancel="garage-add"
        aria-label={t('cancel')}
        onClick={close}
      >
        <X aria-hidden="true" className="size-5" />
      </button>
    </div>
  );

  if (step === 'find')
    return (
      <GSheet titleId="g-add-t" onClose={close} wide>
        {head}
        <div className="g-add-body">
          <GFind
            items={index}
            state={indexState}
            query={query}
            scope={scope}
            photosOn={photosOn}
            onQuery={setQuery}
            onScope={setScope}
            onPick={onFind}
            onRetry={loadIndex}
          />
        </div>
      </GSheet>
    );

  if (step === 'custom') {
    const err = cTried && customMissing ? t(`g_missing_${customMissing}`) : null;
    const makes = [...new Map(index.filter((i) => i.type === cType).map((i) => [i.makeId, i.make])).values()];
    return (
      <GSheet titleId="g-add-t" onClose={close} wide>
        {head}
        <div className="g-add-body grid content-start gap-4 g-step-in">
          <fieldset className="g-field">
            <legend>{t('g_type')}</legend>
            <div className="g-opts">
              {TYPES.map((x) =>
                opt(
                  t(TYPE_KEY[x]),
                  cType === x,
                  () => {
                    setCType(x);
                    if (x !== '2W') setCBody(null);
                  },
                  x,
                ),
              )}
            </div>
          </fieldset>
          {cType === '2W' ? (
            <fieldset className="g-field">
              <legend>{t('g_bodyQ')}</legend>
              <div className="g-opts">
                {BODIES.map((b) =>
                  opt(
                    t(`g_body_${b}`),
                    cBody === b,
                    () => {
                      setCBody(b);
                    },
                    b,
                  ),
                )}
              </div>
            </fieldset>
          ) : null}
          <div className="g-field">
            <label htmlFor={`${base}-cmake`}>{t('g_make')}</label>
            <input
              id={`${base}-cmake`}
              name="make"
              spellCheck={false}
              value={cMake}
              maxLength={40}
              autoComplete="off"
              list={`${base}-makes`}
              aria-invalid={cTried && customMissing === 'customMake' ? true : undefined}
              aria-describedby={cTried && customMissing === 'customMake' ? `${base}-cerr` : undefined}
              onChange={(e) => {
                setCMake(e.currentTarget.value);
              }}
            />
            <datalist id={`${base}-makes`}>
              {makes.map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>
          </div>
          <div className="g-field">
            <label htmlFor={`${base}-cmodel`}>{t('g_model')}</label>
            <input
              id={`${base}-cmodel`}
              name="model"
              spellCheck={false}
              value={cModel}
              maxLength={60}
              autoComplete="off"
              aria-invalid={cTried && customMissing === 'customModel' ? true : undefined}
              aria-describedby={cTried && customMissing === 'customModel' ? `${base}-cerr` : undefined}
              onChange={(e) => {
                setCModel(e.currentTarget.value);
              }}
            />
          </div>
        </div>
        <div className="g-add-foot">
          {err ? (
            <p id={`${base}-cerr`} role="alert" className="g-err">
              {err}
            </p>
          ) : null}
          <button
            type="button"
            className="g-btn g-btn-go g-press"
            aria-describedby={err ? `${base}-cerr` : undefined}
            onClick={() => {
              setCTried(true);
              if (customMissing || cType === null) return;
              choose({
                item: null,
                type: cType,
                make: cMake.trim(),
                model: cModel.trim(),
                body: cType === '2W' ? cBody : null,
                custom: true,
              });
            }}
          >
            {t('g_continue')}
          </button>
        </div>
      </GSheet>
    );
  }

  // CONFIRM
  if (!chosen) return null;
  const kind = chosen.item
    ? kindOfBody(chosen.item.body, chosen.type)
    : vehicleKind({ type: chosen.type, model: chosen.model, bodyStyle: chosen.body });
  const sub = [
    chosen.item
      ? t(`g_bodyk_${chosen.item.body}`)
      : chosen.body
        ? t(`g_body_${chosen.body}`)
        : t(TYPE_KEY[chosen.type]),
    fuelAuto ? t(`fuel_${fuelAuto}`) : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const yearErr = tried && missing === 'year';
  const fuelErr = tried && missing === 'fuel';
  const yearsShown = year !== null && !choices.years.includes(year) && !Number.isNaN(year) ? true : otherYear;

  return (
    <GSheet titleId="g-add-t" onClose={close} wide>
      {head}
      <div className="g-add-body">
        <div className="g-confirm g-step-in">
          <VehicleThumb
            slug={chosen.item?.slug ?? null}
            kind={kind}
            photosOn={photosOn}
            size="large"
            id={`${base}-big`}
          />
          <div className="grid gap-4">
            <div className="g-confirm-name">
              <span className="min-w-0">
                <b className="block" data-user-content={chosen.custom || !chosen.item ? '' : undefined}>
                  {chosen.item && !chosen.custom ? (
                    <VehicleName make={chosen.make} makeHi={chosen.item.makeHi} model={chosen.model} />
                  ) : (
                    `${chosen.make} ${chosen.model}`
                  )}
                </b>
                <span className="g-meta">{sub}</span>
              </span>
              <button
                type="button"
                className="g-link-btn g-press"
                aria-label={t('g_changeSr')}
                onClick={() => {
                  setStep('find');
                }}
              >
                {t('g_change')}
              </button>
            </div>

            <fieldset className="g-field" aria-describedby={yearErr ? `${base}-yerr` : undefined}>
              <legend>{t('g_year')}</legend>
              <div className="g-opts" id={`${base}-years`}>
                {choices.years.map((y) =>
                  opt(String(y), !yearsShown && year === y, () => {
                    setOtherYear(false);
                    setYear(y);
                  }),
                )}
                {choices.other
                  ? opt(
                      t('g_otherYear'),
                      yearsShown,
                      () => {
                        setOtherYear(true);
                        setYear(null);
                      },
                      'other-year',
                    )
                  : null}
              </div>
              {yearsShown ? (
                <input
                  id={`${base}-oy`}
                  aria-label={t('g_yearOther', { max: yearMax })}
                  type="number"
                  inputMode="numeric"
                  min={choices.min}
                  max={yearMax}
                  value={year === null || Number.isNaN(year) ? '' : String(year)}
                  aria-invalid={yearErr ? true : undefined}
                  aria-describedby={yearErr ? `${base}-yerr` : undefined}
                  onChange={(e) => {
                    const v = e.currentTarget.value;
                    setYear(v === '' ? Number.NaN : Number(v));
                  }}
                />
              ) : null}
              {yearErr ? (
                <p id={`${base}-yerr`} className="g-err" role="alert">
                  {otherYear || yearsShown ? t('g_yearBad', { max: yearMax }) : t('g_missing_year')}
                </p>
              ) : null}
            </fieldset>

            {fuels.length > 1 ? (
              <fieldset className="g-field" aria-describedby={fuelErr ? `${base}-ferr` : undefined}>
                <legend>{t('g_fuel')}</legend>
                <div className="g-opts" id={`${base}-fuels`}>
                  {fuels.map((f) =>
                    opt(
                      t(`fuel_${f}`),
                      fuelNow === f,
                      () => {
                        setFuel(f);
                      },
                      f,
                    ),
                  )}
                </div>
                {fuelErr ? (
                  <p id={`${base}-ferr`} className="g-err" role="alert">
                    {t('g_missing_fuel')}
                  </p>
                ) : null}
              </fieldset>
            ) : null}

            <div>
              <button
                type="button"
                className="g-disclose g-press"
                aria-expanded={details}
                data-disclosure-trigger="garage-add-details"
                aria-controls={`${base}-details`}
                onClick={() => {
                  if (!details) track('garage_add_step', { step: 'details_open' });
                  setDetails(!details);
                }}
              >
                <ChevronRight aria-hidden="true" className="size-5" />
                {t('g_moreDetails')}
              </button>
              <div id={`${base}-details`} hidden={!details} className="grid gap-4 pt-2">
                {chosen.custom || chosen.type !== '2W' || chosen.item ? null : (
                  <fieldset className="g-field">
                    <legend>{t('g_body')}</legend>
                    <div className="g-opts">
                      {BODIES.map((b) =>
                        opt(
                          t(`g_body_${b}`),
                          chosen.body === b,
                          () => {
                            setChosen({ ...chosen, body: b });
                          },
                          b,
                        ),
                      )}
                    </div>
                  </fieldset>
                )}
                <div className="g-field">
                  <label htmlFor={`${base}-variant`}>{t('g_variant')}</label>
                  <input
                    id={`${base}-variant`}
                    value={variant}
                    maxLength={60}
                    autoComplete="off"
                    onChange={(e) => {
                      setVariant(e.currentTarget.value);
                    }}
                  />
                </div>
                <fieldset className="g-field">
                  <legend>{t('g_colour')}</legend>
                  <div className="g-opts">
                    {PAINTS.map((p, n) => (
                      <button
                        key={p[0]}
                        type="button"
                        className="g-press size-11 rounded-full"
                        aria-pressed={paint === n}
                        aria-label={loose(`g_paint_${String(n)}`)}
                        onClick={() => {
                          setPaint(n);
                          setPaintTouched(true);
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
                  <label htmlFor={`${base}-reg`}>
                    {editing?.registration ? t('g_regKeep', { plate: editing.registration }) : t('g_reg')}
                  </label>
                  <input
                    id={`${base}-reg`}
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
                    <label htmlFor={`${base}-odo`}>{t('g_odoAdd')}</label>
                    <input
                      id={`${base}-odo`}
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={ODOMETER_MAX_KM}
                      value={odo}
                      autoComplete="off"
                      aria-describedby={
                        tried && odoBad ? `${base}-odo-help ${base}-odo-err` : `${base}-odo-help`
                      }
                      aria-invalid={odoBad}
                      onChange={(e) => {
                        setOdo(e.currentTarget.value);
                      }}
                    />
                    <p id={`${base}-odo-help`} className="g-meta">
                      {t('g_odoAddHelp')}
                    </p>
                    {tried && odoBad ? (
                      <p id={`${base}-odo-err`} className="g-err" role="alert">
                        {t('g_odoBad')}
                      </p>
                    ) : null}
                  </div>
                )}
              </div>
            </div>

            {ownPhotos && !editing ? (
              <div>
                <button
                  type="button"
                  className="g-disclose g-press"
                  aria-expanded={photoOpen}
                  data-disclosure-trigger="garage-add-photo"
                  aria-controls={`${base}-photo`}
                  onClick={() => {
                    if (!photoOpen) track('garage_add_step', { step: 'photo_open' });
                    setPhotoOpen(!photoOpen);
                  }}
                >
                  <ChevronRight aria-hidden="true" className="size-5" />
                  {t('g_addPhoto')}
                </button>
                <div id={`${base}-photo`} hidden={!photoOpen} className="pt-2">
                  <OwnPhotoPick
                    file={photo}
                    face={face}
                    via="add"
                    kind={kind}
                    onFile={setPhoto}
                    onFace={setFace}
                  />
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>
      <div className="g-add-foot">
        {error ? (
          <p role="alert" className="g-err">
            {error}
          </p>
        ) : null}
        <p role="status" className={busy === 'photo' ? 'g-meta' : 'sr-only'}>
          {busy === 'photo' ? t('g_photoUploading') : ''}
        </p>
        <button
          type="button"
          aria-disabled={busy ? true : undefined}
          className="g-btn g-btn-go g-press aria-disabled:cursor-wait aria-disabled:opacity-60"
          onClick={() => {
            if (busy) return;
            void park();
          }}
        >
          {editing ? t('g_saveEdit') : t('g_park')}
        </button>
      </div>
    </GSheet>
  );
}
