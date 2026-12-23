import { AUTH_MODE } from './auth/mode';
import { BROWSER_ONLY_FEATURES, QUOTES_AVAILABLE } from './data-mode';

/**
 * Section lists for the account area and the admin console. Kept outside the client components: server pages
 * (generateStaticParams) cannot read values exported from a 'use client' module.
 */
const ALL_ACCOUNT_SECTIONS = [
  'overview',
  'orders',
  // Where each refund stands, in plain words (spec 05, user 2026-11-23): demo data in the demo, the API otherwise.
  'refunds',
  'services',
  'quotes',
  'support',
  'coins',
  // How the customer can pay; cash on delivery on request (founder ruling 2026-11-26).
  'payments',
  // My Garage left the account (founder 2026-11-29): it is the full-screen page /garage.
  'addresses',
  // Saved products (design 2026-11-15 item 5): real sign-in only, the list lives on the server.
  'wishlist',
  // Price-drop and back-in-stock alerts and cart reminders (founder 2026-12-21): real sign-in only, the list lives on the server.
  'alerts',
  // The bell's choices and this device's push (spec 10, 2026-11-15): real sign-in only, it reads the API.
  'notifications',
  // Consents per purpose, data download, account deletion request (DPDP, design 2026-11-15): real sign-in only.
  'privacy',
  'profile',
] as const;
export type AccountSection = (typeof ALL_ACCOUNT_SECTIONS)[number];

export const ALL_ADMIN_SECTIONS = [
  'overview',
  // Analytics from our own data (spec 08 "Analytics", 2026-11-14): real sign-in only (it reads the API).
  'analytics',
  'orders',
  // The finance refund queue (spec 05, 2026-11-15): real sign-in only, it reads the API.
  'refunds',
  'services',
  // Roadside assistance (spec 22, 2026-11-24): dispatch queue, cancel and the per-city settings.
  'roadside',
  // Delivery agents (spec 24, 2026-11-26): jobs queue, applications, agents, shop requests, settings; demo and API.
  'delivery',
  'quotes',
  // My Garage (2026-11-29): owner flags and suspect odometer readings, the parts catalogue, paper reminder days.
  'garage',
  'applications',
  'partners',
  // Product texts, fit, packs and customer prices per city/PIN (plan 2026-11-13 admin catalogue, Task 5).
  'catalogue',
  // Customer blocks (cod_only / orders / full), research/admin-console.md §5.
  'customers',
  'reviews',
  // Customer requests from the website and WhatsApp (spec 09).
  'support',
  'coins',
  // Coupons, MechDost- and shop-funded (spec 08 Promotions, 2026-11-15): real sign-in only (it reads the API).
  'coupons',
  // Site customisation (spec 08 "Content" + "Settings", hard rule 8).
  'content',
  'layout',
  'settings',
  // WhatsApp and other notification channels (spec 10, hard rule 8).
  'notifications',
  // Staff and roles, and the audit log viewer (design 2026-11-15): real sign-in only (they read the API).
  'staff',
  'audit',
  // CSV exports (design 2026-11-15 item 4): real sign-in only (they read the API).
  'exports',
  // Latest Sentry issues of the website and the API (decision 2026-11-14); real sign-in only (it reads the API).
  'errors',
  // Usage and free-plan limits of R2, Supabase, the server and email (founder 2026-11-26); real sign-in only.
  'usage',
  // AI usage and cost (founder 2026-12-01) and the assistant's chatbot answers (spec 08): real sign-in only.
  'ai_cost',
  'chatbot',
  // Ustaad Network settings and tables (spec 23 § 15, task G1): real sign-in only (it reads the API).
  'ustaad',
  // My account (founder 2026-12-08): the signed-in staff member's own profile, password, devices and access; every
  // staff role; real sign-in only (it reads the API).
  'account',
] as const;
export type AdminSection = (typeof ALL_ADMIN_SECTIONS)[number];

/** Sections for features that have no API yet (`BROWSER_ONLY_FEATURES`): hidden in real mode. */
const BROWSER_ONLY_SECTIONS: readonly string[] = [];
/** Bulk quotes have their own flag: on the API in real mode, on the browser store in the demo (spec 19, 2026-11-14). */
const quotesShown = QUOTES_AVAILABLE;
/**
 * Review moderation (2026-11-14): the demo queue in the browser demo, the API queue with real sign-in; hidden only
 * in the mixed build (real data, demo sign-in), where neither queue would show the reviews customers see.
 */
const reviewsShown = BROWSER_ONLY_FEATURES || AUTH_MODE === 'firebase';
/**
 * Sections that only read the API and have no demo version: shown with real sign-in only. One list for all of them
 * (Analytics and the monitoring Errors panel, 2026-11-14; add later ones here).
 */
const REAL_SIGN_IN_ONLY: readonly string[] = [
  'analytics',
  'errors',
  'usage',
  'ai_cost',
  'chatbot',
  'refunds',
  'staff',
  'audit',
  'coupons',
  'exports',
  'wishlist',
  'alerts',
  'ustaad',
  'account',
];
/** Real-only names that this list also shows in the demo (the account's Refunds has sample data; the admin's does not). */
const shown = <T extends string>(all: readonly T[], demoToo: readonly string[] = []): readonly T[] =>
  all.filter(
    (s) =>
      (BROWSER_ONLY_FEATURES || !BROWSER_ONLY_SECTIONS.includes(s)) &&
      (s !== 'quotes' || quotesShown) &&
      (s !== 'reviews' || reviewsShown) &&
      (AUTH_MODE === 'firebase' || demoToo.includes(s) || !REAL_SIGN_IN_ONLY.includes(s)),
  );

/**
 * Account pages that open for every signed-in account, also staff, shops, workshops and delivery agents: their own saved products
 * (founder 2026-12-15) and their own alert and message switches. Shops and mechanics buy parts too, and the "Stop these messages" line
 * of those emails leads to `alerts` (independent review 2026-12-23: it ended at "open your portal").
 */
export const SECTIONS_FOR_EVERYONE: readonly string[] = ['wishlist', 'alerts'];

/** Account sections shown in this build (navigation, routes). */
// (The bell's choices read the API, so the account section exists with real sign-in only; the admin section of the
// same name is the WhatsApp screen and stays in the demo.)
export const ACCOUNT_SECTIONS = shown(ALL_ACCOUNT_SECTIONS, ['refunds']).filter(
  (s) => (s !== 'notifications' && s !== 'privacy') || AUTH_MODE === 'firebase',
);
/** Admin sections shown in this build (navigation, routes). */
// (The account's My Garage shows in the demo; the admin one reads the API, so it needs real sign-in.)
export const ADMIN_SECTIONS = shown(ALL_ADMIN_SECTIONS).filter(
  (s) => s !== 'garage' || AUTH_MODE === 'firebase',
);
