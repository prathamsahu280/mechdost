/**
 * Links that prefetch on intent, not on sight (2026-12-15): `prefetch` off, plus a marker the one global
 * `IntentPrefetch` listener reads on hover, focus or touch. Next's default prefetches every link that scrolls into view,
 * so one visit to /shop plus six scrolls made 87 `_rsc` requests (24 product pages, every category link) and a burst of
 * them took the API's database connections (spec 16 "Idle catalogue reads"). A click still feels instant: the page was
 * asked for as the pointer arrived.
 */
export const INTENT = { prefetch: false, 'data-prefetch': 'intent' } as const;
