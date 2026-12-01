import { PublicPincodeList, type PublicPincodeDto } from '@mechdost/shared/geo-api';
import { call, type ApiResult } from './orders-api';

/**
 * `GET /v1/cities/{city}/pincodes`: the active PIN codes of a live city with the area name in the page language
 * (spec 15 "PIN codes"). Public, so no sign-in; answers validated with the shared schema (hard rule 4).
 */
export async function cityPincodes(city: string, locale: string): Promise<ApiResult<PublicPincodeDto[]>> {
  const r = await call(
    `/cities/${encodeURIComponent(city)}/pincodes?locale=${locale === 'hi' ? 'hi' : 'en'}`,
    PublicPincodeList,
  );
  return r.ok ? { ok: true, data: r.data.pincodes } : r;
}
