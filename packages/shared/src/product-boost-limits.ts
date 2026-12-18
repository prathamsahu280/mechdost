/**
 * Product ranking boosts (spec 02 "Boosts and Sponsored", founder 2026-12-18): the Zod-free numbers and codes, shared
 * by the repository's rank SQL, the API and the admin screen.
 */

/** A boost lifts a product by its strength in the search order; a pin holds it at the top of its category. */
export const BOOST_KINDS = ['boost', 'pin'] as const;
export type BoostKind = (typeof BOOST_KINDS)[number];

/** Reason codes (ML-ready, hard rule 16). `sponsored` is the paid one and is the only code that shows the tag. */
export const BOOST_REASONS = ['promotion', 'new_launch', 'clearance', 'sponsored', 'other'] as const;
export type BoostReason = (typeof BOOST_REASONS)[number];

/** Strength of a boost, 1 (slight) to 100 (strongest). A pin always stores 100. */
export const BOOST_WEIGHT_MIN = 1;
export const BOOST_WEIGHT_MAX = 100;

/** Rank points a strength-100 boost adds (a strength-n boost adds n/100 of it); see `SEARCH_WEIGHTS` for the scale. */
export const BOOST_RANK_POINTS = 1.2;
/** Rank points of a pin: above every text and attribute hit, so a pinned product that matches leads its list. */
export const BOOST_PIN_POINTS = 100;

/** Most pins that may overlap in time for one category in one city (more would stop being "top of the list"). */
export const BOOST_PINS_PER_CATEGORY = 3;
/** Longest a boost may run (a typo like year 2099 never lifts a product forever). */
export const BOOST_MAX_DAYS = 366;

export const BOOST_NOTE_MAX = 300;
export const BOOST_SPONSOR_NOTE_MAX = 200;

/** `product_boost_events.kind` values. */
export const BOOST_EVENT_KINDS = ['created', 'updated', 'ended'] as const;
export type BoostEventKind = (typeof BOOST_EVENT_KINDS)[number];
