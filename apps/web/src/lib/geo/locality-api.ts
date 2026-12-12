import { LocalityList, type LocalityResultDto } from '@mechdost/shared/geo-api';
import { call } from '../orders-api';

/**
 * `GET /v1/geo/localities`: the PIN codes an area name leads to (decision 2026-12-13). Public, rate limited, cached 5
 * minutes; the answer is validated with the shared schema (hard rule 4). Loaded only when someone types letters in a PIN
 * field, so the forms' first load does not carry the schema.
 */
export type LocalitySearch = { ok: true; results: LocalityResultDto[] } | { ok: false };

export async function fetchLocalities(q: string, locale: string): Promise<LocalitySearch> {
  const res = await call(
    `/geo/localities?q=${encodeURIComponent(q)}&locale=${locale === 'hi' ? 'hi' : 'en'}`,
    LocalityList,
  );
  return res.ok ? { ok: true, results: res.data.results } : { ok: false };
}
