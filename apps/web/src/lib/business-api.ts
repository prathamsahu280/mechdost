import { CategoryOptions, TradeProfile, type TradeProfileDto } from '@mechdost/shared/business-api';
import { authed, call, type ApiResult } from './orders-api';

/**
 * Business data from the browser (audience entry design 2026-11-22): the customer's own trade status (badge, checkout
 * GSTIN prefill) and the category list for the admin screen. The customer application calls were removed when the trade
 * form was merged into "Ask for a bulk price" (decisions 2026-12-06). Answers are validated with the shared schemas
 * (hard rule 4). Real sign-in builds only: import with `import()` so the demo bundle never carries it.
 */
export function fetchTradeProfile(locale: string): Promise<ApiResult<TradeProfileDto>> {
  return authed(locale, '/me/trade', TradeProfile);
}

export interface CategoryOption {
  slug: string;
  name: string;
}

/** Visible catalogue categories in the page language (public). */
export async function fetchCategoryOptions(locale: string): Promise<ApiResult<CategoryOption[]>> {
  const res = await call(`/catalogue/categories?locale=${locale === 'hi' ? 'hi' : 'en'}`, CategoryOptions);
  return res.ok ? { ok: true, data: res.data.categories.map((c) => ({ slug: c.slug, name: c.name })) } : res;
}
