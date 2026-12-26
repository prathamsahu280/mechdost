/**
 * Components that exist only in a real-sign-in build (`NEXT_PUBLIC_AUTH_MODE=firebase`, `NEXT_PUBLIC_DATA_MODE=api`):
 * the screens that read the MechDost API. The demo harness cannot render them. They run under the API-mode audit
 * (`playwright.state-audit-api.config.ts`, runbook docs/runbooks/ui-test-catalogue.md § 9.7), which builds the web
 * in real mode and answers every `/v1` call from typed fixtures (`api-mode/fixtures.ts`).
 *
 * Same vocabulary as `model.ts`; the state keys below are the fixture shapes (`fixtures.ts` gives each value one
 * meaning) and the page set-up (`api-mode/prepare.ts`). Pure data plus `.ts` imports only.
 */
import {
  authOutIn,
  BASE_CHECKS,
  env,
  locale,
  TABLE_ALIGN,
  theme,
  WIDTHS,
  world2,
  type Check,
  type ComponentDef,
} from './model.ts';
import type { Param, Row } from './pairwise.ts';

/** Admin sections of a real-sign-in build, in menu order (`src/lib/sections.ts`; a unit test keeps them equal). */
export const REAL_ADMIN_SECTIONS = [
  'overview',
  'analytics',
  'orders',
  'refunds',
  'services',
  'roadside',
  // Delivery agents (spec 24, 2026-11-27).
  'delivery',
  'quotes',
  // My Garage admin (2026-11-29).
  'garage',
  'applications',
  'partners',
  'catalogue',
  'customers',
  'reviews',
  'support',
  'coins',
  'coupons',
  'content',
  'layout',
  'settings',
  'notifications',
  'staff',
  'audit',
  'exports',
  'errors',
  // Usage & limits (founder 2026-11-26).
  'usage',
  // AI usage and cost, and the chatbot's answers (founder 2026-12-01).
  'ai_cost',
  'chatbot',
  // Ustaad Network settings (spec 23, task G1).
  'ustaad',
  // My account (founder 2026-12-08).
  'account',
] as const;

export const REAL_ACCOUNT_SECTIONS = [
  'overview',
  'orders',
  'refunds',
  'services',
  'quotes',
  'support',
  'coins',
  // Payment options and cash on delivery on request (founder ruling 2026-11-26).
  'payments',
  'addresses',
  // Saved products (design 2026-11-15 item 5): real sign-in only.
  'wishlist',
  // Price-drop and back-in-stock alerts and cart reminders (founder 2026-12-21): real sign-in only.
  'alerts',
  // The bell's choices and this device's push (bell + push merge 2026-11-15): real sign-in only.
  'notifications',
  // Consents, data download and the deletion request (design 2026-11-15 item 6): real sign-in only.
  'privacy',
  'profile',
] as const;

/**
 * Every declared part (`?tab=<id>`) of every admin section, as `<section>/<part>` (spec 08 "Admin shell": the parts a section
 * declares with `useSectionParts`). A unit test keeps the lists the code exports equal to this one.
 */
export const ADMIN_PARTS = [
  ...['needs', 'awaiting', 'done', 'delivered', 'rejected', 'cancelled', 'returned'].map(
    (p) => `orders/${p}`,
  ),
  ...['waiting', 'overdue', 'in_progress', 'attention', 'closed'].map((p) => `refunds/${p}`),
  ...['needs_routing', 'awaiting', 'active', 'closed', 'types'].map((p) => `services/${p}`),
  ...['queue', 'settings'].map((p) => `roadside/${p}`),
  ...['active', 'done'].map((p) => `support/${p}`),
  ...['list', 'invites', 'prices', 'agreement', 'changes', 'payouts'].map((p) => `partners/${p}`),
  ...['whatsapp', 'emails', 'notices', 'campaigns'].map((p) => `notifications/${p}`),
  ...['products', 'segments', 'synonyms', 'vehicles', 'reco', 'boosts'].map((p) => `catalogue/${p}`),
  ...['texts', 'policies'].map((p) => `content/${p}`),
  ...['home', 'search'].map((p) => `layout/${p}`),
  ...['accounts', 'cod', 'signups'].map((p) => `customers/${p}`),
  ...['adjust', 'activity'].map((p) => `coins/${p}`),
  // Screens with a tab row of their own: the address opens the tab since 2026-12-25.
  ...['jobs', 'applications', 'agents', 'payouts', 'requests', 'settings'].map((p) => `delivery/${p}`),
  ...['waiting', 'active', 'offered', 'expiring', 'closed'].map((p) => `quotes/${p}`),
  ...['pending', 'approved', 'hidden'].map((p) => `reviews/${p}`),
  ...['waiting', 'decided'].map((p) => `applications/${p}`),
  ...['flags', 'odometer', 'photos', 'parts', 'papers'].map((p) => `garage/${p}`),
  ...['suggestions', 'answers', 'notes'].map((p) => `chatbot/${p}`),
  ...['overview', 'workshops', 'growth', 'links', 'whatsapp'].map((p) => `analytics/${p}`),
] as const;

const adminPath = (s: string) => (s === 'overview' ? '/admin' : `/admin/${s}`);
const accountPath = (s: string) => (s === 'overview' ? '/account' : `/account/${s}`);
/** The three widths of the 2026-12-01 admin and assistant screens (phone, tablet, desktop). */
const env80: Param[] = [{ name: 'width', values: [320, 768, 1440] }, theme, locale];
const stress: Param = { name: 'stress', values: ['none', 'long-text'] };
const walk: Param = { name: 'walk', values: ['no', 'yes'] };
const NAV: readonly Check[] = [...BASE_CHECKS, 'nav'];
const API_NOTE = 'API mode only (mocked API, runbook § 9.7).';

export const REFUND_VARIANTS = [
  'requested',
  'requested-own',
  'overdue',
  'approved-razorpay',
  'approved-cod',
  'processed',
  'failed',
  'needs-reconciliation',
  'needs-reconciliation-own',
  'settled-by-hand',
  'processed-credit-note',
  'after-close',
] as const;

export const API_COMPONENTS: readonly ComponentDef[] = [
  // ─────────────── Home servicing (2026-11-15, spec 06) ───────────────
  {
    code: 'API-SVC-HOMEFIND',
    page: 'Workshop finder (/workshops), real sign-in',
    component:
      'Mode switch (at the workshop / at my home), saved-address picker, home listing with the visit fee: none, some, at the radius edge',
    path: '/workshops',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['customer'] },
      { name: 'mode', values: ['workshop', 'home'] },
      { name: 'addresses', values: ['none', 'unpinned', 'pinned'] },
      { name: 'listing', values: ['none', 'some', 'edge', 'error'] },
      stress,
    ],
    // Nothing is listed at the workshop (it needs a PIN typed); the address and listing only matter at home.
    valid: (r: Row) => r.mode === 'home' || (r.addresses === 'pinned' && r.listing === 'some'),
    sweep: 12,
    note: API_NOTE,
    realApi: true,
  },
  // ─────────────── The Workshops tab since 2026-12-25 (spec 06): one picker, one offer in a pop-up ───────────────
  {
    code: 'API-WS-PICKER',
    page: 'Workshops tab (/workshops), real data',
    component:
      'One service picker: bike / car switch, chips as tabs (Popular and the four groups), one set of tiles, the "Not sure what is wrong?" bar',
    path: (r) => `/workshops${r.group === 'popular' ? '' : `?group=${String(r.group)}`}`,
    scope: '#services',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['out'] },
      { name: 'group', values: ['popular', 'care', 'fix', 'tyrebat', 'comfort'] },
      { name: 'vehicle', values: ['2W', '4W'] },
    ],
    checks: [...BASE_CHECKS, 'aligned'],
    align: [{ items: '#services-panel li' }],
    sweep: 14,
    note: `${API_NOTE} Run it at the founder's window too: STATE_AUDIT_FIT=1280x575 (the first tiles need no scrolling: e2e/real/service-picker.api.ts measures it).`,
    realApi: true,
  },
  {
    code: 'API-WS-CHOOSE',
    page: 'Workshops tab (/workshops), "Let MechDost choose", real data',
    component:
      'The pop-up: from the empty result, from the card beside results and from "Describe the problem"; clean, with errors, filled in, sent',
    path: '/workshops',
    scope: '[data-choose-dialog]',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['customer'] },
      { name: 'choose', values: ['empty', 'card', 'describe'] },
      { name: 'form', values: ['clean', 'errors', 'filled', 'sent'] },
    ],
    sweep: 14,
    note: `${API_NOTE} Run it at 1280x575 and 390x664 as well (STATE_AUDIT_FIT).`,
    realApi: true,
  },
  {
    code: 'API-WS-LISTING',
    page: 'Workshop portal (/partner/workshop), real sign-in',
    component:
      '"Finish your listing": the five steps, the one button for the next one, the address and the hours form, the reason a place was turned down, waiting for MechDost, paused',
    path: '/partner/workshop?listing=finish',
    scope: 'section[data-listing-stage]',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['workshop'] },
      { name: 'listing', values: ['placeholder', 'address', 'declined', 'pin-sent', 'checked', 'paused'] },
      { name: 'form', values: ['closed', 'open'] },
    ],
    // Only the address step has a form of its own to open here; a live workshop shows nothing (e2e/real/workshop-listing.api.ts).
    valid: (r: Row) => r.form === 'closed' || r.listing === 'placeholder',
    sweep: 8,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-ADM-WSLISTING',
    page: 'Admin → Partners → a workshop, real sign-in',
    component:
      'Why customers do not see it and whose turn it is: waiting for the owner, look at the place that was sent, mark it as checked, show it',
    path: '/admin/partners',
    scope: 'section[data-listing-stage]',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['admin'] },
      { name: 'turn', values: ['owner', 'decide', 'look', 'check', 'publish'] },
    ],
    sweep: 8,
    note: API_NOTE,
    realApi: true,
  },
  // "Verified since {year}" chip (decision 2026-12-03, research idea 7): the card chip shows the year MechDost
  // verified the location, or "Location checked" when the API sends none (unknown, or the admin switch is off).
  {
    code: 'API-WS-VERIFIED-SINCE',
    page: 'Workshop finder (/workshops), real sign-in',
    component:
      'Workshop card chip row: "Verified since 2026" (BadgeCheck, one line) on every card, on some cards, or on none ("Location checked"), beside pickup / EV / vehicle-type / home chips',
    path: '/workshops',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['customer'] },
      { name: 'verified', values: ['year', 'mixed', 'none'] },
      stress,
    ],
    sweep: 8,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-SVC-HOMEREQ',
    page: 'Service request (/service/{code}), real sign-in',
    component:
      'Home visit panel: mechanic, rating, address, visit fee, arrival code (shown / locked / used), offer to move (waiting / accepted / declined), visit-fee line on the bill',
    path: '/service/SR-RPR-2026-HND401',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['customer'] },
      {
        name: 'home',
        values: [
          'confirmed-code',
          'confirmed-locked',
          'arrived',
          'arrived-override',
          'move-offer',
          'move-accepted',
          'move-declined',
          'cancelled-move',
          'fee-waived',
          'billed-fee',
        ],
      },
      stress,
    ],
    sweep: 16,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-WS-HOMEJOB',
    page: 'Workshop portal (/partner/workshop), real sign-in',
    component:
      'Home servicing settings card; new home request (mechanic name); arrival entry (code and odometer: right / wrong / locked); offer to move; fee due after a declined move',
    path: '/partner/workshop',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['workshop'] },
      {
        name: 'job',
        values: [
          'propose',
          'arrival',
          'arrival-wrong',
          'arrival-locked',
          'offer-move',
          'move-waiting',
          'fee-due',
          'cancelled-offer',
        ],
      },
      { name: 'settings', values: ['off', 'on'] },
      stress,
    ],
    sweep: 14,
    note: API_NOTE,
    realApi: true,
  },

  // ─────────────── Job photos (2026-11-15, spec 06) ───────────────
  {
    code: 'API-WS-PHOTOS',
    page: 'Workshop portal (/partner/workshop), real sign-in',
    component:
      'Job card photo section: before or after stage, 0 / 1 / 6 photos, required or optional, an upload the API refuses, the gate message at vehicle received',
    path: '/partner/workshop/jobs',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['workshop'] },
      { name: 'photos', values: ['none', 'one', 'six', 'upload-error', 'gate'] },
      { name: 'stage', values: ['before', 'after'] },
      { name: 'required', values: ['on', 'off'] },
      stress,
    ],
    sweep: 10,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-SVC-PHOTOS',
    page: 'Service request (/service/{code}), real sign-in',
    component: 'Before and after strip: none (hidden) / 1 / 6 photos, the viewer closed or open',
    path: '/service/SR-RPR-2026-HND401',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['customer'] },
      { name: 'photos', values: ['none', 'one', 'six'] },
      { name: 'viewer', values: ['closed', 'open'] },
      stress,
    ],
    sweep: 8,
    note: API_NOTE,
    realApi: true,
  },

  // ─────────────── Support threads (design 2026-11-15 "Support next tier", items 1 to 3) ───────────────
  {
    code: 'API-ACC-SUPPORT',
    page: 'Account → Support from an order link, real sign-in',
    component:
      'Talk to MechDost support: issue chips, message, photo picker, the one conversation with photos, the cash on delivery refund destination (none, saved, masked); none, open with photos, COD without destination, COD saved, resolved; the empty-message error',
    path: '/account/support?order=MD-RPR-2026-ABC123',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['customer'] },
      { name: 'tickets', values: ['none', 'open-photos', 'cod-none', 'cod-saved', 'resolved'] },
      { name: 'form', values: ['closed', 'error'] },
      stress,
    ],
    sweep: 10,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-ADM-SUPPORT',
    page: 'Admin → Support inbox with a thread, real sign-in',
    component:
      'Inbox conversation: issue badge, customer photos, the cash on delivery refund panel (no destination, masked destination); open with photos, COD without destination, COD saved, resolved',
    path: '/admin/support',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['admin'] },
      { name: 'tickets', values: ['open-photos', 'cod-none', 'cod-saved', 'resolved'] },
      stress,
    ],
    sweep: 8,
    note: API_NOTE,
    realApi: true,
  },
  // ─────────────── Catalogue tier 2 (design 2026-11-15 items 4, 6, 7) ───────────────
  {
    code: 'API-ACC-PRIVACY',
    page: 'Account → Privacy, real sign-in',
    component:
      'Consents per purpose with dates and one allow / withdraw button each (never asked, allowed, withdrawn); data download card (none, preparing, ready, expired, failed); load error (the delete-my-account link moved to Profile → Security, 2026-11-22)',
    path: '/account/privacy',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['customer'] },
      { name: 'consent', values: ['never', 'allowed', 'withdrawn', 'error'] },
      { name: 'export', values: ['none', 'requested', 'ready', 'expired', 'failed'] },
      stress,
    ],
    sweep: 10,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-ACC-SECURITY',
    page: 'Account → Profile → Security, real sign-in (user 2026-11-22)',
    component:
      'Security card under the profile form: change password (current, new with hint, confirm, show/hide, an unchecked "Also sign out of my other devices" checkbox with its one-line help that follows the box, field errors, general status) a "Sign out of all devices" block (help line, quiet button, inline confirm with Keep me signed in / confirm, busy, error live region) and the delete-my-account request link (danger outline); Sign out beside Save',
    path: '/account/profile',
    scope: 'main',
    strategy: 'pairwise',
    params: [...env, { name: 'auth', values: ['customer'] }, stress],
    sweep: 4,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-ACC-DEVICES',
    page: 'Account → Profile → Where you’re signed in, real sign-in (2026-11-28)',
    component:
      'Devices card after Security: loading, error with retry, empty (nothing listed yet, one next action), only this device ("This device" badge, no button), several devices with rough place ("Near Raipur, Chhattisgarh", state only, none), last active, inline sign-out confirm and busy, one "Sign out of all other devices" with confirm, result in the status region, earlier-sign-ins note, DB-IP credit when a place shows',
    path: '/account/profile',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['customer'] },
      { name: 'devices', values: ['error', 'empty', 'this-only', 'several', 'confirming', 'busy'] },
      { name: 'place', values: ['city', 'state-only', 'none'] },
      stress,
    ],
    sweep: 8,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-ACC-NOTIFYME',
    page: 'Account → Addresses with an unserved PIN, real sign-in',
    component:
      '"Tell me when MechDost reaches this PIN code" under a saved address that is not served: not waiting, waiting with stop, five-PIN limit message, save error; long names',
    path: '/account/addresses',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['customer'] },
      { name: 'waitlist', values: ['none', 'waiting', 'full', 'error'] },
      stress,
    ],
    sweep: 8,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-ADM-RECO',
    page: 'Admin → Catalogue, "goes well with" rules, real sign-in',
    component:
      'Rule list under the catalogue editor (none, a few, many, one switched off, load error), English and Hindi reasons, long text, the add-a-rule form',
    path: '/admin/catalogue',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['admin'] },
      { name: 'rules', values: ['none', 'few', 'many', 'paused', 'error'] },
      stress,
    ],
    sweep: 10,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-ADM-DEMAND',
    page: 'Admin → Settings → Service area and cities, PIN waiting list, real sign-in',
    component:
      'Customers waiting per PIN (none, a few, many; a PIN with no city; a PIN served now), long area names, load error',
    // The panel sits in its own category since the grouped settings screen (design 2026-11-24).
    path: '/admin/settings?cat=area',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['admin'] },
      { name: 'demand', values: ['none', 'few', 'many', 'error'] },
      stress,
    ],
    sweep: 8,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-ADM-USTAAD',
    page: 'Admin → Ustaad Network → Network settings, real sign-in',
    component:
      'Access switch, the ten sections (rows with label, help, range, default; locked rows), the lists of each section (few or empty), read-only for a community manager, load error, long text',
    path: (r) => `/admin/ustaad?section=settings&sec=${String(r.sec)}`,
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['admin'] },
      {
        name: 'sec',
        values: ['general', 'levels', 'verify', 'posts', 'corr', 'loc', 'feed', 'promo', 'mod', 'jobs'],
      },
      { name: 'ustaad', values: ['defaults', 'readonly', 'error'] },
      { name: 'lists', values: ['few', 'empty'] },
      stress,
    ],
    sweep: 12,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-ADM-USTAAD-CONSOLE',
    page: 'Admin → Ustaad Network → Community console, real sign-in (spec 23 § 21g, task G2)',
    component:
      'Queue, Holds, Appeals (list + report panel), Verify (queue + owner links), Members (search), Takedowns and legal holds, Reserved names, Pinned and featured, Analytics, My actions; super admin or a Raipur community manager; few or empty lists',
    path: (r) => `/admin/ustaad?section=${String(r.section)}`,
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['admin'] },
      {
        name: 'section',
        // Founder 2026-12-02: Pinned and featured, Analytics (tiles, SVG charts, tables, CSV; empty = not rolled up).
        values: [
          'queue',
          'holds',
          'appeals',
          'verify',
          'members',
          'legal',
          'names',
          'pinned',
          'analytics',
          'audit',
        ],
      },
      { name: 'ustaad', values: ['defaults', 'readonly'] },
      { name: 'lists', values: ['few', 'empty'] },
      stress,
    ],
    sweep: 10,
    note: API_NOTE,
    realApi: true,
  },
  // ─────────────── Workshops tier 1 (2026-11-15, spec 06, 07) ───────────────
  {
    code: 'API-WS-MYWORKSHOP',
    page: 'Workshop portal (/partner/workshop), real sign-in',
    component:
      'My workshop card: profile text in English and Hindi, hours, busy mode, capacity per hour, menu ranges, pin and GSTIN requests (plain / busy / a waiting pin request)',
    path: '/partner/workshop/profile',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['workshop'] },
      { name: 'myws', values: ['plain', 'busy', 'pending'] },
      stress,
    ],
    sweep: 8,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-SVC-RESCHEDULE',
    page: 'Service request (/service/{code}), real sign-in',
    component: 'Change date or time: link only, or the open form (date, part of the day, changes left)',
    path: '/service/SR-RPR-2026-HND401',
    scope: 'main',
    checks: [...BASE_CHECKS, 'dismiss'],
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['customer'] },
      { name: 'form', values: ['closed', 'open'] },
      stress,
    ],
    sweep: 8,
    note: API_NOTE,
    realApi: true,
  },

  // ─────────────── Support tools, guest tickets, deletion request (design 2026-11-15 items 4 to 7) ───────────────
  {
    code: 'API-ADM-SUPPORT-TOOLS',
    page: 'Admin → Support inbox tools, real sign-in',
    component:
      'Inbox row and conversation: customer name (signed-in, guest with masked phone), assignee, first-reply clock (replied, overdue), assignee picker, canned reply picker and the editor (agent, content editor), account deletion confirmation; assigned, overdue, guest, deletion',
    path: '/admin/support',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['admin'] },
      { name: 'inbox', values: ['assigned', 'overdue', 'guest', 'deletion'] },
      { name: 'canned', values: ['agent', 'editor'] },
      stress,
    ],
    sweep: 8,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-GUEST-SUPPORT',
    page: 'Support without an account (/support/guest), real sign-in build',
    component:
      'Guest form (name, mobile number, topic, message, security check) and the "check a request" form; clean, empty submit error',
    path: '/support/guest',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['out'] },
      { name: 'form', values: ['clean', 'errors'] },
      stress,
    ],
    sweep: 6,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-ACC-DELETION',
    page: 'Account → Support deletion request card, real sign-in',
    component:
      'Delete my account card: the ask button, the inline confirmation with the optional note, the sent message, the refused state naming open orders and refunds',
    path: '/account/support',
    scope: 'main',
    checks: [...BASE_CHECKS, 'dismiss'],
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['customer'] },
      { name: 'deletion', values: ['card', 'confirm', 'blocked', 'sent'] },
      stress,
    ],
    sweep: 6,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-SVC-PAYBILL',
    page: 'Service request (/service/{code}), real sign-in',
    component:
      'Billed request: bill, "Pay online" with its hint, the answer when the bill can no longer be paid, and the paid bill',
    path: '/service/SR-RPR-2026-HND401',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['customer'] },
      { name: 'pay', values: ['idle', 'error', 'paid'] },
      stress,
    ],
    sweep: 8,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-ADM-SVCROUTE',
    page: 'Admin console (/admin/services), real sign-in',
    component:
      'Request needing routing: ranked suggestions with reasons (best match first), no eligible workshop, ranking unavailable; staff cancel form with reason',
    path: '/admin/services',
    scope: 'main',
    checks: [...BASE_CHECKS, 'dismiss'],
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['admin'] },
      { name: 'rank', values: ['ranked', 'none', 'error'] },
      { name: 'form', values: ['closed', 'cancel'] },
      stress,
    ],
    sweep: 10,
    note: API_NOTE,
    realApi: true,
  },

  // ─────────────── Refunds (2026-11-15, spec 05) ───────────────
  {
    code: 'API-ADM-REFUNDQ',
    page: 'Admin console (/admin/refunds)',
    component:
      'Refund queue: view buttons, list rows, detail (approve / decline with reason / pay by hand with UTR / settle an unsure refund by hand), credit note line, alerts',
    path: '/admin/refunds',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['admin'] },
      world2,
      { name: 'view', values: ['waiting', 'overdue', 'in_progress', 'attention', 'closed'] },
      { name: 'refund', values: REFUND_VARIANTS },
      { name: 'detail', values: ['closed', 'open'] },
      { name: 'form', values: ['clean', 'errors', 'filled'] },
    ],
    checks: [...BASE_CHECKS, 'aligned', 'dismiss'],
    align: [{ items: 'main ul > li' }],
    sweep: 16,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-ORD-REFUNDLINE',
    page: 'Order page (/orders/{code})',
    component:
      'Refund status line under a part: under review, processing, refunded, declined, failed (+ support link)',
    path: '/orders/MD-RPR-2026-HND301',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['customer'] },
      { name: 'world', values: ['busy'] },
      {
        name: 'refund',
        values: ['under_review', 'processing', 'refunded', 'declined', 'failed', 'two-refunds'],
      },
      stress,
    ],
    sweep: 10,
    note: API_NOTE,
    realApi: true,
  },

  {
    code: 'API-ORD-CLOSED',
    page: 'Order page (/orders/{code})',
    component:
      'Closed part (cancelled by admin after packing, rejected, or returned after a failed delivery): closed banner, no delivery progress, honest payment line (paid, refunded, part refunded, failed, not completed, pending, cash on delivery)',
    path: '/orders/MD-RPR-2026-HND302',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['customer'] },
      { name: 'part', values: ['cancelled', 'rejected', 'returned'] },
      {
        name: 'payment',
        values: ['refunded', 'partially_refunded', 'paid', 'failed', 'expired', 'created', 'cod'],
      },
      stress,
    ],
    sweep: 10,
    note: API_NOTE,
    realApi: true,
  },

  // ─────────────── Shop portal on the API (give-up, warnings, hours, agreement; specs 04, 07) ───────────────
  {
    code: 'API-SHOP-PORTAL',
    page: 'Shop portal (/partner/shop), real sign-in',
    component:
      "Orders from the API with the give-up form, the shop's warnings, its hours and standing, its agreement",
    path: '/partner/shop',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['shop'] },
      { name: 'shop', values: ['open', 'paused', 'suspended', 'closed-hours'] },
      {
        name: 'orders',
        values: ['none', 'offer', 'confirmed', 'packed', 'given-up-history', 'returned-history', 'many'],
      },
      { name: 'warnings', values: ['none', 'one', 'threshold', 'withdrawn', 'long-note', 'error'] },
      { name: 'giveup', values: ['closed', 'open', 'empty-submit', 'filled'] },
      { name: 'agreement', values: ['accepted', 'new-version'] },
      stress,
    ],
    valid: (r: Row) =>
      r.giveup === undefined ||
      r.orders === undefined ||
      r.giveup === 'closed' ||
      r.orders === 'confirmed' ||
      r.orders === 'many',
    checks: [...BASE_CHECKS, 'aligned', 'dismiss'],
    align: [{ items: 'main ul > li' }],
    sweep: 16,
    core: undefined,
    note: `${API_NOTE} The give-up button is on a confirmed order only (spec 04).`,
    realApi: true,
  },

  // ─────────────── Shop portal tier 1 (busy toggle, team, polish; specs 04, 07, 13; design 2026-11-15) ───────────────
  {
    code: 'API-SHOP-TIER1',
    page: 'Shop portal (/partner/shop), real sign-in',
    component:
      'Availability card (open / closed today / busy for hours, owner or staff), "Your team" (only you, members, full, invite waiting, error; owner only), expired offer gone with its empty state, delivery code locked from the server with support, staff list without payout money',
    path: '/partner/shop',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['shop'] },
      { name: 'orders', values: ['none', 'offer', 'expired-offer', 'locked-delivery', 'staff-view'] },
      { name: 'busy', values: ['none', 'closed', 'hours'] },
      { name: 'team', values: ['only-you', 'some', 'full', 'invite-open', 'error'] },
      { name: 'role', values: ['owner', 'staff'] },
      stress,
    ],
    // The staff list (no payout) is what a staff member sees; owners see money.
    valid: (r: Row) => (r.orders === 'staff-view') === (r.role === 'staff'),
    checks: [...BASE_CHECKS, 'aligned'],
    align: [{ items: 'main ul > li' }],
    sweep: 14,
    note: `${API_NOTE} Staff never see the team card (the API answers 403 OWNER_ONLY); the busy card shows them the state only.`,
    realApi: true,
  },

  // ─────────────── Partner portals leftovers, Batch P (2026-11-28; spec 07) ───────────────
  {
    code: 'API-SHOP-STOCKSTEP',
    page: 'Shop portal (/partner/shop/stock), real sign-in',
    component:
      'Your prices rows with the stock − / + (44 px buttons named with the product, stock number, units held for open orders), English and Hindi, long product names',
    path: '/partner/shop/stock',
    scope: 'main',
    strategy: 'pairwise',
    params: [...env, { name: 'auth', values: ['shop'] }, stress],
    checks: [...BASE_CHECKS, 'aligned'],
    align: [{ items: 'main ul > li' }],
    sweep: 4,
    note: `${API_NOTE} Only the resting state: the stale and below-reserved refusals have no fixtures yet (unit-tested in shop-stock-step.test.ts).`,
    realApi: true,
  },
  {
    code: 'API-WS-CALENDAR',
    page: 'Workshop portal (/partner/workshop/calendar), real sign-in',
    component:
      "Calendar tab: seven date chips with visit counts, the chosen day's visits by hour, and the empty day with its one next action",
    path: '/partner/workshop/calendar',
    scope: 'main',
    strategy: 'pairwise',
    params: [...env, { name: 'auth', values: ['workshop'] }, stress],
    sweep: 4,
    note: `${API_NOTE} Resting state with the mocked job list; days with visits need a fixture with accepted proposals (not added yet).`,
    realApi: true,
  },
  // ─────────────── Master–detail at ≥ 1024 px (2026-11-28; spec 07) ───────────────
  {
    code: 'API-SHOP-MASTERDETAIL',
    page: 'Shop portal (/partner/shop/orders), real sign-in',
    component:
      'Orders tab at 1440 px: the order rows in a fixed 22 rem column and the open order beside them (or the one-sentence empty pane), row focus ring, close link; under 1024 px the stacked cards as before',
    path: '/partner/shop/orders',
    scope: 'main',
    strategy: 'pairwise',
    params: [...env, { name: 'auth', values: ['shop'] }, { name: 'pane', values: ['empty', 'open'] }, stress],
    sweep: 4,
    note: `${API_NOTE} Resting state with the mocked order list; the focus moves are unit-tested in partner-master-detail.test.ts.`,
    realApi: true,
  },
  {
    code: 'API-WS-MASTERDETAIL',
    page: 'Workshop portal (/partner/workshop/jobs), real sign-in',
    component:
      'Jobs tab at 1440 px: the job rows in a fixed 22 rem column and the open job card beside them (or the one-sentence empty pane), row focus ring, close link; under 1024 px the stacked cards as before',
    path: '/partner/workshop/jobs',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['workshop'] },
      { name: 'pane', values: ['empty', 'open'] },
      stress,
    ],
    sweep: 4,
    note: `${API_NOTE} Resting state with the mocked job list.`,
    realApi: true,
  },
  // ─────────────── Shop offers to accept (coupons funded by the shop; spec 07; design 2026-11-15) ───────────────
  {
    code: 'API-SHOP-OFFERS',
    page: 'Shop portal (/partner/shop) → Offers to accept, real sign-in',
    component:
      'Offers a shop is asked to fund: waiting, accepted, declined, many, long Hindi/English text, error; accept / decline / withdraw; nothing shown when there are none',
    path: '/partner/shop/stock',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['shop'] },
      { name: 'offers', values: ['none', 'pending', 'accepted', 'declined', 'many', 'error'] },
      stress,
    ],
    checks: [...BASE_CHECKS, 'aligned'],
    align: [{ items: 'main #shop-offers ul > li' }],
    sweep: 12,
    note: `${API_NOTE} Owner view only (staff get 403 OWNER_ONLY and the card stays hidden).`,
    realApi: true,
  },
  // ─────────────── Shop portal tier 2 (stock CSV, performance, packing slip, status lookup; design 2026-11-15 items 4 to 7) ───────────────
  {
    code: 'API-SHOP-TIER2',
    page: 'Shop portal (/partner/shop), real sign-in',
    component:
      'Update stock with a file (idle, checked with problems, checked clean, file refused, applied) and, for the owner, "How your shop is doing" (30 and 90 days, with and without the city median, no data, error)',
    path: '/partner/shop/stock',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['shop'] },
      { name: 'csv', values: ['idle', 'errors', 'clean', 'file-error', 'applied'] },
      { name: 'perf', values: ['full', 'no-city', 'empty', 'error'] },
      { name: 'role', values: ['owner', 'staff'] },
      stress,
    ],
    // Staff do not see the performance card, so one value of it is enough for them.
    valid: (r: Row) => r.role !== 'staff' || r.perf === 'full',
    checks: [...BASE_CHECKS],
    sweep: 14,
    note: `${API_NOTE} The file is chosen and checked by the page hook; the mocked API answers the check by the csv state. Performance is owner only (403 OWNER_ONLY for staff).`,
    realApi: true,
  },
  {
    code: 'API-SHOP-STAFF',
    page: 'Shop portal (/partner/shop), real sign-in',
    component:
      'Team performance and earnings, opened from its toggle: the owner sees every person, the whole shop and the ledger by kind and IST day; a staff member only their own row; with data, nothing to show yet (one next action) and error with retry',
    path: '/partner/shop/numbers',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['shop'] },
      { name: 'staffdata', values: ['full', 'empty', 'error'] },
      { name: 'role', values: ['owner', 'staff'] },
      stress,
    ],
    checks: [...BASE_CHECKS],
    sweep: 8,
    note: `${API_NOTE} The page hook opens the section; the mocked API answers by role (owner: team, shop and ledger; staff: own row only, no shop money). Closing it with the same button is covered by the unit test; the toggle is a disclosure the Escape hook closes.`,
    realApi: true,
  },
  {
    code: 'API-SHOP-SLIP',
    page: 'Packing slip (/partner/shop/slip/{code}), real sign-in',
    component:
      'The printable A5 slip: order code and QR, items and quantities, PIN and area, first name and masked phone',
    path: '/partner/shop/slip/MD-RPR-2026-HND401-1',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['shop'] },
      { name: 'slip', values: ['one-item', 'many-items', 'unavailable', 'error'] },
      stress,
    ],
    checks: [...BASE_CHECKS],
    sweep: 8,
    note: `${API_NOTE} No prices and no street address by design (the API test asserts it); print layout is checked by hand with the browser's print preview.`,
    realApi: true,
  },
  {
    code: 'API-PARTNER-STATUS',
    page: 'Application status (/partners/status), real sign-in build',
    component: 'Reference + phone form for the public application status lookup (empty, with field errors)',
    path: '/partners/status',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['out'] },
      { name: 'form', values: ['empty', 'invalid'] },
      stress,
    ],
    checks: [...BASE_CHECKS],
    sweep: 6,
    note: `${API_NOTE} The one-time code and the result need a real phone, so they are covered by the API and unit tests.`,
    realApi: true,
  },

  // ─────────────── Admin → Partners → Shops (management, hours, warnings; specs 07, 08) ───────────────
  {
    code: 'API-ADM-SHOPS',
    page: 'Admin → Partners → Shops, real sign-in',
    component:
      'Shop list with status filter and one shop open: profile (hours), PIN codes, products, standing, warnings (pause prompt), access',
    path: '/admin/partners',
    scope: 'main',
    checks: [...BASE_CHECKS, 'dismiss'],
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['admin'] },
      { name: 'shops', values: ['none', 'one', 'many', 'mixed-status', 'error'] },
      {
        name: 'panel',
        values: ['closed', 'profile', 'coverage', 'products', 'standing', 'warnings', 'members'],
      },
      { name: 'warn', values: ['empty', 'issued', 'prompt', 'withdrawn'] },
      { name: 'form', values: ['clean', 'errors', 'filled'] },
      stress,
    ],
    valid: (r: Row) =>
      r.panel !== 'closed' ||
      ((r.warn === undefined || r.warn === 'empty') && (r.form === undefined || r.form === 'clean')),
    sweep: 16,
    note: API_NOTE,
    realApi: true,
  },

  // ─────────────── Admin → Orders: the reroute queue (spec 04) ───────────────
  {
    code: 'API-ADM-QUEUE',
    page: 'Admin → Orders (needs routing), real sign-in',
    component: 'Reroute queue card with the shop\'s give-up reason and the "gave this order up before" tag',
    path: '/admin/orders',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['admin'] },
      {
        name: 'queue',
        values: [
          'empty',
          'reason-line',
          'tag-on-suggestion',
          'both',
          'neither',
          'many',
          'closed-all',
          'error',
        ],
      },
      stress,
    ],
    checks: [...BASE_CHECKS, 'aligned'],
    align: TABLE_ALIGN,
    sweep: 12,
    note: API_NOTE,
    realApi: true,
  },

  // ─────────────── Admin → Errors (Sentry through the API; decision 2026-11-14) ───────────────
  {
    code: 'API-ADM-ERRORS',
    page: 'Admin → Errors, real sign-in',
    component: 'Sentry issues of the website and the API: not connected, none, many, one project down',
    path: '/admin/errors',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['admin'] },
      { name: 'errors', values: ['not-connected', 'none', 'issues', 'one-down', 'many-long', 'error'] },
    ],
    sweep: 12,
    note: API_NOTE,
    realApi: true,
  },

  // ─────────────── Admin → Usage & limits (founder 2026-11-26) ───────────────
  {
    code: 'API-ADM-USAGE',
    page: 'Admin → Usage & limits, real sign-in',
    component:
      'Bullet bars with warning and critical marks, 30-day sparklines, provider status, inline limit edit, alert settings; never checked, full, read-only, R2 not set up and Supabase failed, read error',
    path: '/admin/usage',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['admin'] },
      { name: 'usage', values: ['empty', 'full', 'readonly', 'mixed', 'error'] },
      stress,
    ],
    sweep: 10,
    note: API_NOTE,
    realApi: true,
  },

  // ─────────────── Admin → AI usage & cost (founder 2026-12-01) ───────────────
  {
    code: 'ADM-AICOST',
    page: 'Admin → AI usage & cost, real sign-in',
    component:
      'Today / week / month tiles, per-feature table with a period switch (today, week, month), 31-day bar chart with its table of values, assistant caps card with the Settings link, price-table footnote; loading, read error, no AI calls yet, with data',
    path: '/admin/ai_cost',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env80,
      { name: 'auth', values: ['admin'] },
      { name: 'aicost', values: ['loading', 'error', 'empty', 'data'] },
      { name: 'period', values: ['today', 'week', 'month'] },
      stress,
    ],
    sweep: 10,
    note: API_NOTE + ' Fixtures: api-mode/assistant-fixtures.ts.',
    realApi: true,
  },

  // ─────────────── Admin → Chatbot (founder 2026-12-01) ───────────────
  {
    code: 'ADM-CHATBOT',
    page: 'Admin → Chatbot, real sign-in',
    component:
      'Stat tiles; tabs Suggestions, Answers, Notes; suggestion cards (empty, list, auto-added), approve editor open, dismiss, stale-409 message; answer rows (list, search and topic filter, flagged badge, active switch, edit, add); notes (empty, list, add, edit)',
    path: '/admin/chatbot',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env80,
      { name: 'auth', values: ['admin'] },
      {
        name: 'chatbot',
        values: ['loading', 'error', 'suggestions-empty', 'suggestions', 'answers', 'flagged', 'notes'],
      },
      { name: 'editor', values: ['closed', 'approve', 'edit', 'add', 'stale'] },
      stress,
    ],
    sweep: 10,
    note: API_NOTE + ' Fixtures: api-mode/assistant-fixtures.ts (editor=stale answers 409).',
    realApi: true,
  },

  // ─────────────── Customer assistant panel (founder 2026-12-01; spec 21 assistant) ───────────────
  {
    code: 'ASSIST-PANEL',
    page: 'Any page, assistant panel, real sign-in',
    component:
      'Chat sheet (design 2026-12-02): open with the starter questions; answering (typing dots); free answer with the Quick answer tag and a link; model answer with result cards; hand-off with the WhatsApp button; capped for the day; error with Try again; thumbs voted',
    path: '/',
    scope: '[role="dialog"]',
    strategy: 'pairwise',
    params: [
      ...env80,
      {
        name: 'panel',
        values: [
          'open',
          'typing',
          'free-answer',
          'model-answer-cards',
          'handoff',
          'capped',
          'error',
          'voted',
        ],
      },
      stress,
    ],
    sweep: 8,
    note: API_NOTE + ' Fixtures: api-mode/assistant-fixtures.ts (POST /assistant/messages per panel state).',
    realApi: true,
  },

  // ─────────────── The first order offer, "Launch offer" (founder 2026-12-25) ───────────────
  {
    code: 'API-HOME-OFFER',
    page: 'Home (/), real data, the first order offer runs',
    component:
      'Offer block right below the hero: the Ustaad with the price tag (name, saving), the last day on a sticker, the minimum, one button to the shop, "Offer conditions" (closed)',
    path: '/',
    scope: '#first-order-offer',
    strategy: 'pairwise',
    params: [...env, authOutIn],
    checks: [...BASE_CHECKS, 'axe'],
    sweep: 10,
    note:
      API_NOTE +
      ' The page is the server’s, so its other states (off, last day, the longest names, over, an account that ordered before, a shop account) are driven and measured in e2e/first-order-offer.api.ts.',
    realApi: true,
  },

  {
    code: 'API-SHOP-OFFER',
    page: 'Shop (/shop), real data, the first order offer runs',
    component:
      'Offer band with the page title (beside it from 1024 px, under it on a phone): the Ustaad with the tag, name, saving, minimum and last day, one link to the offers page',
    path: '/shop',
    scope: '#shop-offer',
    strategy: 'pairwise',
    params: [...env, authOutIn],
    checks: [...BASE_CHECKS, 'axe'],
    note:
      API_NOTE +
      ' Its other states, the cart card (below, reached, empty, over) and the product line are driven in e2e/offer-shop-cart.api.ts.',
    realApi: true,
  },

  // ─────────────── Home welcome for a new account (founder 2026-12-02, Q-LAND-1) ───────────────
  {
    code: 'API-HOME-WELCOME',
    page: 'Home (/), real sign-in, an account just created on this device',
    component:
      'Welcome + verify-email reminder: fixed card above the assistant button, title with the name, the link sent to the email, one "Verify email" link and a close button; email not verified yet',
    path: '/',
    scope: '[data-welcome-reminder]',
    strategy: 'pairwise',
    params: [...env, { name: 'auth', values: ['customer'] }, stress],
    checks: [...BASE_CHECKS, 'axe'],
    sweep: 10,
    note:
      API_NOTE +
      ' Seeds the welcome mark (lib/auth/welcome-flag.ts) and a Firebase user whose email is not verified (api-mode/session.ts).',
    realApi: true,
  },

  // ─────────────── Admin → My Garage (2026-11-29) ───────────────
  {
    code: 'API-ADM-GARAGE',
    page: 'Admin → My Garage, real sign-in',
    component:
      'Owner flags, suspect odometer readings, parts catalogue and paper reminder days: rows with badges, the decision and edit panels; empty, full, read error',
    path: '/admin/garage',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['admin'] },
      { name: 'tab', values: ['flags', 'odometer', 'parts', 'papers'] },
      { name: 'garage', values: ['full', 'empty', 'error'] },
      { name: 'panel', values: ['closed', 'open'] },
      stress,
    ],
    sweep: 12,
    note: API_NOTE,
    realApi: true,
  },

  // ─────────────── Admin: Analytics, Coins, Reviews, Bulk quotes (2026-11-14/15) ───────────────
  {
    code: 'API-ADM-ANALYTICS',
    page: 'Admin → Analytics, real sign-in',
    component:
      'At a glance: five tabs and the dates in the header, four figures with their change, one chart, sections in the order of the data and one sentence for the empty ones; `young` = the live picture of 25 December (no order, 19 accounts), `before` = the page with the switch off',
    path: '/admin/analytics',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['admin'] },
      {
        name: 'analytics',
        values: ['empty', 'young', 'full', 'long-text', 'city-scoped', 'error', 'before'],
      },
    ],
    checks: [...BASE_CHECKS, 'aligned'],
    align: TABLE_ALIGN,
    sweep: 14,
    note: API_NOTE + ' Chart canvases are measured as boxes only.',
    realApi: true,
  },
  {
    code: 'API-ADM-WORKSHOPS',
    page: 'Admin → Analytics → Workshops, real sign-in',
    component:
      'Workshops tab: city note, totals with city medians, sortable table; no / one / two (no medians) / many workshops, a quiet one among them, a city-scoped staff member, a timeout',
    path: '/admin/analytics',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['admin'] },
      { name: 'wsa', values: ['empty', 'one', 'few', 'many', 'city-scoped', 'error'] },
      stress,
    ],
    checks: [...BASE_CHECKS, 'aligned'],
    align: TABLE_ALIGN,
    sweep: 14,
    note:
      API_NOTE +
      ' Long workshop names in the table and the narrow widths (320 to 1920) are the stress state.',
    realApi: true,
  },
  {
    code: 'API-ADM-GROWTH',
    page: 'Admin → Analytics → Growth, real sign-in',
    component:
      'Growth tab (founder 2026-12-01): range presets, day/week/month, CSV; tiles with what-to-improve hints, visitors and sign-ups charts, shopping and sign-up funnels with the worst step, device table, weekly cohorts (young and small cells), time metrics, sources, Mechanic Network; empty, roll-up not run yet, error',
    path: '/admin/analytics',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['admin'] },
      { name: 'growth', values: ['empty', 'full', 'young', 'error'] },
      { name: 'gran', values: ['day', 'week', 'month'] },
      stress,
    ],
    checks: [...BASE_CHECKS, 'aligned'],
    align: TABLE_ALIGN,
    sweep: 14,
    note:
      API_NOTE +
      ' Long numbers (stress) in the tiles and the cohort table at 320 to 1440 are the stress state; charts are measured as boxes only.',
    realApi: true,
  },
  {
    code: 'API-ADM-LINKS',
    page: 'Admin → Analytics → Links, real sign-in',
    component:
      'Links tab (founder 2026-12-24): totals with and without a link, the notes, "Links we give out" and "Our own messages" as tables (cards on phones), goal columns only with numbers, rare tags in the last row; empty with one way on, two links, every known link, a timeout',
    path: '/admin/analytics',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['admin'] },
      { name: 'links', values: ['empty', 'few', 'full', 'error'] },
      stress,
    ],
    checks: [...BASE_CHECKS, 'aligned'],
    align: TABLE_ALIGN,
    sweep: 14,
    note: API_NOTE + ' Long numbers and four 40-sign tags in one row (stress) at 320 to 1440.',
    realApi: true,
  },
  {
    code: 'API-ADM-WHATSAPP',
    page: 'Admin → Analytics → WhatsApp, real sign-in',
    component:
      'WhatsApp tab (founder 2026-12-25): figures of what we sent and what people wrote, our own team apart, two day charts, every message type by name (cards on phones), what became of the messages as bars, the people (full numbers for a super admin, masked for others, switched off, a failed load) with a filter and "Load more"; empty with one way on, few, all, a timeout',
    path: '/admin/analytics',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['admin'] },
      { name: 'whatsapp', values: ['empty', 'few', 'full', 'error'] },
      { name: 'people', values: ['full', 'masked', 'off', 'error'] },
      stress,
    ],
    checks: [...BASE_CHECKS, 'aligned'],
    align: TABLE_ALIGN,
    sweep: 14,
    note: API_NOTE + ' Eight-digit counts and long Hindi and English names (stress) at 320 to 1440.',
    realApi: true,
  },
  {
    code: 'API-ADM-CAMPAIGNS',
    page: 'Admin → Notifications → Campaigns, real sign-in',
    component:
      'WhatsApp campaigns (founder 2026-12-25), owners only: the list with counts and what the button brought; a new campaign as a form in the page; one campaign as a draft without its list, ready, sending, paused by itself, finished and ended, with its one main step, the message in both languages, the cost, the pace, why messages failed and what happened; empty with one way on, a failed load',
    path: '/admin/notifications?tab=campaigns',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['admin'] },
      {
        name: 'view',
        values: ['list', 'empty', 'error', 'new', 'draft', 'ready', 'sending', 'paused', 'done', 'stopped'],
      },
      stress,
    ],
    checks: [...BASE_CHECKS, 'aligned'],
    align: TABLE_ALIGN,
    sweep: 14,
    note: API_NOTE + ' Counts in the millions and an 80-sign name (stress) at 320 to 1440.',
    realApi: true,
  },
  {
    code: 'API-WS-PERFORMANCE',
    page: 'Workshop portal (/partner/workshop), real sign-in',
    component:
      'Performance section behind its button: own numbers beside the anonymised city median, no median below three workshops, nothing in the range, 90 days, a timeout, a staff account refused',
    path: '/partner/workshop/numbers',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['workshop'] },
      { name: 'perf', values: ['empty', 'full', 'no-median', 'ninety', 'error', 'staff'] },
      stress,
    ],
    sweep: 12,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-ADM-COINS',
    page: 'Admin → Coins, real sign-in',
    component: 'Coin activity list (earn, redeem, adjust, expire, restore), account look-up and adjust form',
    path: '/admin/coins',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['admin'] },
      { name: 'coins', values: ['none', 'few', 'many', 'long-text', 'error'] },
      { name: 'form', values: ['clean', 'errors', 'filled'] },
    ],
    sweep: 12,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-ADM-COUPONS',
    page: 'Admin → Coupons, real sign-in',
    component:
      'Coupon list (live, waiting for the shop, declined, paused, scheduled, ended, used up; MechDost- and shop-funded), new/edit form with field errors, pause with a reason',
    path: '/admin/coupons',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['admin'] },
      { name: 'coupons', values: ['none', 'few', 'many', 'paused', 'waiting-shop', 'error'] },
      { name: 'form', values: ['closed', 'new', 'errors'] },
      // 2026-11-16: the usage report panel on a coupon (orders, uses, discount, days) and its empty state.
      { name: 'usage', values: ['closed', 'open', 'empty'] },
      stress,
    ],
    checks: [...BASE_CHECKS, 'aligned'],
    align: [{ items: 'main section ul > li' }],
    sweep: 14,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-PDP-GALLERY',
    page: 'Product page (/shop/[slug]), real catalogue',
    component:
      'Photo gallery: none (the category placeholder) / 1 / 2 / 6 photos with very long descriptions, thumbnails, arrows and counter, the full view closed or open; pictures that load or all refused (broken: each falls back to the placeholder in the same frame)',
    path: (r) => `/shop/audit-product-${String(['none', 'one', 'two', 'many'].indexOf(String(r.photos)))}`,
    scope: '[data-product-media]',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'photos', values: ['none', 'one', 'two', 'many'] },
      { name: 'viewer', values: ['closed', 'open'] },
      // Placeholders 2026-12-02: every picture request answered 404 ("broken image").
      { name: 'picture', values: ['ok', 'broken'] },
      stress,
    ],
    checks: [...BASE_CHECKS, 'dismiss'],
    sweep: 10,
    note: API_NOTE,
    realApi: true,
  },
  {
    // Founder 2026-12-15: the "Price history" link under the price, the "Lowest price in the last 30 days" line and the
    // panel (bottom sheet on phones, dialog on computers). One audit product per history shape (cycle of five).
    code: 'API-PDP-PRICE-HISTORY',
    page: 'Product page (/shop/[slug]), real catalogue',
    component:
      'Price history: link and "Lowest price in the last 30 days" line (dropped to the lowest / never changed / recorded under 30 days / a rise / no records, so no link); the panel closed or open (sentence, 30/90 days, stepped line, lowest and highest, list of changes), 30 or 90 days',
    path: (r) =>
      `/shop/audit-product-${String(['drop', 'same', 'new', 'up', 'none'].indexOf(String(r.history)))}`,
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'history', values: ['drop', 'same', 'new', 'up', 'none'] },
      { name: 'panel', values: ['closed', 'open'] },
      { name: 'range', values: ['30', '90'] },
      stress,
    ],
    checks: [...BASE_CHECKS, 'dismiss'],
    sweep: 10,
    note: API_NOTE,
    realApi: true,
  },
  {
    // Founder 2026-12-02: "we need a good placeholder for items with no images". Cards with and without a photo and of
    // several categories (the icon follows the category code), the photos loading or all refused (broken image).
    code: 'API-SHOP-PICTURES',
    page: 'Shop (/shop), real catalogue',
    component:
      'Product cards: photo / no photo (category placeholder: oil, tyre, battery, filter, care, part) / broken photo (placeholder in the same 4:3 frame, no broken-image icon)',
    path: '/shop?q=audit-pictures',
    scope: 'main',
    strategy: 'pairwise',
    params: [...env, { name: 'picture', values: ['ok', 'broken'] }, stress],
    checks: [...BASE_CHECKS, 'aligned', 'offphoto'],
    align: [{ items: 'main article' }],
    sweep: 10,
    note: API_NOTE,
    realApi: true,
  },

  {
    // Blind spot found 2026-12-01 (founder, iPhone: the +91 box taller than the number input): the real sign-in
    // steps were never in the audit. Signed out; the paired-align check fails a prefix box that differs in height.
    code: 'API-LOGIN-FLOW',
    page: 'Sign in, sign up and forgot password, real sign-in',
    component: 'Sign-in (phone or email), sign-up phone step, forgot-password choice, by phone and by email',
    path: '/login',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['out'] },
      { name: 'step', values: ['signin', 'signup-phone', 'forgot', 'forgot-phone', 'forgot-email'] },
    ],
    checks: [...BASE_CHECKS, 'axe'],
    sweep: 10,
    note: API_NOTE,
    realApi: true,
  },
  {
    // Founder 2026-12-23: a signed-out buyer is asked to sign in or create an account before any field. The demo takes guest
    // orders, so only the real build has this step (its flows: `e2e/checkout-sign-in.api.ts`).
    code: 'API-CHK-SIGN-IN',
    page: 'Checkout (/checkout), signed out, real sign-in',
    component: 'Sign-in step before the form: Create account (primary), Sign in, what stays saved',
    path: '/checkout',
    scope: 'main',
    strategy: 'pairwise',
    params: [...env, { name: 'auth', values: ['out'] }, { name: 'cart', values: ['c1', 'mixed', 'max'] }],
    checks: [...BASE_CHECKS, 'axe'],
    sweep: 10,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-WISHLIST',
    page: 'Account → Wishlist, real sign-in',
    component:
      'Saved products (with a photo, without one = the part placeholder, a broken photo = the same placeholder; long names), the filled heart that replaces the bin, the "Removed" bar with Undo after a removal (one row slid away), empty state with one next step, failed load with retry, a full list (100); a shop or staff account sees the same page without the customer sections',
    path: '/account/wishlist',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['customer', 'shop', 'admin'] },
      { name: 'list', values: ['items', 'empty', 'error', 'full'] },
      // `removed`: the first heart is pressed, so the row has slid away and the Undo bar is open (2026-12-15).
      { name: 'bar', values: ['none', 'removed'] },
      // Placeholders 2026-12-02: items alternate photo / no photo; broken = every photo refused (falls back).
      { name: 'picture', values: ['ok', 'broken'] },
      stress,
    ],
    checks: [...BASE_CHECKS, 'aligned'],
    align: [{ items: 'main section ul > li' }],
    sweep: 10,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-ADM-PHOTOS',
    page: 'Admin → Catalogue, real sign-in',
    component:
      'Photos waiting for approval (shop name, preview, approve / refuse with a reason), empty queue, and the card staying out of the way when the API says no access',
    path: '/admin/catalogue',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['admin'] },
      { name: 'queue', values: ['items', 'empty', 'forbidden'] },
      stress,
    ],
    sweep: 8,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-ADM-REVIEWS',
    page: 'Admin → Reviews, real sign-in',
    component: 'Review moderation queue: pending / approved / hidden, long text, hide reasons',
    path: '/admin/reviews',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['admin'] },
      { name: 'reviews', values: ['none', 'pending', 'many', 'long-text', 'error'] },
    ],
    sweep: 12,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-ADM-QUOTES',
    page: 'Admin → Bulk quotes, real sign-in',
    component:
      'Quote desk: queue views, every quote status, offer and order chips; the closed list and a closed quote opened (withdrawn: message shown, no reply box, no offer builder, no withdraw)',
    path: '/admin/quotes',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['admin'] },
      { name: 'quotes', values: ['none', 'one', 'mixed', 'closed', 'error'] },
    ],
    sweep: 12,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-RSA-CLOSED',
    page: 'Roadside request (/roadside/{code}), real sign-in',
    component:
      'Roadside tracking of a closed request (closed-state sweep 2026-12-01): done and paid, cancelled with the advance refund waiting, cancelled with the refund back, cancelled before the advance was paid (no refund promised); no steps, no arrival code, "Ask again" as the one link. The workshop panel and the dispatch queue list active requests only, so a closed one has no card there',
    path: '/roadside/RSA-RPR-2026-DEMO10',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['customer'] },
      { name: 'rsa', values: ['completed', 'cancelled_paid', 'cancelled_refunded', 'cancelled_unpaid'] },
    ],
    sweep: 12,
    note: API_NOTE,
    realApi: true,
  },

  {
    code: 'API-QUOTE-THREAD',
    page: 'Bulk quote thread, real sign-in',
    component:
      'Quote thread: offer card with the payment choice, "Pay now" on an unpaid online order, a paid order, photos and "Seen" on messages, every closed state (declined, expired, withdrawn with the team message; chat closed, no offer buttons), failed load with retry',
    path: '/quotes/QT-RPR-2026-HND901',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['customer'] },
      {
        name: 'thread',
        values: [
          'offered',
          'accepted_unpaid',
          'accepted_paid',
          'photos_seen',
          'declined',
          'expired',
          'withdrawn',
          'error',
        ],
      },
    ],
    sweep: 12,
    note: API_NOTE,
    realApi: true,
  },

  // ─────────────── Admin → Content: trust lines (design 2026-11-15) ───────────────
  {
    code: 'API-ADM-CONTENT',
    page: 'Admin → Content, real sign-in',
    component:
      'Trust lines editor: eight lines in English and Hindi, default, long wording, hidden with "-", load error',
    path: '/admin/content',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['admin'] },
      { name: 'content', values: ['default', 'long', 'hidden', 'error'] },
    ],
    sweep: 10,
    note: API_NOTE,
    realApi: true,
  },

  // ─────────────── Admin configuration (design 2026-11-15 items 5 to 8) ───────────────
  {
    code: 'API-ADM-POLICIES',
    page: 'Admin → Content → Policy pages, real sign-in',
    component:
      'Policy page editor: policy and language pickers, sections form, preview, version history with restore, nothing published, a draft waiting, load error',
    path: '/admin/content',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['admin'] },
      { name: 'policies', values: ['none', 'published', 'draft', 'error'] },
      { name: 'form', values: ['closed', 'preview', 'restore-ask'] },
      stress,
    ],
    sweep: 14,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-ADM-LAYOUT',
    page: 'Admin → Home layout, real sign-in',
    component:
      'Home layout editor on the API: section order and visibility, category tiles with their icon tile and icon picker (no emoji, 2026-12-02), map default, city picker; default, saved layout (one picked icon), load error',
    path: '/admin/layout',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['admin'] },
      { name: 'layout', values: ['default', 'custom', 'error'] },
    ],
    sweep: 8,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-ADM-SIDE',
    page: 'Admin frame → the side menu open, folded to a rail, and a group’s panel (founder 2026-12-26)',
    component:
      'The fold button at the top of the side menu; folded: a rail of icons with counts, the open page’s group by colour, the panel beside it, the open part named in the header',
    path: '/admin/orders',
    // The side menu (its panel stands in it) and the header, where the open part is named while the menu is folded. What
    // each state has to show is waited for by `prepare`, so an absent rail or panel cannot pass for a judged one.
    scope: '[data-scroll="sidebar"], [data-admin-header]',
    strategy: 'pairwise',
    params: [
      { name: 'width', values: [1024, 1280, 1440, 1920] },
      theme,
      locale,
      { name: 'auth', values: ['admin'] },
      { name: 'side', values: ['open', 'folded', 'panel'] },
    ],
    sweep: 8,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-ADM-SETTINGS-HOME',
    page: 'Admin → Settings without a category: the list of categories, real sign-in',
    component: 'The categories under their four areas in two columns (one on phones), and the search box',
    path: '/admin/settings',
    scope: 'main',
    strategy: 'pairwise',
    params: [...env, { name: 'auth', values: ['admin'] }],
    sweep: 6,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-ADM-SETTINGS',
    page: 'Admin → Settings, categories, search and the save bar, real sign-in',
    component:
      'One category at a time (its name opens the others), the search box with results or none, an unsaved edit with the sticky save bar, an invalid value, the confirm step for a risky change (cash on delivery off)',
    path: '/admin/settings?cat=orders',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['admin'] },
      { name: 'edit', values: ['clean', 'dirty', 'invalid', 'search', 'nomatch', 'confirm'] },
      stress,
    ],
    sweep: 10,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-ADM-SETTINGS-CITY',
    page: 'Admin → Settings → a category that can differ by city, real sign-in',
    component:
      '"Applies to" (all cities, inherited, overridden with its reset) on the rows of Orders and delivery',
    path: '/admin/settings?cat=orders',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['admin'] },
      { name: 'city', values: ['all', 'inherited', 'overridden'] },
    ],
    sweep: 8,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-ADM-COMPANY',
    page: 'Admin → Settings → City values and company details, real sign-in',
    component: 'The company details form (empty, filled, long text, load error)',
    // Company details are in the "Store and company" category (design 2026-11-24).
    path: '/admin/settings?cat=store',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['admin'] },
      { name: 'company', values: ['empty', 'filled', 'long', 'error'] },
    ],
    sweep: 12,
    note: API_NOTE,
    realApi: true,
  },

  // ─────────────── Admin people screens (design 2026-11-15): staff, customers, audit log ───────────────
  {
    code: 'API-ADM-ACCOUNT',
    page: 'Admin → My account, real sign-in (founder 2026-12-08)',
    component:
      'The staff member’s own profile (name, language, email with its verified or not-verified line and the verify card, phone read-only with the staff-code note), "Your access" (roles with a city chip or All cities, since date, none, load error with retry; latest and previous staff sign-in, none; "Not you?" to Sign out of all devices), Security without the deletion request, Where you’re signed in, the notification choices link; My account in the side bar',
    path: '/admin/account',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['admin'] },
      { name: 'access', values: ['several', 'all-cities', 'none', 'error'] },
      { name: 'signins', values: ['two', 'first', 'none'] },
      { name: 'email', values: ['verified', 'unverified'] },
      { name: 'devices', values: ['several', 'this-only'] },
      stress,
    ],
    sweep: 8,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-ADM-STAFF',
    page: 'Admin → Staff, real sign-in',
    component:
      'Staff and roles: member cards (roles, city, last sign-in, phone-code state), give-a-role form, remove-with-reason, empty, load error',
    path: '/admin/staff',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['admin'] },
      { name: 'staff', values: ['several', 'empty', 'self-only', 'phone-missing', 'error'] },
      { name: 'form', values: ['closed', 'give', 'give-error', 'remove'] },
      stress,
    ],
    sweep: 14,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-ADM-CUSTOMERS',
    page: 'Admin → Customers, real sign-in',
    component:
      'The newest accounts before a search (some, none, not loaded), customer search (results, none, error) and the customer view (masked, unmasked, sections hidden for the role) with blocks',
    path: '/admin/customers',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['admin'] },
      {
        name: 'customers',
        values: [
          'newest',
          'nobody',
          'listerror',
          'results',
          'none',
          'error',
          'masked',
          'unmasked',
          'sections-hidden',
        ],
      },
      { name: 'form', values: ['clean', 'open'] },
      stress,
    ],
    sweep: 14,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-ADM-SIGNUPS',
    page: 'Admin → Customers → Unfinished sign-ups, real sign-in',
    component:
      'Who asked for a sign-in code and did not get in: both lists, every failure in words, a masked number, marks; loading, empty, load error; the mark form (open, incomplete, refused, someone was faster)',
    path: '/admin/customers?tab=signups',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['admin'] },
      { name: 'signups', values: ['list', 'all', 'empty', 'error', 'loading'] },
      { name: 'form', values: ['closed', 'open', 'errors', 'failed', 'taken'] },
      stress,
    ],
    checks: [...BASE_CHECKS, 'axe'],
    sweep: 14,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-ADM-AUDIT',
    page: 'Admin → Audit log, real sign-in',
    component: 'Audit log: filters, entries (closed and open with before/after), more, empty, load error',
    path: '/admin/audit',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['admin'] },
      { name: 'audit', values: ['rows', 'empty', 'error', 'more'] },
      { name: 'form', values: ['closed', 'open'] },
      stress,
    ],
    sweep: 12,
    note: API_NOTE,
    realApi: true,
  },

  {
    code: 'API-ADM-EXPORTS',
    page: 'Admin → Exports, real sign-in',
    component:
      'CSV exports: the form (dataset, city, dates), customers with masked or open contacts, done, empty file, too many rows, expired link, range over 180 days, nothing allowed, load error',
    path: '/admin/exports',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['admin'] },
      {
        name: 'exports',
        values: [
          'form',
          'customers-masked',
          'customers-open',
          'done',
          'done-empty',
          'error-large',
          'error-link',
          'range-error',
          'none',
          'load-error',
        ],
      },
      stress,
    ],
    sweep: 14,
    note: API_NOTE,
    realApi: true,
  },

  // ─────────────── Admin scroll geometry (design 2026-11-24) ───────────────
  {
    code: 'API-ADM-SCROLL',
    page: 'Admin console, real sign-in',
    component:
      'Scroll geometry: the page is the only vertical scroller, the side bar stays in view under the header after scrolling, never two tall columns stuck (overview, orders, catalogue, customers, settings, audit log)',
    path: (r) => adminPath(String(r.section)),
    scope: 'main',
    strategy: 'cross',
    cross: ['width', 'section'],
    params: [
      { name: 'width', values: [390, 1024, 1280, 1440, 1920] },
      { name: 'section', values: ['overview', 'orders', 'catalogue', 'customers', 'settings', 'audit'] },
      theme,
      locale,
      { name: 'auth', values: ['admin'] },
    ],
    checks: ['present', 'scroll', 'hscroll', 'console'],
    note: `${API_NOTE} Every section is answered from its own row's mocks, as in API-NAV-ADMIN.`,
    realApi: true,
  },

  // ─────────────── Admin page pattern (design 2026-11-25, admin round 2) ───────────────
  {
    code: 'API-ADM-HEADER',
    page: 'Admin console, real sign-in',
    component:
      'Page pattern: one header per section (title = side bar item, one-line description, primary action on the right), status badges, empty states, table boxes; 320 to 1920 px, both themes, English and Hindi',
    path: (r) => adminPath(String(r.section)),
    scope: 'main',
    strategy: 'pairwise',
    params: [
      { name: 'width', values: [320, 390, 768, 1024, 1280, 1440, 1920] },
      { name: 'section', values: [...REAL_ADMIN_SECTIONS] },
      theme,
      locale,
      { name: 'auth', values: ['admin'] },
    ],
    checks: ['present', 'adminhead', 'hscroll', 'console'],
    note: `${API_NOTE} Every section is answered from its own row's mocks, as in API-NAV-ADMIN.`,
    realApi: true,
  },

  // Item 4 of the admin-b-rest round (2026-12-14): every declared part opens from its address and passes the full rule set.
  {
    code: 'API-ADM-TABS',
    page: 'Admin console, every part (?tab=), real sign-in',
    component:
      'Each part of each section opened from its own address: header, parts row, filter bar, table or form',
    path: (r) => `/admin/${String(r.part).replace('/', '?tab=')}`,
    scope: 'main',
    strategy: 'cross',
    params: [
      { name: 'width', values: [390, 1280, 1366] },
      { name: 'part', values: [...ADMIN_PARTS] },
      { name: 'theme', values: ['light'] },
      { name: 'locale', values: ['en'] },
      { name: 'auth', values: ['admin'] },
    ],
    checks: ['present', 'adminhead', 'hscroll', 'console'],
    note: `${API_NOTE} Every section is answered from its own row's mocks, as in API-NAV-ADMIN.`,
    realApi: true,
  },

  // Founder 2026-12-13: "properly scrutinize the admin pages": the other staff roles see a different side bar and may be
  // sent away from a section; every role gets the full rule set on the sections it uses most, at laptop and phone size.
  // Release check 2026-12-15: the approved Home in real sign-in (it had been the old count tiles): loading, all clear, busy,
  // a failed first load (never "all clear"), a failed feed (the rows stay), and every staff role's own queues.
  {
    code: 'API-ADM-HOME',
    page: 'Admin Home, real sign-in',
    component:
      'Home: today’s figures with their seven days, ranked waiting rows (two columns from 1024 px), work feed, in progress and workspaces; states loading, empty, busy, seven kinds, only an application, failed, feed failed, days failed, and the Home before (switch off); all eight staff roles with their real permissions; 390, 768, 1024 and 1366 px, both themes, English and Hindi',
    path: () => '/admin',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      { name: 'width', values: [390, 768, 1024, 1280, 1366] },
      {
        name: 'home',
        values: [
          'loading',
          'empty',
          'busy',
          'failed',
          'feedfailed',
          // 2026-12-25: seven kinds of work (the fold is measured with them), one kind only (never "all clear"), the
          // days before today missing, and the switch `ui.admin_home_today` off.
          'seven',
          'onlyapps',
          'daysfailed',
          'before',
        ],
      },
      {
        name: 'staffrole',
        values: [
          'super_admin',
          'ops_manager',
          'support_agent',
          'finance',
          'city_manager',
          'catalogue_manager',
          'marketing',
          'community_manager',
        ],
      },
      theme,
      locale,
      { name: 'auth', values: ['admin'] },
    ],
    checks: [...BASE_CHECKS, 'adminhead'],
    sweep: 6,
    note: `${API_NOTE} Overview and feed are answered per role (a queue the role cannot read is null); \`loading\` holds both answers back.`,
    realApi: true,
  },

  {
    code: 'API-ADM-ROLES',
    page: 'Admin console, real sign-in',
    component:
      'Staff roles (all seven: super admin, ops manager, support agent, finance, city manager, catalogue manager, marketing): side bar and the sections each may open; all rules, 390 and 1366 px, both themes, English and Hindi',
    path: (r) => adminPath(String(r.section)),
    scope: 'main',
    strategy: 'pairwise',
    params: [
      { name: 'width', values: [390, 1366] },
      { name: 'section', values: ['overview', 'orders', 'support', 'refunds', 'catalogue', 'settings'] },
      {
        name: 'staffrole',
        values: [
          'super_admin',
          'ops_manager',
          'support_agent',
          'finance',
          'city_manager',
          'catalogue_manager',
          'marketing',
        ],
      },
      theme,
      locale,
      { name: 'auth', values: ['admin'] },
    ],
    checks: [...BASE_CHECKS, 'adminhead'],
    sweep: 6,
    note: `${API_NOTE} Every section is answered from its own row's mocks, as in API-NAV-ADMIN; a section the role may not open shows the role's landing page.`,
    realApi: true,
  },

  // Founder 2026-12-02: a staff member whose staff session ended sees one calm card, never "Apply as a mechanic".
  {
    code: 'API-STAFF-MENU',
    page: 'Account menu, staff session expired',
    component:
      'Account menu of a staff member whose staff session ended: the portal row reads "Sign in again for staff access" (one action), no customer rows',
    path: '/',
    scope: 'header [role="menu"]',
    strategy: 'pairwise',
    params: [
      { name: 'width', values: [320, 390, 1440] },
      theme,
      locale,
      { name: 'auth', values: ['admin'] },
      { name: 'staff', values: ['expired'] },
    ],
    checks: [...BASE_CHECKS, 'axe'],
    sweep: 4,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-STAFF-ADMIN',
    page: 'Admin console, staff session expired',
    component:
      'Admin page of a staff member whose staff session ended: one card "Staff sign-in needed" with one Sign in again button instead of error boxes',
    path: '/admin',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      { name: 'width', values: [320, 390, 1440] },
      theme,
      locale,
      { name: 'auth', values: ['admin'] },
      { name: 'staff', values: ['expired'] },
      stress,
    ],
    checks: [...BASE_CHECKS, 'axe'],
    sweep: 4,
    note: API_NOTE,
    realApi: true,
  },

  // ─────────────── Navigation in a real-sign-in build ───────────────
  {
    code: 'API-NAV-ADMIN',
    page: 'Navigation, real sign-in',
    component:
      'The side tree of the admin on a laptop, on every section: Home and the open group, one current item, every item of the group opens its screen (walk)',
    path: (r) => adminPath(String(r.section)),
    // The bar above the page went on 2026-12-13; until 2026-12-25 this row still looked for it.
    scope: '[data-admin-shell] aside nav',
    strategy: 'cross',
    cross: ['width', 'section'],
    params: [
      { name: 'width', values: [1024, 1366, 1920] },
      { name: 'section', values: REAL_ADMIN_SECTIONS },
      theme,
      locale,
      { name: 'auth', values: ['admin'] },
      walk,
    ],
    checks: NAV,
    nav: 'bar',
    sweep: 6,
    core: undefined,
    note: `${API_NOTE} Every screen the bar walks to is answered from its own section row mocks (batch 3c-3).`,
    realApi: true,
  },
  {
    code: 'API-NAV-ACCOUNT',
    page: 'Navigation, real sign-in',
    component: 'Account section bar in a real-sign-in build: current item, scroll, walk',
    path: (r) => accountPath(String(r.section)),
    scope: 'main nav.overflow-x-auto',
    strategy: 'cross',
    cross: ['width', 'section'],
    params: [
      { name: 'width', values: WIDTHS },
      { name: 'section', values: REAL_ACCOUNT_SECTIONS },
      theme,
      locale,
      { name: 'auth', values: ['customer'] },
      walk,
    ],
    checks: NAV,
    nav: 'bar',
    sweep: 6,
    note: API_NOTE,
    realApi: true,
  },
  // ─────────────── Ustaad Network identity (spec 23 § 4 flows 1, 2, 15; § 4a) ───────────────
  // Founder 2026-12-01 (regression): skills, experience and area are selected, never typed.
  {
    code: 'API-MECHANIC-APPLY',
    page: 'Apply as a mechanic (/partners/apply/mechanic), signed in',
    component:
      'Name; vehicle-type and kind-of-work chips (at least one of each); years chosen from a list 0-60; base area chosen from the city PIN list (typed PIN field when the list cannot load); travel radius 2/5/10/20 km; optional short note (no phone numbers); consent. Errors inline, first one focused; no free-text box for skills or experience',
    path: '/partners/apply/mechanic',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['customer'] },
      { name: 'form', values: ['empty', 'filled', 'errors'] },
      { name: 'pins', values: ['list', 'down'] },
      stress,
    ],
    sweep: 8,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-USTAAD-JOIN',
    page: 'Ustaad join (/ustaad/join; the same flow on /partners/apply/mechanic while access is open)',
    component:
      'Five-step join: who are you, what you fix, details, how to verify, choices (one required consent); errors focused',
    path: '/ustaad/join',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['out', 'customer'] },
      // Founder ruling 2026-11-30: only workshops (owner, staff) and approved mechanics may join.
      { name: 'link', values: ['eligible', 'not-eligible'] },
      { name: 'step', values: ['1', '2', '3', '4', '5'] },
      { name: 'form', values: ['clean', 'errors'] },
      stress,
    ],
    sweep: 10,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-USTAAD-WELCOME',
    page: 'Ustaad first-time guide (/ustaad/welcome)',
    component:
      'Guide cards with Listen (staff recording or speech), Next / Back / Skip, the last card, reduced motion',
    path: '/ustaad/welcome',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['customer'] },
      { name: 'tutorial', values: ['first', 'middle', 'last', 'no-recording', 'error'] },
      stress,
    ],
    sweep: 8,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-USTAAD-ME',
    page: 'Ustaad my card (/ustaad/me)',
    component:
      'Navy ID card (metal rank plate opening the level sheet, verified, counts inside the card, specialities, WhatsApp card), helped-this-week count, next level with the emblem ladder (steel → enamel, "You") and filling meters, medal case (bronze/silver/gold, not-yet outlines with progress), the full-screen moment (level up + new medal), My choices (segmented control, switches), help replay; two columns from 1024 px',
    path: '/ustaad/me',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['customer'] },
      { name: 'card', values: ['chhotu', 'pending', 'pakka', 'master', 'no-badges', 'moment', 'error'] },
      // Optional profile photo (2026-12-01): initials + Add a photo / photo + Change and Remove / switched off by admin.
      { name: 'photo', values: ['none', 'set', 'off'] },
      stress,
    ],
    sweep: 10,
    note: API_NOTE,
    realApi: true,
  },
  // Mechanic Network theme switch (founder 2026-12-01): the "Dark mode" row in My choices (all widths) and the header
  // icon button (from 480 px); pressing flips html[data-theme] and back, with no reload.
  {
    code: 'API-USTAAD-THEME',
    page: 'Ustaad my card (/ustaad/me)',
    component:
      'My choices theme row: a switch, 44 px row, inside the card; pressing flips the theme and back',
    path: '/ustaad/me',
    scope: '[data-track="ustaad_theme_toggle"]',
    strategy: 'pairwise',
    params: [
      { name: 'width', values: [320, 390, 1280] },
      theme,
      locale,
      { name: 'auth', values: ['customer'] },
      { name: 'card', values: ['chhotu'] },
      { name: 'action', values: ['theme-toggle'] },
    ],
    sweep: 6,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-USTAAD-PARTNERS-STATUS',
    page: 'Partner status (/partners/status), signed-in member',
    component:
      'Verification progress: asked → proof → MechDost review → verified, or the reason; nothing for non-members',
    path: '/partners/status',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['customer'] },
      { name: 'verify', values: ['none', 'asked', 'proof', 'review', 'verified', 'rejected'] },
    ],
    sweep: 6,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-USTAAD-ATTEST',
    page: 'Garage owner confirms a mechanic (/ustaad-attest/[token]), signed out',
    component:
      'One question and two answers; confirm form (GSTIN/Udyam, use my location, security check), decline, done; one message for unknown, used and expired links',
    path: '/ustaad-attest/0000000000000000000000000000000000000000000000000000000000000000',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['out'] },
      {
        name: 'attest',
        values: ['loading', 'gone', 'ask', 'confirm-errors', 'location-denied', 'decline', 'done'],
      },
      stress,
    ],
    checks: [...BASE_CHECKS, 'axe'],
    sweep: 8,
    note: API_NOTE,
    realApi: true,
  },
  // Workstream D web (feed + social, 2026-11-26): fixtures for these rows are owed (Q-U-DW3).
  {
    code: 'API-USTAAD-FEED',
    page: 'Ustaad home feed (/ustaad, ?tab=following)',
    component:
      'Story ring, post cards of every kind (photos, voice, video, text, poll, link, fix log, tip, before/after), like/save/share/comment/⋯, the Sponsored card, Show more, 410 snapshot refresh, empty states; redesign 2026-11-30: Izzat chip, waiting-question card (Answer / Not my line), Ask and Jobs tile counts, desktop right rail (waiting question, jobs, trending tags); phone trending-tags strip above the feed; photo mosaic (1 / 2 / 3 / +N tiles, each opens the viewer at that photo)',
    path: '/ustaad',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['customer'] },
      { name: 'tab', values: ['for_you', 'following'] },
      // `pinned` (founder 2026-12-02): a "Pinned by MechDost" + "Featured" card and a "Featured" card; the member
      // session never calls a staff route (an unmocked /admin call fails the case: role-leak guard).
      {
        name: 'feed',
        // `not-member` = one join card for the whole Home; `staff` = staff without a membership: one staff card
        // (community console), never "Join now", never repeated per section (founder 2026-12-03).
        values: [
          'loading',
          'empty',
          'kinds',
          'pinned',
          'held-own',
          'expired',
          'error',
          'not-member',
          'staff',
        ],
      },
      { name: 'counts', values: ['shown', 'hidden'] },
      { name: 'promo', values: ['none', 'served', 'hidden'] },
      // Home redesign (2026-11-30): the waiting-question card (one question near me, or the empty card).
      { name: 'waiting', values: ['none', 'one'] },
      // Photo mosaic (founder decision 2026-11-30): 1 full width, 2 side by side, 3 = large + two stacked, 6 = "+3".
      { name: 'photos', values: ['one', 'two', 'three', 'six-more'] },
      // Authors with their optional profile photo (2026-12-01) or the initials.
      { name: 'photo', values: ['none', 'set'] },
      // Trending tags strip (phone) and rail card (desktop), 2026-11-30.
      { name: 'trending', values: ['some', 'none'] },
      stress,
    ],
    checks: [...BASE_CHECKS, 'axe'],
    sweep: 10,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-USTAAD-POST-SHEETS',
    page: 'Ustaad post sheets (comments, ⋯ menu, report, block/delete confirm, full-screen photo viewer, in-app PDF viewer) on /ustaad/p/[id]',
    component:
      'Replies sheet (redesign 2026-11-30: grab handle, rail, rank tags, pinned "Reply as" composer with photo and hold-to-talk mic; a right-side panel from 1024 px) with one level of replies; ⋯ menu (copy link, report, hide, mute, block, delete own); report reasons with the pick-a-reason error; held comment note',
    path: '/ustaad/p/00000000-0000-7000-8000-000000000001',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['customer'] },
      { name: 'post', values: ['mine', 'other', 'held', 'gone'] },
      {
        name: 'sheet',
        values: [
          'none',
          'comments',
          'comments-voice',
          'menu',
          'report',
          'report-error',
          'block',
          'delete',
          'edit',
          'photo',
          'pdf',
        ],
      },
      stress,
    ],
    checks: [...BASE_CHECKS, 'axe'],
    sweep: 10,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-USTAAD-STAFF-SHEET',
    page: 'Staff tools inside the network (founder 2026-12-02; spec 23 § 21-ST): post ⋯ sheet, comment, profile More',
    component:
      'Staff view pill in the header; "Staff tools" row in the post ⋯ sheet and in the profile More sheet, the inline Staff tools disclosure on a comment in the replies sheet; the staff panel (open-report count, Keep / Remove / Warn / Restrict / Ban choices, reason, note, Pin / Feature, Open in Admin). As a member the same steps show no staff element (role leak, the case fails)',
    path: (r) =>
      r.surface === 'profile' ? '/ustaad/u/somebody' : '/ustaad/p/00000000-0000-7000-8000-000000000001',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['admin', 'customer'] },
      { name: 'surface', values: ['post-menu', 'comment', 'profile'] },
      stress,
    ],
    checks: [...BASE_CHECKS, 'axe'],
    sweep: 10,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-USTAAD-STAFF-READ',
    page: 'Read-only staff view of the network (founder 2026-12-03, Q-U-STAFF1; spec 23 § 21-SV): Home feed, a post, a profile',
    component:
      'Staff without a membership (ustaad:read / ustaad:moderate): the real Home, post and profile under the one "Staff view, read only" note; no Create / Me tabs, no Izzat chip or Messages in the header, no ask card, Following tab, Add story, like / Kaam ka / save / share or reply composer; the post ⋯ sheet holds only Staff tools; a profile offers Staff tools as its one action; the staff panel with a decision picked (reason, note, consequence, confirm). Any member write or own-list call would be an unmocked call (the client refuses it first), so the case fails',
    path: (r) =>
      r.surface === 'profile'
        ? '/ustaad/u/somebody'
        : r.surface === 'feed'
          ? '/ustaad'
          : '/ustaad/p/00000000-0000-7000-8000-000000000001',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['admin'] },
      { name: 'surface', values: ['feed', 'post-menu', 'comment', 'profile'] },
      stress,
    ],
    checks: [...BASE_CHECKS, 'axe'],
    sweep: 10,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-USTAAD-CREATE',
    page: 'Ustaad composer (/ustaad/create, ?story=1)',
    component:
      'Kind tiles and quick start (voice first: Speak a full-width accent tile above Take photo / Video), Speak to type (56 px) beside the text box (through Sarvam AI when the server has the key: recording with a 30 s countdown, sending, words added with a left-today line only when 3 or fewer, too short, microphone blocked, daily limit, site full, failed; otherwise the phone speech service), recorder / photos (up to the live admin limit, before-after roles) / video / PDF / poll / link, smart correction, tag picker (max 5), upload progress, posted and held notes, API errors in words',
    path: (r) => (r.mode === 'story' ? '/ustaad/create?story=1' : '/ustaad/create'),
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['customer'] },
      { name: 'mode', values: ['post', 'story'] },
      {
        name: 'kind',
        values: [
          'none',
          'voice',
          'photo',
          'video',
          'text',
          'poll',
          'link',
          'document',
          'fix_log',
          'tip',
          'before_after',
        ],
      },
      {
        name: 'result',
        values: ['idle', 'uploading', 'posted', 'held', 'daily-cap', 'links-locked', 'tag-unknown'],
      },
      stress,
    ],
    checks: [...BASE_CHECKS, 'axe'],
    sweep: 12,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-USTAAD-STORY-VIEWER',
    page: 'Ustaad story viewer (from the ring on /ustaad)',
    component:
      'Full-screen viewer: progress steps, Auto next switch (a played voice or video moves on; photos wait), previous/next, close, Seen by N (own only), reply in messages',
    path: '/ustaad',
    scope: 'body',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['customer'] },
      { name: 'story', values: ['photo', 'voice', 'video', 'mine'] },
      { name: 'playback', values: ['running', 'paused'] },
    ],
    checks: [...BASE_CHECKS, 'axe'],
    sweep: 6,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-USTAAD-TAG-SAVED',
    page: 'Ustaad tag page (/ustaad/tags/[slug])',
    component:
      'Tag header with Follow tag (pressed state) and its posts; empty states with one action (Saved has its own row, API-USTAAD-SAVED)',
    path: '/ustaad/tags/battery',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['customer'] },
      {
        name: 'list',
        values: ['tag-followed', 'tag-not-followed', 'tag-empty', 'tag-unknown'],
      },
      stress,
    ],
    checks: [...BASE_CHECKS, 'axe'],
    sweep: 6,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-USTAAD-PROFILE',
    page: 'Ustaad member profile (/ustaad/u/[handle])',
    component:
      'Navy ID card (metal rank plate, verified, Izzat and counts, held medals, specialities), one row Follow / Message / more, More sheet (Connect: requested, accept, connected; mute, block confirm, report), Posts, Best answers and About tabs; own profile; gone (redesign 2026-11-30, phone and two columns from 1024 px)',
    path: '/ustaad/u/somebody',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['customer'] },
      {
        name: 'profile',
        values: ['other', 'mine', 'following', 'requested', 'incoming', 'connected', 'muted', 'gone'],
      },
      { name: 'counts', values: ['shown', 'hidden'] },
      { name: 'tab', values: ['posts', 'best', 'about', 'more'] },
      stress,
    ],
    checks: [...BASE_CHECKS, 'axe'],
    sweep: 8,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-USTAAD-TEASER',
    page: 'Ustaad share teaser (/ustaad/s/[token]), signed out and signed in',
    component:
      'Generic card (no text, picture, name or count) with Sign in; "not working" for a bad or removed link; a signed-in member goes straight to the post; no network shell',
    path: '/ustaad/s/aaaaaaaaaaaaaaaaaaaaaa.bbbbbbbbbbbbbbbbbbbbbb',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['out', 'customer'] },
      { name: 'teaser', values: ['live', 'gone', 'member-redirect'] },
    ],
    checks: [...BASE_CHECKS, 'axe'],
    sweep: 4,
    note: API_NOTE,
    realApi: true,
  },
  // Vehicle picker (founder 2026-12-01): "Let MechDost choose" on the finder holds the same picker as every form.
  {
    code: 'API-VEHICLE-PICKER',
    page: 'Workshop finder (/workshops) → "Let MechDost choose", real sign-in',
    component:
      'Vehicle picker: type chips, make and model comboboxes (popular first, years beside models), "Other / not in the list" opening two text fields, My Garage chips with a masked plate and "Another vehicle", the list failing (two text fields and a note), typing into the make search',
    path: '/workshops',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['customer'] },
      { name: 'picker', values: ['empty', 'saved', 'searching', 'other', 'error'] },
      stress,
    ],
    checks: [...BASE_CHECKS, 'axe'],
    sweep: 8,
    note: API_NOTE,
    realApi: true,
  },
  // Admin → Catalogue → Vehicles (founder 2026-12-01): makes and models, and the queue of typed vehicles.
  {
    code: 'API-VEHICLE-ADMIN',
    page: 'Admin → Catalogue → Vehicles, real sign-in',
    component:
      'Vehicles panel: tabs (makes and models / vehicles people typed), make select with model counts, model rows with type, body, years, fuels and shown / popular / edited badges, typed entries with count and last form, Add to catalogue and Dismiss, empty and failing lists',
    path: '/admin/catalogue',
    scope: '[data-admin-vehicles]',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['admin'] },
      { name: 'tab', values: ['makes', 'typed'] },
      { name: 'data', values: ['some', 'empty', 'error'] },
      stress,
    ],
    checks: [...BASE_CHECKS, 'axe'],
    sweep: 6,
    note: API_NOTE,
    realApi: true,
  },
  // Founder 2026-12-01: signed out, /ustaad shows a static blurred placeholder instead of "page not found".
  {
    code: 'API-USTAAD-PREVIEW',
    page: 'Mechanic Network placeholder (/ustaad), signed out',
    component:
      'Teaser feed (founder 2026-12-03, "catfish them"): made-up posts with realistic names and no "Sample" tag (founder 2026-12-03, removed completely), real free-licensed work photos (engine, worn and clean brake disc, wheel nuts, an engine taken apart on a workshop bench; next/image, lazy, blurred placeholder), each post inert + aria-hidden, from the locale files only: post 1 an Ask an Ustaad question with a Verified Ustaad best answer whose key part is blurred under a "Join to read the answer" lock; then the join card IN the feed column (same width and left edge as the posts): "for verified mechanics and workshops", Apply as a mechanic (primary), Sign in (returns to /ustaad); then teased posts (Ustaads near Telibandha with blurred faces, a job with the pay readable and the garage name blurred, a fix cut mid-sentence, then more and more blur); a slim bar (data-pinned-card) sticky to the bottom above the phone tab bar, shown only once the join card has scrolled away (CSS scroll timeline), Apply + Sign in; nothing from the real feed fetched; scrolled 600 px the bar is inside the viewport',
    path: '/ustaad',
    scope: 'main',
    strategy: 'pairwise',
    params: [...env, { name: 'auth', values: ['out'] }, stress],
    checks: [...BASE_CHECKS, 'axe', 'pinned'],
    sweep: 4,
    note: API_NOTE,
    realApi: true,
  },
  // Founder 2026-12-01: signed in but not a member: the same placeholder, with apply or verification progress.
  {
    code: 'API-USTAAD-ENTRY',
    page: 'Mechanic Network placeholder (/ustaad), signed in but not a member',
    component:
      'The same teaser feed; the in-feed join card by application: none = Apply as a mechanic (no Sign in link); in review = "being checked" line and See verification progress (opens the application status); rejected = "not approved, apply again" and Apply; lookup failed = a note and Apply (never a crash); loading = a skeleton holding the card\'s space; staff2fa = staff whose staff session expired: "Staff sign-in needed" and one Sign in again button (never Apply as a mechanic); nothing from the real feed drawn',
    path: '/ustaad',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['customer'] },
      { name: 'entry', values: ['apply', 'review', 'rejected', 'error', 'loading', 'staff2fa'] },
      stress,
    ],
    checks: [...BASE_CHECKS, 'axe', 'pinned'],
    sweep: 6,
    note: API_NOTE,
    realApi: true,
  },
  // ─────────────── Ustaad messages, My network, Discover (spec 23 § 4 flows 7–8, § 5; D2 web) ───────────────
  {
    code: 'API-USTAAD-MESSAGES',
    page: 'Ustaad messages (/ustaad/messages), member',
    component:
      'Chats / Requests / Sent tab links, rows with initials, unread dot and "New", muted bell, empty state, Show more; ?to=<handle> request form: rules note, field error, not-found card, existing conversation',
    path: (r) =>
      r.to !== 'none'
        ? '/ustaad/messages?to=somebody'
        : r.box === 'requests' || r.box === 'sent'
          ? `/ustaad/messages?box=${r.box}`
          : '/ustaad/messages',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['customer'] },
      { name: 'box', values: ['inbox', 'requests', 'sent', 'empty', 'more', 'error', 'new-chat-button'] },
      { name: 'to', values: ['none', 'form', 'form-errors', 'not-found', 'existing'] },
      // Avatars with the optional profile photo (2026-12-01) or the initials.
      { name: 'photo', values: ['none', 'set'] },
      stress,
    ],
    checks: [...BASE_CHECKS, 'axe'],
    sweep: 10,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-USTAAD-THREAD',
    page: 'Ustaad conversation (/ustaad/messages/[id]), member',
    component:
      'Bubbles (mine navy), Sent / Seen / Being checked in words, voice, photo, shared post; Accept / Decline; waiting note; composer (fixed bottom bar: text pill, round Photo, round Voice / Send in one 56 px slot with voice first; stays put when the page is dragged; lifted by the keyboard); More: notices, report dialog, block confirm, Unblock',
    path: '/ustaad/messages/0193a000-0000-7000-8000-000000000301',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['customer'] },
      {
        name: 'thread',
        values: [
          'open',
          'held',
          'decide',
          'waiting',
          'closed',
          'blocked',
          'older',
          'error',
          'scrolled-bottom-after-late-media',
          'scrolled-up-stays',
          'long-list',
        ],
      },
      {
        name: 'panel',
        values: [
          'text',
          'voice',
          'photo',
          'more',
          'report',
          'block-confirm',
          'composer-toolbar-hidden',
          'typed',
          'composer-fixed',
          'keyboard-open',
          'photo-viewer',
        ],
      },
      stress,
    ],
    checks: [...BASE_CHECKS, 'axe'],
    sweep: 12,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-USTAAD-QUESTION-VOICE',
    page: 'Ustaad question with a voice note (/ustaad/q/[code]), member',
    component:
      'Voice note pill keeps one width in Play / Loading / Pause, Listen (read aloud) always on its own row below it, Listen / Stop reading keep one width',
    path: '/ustaad/q/MD-Q-000001',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['customer'] },
      { name: 'voice', values: ['idle', 'loading', 'playing', 'paused', 'listen-reading'] },
    ],
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-USTAAD-NETWORK',
    page: 'Ustaad My network (/ustaad/network), member',
    component:
      'Followers / Following / Connections / Requests / Blocked tab links; Message, Remove, Unfollow, Accept, Decline, Take back, Unblock, Unmute; limits note; empty states; Show more; cap and cooldown words',
    path: (r) => (r.tab === 'followers' ? '/ustaad/network' : `/ustaad/network?tab=${String(r.tab)}`),
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['customer'] },
      { name: 'tab', values: ['followers', 'following', 'connections', 'requests', 'blocked'] },
      { name: 'list', values: ['empty', 'one', 'more', 'error'] },
      stress,
    ],
    checks: [...BASE_CHECKS, 'axe'],
    sweep: 10,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-USTAAD-DISCOVER',
    page: 'Ustaad Discover (/ustaad/discover), member',
    component:
      'Search (submit) with work and level filters; people cards: level chip, verified tick, area and distance band, specialities, helpful / best, New, Follow, Connect, Message; tags; Top this week; no match; Show more',
    path: (r) =>
      `/ustaad/discover${
        { search: '?q=suresh', filters: '?work=battery&level=pakka', 'no-match': '?q=zzzz' }[
          String(r.discover)
        ] ?? ''
      }`,
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['customer'] },
      { name: 'discover', values: ['top', 'search', 'filters', 'no-match', 'more', 'cap', 'error'] },
      // Avatars with the optional profile photo (2026-12-01) or the initials.
      { name: 'photo', values: ['none', 'set'] },
      stress,
    ],
    checks: [...BASE_CHECKS, 'axe'],
    sweep: 10,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-USTAAD-DISCOVER-SUGGEST',
    page: 'Ustaad Discover search with suggestions (/ustaad/discover), member',
    component:
      'Search field as a combobox with a 56 px round Speak mic beside it, and its floating list: mechanic rows (initials, name with the typed part marked, verified tick, level chip, area, top speciality), work and tag rows, "See all results" last; loading row; "No mechanic found"; error row',
    path: '/ustaad/discover',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['customer'] },
      { name: 'suggest', values: ['open', 'no-match', 'capped', 'loading', 'error'] },
      stress,
    ],
    checks: [...BASE_CHECKS, 'axe'],
    sweep: 8,
    note: API_NOTE,
    realApi: true,
  },
  // ─────────────── Area leaderboard and Ustaad of the Month (spec 23 § 9.7, § 9.8; 2026-12-08) ───────────────
  {
    code: 'API-USTAAD-LEADERBOARD',
    page: 'Mechanic Network Top Ustaads (/ustaad/leaderboard), member',
    component:
      'Period, scope and city tabs; your place (rank or why not listed with one action); ranked list with medal rings for the top three, photo or initials, name, level, area, Hunar; empty and error states',
    path: '/ustaad/leaderboard',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['customer'] },
      { name: 'board', values: ['list', 'empty', 'unlisted', 'error'] },
      stress,
    ],
    checks: [...BASE_CHECKS, 'axe'],
    sweep: 8,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-USTAAD-MONTH',
    page: 'Mechanic Network Ustaads of the Month (/ustaad/month), member',
    component:
      'My award card (Coins line, name and photo question with two equal answers, or the current answer with one change button); winners list (name or initials, month and city); empty and error states',
    path: '/ustaad/month',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['customer'] },
      { name: 'winners', values: ['list', 'empty', 'error'] },
      { name: 'award', values: ['asked', 'granted', 'none'] },
      stress,
    ],
    checks: [...BASE_CHECKS, 'axe'],
    sweep: 8,
    note: API_NOTE,
    realApi: true,
  },
  // ─────────────── Mechanic Network Learn, Jobs, Saved (spec 23 § 21i-L; batch D1, 2026-11-28) ───────────────
  {
    code: 'API-USTAAD-ASK',
    page: 'Mechanic Network Ask (/ustaad/ask, /ustaad/ask/new), member',
    component:
      'Question list with a chip per state (No answer yet, N answers, Solved, Closed with or without answers); questions switched off by staff: no ask button, the list stays, the ask page says new questions are paused with one way on',
    path: (r) => (r.page === 'new' ? '/ustaad/ask/new' : '/ustaad/ask'),
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['customer'] },
      { name: 'page', values: ['list', 'new'] },
      { name: 'asking', values: ['on', 'paused'] },
      { name: 'list', values: ['states', 'empty'] },
      stress,
    ],
    checks: [...BASE_CHECKS, 'axe'],
    sweep: 8,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-USTAAD-LEARN',
    page: 'Mechanic Network Learn (/ustaad/learn), member',
    component:
      'Lesson list (courses, short videos): title, length, file size (hosted) or link, Save control (saved on / off), Continue card for the unfinished video touched last, Chhotu progress strip; empty and error states',
    path: '/ustaad/learn',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['customer'] },
      { name: 'lessons', values: ['list', 'empty', 'error'] },
      { name: 'saved', values: ['off', 'on'] },
      { name: 'continue', values: ['yes', 'no'] },
      stress,
    ],
    checks: [...BASE_CHECKS, 'axe'],
    sweep: 8,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-USTAAD-JOBS',
    page: 'Mechanic Network Jobs (/ustaad/jobs), member',
    component:
      'Job card: title, employer business name with "Verified garage", area, pay, timing, Save control (saved on / off); role filter; empty list with one next action; error',
    path: '/ustaad/jobs',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['customer'] },
      { name: 'list', values: ['few', 'empty', 'error'] },
      { name: 'saved', values: ['off', 'on'] },
      { name: 'employer', values: ['verified', 'unverified', 'none'] },
      stress,
    ],
    checks: [...BASE_CHECKS, 'axe'],
    sweep: 8,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-USTAAD-SAVED',
    page: 'Mechanic Network Saved (/ustaad/saved), member',
    component:
      'Kind chips with counts, collection chips (one pressed), search, one row per saved kind (post, question, answer, job, lesson) with Save and Add to collection; empty list; error',
    path: '/ustaad/saved',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['customer'] },
      { name: 'list', values: ['items', 'empty', 'collection', 'error'] },
      stress,
    ],
    checks: [...BASE_CHECKS, 'axe'],
    sweep: 8,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-USTAAD-ORDERS',
    page: 'Mechanic Network My orders (/ustaad/orders), member',
    component:
      'One row per order with its code, date, total and status, a link to the order (detail and tracking), and "Order again" on a delivered or cancelled order; empty list with its one next action; error',
    path: '/ustaad/orders',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['customer'] },
      { name: 'list', values: ['few', 'empty', 'error'] },
      stress,
    ],
    checks: [...BASE_CHECKS, 'axe'],
    sweep: 8,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-USTAAD-SERVICES',
    page: 'Mechanic Network My services (/ustaad/services), member',
    component:
      'One row per service request with its code, workshop and status, a link to the request; empty list with its one next action; error',
    path: '/ustaad/services',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['customer'] },
      { name: 'list', values: ['few', 'empty', 'error'] },
      stress,
    ],
    checks: [...BASE_CHECKS, 'axe'],
    sweep: 8,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-USTAAD-MY-POSTS',
    page: 'Mechanic Network My posts (/ustaad/me/posts), member',
    component:
      'Kind tabs with counts (All, Posts, Questions, Answers; a kind only when it has items), one row per item with kind, status (live, waiting for check, removed with reason), counts, Open or See why, Edit (opens the edit sheet: words, poll options, Save changes), Delete with an inline confirm; empty list; error',
    path: '/ustaad/me/posts',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['customer'] },
      { name: 'list', values: ['mixed', 'posts-only', 'all-kinds', 'empty', 'error'] },
      { name: 'delete', values: ['idle', 'asking'] },
      { name: 'edit', values: ['idle', 'open'] },
      // The media shown (read-only) above the words in the edit sheet; only meaningful with edit=open.
      { name: 'editMedia', values: ['none', 'photos', 'video', 'voice', 'pdf'] },
      stress,
    ],
    checks: [...BASE_CHECKS, 'axe'],
    sweep: 8,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-USTAAD-MY-REACTIONS',
    page: 'Mechanic Network Liked and Kaam ka (/ustaad/me/reactions), member',
    component:
      'Two tab links (Liked, Kaam ka; current one marked), the feed post cards of posts I reacted to, empty state with one action, error',
    path: '/ustaad/me/reactions',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['customer'] },
      { name: 'type', values: ['like', 'useful'] },
      { name: 'list', values: ['posts', 'empty', 'error'] },
      // After taking the reaction off the first card: idle, removed (card gone, Undo shown), refused (card back + message).
      { name: 'after', values: ['idle', 'removed', 'refused'] },
      stress,
    ],
    checks: [...BASE_CHECKS, 'axe'],
    sweep: 8,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-ADM-APPS-CARDS',
    page: 'Admin → Partner applications (/admin/applications), real sign-in',
    component:
      'Application card by kind and status: name as title, kind · status pill, meta line without the name, kind-only details (a mechanic shows vehicles, work, years, areas as chips and no "Sells"), one action row (Approve, Reject, same height) with the helper line under it, decided ones as compact rows behind the tab "Decided", one line when nothing waits (founder 2026-12-25)',
    path: '/admin/applications',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['admin'] },
      { name: 'kind', values: ['mechanic', 'seller', 'garage'] },
      { name: 'status', values: ['new', 'approved', 'rejected', 'none'] },
      stress,
    ],
    sweep: 8,
    note: API_NOTE,
    realApi: true,
  },
  {
    code: 'API-ADM-APPS-USTAAD',
    page: 'Admin → Partner applications (/admin/applications), real sign-in',
    component:
      'One line under the waiting applications: mechanics apply in the Mechanic Network, how many wait to be verified there, and the link (only for verifying staff while access is open)',
    path: '/admin/applications',
    scope: 'main',
    strategy: 'pairwise',
    params: [
      ...env,
      { name: 'auth', values: ['admin'] },
      { name: 'notice', values: ['hidden', 'zero', 'one', 'many'] },
    ],
    sweep: 6,
    note: API_NOTE,
    realApi: true,
  },
];
