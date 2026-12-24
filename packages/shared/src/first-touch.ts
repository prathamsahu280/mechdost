/**
 * First campaign touch (founder 2026-12-14: WhatsApp bot link click → sign-up → order): the UTM rule and the codes kept
 * for the sign-up and order events. Read on every page view, before anything else of the growth analytics loads, so it
 * is its own small module: `growth.ts` re-exports it and stays in the lazy part (JS budget, spec 16, 2026-12-23).
 */

/** A UTM value as stored: lower case, letters/digits/`_.-`, ≤ 40 characters; anything else is dropped. */
export const UTM_CODE = /^[a-z0-9][a-z0-9_.-]{0,39}$/;
/**
 * A phone number inside a tag: seven digits in a row, or ten with dashes, dots or underscores between them (`98765-43210`); a
 * date has eight. One pattern for the browser, the API and the report's SQL (`links-report.ts`).
 */
export const PHONE_IN_TAG = '[0-9]{7}|(?:[0-9][-._]*){10}';
const phone = new RegExp(PHONE_IN_TAG);
/** One rule for the browser, the API and the report: a code, and never a phone number. */
export const isUtmCode = (v: string): boolean => UTM_CODE.test(v) && !phone.test(v);

export function utm(value: string | null): string | undefined {
  if (!value) return undefined;
  const v = value.trim().toLowerCase().slice(0, 40);
  return isUtmCode(v) ? v : undefined;
}

/** The UTM codes of a visitor's first campaign visit, as sent on sign-up and order events (`ft` prefix). */
export interface FirstTouch {
  ftSource: string;
  ftMedium?: string;
  ftCampaign?: string;
  ftContent?: string;
}

/** A first touch from a landing URL's query string: only when it carries a valid `utm_source`, else null. */
export function firstTouchFromSearch(search: string): FirstTouch | null {
  const params = new URLSearchParams(search);
  const ftSource = utm(params.get('utm_source'));
  if (!ftSource) return null;
  const ftMedium = utm(params.get('utm_medium'));
  const ftCampaign = utm(params.get('utm_campaign'));
  const ftContent = utm(params.get('utm_content'));
  return {
    ftSource,
    ...(ftMedium ? { ftMedium } : {}),
    ...(ftCampaign ? { ftCampaign } : {}),
    ...(ftContent ? { ftContent } : {}),
  };
}

/** Re-validates a stored first touch (storage can be edited by the visitor): a clean object or null. */
export function parseFirstTouch(raw: unknown): FirstTouch | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const code = (v: unknown) => (typeof v === 'string' && isUtmCode(v) ? v : undefined);
  const ftSource = code(r.ftSource);
  if (!ftSource) return null;
  const ftMedium = code(r.ftMedium);
  const ftCampaign = code(r.ftCampaign);
  const ftContent = code(r.ftContent);
  return {
    ftSource,
    ...(ftMedium ? { ftMedium } : {}),
    ...(ftCampaign ? { ftCampaign } : {}),
    ...(ftContent ? { ftContent } : {}),
  };
}
