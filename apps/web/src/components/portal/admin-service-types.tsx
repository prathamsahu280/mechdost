'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useState, type SyntheticEvent } from 'react';
import {
  AdminServiceTypeDto,
  AdminServiceTypeListDto,
  POPULAR_SLOTS,
  SERVICE_TYPE_GROUPS,
  SERVICE_TYPE_ICONS,
  SERVICE_TYPE_TONES,
  type AdminServiceType,
} from '@mechdost/shared/service-types';
import { KindTile } from '@/components/ui/kind-tile';
import { SERVICE_ICONS } from '@/components/workshops/services/service-icon';
import { adminApi } from '@/lib/admin-api';
import { track } from '@/lib/analytics';
import { SidePanel } from './admin-ia/side-panel';
import { AdminHeaderActions } from './admin-page-header';
import { portalField, portalPrimary, portalQuiet } from './portal-styles';

/** The picked icon and colour as the customer sees them (decorative; the two selects carry the names). */
function ServiceTilePreview({ icon, tone }: { icon: string; tone: string }) {
  const name = SERVICE_TYPE_ICONS.find((i) => i === icon);
  const hue = SERVICE_TYPE_TONES.find((x) => x === tone);
  if (!name || !hue) return null;
  return <KindTile kind={SERVICE_ICONS[name]} tone={hue} size="lg" />;
}

const rupees = (paise: number | undefined) => (paise === undefined ? '' : String(paise / 100));

interface Draft {
  key: string;
  group: string;
  veh2W: boolean;
  veh4W: boolean;
  icon: string;
  tone: string;
  name: string;
  nameHi: string;
  description: string;
  descriptionHi: string;
  includedEn: string;
  includedHi: string;
  e2min: string;
  e2max: string;
  e4min: string;
  e4max: string;
  minutesLow: string;
  minutesHigh: string;
  popular: string;
  sortOrder: string;
  active: boolean;
}

function toDraft(s: AdminServiceType | null): Draft {
  return {
    key: s?.key ?? '',
    group: s?.group ?? 'care',
    veh2W: s ? s.vehicleTypes.includes('2W') : true,
    veh4W: s ? s.vehicleTypes.includes('4W') : true,
    icon: s?.icon ?? 'wrench',
    tone: s?.tone ?? 'slate',
    name: s?.name ?? '',
    nameHi: s?.nameHi ?? '',
    description: s?.description ?? '',
    descriptionHi: s?.descriptionHi ?? '',
    includedEn: s?.includedEn.join('\n') ?? '',
    includedHi: s?.includedHi.join('\n') ?? '',
    e2min: rupees(s?.est2w?.minPaise),
    e2max: rupees(s?.est2w?.maxPaise),
    e4min: rupees(s?.est4w?.minPaise),
    e4max: rupees(s?.est4w?.maxPaise),
    minutesLow: String(s?.minutesLow ?? 30),
    minutesHigh: String(s?.minutesHigh ?? 60),
    popular: s?.popularOrder === null || s === null ? '' : String(s.popularOrder),
    sortOrder: String(s?.sortOrder ?? 100),
    active: s?.active ?? true,
  };
}

const lines = (v: string) =>
  v
    .split('\n')
    .map((x) => x.trim())
    .filter(Boolean);
const range = (min: string, max: string) =>
  min.trim() === '' && max.trim() === ''
    ? null
    : { minPaise: Math.round(Number(min) * 100), maxPaise: Math.round(Number(max) * 100) };

function body(d: Draft) {
  return {
    group: d.group,
    vehicleTypes: [...(d.veh2W ? ['2W'] : []), ...(d.veh4W ? ['4W'] : [])],
    icon: d.icon,
    tone: d.tone,
    name: d.name.trim(),
    nameHi: d.nameHi.trim(),
    description: d.description.trim(),
    descriptionHi: d.descriptionHi.trim(),
    includedEn: lines(d.includedEn),
    includedHi: lines(d.includedHi),
    est2w: range(d.e2min, d.e2max),
    est4w: range(d.e4min, d.e4max),
    minutesLow: Number(d.minutesLow),
    minutesHigh: Number(d.minutesHigh),
    popularOrder: d.popular === '' ? null : Number(d.popular),
    sortOrder: Number(d.sortOrder),
    active: d.active,
  };
}

/**
 * Admin → Services → Service types (spec 06 "Service types", spec 08; founder 2026-12-20): the list the tiles, the finder
 * and workshop menus use. Names and texts in English and Hindi, included items, typical estimate ranges (clear one for
 * "Cost after inspection"), group, vehicles, icon and colour from the fixed sets, the six popular tiles and on/off.
 * Needs `content:publish`; the API checks it and the version.
 */
export function AdminServiceTypes() {
  const t = useTranslations('adminServiceTypes');
  const locale = useLocale();
  const [list, setList] = useState<AdminServiceType[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<AdminServiceType | 'new' | null>(null);

  const load = useCallback(async () => {
    const res = await adminApi(locale, '/admin/service-types', AdminServiceTypeListDto);
    if (res.ok) {
      setList(res.data.services);
      setError(null);
    } else setError(res.status === 403 ? 'errForbidden' : 'errGeneric');
  }, [locale]);
  useEffect(() => {
    void load();
  }, [load]);

  return (
    <section aria-labelledby="admin-page-title" className="space-y-4">
      <AdminHeaderActions>
        <button
          type="button"
          className={portalPrimary}
          data-disclosure-trigger="service-type"
          onClick={() => {
            setEditing('new');
          }}
        >
          {t('add')}
        </button>
      </AdminHeaderActions>
      <p className="max-w-3xl text-sm text-muted">{t('intro')}</p>
      <p className="max-w-3xl text-sm text-muted">{t('popularHelp')}</p>
      {error ? (
        <p role="alert" className="text-sm font-bold text-error">
          {t(error as 'errGeneric')}
        </p>
      ) : null}
      {list === null && !error ? <p className="text-muted">{t('loading')}</p> : null}
      {list?.length === 0 ? <p className="text-muted">{t('empty')}</p> : null}
      {list && list.length > 0 ? (
        <ul className="grid gap-2">
          {list.map((s) => (
            <li
              key={s.key}
              className="grid gap-x-4 gap-y-1 rounded-card border border-line-card bg-surface p-4 tab:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto] tab:items-center"
            >
              <div className="min-w-0">
                <p className="font-heading font-extrabold break-words text-ink">{s.name}</p>
                <p className="text-xs text-muted">
                  {s.key} ·{' '}
                  {t(`veh${s.vehicleTypes.length === 2 ? '2W' : (s.vehicleTypes[0] ?? '2W')}` as 'veh2W')}
                  {s.vehicleTypes.length === 2 ? ` + ${t('veh4W')}` : ''}
                </p>
              </div>
              <p className="text-sm text-ink">
                {s.popularOrder === null ? t('popularNone') : t('popularSlot', { n: s.popularOrder })} ·{' '}
                {t('colWorkshops')}: {s.workshopCount} · {s.active ? t('on') : t('off')}
              </p>
              <button
                type="button"
                className={portalQuiet}
                data-disclosure-trigger="service-type"
                onClick={() => {
                  setEditing(s);
                }}
              >
                {t('edit')}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <EditPanel
        service={editing}
        onClose={() => {
          setEditing(null);
        }}
        onSaved={async () => {
          setEditing(null);
          await load();
        }}
      />
    </section>
  );
}

function EditPanel({
  service,
  onClose,
  onSaved,
}: {
  service: AdminServiceType | 'new' | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const t = useTranslations('adminServiceTypes');
  const locale = useLocale();
  const current = service === 'new' ? null : service;
  const [d, setD] = useState<Draft>(toDraft(null));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (service !== null) {
      setD(toDraft(service === 'new' ? null : service));
      setError(null);
    }
  }, [service]);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => {
    setD((prev) => ({ ...prev, [k]: v }));
  };

  async function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = current
      ? await adminApi(locale, `/admin/service-types/${current.key}`, AdminServiceTypeDto, {
          method: 'PATCH',
          body: { ...body(d), expectedVersion: current.version },
        })
      : await adminApi(locale, '/admin/service-types', AdminServiceTypeDto, {
          method: 'POST',
          body: { key: d.key.trim(), ...body(d) },
        });
    setBusy(false);
    if (!res.ok) {
      setError(
        res.code === 'STALE_SERVICE_TYPE' || res.code === 'SERVICE_TYPE_TAKEN'
          ? `err${res.code}`
          : res.status === 403
            ? 'errForbidden'
            : 'errGeneric',
      );
      return;
    }
    track('click', {
      id: current ? 'admin_service_type_saved' : 'admin_service_type_added',
      path: window.location.pathname,
    });
    await onSaved();
  }

  const field = (id: string, label: string, value: string, on: (v: string) => void, extra = {}) => (
    <div>
      <label htmlFor={`st-${id}`} className="text-xs font-bold text-muted">
        {label}
      </label>
      <input
        id={`st-${id}`}
        value={value}
        onChange={(e) => {
          on(e.target.value);
        }}
        className={portalField}
        {...extra}
      />
    </div>
  );
  const area = (id: string, label: string, value: string, on: (v: string) => void, rows = 3) => (
    <div>
      <label htmlFor={`st-${id}`} className="text-xs font-bold text-muted">
        {label}
      </label>
      <textarea
        id={`st-${id}`}
        rows={rows}
        value={value}
        onChange={(e) => {
          on(e.target.value);
        }}
        className={`${portalField} py-2`}
      />
    </div>
  );
  const select = (
    id: string,
    label: string,
    value: string,
    options: readonly string[],
    on: (v: string) => void,
  ) => (
    <div>
      <label htmlFor={`st-${id}`} className="text-xs font-bold text-muted">
        {label}
      </label>
      <select
        id={`st-${id}`}
        value={value}
        onChange={(e) => {
          on(e.target.value);
        }}
        className={portalField}
      >
        {options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    </div>
  );

  return (
    <SidePanel
      open={service !== null}
      onClose={onClose}
      title={current ? t('panelEdit', { name: current.name }) : t('panelAdd')}
      footer={
        <div className="flex flex-wrap gap-3">
          <button type="submit" form="service-type-form" disabled={busy} className={portalPrimary}>
            {t('save')}
          </button>
          <button type="button" data-panel-cancel="service-type" onClick={onClose} className={portalQuiet}>
            {t('cancel')}
          </button>
        </div>
      }
    >
      <form
        id="service-type-form"
        onSubmit={(e) => void submit(e)}
        className="grid gap-3 p-4"
        aria-busy={busy}
      >
        {error ? (
          <p role="alert" className="text-sm font-bold text-error">
            {t(error as 'errGeneric')}
          </p>
        ) : null}
        {current ? (
          <p className="text-xs text-muted">{current.key}</p>
        ) : (
          field('key', t('fKey'), d.key, (v) => {
            set('key', v);
          })
        )}
        {field('name', t('fName'), d.name, (v) => {
          set('name', v);
        })}
        {field('nameHi', t('fNameHi'), d.nameHi, (v) => {
          set('nameHi', v);
        })}
        {area(
          'desc',
          t('fDesc'),
          d.description,
          (v) => {
            set('description', v);
          },
          2,
        )}
        {area(
          'descHi',
          t('fDescHi'),
          d.descriptionHi,
          (v) => {
            set('descriptionHi', v);
          },
          2,
        )}
        {area(
          'incEn',
          t('fIncEn'),
          d.includedEn,
          (v) => {
            set('includedEn', v);
          },
          4,
        )}
        {area(
          'incHi',
          t('fIncHi'),
          d.includedHi,
          (v) => {
            set('includedHi', v);
          },
          4,
        )}
        {select('group', t('fGroup'), d.group, SERVICE_TYPE_GROUPS, (v) => {
          set('group', v);
        })}
        <fieldset className="grid gap-1">
          <legend className="text-xs font-bold text-muted">{t('fVehicles')}</legend>
          {(['2W', '4W'] as const).map((v) => (
            <label key={v} className="inline-flex min-h-11 items-center gap-2 text-sm text-ink">
              <input
                type="checkbox"
                checked={v === '2W' ? d.veh2W : d.veh4W}
                onChange={(e) => {
                  set(v === '2W' ? 'veh2W' : 'veh4W', e.target.checked);
                }}
                className="size-6 accent-[var(--color-accent-button)]"
              />
              {t(`veh${v}`)}
            </label>
          ))}
        </fieldset>
        {select('icon', t('fIcon'), d.icon, SERVICE_TYPE_ICONS, (v) => {
          set('icon', v);
        })}
        {select('tone', t('fTone'), d.tone, SERVICE_TYPE_TONES, (v) => {
          set('tone', v);
        })}
        <ServiceTilePreview icon={d.icon} tone={d.tone} />
        <fieldset className="grid grid-cols-2 gap-3">
          <legend className="mb-1 text-xs font-bold text-muted">{t('fEst2w')}</legend>
          {field(
            'e2min',
            t('fMin'),
            d.e2min,
            (v) => {
              set('e2min', v);
            },
            { inputMode: 'decimal' },
          )}
          {field(
            'e2max',
            t('fMax'),
            d.e2max,
            (v) => {
              set('e2max', v);
            },
            { inputMode: 'decimal' },
          )}
        </fieldset>
        <fieldset className="grid grid-cols-2 gap-3">
          <legend className="mb-1 text-xs font-bold text-muted">{t('fEst4w')}</legend>
          {field(
            'e4min',
            t('fMin'),
            d.e4min,
            (v) => {
              set('e4min', v);
            },
            { inputMode: 'decimal' },
          )}
          {field(
            'e4max',
            t('fMax'),
            d.e4max,
            (v) => {
              set('e4max', v);
            },
            { inputMode: 'decimal' },
          )}
        </fieldset>
        <p className="-mt-1 text-xs text-muted">{t('noRange')}</p>
        <div className="grid grid-cols-2 gap-3">
          {field(
            'tlow',
            t('fTimeLow'),
            d.minutesLow,
            (v) => {
              set('minutesLow', v);
            },
            { inputMode: 'numeric' },
          )}
          {field(
            'thigh',
            t('fTimeHigh'),
            d.minutesHigh,
            (v) => {
              set('minutesHigh', v);
            },
            { inputMode: 'numeric' },
          )}
        </div>
        <div className="grid grid-cols-2 gap-3">
          {field(
            'pop',
            `${t('fPopular')} (1–${String(POPULAR_SLOTS)})`,
            d.popular,
            (v) => {
              set('popular', v);
            },
            { inputMode: 'numeric' },
          )}
          {field(
            'order',
            t('fOrder'),
            d.sortOrder,
            (v) => {
              set('sortOrder', v);
            },
            { inputMode: 'numeric' },
          )}
        </div>
        <label className="inline-flex min-h-11 items-center gap-2 text-sm text-ink">
          <input
            type="checkbox"
            checked={d.active}
            onChange={(e) => {
              set('active', e.target.checked);
            }}
            className="size-6 accent-[var(--color-accent-button)]"
          />
          {t('fActive')}
        </label>
      </form>
    </SidePanel>
  );
}
