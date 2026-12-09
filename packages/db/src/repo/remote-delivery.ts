import { sql } from 'drizzle-orm';
import { isPincode, REMOTE_STATE_CODE, type PinPromise } from '@mechdost/shared/geo';
import { OPERATIONAL_SETTINGS } from '@mechdost/shared/settings';
import { flagSetting, settingOr } from './checkout';
import type { Tx } from './orders';
import { num, rowsOf } from './sql-rows';

/**
 * Courier delivery to PIN codes no city serves yet (decision 2026-12-09 "Open Chhattisgarh"; spec 15 "Open
 * Chhattisgarh"). A remote PIN row has `city_id` NULL, so every city-joined path refuses it like an unknown PIN; the
 * functions here are the only readers of its fulfilment city, so "which PINs are open" lives in one place.
 */
export interface RemoteTerms {
  daysMin: number;
  daysMax: number;
  shippingPaise: number;
  codEnabled: boolean;
}

export interface RemotePlace {
  pincode: string;
  /** The city whose shops, workshops and responders fulfil this PIN. */
  cityId: string;
  cityCode: string;
  stateId: string;
  stateGstCode: string;
  stateCode: string;
  districtEn: string | null;
  codAllowed: boolean;
  freeDeliveryMinPaise: number | null;
  lat: number | null;
  lng: number | null;
  /** The admin's courier window, charge and COD switch, read once with the place (no second settings read). */
  terms: RemoteTerms;
}

interface RemoteRow {
  pincode: string;
  city_id: string;
  city_code: string;
  state_id: string;
  state_gst_code: string;
  state_code: string;
  district: string | null;
  free_delivery_min_paise: unknown;
  lat: unknown;
  lng: unknown;
}

/** Courier window and charge, from the admin settings of the fulfilment city (else the global value, else default). */
export async function remoteTerms(db: Tx, cityId: string): Promise<RemoteTerms> {
  const min = await settingOr(db, cityId, {
    key: 'checkout.remote_delivery_days_min',
    fallback: OPERATIONAL_SETTINGS['checkout.remote_delivery_days_min'].default,
  });
  const max = await settingOr(db, cityId, {
    key: 'checkout.remote_delivery_days_max',
    fallback: OPERATIONAL_SETTINGS['checkout.remote_delivery_days_max'].default,
  });
  return {
    daysMin: Math.min(min, max),
    daysMax: Math.max(min, max),
    shippingPaise: await settingOr(db, cityId, {
      key: 'checkout.remote_shipping_paise',
      fallback: OPERATIONAL_SETTINGS['checkout.remote_shipping_paise'].default,
    }),
    codEnabled: await flagSetting(db, cityId, 'checkout.remote_cod_enabled'),
  };
}

/**
 * The remote place of a PIN: an active `remote` PIN of a live fulfilment city, in the opened state, with the admin
 * switch `orders.remote_pincodes_enabled` on. Null otherwise (the caller then treats the PIN as unserved, exactly as
 * before this feature). One primary-key read plus cached settings.
 */
export async function findRemotePlace(db: Tx, pincode: string): Promise<RemotePlace | null> {
  if (!isPincode(pincode)) return null;
  const [r] = rowsOf<RemoteRow>(
    await db.execute(sql`
      select pc.pincode, c.id as city_id, c.code as city_code, pc.state_id, st.gst_state_code as state_gst_code,
        st.code as state_code, pc.district, pc.free_delivery_min_paise,
        ST_Y(pc.centroid::geometry) as lat, ST_X(pc.centroid::geometry) as lng
      from pincodes pc
      join cities c on c.id = pc.fulfilment_city_id and c.status = 'live'
      join states st on st.id = pc.state_id
      where pc.pincode = ${pincode} and pc.served_mode = 'remote' and pc.active and st.code = ${REMOTE_STATE_CODE}`),
  );
  if (!r) return null;
  if (!(await flagSetting(db, r.city_id, 'orders.remote_pincodes_enabled'))) return null;
  const terms = await remoteTerms(db, r.city_id);
  return {
    pincode: r.pincode,
    cityId: r.city_id,
    cityCode: r.city_code,
    stateId: r.state_id,
    stateGstCode: r.state_gst_code,
    stateCode: r.state_code,
    districtEn: r.district,
    codAllowed: terms.codEnabled,
    freeDeliveryMinPaise: r.free_delivery_min_paise === null ? null : num(r.free_delivery_min_paise),
    lat: r.lat === null ? null : num(r.lat),
    lng: r.lng === null ? null : num(r.lng),
    terms,
  };
}

export interface PinDelivery {
  promise: PinPromise;
  /** Why not (`unavailable` only): the PIN is not in Chhattisgarh / unknown / the courier switch is off. */
  reason: 'outside_state' | 'unknown' | 'switched_off' | null;
  daysMin: number | null;
  daysMax: number | null;
  shippingPaise: number | null;
}

/**
 * What MechDost promises a PIN code (the one answer the header, address form, checkout and product page show):
 * `local` (a live city covers it), `courier` (remote, with the window and charge) or `unavailable` with the reason.
 */
export async function pinDelivery(db: Tx, pincode: string): Promise<PinDelivery> {
  const none = (reason: NonNullable<PinDelivery['reason']>): PinDelivery => ({
    promise: 'unavailable',
    reason,
    daysMin: null,
    daysMax: null,
    shippingPaise: null,
  });
  if (!isPincode(pincode)) return none('unknown');
  const [row] = rowsOf<{ local: boolean; remote: boolean; state_code: string | null }>(
    await db.execute(sql`
      select (pc.served_mode = 'local' and pc.active and c.status = 'live') as local,
        (pc.served_mode = 'remote' and pc.active) as remote, st.code as state_code
      from pincodes pc join states st on st.id = pc.state_id left join cities c on c.id = pc.city_id
      where pc.pincode = ${pincode}`),
  );
  // Chhattisgarh PIN codes all start 49; any other first digits is outside the opened state.
  if (!row) return none(pincode.startsWith('49') ? 'unknown' : 'outside_state');
  if (row.local) return { promise: 'local', reason: null, daysMin: null, daysMax: null, shippingPaise: null };
  if (row.state_code !== REMOTE_STATE_CODE) return none('outside_state');
  const place = await findRemotePlace(db, pincode);
  if (!place) return none('switched_off');
  const t = place.terms;
  return {
    promise: 'courier',
    reason: null,
    daysMin: t.daysMin,
    daysMax: t.daysMax,
    shippingPaise: t.shippingPaise,
  };
}
