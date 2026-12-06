import { PincodePlace } from '@mechdost/shared/geo-api';
import { call } from '../orders-api';
import { placeFromResult, type PinPlace } from './pin-place';

/**
 * `GET /v1/geo/pincode/{pin}`: city and state of a PIN in the page language (decision 2026-12-06). Public, rate
 * limited per IP, cached 5 minutes; the answer is validated with the shared schema (hard rule 4). Loaded only when a
 * full PIN is typed, so the forms' first load does not carry it.
 */
export async function fetchPinPlace(pincode: string, locale: string): Promise<PinPlace> {
  const res = await call(
    `/geo/pincode/${encodeURIComponent(pincode)}?locale=${locale === 'hi' ? 'hi' : 'en'}`,
    PincodePlace,
  );
  return placeFromResult(pincode, res.ok ? { ok: true, data: res.data } : res);
}
