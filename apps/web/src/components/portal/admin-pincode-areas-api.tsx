'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useId, useState, type SyntheticEvent } from 'react';
import { PINCODE_AREA_UPLOAD_MAX_CHARS } from '@mechdost/shared/geo';
import { AdminPincodeAreaList, PincodeAreaSaved, type AdminPincodeAreaDto } from '@mechdost/shared/geo-api';
import { adminApi } from '@/lib/admin-api';
import { commonErrorKey } from '@/lib/api-error-key';
import { track } from '@/lib/analytics';
import { useScopeCities } from './admin-city-picker';
import { portalField, portalPrimary, portalQuiet } from './portal-styles';
import { adminCard, adminNum, AdminTable, adminTableClass, adminTd, adminTh, StatusBadge } from './admin-ui';

/**
 * Admin → Settings → PIN areas (spec 08, spec 15 "PIN boundaries"; real sign-in builds). A city's PIN codes with their
 * boundary polygon (source, size), and an inline upload of a replacement GeoJSON outline for one PIN. Needs
 * `cities:manage` to save; the API checks it again, validates the shape in PostGIS and audits the change. Drawing the
 * outline on a map is a later step.
 */
type Status = { tone: 'ok' | 'error'; text: string } | null;

const OWN_ERROR = {
  PINCODE_AREA_GEOJSON: 'err_geojson',
  PINCODE_AREA_INVALID: 'err_invalid',
  PINCODE_AREA_PARTS: 'err_parts',
  PINCODE_AREA_SIZE: 'err_size',
  PINCODE_AREA_OUTSIDE_CITY: 'err_outside',
} as const;

export function AdminPincodeAreasApi() {
  const t = useTranslations('adminPinAreas');
  const p = useTranslations('portal');
  const locale = useLocale();
  const titleId = useId();
  // Starts on the first city of the person's own scope (no city code in the code; audit batch B 2026-12-02).
  const scope = useScopeCities('settings:read');
  const [cityInput, setCityInput] = useState('');
  const [city, setCity] = useState('');
  const firstCity = scope?.cities[0]?.code;
  useEffect(() => {
    if (city === '' && firstCity) {
      setCity(firstCity);
      setCityInput(firstCity);
    }
  }, [city, firstCity]);
  const [data, setData] = useState<{ name: string; rows: AdminPincodeAreaDto[] } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>(null);

  const errorText = useCallback(
    (code: string) => {
      const own = (OWN_ERROR as Record<string, string | undefined>)[code];
      return own ? t(own as (typeof OWN_ERROR)[keyof typeof OWN_ERROR]) : p(commonErrorKey(code));
    },
    [t, p],
  );

  const load = useCallback(async () => {
    if (!city) return;
    const res = await adminApi(
      locale,
      `/admin/pincode-areas?city=${encodeURIComponent(city)}`,
      AdminPincodeAreaList,
    );
    if (!res.ok) {
      setData(null);
      setLoadError(errorText(res.code));
      return;
    }
    setLoadError(null);
    setData({
      name: locale === 'hi' ? (res.data.city.nameHi ?? res.data.city.name) : res.data.city.name,
      rows: res.data.areas,
    });
  }, [locale, city, errorText]);

  useEffect(() => {
    void load();
  }, [load]);

  const withOutline = data ? data.rows.filter((r) => r.hasPolygon).length : 0;

  return (
    <section aria-labelledby={titleId} className="space-y-4">
      <div>
        <h2 id={titleId} className="font-heading text-xl font-extrabold text-ink">
          {t('title')}
        </h2>
        <p className="mt-1 max-w-prose text-sm text-muted">{t('intro')}</p>
      </div>
      <div className={`${adminCard} space-y-3`}>
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            setStatus(null);
            setOpen(null);
            setCity(cityInput.trim().toUpperCase());
          }}
        >
          <div>
            <label htmlFor="pin-areas-city" className="text-xs font-bold text-ink">
              {t('city')}
            </label>
            <input
              id="pin-areas-city"
              value={cityInput}
              onChange={(e) => {
                setCityInput(e.target.value);
              }}
              maxLength={3}
              autoCapitalize="characters"
              className={`${portalField} mt-1 block w-24 uppercase`}
            />
          </div>
          <button type="submit" className={portalQuiet}>
            {t('show')}
          </button>
        </form>
        {data ? (
          <p className="text-sm font-bold text-ink">
            {t('summary', { city: data.name, withOutline, total: data.rows.length })}
          </p>
        ) : null}
        <p
          role="status"
          className={`text-sm font-bold ${status?.tone === 'error' ? 'text-error' : 'text-success'}`}
        >
          {status?.text ?? ''}
        </p>
      </div>
      {data === null ? (
        loadError ? (
          <div role="alert" className={`${adminCard} space-y-3`}>
            <p className="text-sm font-bold text-error">{loadError}</p>
            <button
              type="button"
              className={portalQuiet}
              onClick={() => {
                setLoadError(null);
                void load();
              }}
            >
              {t('retry')}
            </button>
          </div>
        ) : (
          <div className="skeleton h-40 rounded-card" aria-hidden="true" />
        )
      ) : data.rows.length === 0 ? (
        <p className={`${adminCard} text-sm text-muted`}>{t('empty')}</p>
      ) : (
        <AdminTable label={t('title')}>
          <table className={`${adminTableClass} min-w-[40rem]`}>
            <thead>
              <tr>
                <th scope="col" className={adminTh}>
                  {t('pincode')}
                </th>
                <th scope="col" className={adminTh}>
                  {t('area')}
                </th>
                <th scope="col" className={adminTh}>
                  {t('outline')}
                </th>
                <th scope="col" className={adminTh}>
                  {t('source')}
                </th>
                <th scope="col" className={`${adminTh} ${adminNum}`}>
                  {t('size')}
                </th>
                <th scope="col" className={adminTh}>
                  <span className="sr-only">{t('replace')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((row) => (
                <AreaRow
                  key={row.pincode}
                  row={row}
                  city={city}
                  isOpen={open === row.pincode}
                  onOpen={() => {
                    setStatus(null);
                    setOpen(row.pincode);
                  }}
                  onClose={() => {
                    setOpen(null);
                  }}
                  onSaved={async (text) => {
                    setOpen(null);
                    setStatus({ tone: 'ok', text });
                    await load();
                  }}
                  errorText={errorText}
                />
              ))}
            </tbody>
          </table>
        </AdminTable>
      )}
    </section>
  );
}

function AreaRow({
  row,
  city,
  isOpen,
  onOpen,
  onClose,
  onSaved,
  errorText,
}: {
  row: AdminPincodeAreaDto;
  city: string;
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
  onSaved: (text: string) => Promise<void>;
  errorText: (code: string) => string;
}) {
  const t = useTranslations('adminPinAreas');
  const locale = useLocale();
  const area = locale === 'hi' ? (row.areaHi ?? row.areaEn) : row.areaEn;
  return (
    <>
      <tr>
        <td className={adminTd}>{row.pincode}</td>
        <td className={adminTd} data-user-content>
          {area ?? ''}
        </td>
        <td className={adminTd}>
          {row.hasPolygon ? (
            <StatusBadge tone="success">{row.adminEdited ? t('edited') : t('hasOutline')}</StatusBadge>
          ) : (
            <StatusBadge tone="danger">{t('noOutline')}</StatusBadge>
          )}
        </td>
        <td className={adminTd}>
          {row.source ? t(row.source === 'admin' ? 'source_admin' : 'source_dop_2025') : ''}
        </td>
        <td className={`${adminTd} ${adminNum}`}>
          {row.areaKm2 === null ? '' : t('km2', { value: row.areaKm2 })}
        </td>
        <td className={adminTd}>
          {isOpen ? null : (
            <button
              type="button"
              data-disclosure-trigger={`pin-area-${row.pincode}`}
              className={portalQuiet}
              onClick={onOpen}
            >
              {row.hasPolygon ? t('replace') : t('addOutline')}
              <span className="sr-only"> {row.pincode}</span>
            </button>
          )}
        </td>
      </tr>
      {isOpen ? (
        <tr>
          <td colSpan={6} className={adminTd}>
            <UploadForm row={row} city={city} onClose={onClose} onSaved={onSaved} errorText={errorText} />
          </td>
        </tr>
      ) : null}
    </>
  );
}

function UploadForm({
  row,
  city,
  onClose,
  onSaved,
  errorText,
}: {
  row: AdminPincodeAreaDto;
  city: string;
  onClose: () => void;
  onSaved: (text: string) => Promise<void>;
  errorText: (code: string) => string;
}) {
  const t = useTranslations('adminPinAreas');
  const locale = useLocale();
  const fileId = useId();
  const hintId = useId();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const file = (e.currentTarget.elements.namedItem('outline') as HTMLInputElement | null)?.files?.[0];
    if (!file) {
      setError(t('noFile'));
      return;
    }
    if (file.size > PINCODE_AREA_UPLOAD_MAX_CHARS * 2) {
      setError(t('tooBig'));
      return;
    }
    let geojson: string;
    try {
      geojson = await file.text();
    } catch {
      setError(t('unreadable'));
      return;
    }
    if (geojson.length > PINCODE_AREA_UPLOAD_MAX_CHARS) {
      setError(t('tooBig'));
      return;
    }
    setBusy(true);
    const res = await adminApi(locale, `/admin/pincode-areas/${row.pincode}`, PincodeAreaSaved, {
      method: 'PUT',
      body: { city, version: row.version, geojson },
    });
    setBusy(false);
    if (!res.ok) {
      setError(errorText(res.code));
      return;
    }
    track('admin_pincode_change', { action: 'area_replaced' });
    await onSaved(t('saved', { pincode: res.data.pincode, size: res.data.areaKm2 }));
  }

  return (
    <form
      onSubmit={(e) => void onSubmit(e)}
      className="space-y-3"
      aria-label={`${t('replace')} ${row.pincode}`}
    >
      <div>
        <label htmlFor={fileId} className="text-xs font-bold text-ink">
          {t('fileLabel')}
        </label>
        <input
          id={fileId}
          name="outline"
          type="file"
          accept=".geojson,.json,application/geo+json,application/json"
          aria-describedby={hintId}
          className={`${portalField} block py-2`}
        />
        <p id={hintId} className="mt-1 max-w-prose text-xs text-muted">
          {t('fileHint')}
        </p>
      </div>
      {error ? (
        <p role="alert" className="text-sm font-bold text-error">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={portalPrimary} disabled={busy}>
          {t('save')}
        </button>
        <button type="button" className={portalQuiet} onClick={onClose}>
          {t('cancel')}
        </button>
      </div>
    </form>
  );
}
