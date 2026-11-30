import { CONSENT_NOTICE_VERSION } from '@mechdost/shared/privacy';

/** Where the privacy choice is stored on this device (see `lib/consent.ts`). */
export const CONSENT_KEY = 'mechdost-consent';

/**
 * Runs before first paint (root layout `<head>`): marks `<html data-consent-open>` when this device has no valid
 * choice for the current notice, so the server-rendered privacy banner paints with the page instead of after
 * hydration. Before this (speed pass 2026-11-30) the banner text was the largest paint on a phone's first visit, so
 * LCP waited for all of the page's JS (3.4–5.4 s at 390 px on 4G against first paint at 1.4–2.4 s).
 * Same validity test as `read()` in `lib/consent.ts`.
 */
export const CONSENT_INIT_SCRIPT = `(function(){try{var v=JSON.parse(localStorage.getItem('${CONSENT_KEY}')||'null');if(v&&typeof v.analytics==='boolean'&&v.version===${JSON.stringify(CONSENT_NOTICE_VERSION)}&&typeof v.at==='string')return;}catch(e){}document.documentElement.setAttribute('data-consent-open','');})();`;
