'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useId, useRef, useState, type ReactNode, type SyntheticEvent } from 'react';
import { VEHICLE_FUELS, type VehicleFuel } from '@mechdost/shared/account';
import {
  VEHICLE_BODIES_BY_TYPE,
  vehicleYears,
  type VehicleBody,
  type VehicleCustomStatus,
} from '@mechdost/shared/vehicle-catalogue';
import {
  AdminVehicleCustomListDto,
  AdminVehicleMakeListDto,
  AdminVehicleModelListDto,
  AdminVehicleSavedDto,
  type AdminVehicleCustom,
  type AdminVehicleMake,
  type AdminVehicleModel,
} from '@mechdost/shared/vehicle-catalogue-api';
import { VEHICLE_TYPES, type VehicleType } from '@mechdost/shared/vehicles';
import { adminApi } from '@/lib/admin-api';
import { useAdminPermissions } from '@/lib/use-admin-permissions';
import { ApiListState } from './api-list-state';
import { StatusBadge, adminCard } from './admin-ui';
import { portalField, portalPrimary, portalQuiet } from './portal-styles';

type Tab = 'makes' | 'typed';
type Notice = (text: string) => void;

const errKey = (code: string) =>
  code === 'STALE_VERSION' ? 'errStale' : code === 'VEHICLE_BODY_TYPE' ? 'errBodyType' : 'errGeneric';
const aliasesOf = (text: string) =>
  text
    .split(',')
    .map((a) => a.trim())
    .filter((a) => a.length > 0)
    .slice(0, 20);

/**
 * Admin → Catalogue → Vehicles (founder 2026-12-01; hard rule 8): the makes and models every vehicle picker lists,
 * editable by the catalogue manager and the super admin (`categories:write`), and the queue "Vehicles people typed"
 * with one-tap "Add to catalogue". Edits are compare-and-set; the researched seed never overwrites them.
 */
export function AdminVehiclesApi() {
  const t = useTranslations('adminVehicles');
  const [tab, setTab] = useState<Tab>('makes');
  const [notice, setNotice] = useState('');
  const status = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (notice) status.current?.focus();
  }, [notice]);
  const announce: Notice = (text) => {
    setNotice('');
    window.setTimeout(() => {
      setNotice(text);
    }, 0);
  };
  // The API checks `categories:write` on every call; this only hides a panel that would be refused.
  const permissions = useAdminPermissions();
  if (permissions !== null && !permissions.includes('categories:write')) return null;
  return (
    <section aria-labelledby="admin-vehicles-title" className={`${adminCard} space-y-4`} data-admin-vehicles>
      <div>
        <h2 id="admin-vehicles-title" className="font-heading text-lg font-extrabold text-ink">
          {t('title')}
        </h2>
        <p className="mt-1 text-sm text-muted">{t('intro')}</p>
      </div>
      <div role="group" aria-label={t('title')} className="flex flex-wrap gap-2">
        {(['makes', 'typed'] as const).map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={tab === k}
            data-track={`admin_vehicles_tab_${k}`}
            onClick={() => {
              setNotice('');
              setTab(k);
            }}
            className={tab === k ? portalPrimary : portalQuiet}
          >
            {t(k === 'makes' ? 'tabMakes' : 'tabTyped')}
          </button>
        ))}
      </div>
      <p
        ref={status}
        role="status"
        tabIndex={-1}
        className="min-h-5 text-sm font-bold text-ink outline-none focus-visible:outline-3 focus-visible:outline-focus"
      >
        {notice}
      </p>
      {tab === 'makes' ? <MakesAndModels onNotice={announce} /> : <TypedQueue onNotice={announce} />}
    </section>
  );
}

function useMakes() {
  const locale = useLocale();
  const [makes, setMakes] = useState<AdminVehicleMake[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    setLoading(true);
    const res = await adminApi(locale, '/admin/vehicles/makes', AdminVehicleMakeListDto);
    setLoading(false);
    if (res.ok) {
      setMakes(res.data.items);
      setError(null);
    } else setError(res.code);
  }, [locale]);
  useEffect(() => {
    void load();
  }, [load]);
  return { makes, loading, error, reload: load };
}

function MakesAndModels({ onNotice }: { onNotice: Notice }) {
  const t = useTranslations('adminVehicles');
  const fuel = useTranslations('vehiclePicker');
  const locale = useLocale();
  const id = useId();
  const { makes, loading: makesLoading, error: makesError, reload: reloadMakes } = useMakes();
  const [makeId, setMakeId] = useState('');
  const [q, setQ] = useState('');
  const [models, setModels] = useState<AdminVehicleModel[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<AdminVehicleModel | 'new' | null>(null);
  const [makeForm, setMakeForm] = useState<AdminVehicleMake | 'new' | null>(null);
  const make = makes.find((m) => m.id === makeId) ?? null;

  const load = useCallback(async () => {
    if (!makeId && q.trim().length === 0) {
      setModels([]);
      return;
    }
    setLoading(true);
    const params = new URLSearchParams();
    if (makeId) params.set('makeId', makeId);
    if (q.trim()) params.set('q', q.trim().slice(0, 40));
    const res = await adminApi(
      locale,
      `/admin/vehicles/models?${params.toString()}`,
      AdminVehicleModelListDto,
    );
    setLoading(false);
    if (res.ok) {
      setModels(res.data.items);
      setError(null);
    } else setError(res.code);
  }, [locale, makeId, q]);
  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 250);
    return () => {
      window.clearTimeout(timer);
    };
  }, [load]);

  return (
    <div className="space-y-4">
      <div className="grid gap-3 tab:grid-cols-[1fr_1fr_auto]">
        <div>
          <label htmlFor={`${id}-make`} className="text-sm font-bold text-ink">
            {t('pickMake')}
          </label>
          <select
            id={`${id}-make`}
            value={makeId}
            disabled={makesLoading}
            onChange={(e) => {
              setMakeId(e.currentTarget.value);
              setEditing(null);
              setMakeForm(null);
            }}
            className={portalField}
          >
            <option value="">{t('allMakes')}</option>
            {makes.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} ({m.models}){m.active ? '' : ` · ${t('hidden')}`}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={`${id}-q`} className="text-sm font-bold text-ink">
            {t('search')}
          </label>
          <input
            id={`${id}-q`}
            type="search"
            value={q}
            maxLength={40}
            placeholder={t('searchPlaceholder')}
            onChange={(e) => {
              setQ(e.currentTarget.value);
            }}
            className={portalField}
          />
        </div>
        <div className="flex flex-wrap items-end gap-2">
          {make ? (
            <button
              type="button"
              className={portalQuiet}
              data-disclosure-trigger="vehicle-form"
              onClick={() => {
                setMakeForm(make);
              }}
            >
              {t('edit')} {make.name}
            </button>
          ) : null}
          <button
            type="button"
            className={portalQuiet}
            data-disclosure-trigger="vehicle-form"
            onClick={() => {
              setMakeForm('new');
            }}
          >
            {t('addMake')}
          </button>
          {make ? (
            <button
              type="button"
              className={portalPrimary}
              data-disclosure-trigger="vehicle-form"
              onClick={() => {
                setEditing('new');
              }}
            >
              {t('addModel')}
            </button>
          ) : null}
        </div>
      </div>
      {makesError ? (
        <ApiListState
          loading={false}
          error={makesError}
          count={0}
          empty=""
          onRetry={() => void reloadMakes()}
        />
      ) : null}
      {makeForm ? (
        <MakeForm
          make={makeForm === 'new' ? null : makeForm}
          onDone={(saved) => {
            setMakeForm(null);
            if (saved) {
              onNotice(t('saved'));
              void reloadMakes();
            }
          }}
        />
      ) : null}
      {editing && (editing !== 'new' || make) ? (
        <ModelForm
          model={editing === 'new' ? null : editing}
          makeId={editing === 'new' ? (make?.id ?? '') : editing.makeId}
          onDone={(saved) => {
            setEditing(null);
            if (saved) {
              onNotice(t('saved'));
              void load();
            }
          }}
        />
      ) : null}
      {!makeId && q.trim().length === 0 ? (
        <p className="text-sm text-muted">{t('pickMakeHint')}</p>
      ) : (
        <>
          <ApiListState
            loading={loading && models.length === 0}
            error={error}
            count={models.length}
            empty={t('emptyModels')}
            onRetry={() => void load()}
          />
          <ul className="grid gap-2">
            {models.map((m) => (
              <li
                key={m.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-input border border-line-card p-3"
              >
                <div className="min-w-0">
                  <p className="font-bold text-ink">
                    <span lang="en">
                      {m.makeName} {m.name}
                    </span>
                  </p>
                  <p className="text-xs text-muted">
                    {t(`type_${m.type}`)} · {t(`body_${m.body}`)} · {vehicleYears(m)} ·{' '}
                    {m.fuels.map((f) => fuel(`fuel_${f}`)).join(', ')}
                  </p>
                  <div className="mt-1 flex flex-wrap gap-1">
                    <StatusBadge tone={m.active ? 'success' : 'neutral'}>
                      {m.active ? t('active') : t('hidden')}
                    </StatusBadge>
                    {m.popular ? <StatusBadge tone="info">{t('popular')}</StatusBadge> : null}
                    {m.edited ? <StatusBadge tone="neutral">{t('edited')}</StatusBadge> : null}
                  </div>
                </div>
                <button
                  type="button"
                  className={portalQuiet}
                  data-disclosure-trigger="vehicle-form"
                  onClick={() => {
                    setEditing(m);
                  }}
                >
                  {t('edit')}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function MakeForm({ make, onDone }: { make: AdminVehicleMake | null; onDone: (saved: boolean) => void }) {
  const t = useTranslations('adminVehicles');
  const locale = useLocale();
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [popular, setPopular] = useState<VehicleType[]>(make?.popularTypes ?? []);

  async function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const d = new FormData(e.currentTarget);
    const s = (k: string) => {
      const v = d.get(k);
      return typeof v === 'string' ? v.trim() : '';
    };
    setBusy(true);
    const body = {
      name: s('name'),
      nameHi: s('nameHi') || null,
      aliases: aliasesOf(s('aliases')),
      popularTypes: popular,
      sortOrder: Number(s('sortOrder')) || 1000,
      active: d.get('active') === 'on',
      ...(make ? { expectedVersion: make.version } : {}),
    };
    const res = await adminApi(
      locale,
      make ? `/admin/vehicles/makes/${make.id}` : '/admin/vehicles/makes',
      AdminVehicleSavedDto,
      { method: make ? 'PUT' : 'POST', body },
    );
    setBusy(false);
    if (res.ok) onDone(true);
    else setError(t(errKey(res.code)));
  }

  return (
    <form
      onSubmit={(e) => void submit(e)}
      className="grid gap-3 rounded-input border border-line-card p-3 tab:grid-cols-2"
    >
      <Field id={`${id}-name`} label={t('fName')}>
        <input
          id={`${id}-name`}
          name="name"
          required
          minLength={2}
          maxLength={40}
          defaultValue={make?.name}
          className={portalField}
        />
      </Field>
      <Field id={`${id}-hi`} label={t('fNameHi')}>
        <input
          id={`${id}-hi`}
          name="nameHi"
          maxLength={40}
          defaultValue={make?.nameHi ?? ''}
          lang="hi"
          className={portalField}
        />
      </Field>
      <Field id={`${id}-aliases`} label={t('fAliases')}>
        <input
          id={`${id}-aliases`}
          name="aliases"
          defaultValue={make?.aliases.join(', ')}
          className={portalField}
        />
      </Field>
      <Field id={`${id}-sort`} label={t('fSort')}>
        <input
          id={`${id}-sort`}
          name="sortOrder"
          type="number"
          min={0}
          max={100000}
          defaultValue={make?.sortOrder ?? 1000}
          className={portalField}
        />
      </Field>
      <fieldset className="tab:col-span-2">
        <legend className="text-sm font-bold text-ink">{t('fPopularTypes')}</legend>
        <div className="mt-1 flex flex-wrap gap-3">
          {VEHICLE_TYPES.map((vt) => (
            <label key={vt} className="flex min-h-11 items-center gap-2 text-sm text-ink">
              <input
                type="checkbox"
                checked={popular.includes(vt)}
                onChange={(e) => {
                  setPopular(e.currentTarget.checked ? [...popular, vt] : popular.filter((x) => x !== vt));
                }}
              />
              {t(`type_${vt}`)}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="flex min-h-11 items-center gap-2 text-sm text-ink">
        <input type="checkbox" name="active" defaultChecked={make?.active ?? true} />
        {t('fActive')}
      </label>
      <FormFooter
        busy={busy}
        error={error}
        onCancel={() => {
          onDone(false);
        }}
      />
    </form>
  );
}

interface ModelDraft {
  name: string;
  type: VehicleType;
  body: VehicleBody;
  fuels: VehicleFuel[];
}

function ModelForm({
  model,
  makeId,
  draft,
  submitPath,
  extra,
  onDone,
}: {
  model: AdminVehicleModel | null;
  makeId: string;
  draft?: ModelDraft;
  /** "Add to catalogue" posts to the queue entry instead of the models list. */
  submitPath?: string;
  extra?: Record<string, unknown>;
  onDone: (saved: boolean) => void;
}) {
  const t = useTranslations('adminVehicles');
  const fuel = useTranslations('vehiclePicker');
  const locale = useLocale();
  const id = useId();
  const [type, setType] = useState<VehicleType>(model?.type ?? draft?.type ?? '2W');
  const [body, setBody] = useState<VehicleBody>(
    model?.body ?? draft?.body ?? VEHICLE_BODIES_BY_TYPE['2W'][0],
  );
  const [fuels, setFuels] = useState<VehicleFuel[]>(model?.fuels ?? draft?.fuels ?? ['petrol']);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bodies: readonly VehicleBody[] = VEHICLE_BODIES_BY_TYPE[type];

  async function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const d = new FormData(e.currentTarget);
    const s = (k: string) => {
      const v = d.get(k);
      return typeof v === 'string' ? v.trim() : '';
    };
    const yearTo = s('yearTo');
    const fields = {
      name: s('name'),
      nameHi: s('nameHi') || null,
      aliases: aliasesOf(s('aliases')),
      type,
      body: bodies.includes(body) ? body : (bodies[0] ?? body),
      fuels,
      yearFrom: Number(s('yearFrom')),
      yearTo: yearTo ? Number(yearTo) : null,
      yearsApprox: d.get('yearsApprox') === 'on',
      popular: d.get('popular') === 'on',
      active: d.get('active') === 'on',
    };
    setBusy(true);
    const res = submitPath
      ? await adminApi(locale, submitPath, AdminVehicleSavedDto, {
          method: 'POST',
          body: { ...extra, ...fields },
        })
      : await adminApi(
          locale,
          model ? `/admin/vehicles/models/${model.id}` : '/admin/vehicles/models',
          AdminVehicleSavedDto,
          {
            method: model ? 'PUT' : 'POST',
            body: { makeId, ...fields, ...(model ? { expectedVersion: model.version } : {}) },
          },
        );
    setBusy(false);
    if (res.ok) onDone(true);
    else setError(t(errKey(res.code)));
  }

  return (
    <form
      onSubmit={(e) => void submit(e)}
      className="grid gap-3 rounded-input border border-line-card p-3 tab:grid-cols-2"
    >
      <Field id={`${id}-name`} label={t('fName')}>
        <input
          id={`${id}-name`}
          name="name"
          required
          maxLength={60}
          defaultValue={model?.name ?? draft?.name}
          className={portalField}
        />
      </Field>
      <Field id={`${id}-hi`} label={t('fNameHi')}>
        <input
          id={`${id}-hi`}
          name="nameHi"
          maxLength={60}
          lang="hi"
          defaultValue={model?.nameHi ?? ''}
          className={portalField}
        />
      </Field>
      <Field id={`${id}-type`} label={t('fType')}>
        <select
          id={`${id}-type`}
          value={type}
          onChange={(e) => {
            const next = e.currentTarget.value as VehicleType;
            setType(next);
            setBody(VEHICLE_BODIES_BY_TYPE[next][0]);
          }}
          className={portalField}
        >
          {VEHICLE_TYPES.map((vt) => (
            <option key={vt} value={vt}>
              {t(`type_${vt}`)}
            </option>
          ))}
        </select>
      </Field>
      <Field id={`${id}-body`} label={t('fBody')}>
        <select
          id={`${id}-body`}
          value={body}
          onChange={(e) => {
            setBody(e.currentTarget.value as VehicleBody);
          }}
          className={portalField}
        >
          {bodies.map((b) => (
            <option key={b} value={b}>
              {t(`body_${b}`)}
            </option>
          ))}
        </select>
      </Field>
      <Field id={`${id}-from`} label={t('fYearFrom')}>
        <input
          id={`${id}-from`}
          name="yearFrom"
          type="number"
          required
          min={1950}
          max={2100}
          defaultValue={model?.yearFrom ?? new Date().getFullYear()}
          className={portalField}
        />
      </Field>
      <Field id={`${id}-to`} label={t('fYearTo')}>
        <input
          id={`${id}-to`}
          name="yearTo"
          type="number"
          min={1950}
          max={2100}
          defaultValue={model?.yearTo ?? ''}
          className={portalField}
        />
      </Field>
      <Field id={`${id}-aliases`} label={t('fAliases')}>
        <input
          id={`${id}-aliases`}
          name="aliases"
          defaultValue={model?.aliases.join(', ')}
          className={portalField}
        />
      </Field>
      <fieldset>
        <legend className="text-sm font-bold text-ink">{t('fFuels')}</legend>
        <div className="mt-1 flex flex-wrap gap-3">
          {VEHICLE_FUELS.map((f) => (
            <label key={f} className="flex min-h-11 items-center gap-2 text-sm text-ink">
              <input
                type="checkbox"
                checked={fuels.includes(f)}
                onChange={(e) => {
                  setFuels(e.currentTarget.checked ? [...fuels, f] : fuels.filter((x) => x !== f));
                }}
              />
              {fuel(`fuel_${f}`)}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex flex-wrap gap-4 tab:col-span-2">
        <label className="flex min-h-11 items-center gap-2 text-sm text-ink">
          <input type="checkbox" name="yearsApprox" defaultChecked={model?.yearsApprox ?? true} />
          {t('fYearsApprox')}
        </label>
        <label className="flex min-h-11 items-center gap-2 text-sm text-ink">
          <input type="checkbox" name="popular" defaultChecked={model?.popular ?? false} />
          {t('fPopular')}
        </label>
        <label className="flex min-h-11 items-center gap-2 text-sm text-ink">
          <input type="checkbox" name="active" defaultChecked={model?.active ?? true} />
          {t('fActive')}
        </label>
      </div>
      <FormFooter
        busy={busy || fuels.length === 0}
        error={error}
        onCancel={() => {
          onDone(false);
        }}
      />
    </form>
  );
}

function Field({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="text-sm font-bold text-ink">
        {label}
      </label>
      {children}
    </div>
  );
}

function FormFooter({
  busy,
  error,
  onCancel,
}: {
  busy: boolean;
  error: string | null;
  onCancel: () => void;
}) {
  const t = useTranslations('adminVehicles');
  return (
    <div className="flex flex-wrap items-center gap-2 tab:col-span-2">
      <button type="submit" disabled={busy} className={portalPrimary}>
        {busy ? t('saving') : t('save')}
      </button>
      <button type="button" data-panel-cancel="vehicle-form" onClick={onCancel} className={portalQuiet}>
        {t('cancel')}
      </button>
      {error ? (
        <p role="alert" className="text-sm font-bold text-error">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function TypedQueue({ onNotice }: { onNotice: Notice }) {
  const t = useTranslations('adminVehicles');
  const locale = useLocale();
  const { makes } = useMakes();
  const [status, setStatus] = useState<VehicleCustomStatus>('open');
  const [items, setItems] = useState<AdminVehicleCustom[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState<AdminVehicleCustom | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await adminApi(locale, `/admin/vehicles/typed?status=${status}`, AdminVehicleCustomListDto);
    setLoading(false);
    if (res.ok) {
      setItems(res.data.items);
      setError(null);
    } else setError(res.code);
  }, [locale, status]);
  useEffect(() => {
    void load();
  }, [load]);

  async function dismiss(e: AdminVehicleCustom) {
    const res = await adminApi(locale, `/admin/vehicles/typed/${e.id}/dismiss`, AdminVehicleSavedDto, {
      method: 'POST',
      body: { expectedVersion: e.version },
    });
    onNotice(res.ok ? t('saved') : t(errKey(res.code)));
    void load();
  }

  return (
    <div className="space-y-3">
      <div role="group" aria-label={t('colState')} className="flex flex-wrap gap-2">
        {(['open', 'added', 'dismissed'] as const).map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={status === s}
            onClick={() => {
              setStatus(s);
            }}
            className={status === s ? portalPrimary : portalQuiet}
          >
            {t(`status_${s}`)}
          </button>
        ))}
      </div>
      <ApiListState
        loading={loading}
        error={error}
        count={items.length}
        empty={t('emptyTyped')}
        onRetry={() => void load()}
      />
      <ul className="grid gap-2">
        {items.map((e) => {
          const known = e.makeId
            ? makes.find((m) => m.id === e.makeId)
            : makes.find((m) => m.name.toLowerCase() === e.makeText.toLowerCase());
          return (
            <li key={e.id} className="space-y-2 rounded-input border border-line-card p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-bold text-ink" data-user-content>
                    {e.makeName ?? e.makeText} {e.modelText}
                  </p>
                  <p className="text-xs text-muted">
                    {t(`type_${e.type}`)} · {t('colCount')}: {e.useCount} · {t('colWhere')}:{' '}
                    {t(`surface_${e.lastSurface}`)}
                  </p>
                </div>
                {status === 'open' ? (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className={portalPrimary}
                      data-disclosure-trigger="vehicle-form"
                      onClick={() => {
                        setAdding(e);
                      }}
                    >
                      {t('addToCatalogue')}
                    </button>
                    <button type="button" className={portalQuiet} onClick={() => void dismiss(e)}>
                      {t('dismiss')}
                    </button>
                  </div>
                ) : null}
              </div>
              {adding?.id === e.id ? (
                <>
                  {known ? null : <p className="text-sm text-muted">{t('newMake', { name: e.makeText })}</p>}
                  <ModelForm
                    model={null}
                    makeId={known?.id ?? ''}
                    draft={{
                      name: e.modelText,
                      type: e.type,
                      body: VEHICLE_BODIES_BY_TYPE[e.type][0],
                      fuels: ['petrol'],
                    }}
                    submitPath={`/admin/vehicles/typed/${e.id}/add`}
                    extra={{
                      expectedVersion: e.version,
                      makeId: known?.id ?? null,
                      makeName: known ? null : e.makeText,
                    }}
                    onDone={(saved) => {
                      setAdding(null);
                      if (saved) {
                        onNotice(t('saved'));
                        void load();
                      }
                    }}
                  />
                </>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
