import type { Permission } from './rbac';

/**
 * What each admin section, tab, panel and action needs (audit batch B, 2026-12-02; spec 08, spec 13): ONE table for
 * the web's menus, tabs and buttons, kept equal to the API route guards by `apps/api/test/admin-access-matrix.test.ts`
 * (every staff role × every entry is probed against the real API). The API still refuses every call on its own
 * (hard rule 4): a wrong row here can only hide or show a control, never leak data.
 *
 * A rule is met when the person holds ANY of `any`; with `allCities` that permission must come from an all-cities
 * staff grant (platform-wide screens: errors, usage, customer accounts — a city-scoped grant gets 404 or
 * SCOPE_REQUIRED from the API). A list of rules is met when any rule in it is met; `null` = every staff member.
 */
export interface AdminRule {
  readonly any: readonly Permission[];
  readonly allCities?: boolean;
  /** Needed on top of one of `any`, through the same kind of grant. */
  readonly and?: Permission;
}
export type AdminRules = readonly AdminRule[] | null;

/** What the browser knows about the signed-in staff member (`GET /v1/me`). */
export interface AdminAccessView {
  readonly permissions: readonly string[];
  /** Permissions held through an all-cities staff grant (`Me.allCitiesPermissions`). */
  readonly allCities: readonly string[];
}

const r = (any: readonly Permission[], allCities = false): AdminRule =>
  allCities ? { any, allCities } : { any };

/** One rule met? */
export function meetsRule(rule: AdminRule, view: AdminAccessView): boolean {
  const held = rule.allCities ? view.allCities : view.permissions;
  return rule.any.some((p) => held.includes(p)) && (rule.and === undefined || held.includes(rule.and));
}

/** Any rule of the list met (`null` = everyone)? */
export function meets(rules: AdminRules, view: AdminAccessView): boolean {
  return rules === null || rules.some((rule) => meetsRule(rule, view));
}

// ── panels inside a section: a section is shown when any of its panels is ─────────────────────────────────────

export const ADMIN_PANEL_ACCESS = {
  analytics: {
    // Visitors and sign-ins (2026-12-03): web events carry no city, so an all-cities analytics grant only
    // (`GET /admin/analytics/audience` answers 403 ALL_CITIES_REQUIRED to a city-scoped grant).
    audience: [r(['analytics:read'], true)],
    // Growth and Links (2026-12-24) are site-wide too: `GET /admin/analytics/growth|links` refuse a city-scoped grant.
    growth: [r(['analytics:growth'], true)],
    links: [r(['analytics:growth'], true)],
    // WhatsApp (2026-12-25): most numbers that write belong to no account, so to no city: an all-cities grant. Numbers in full are for
    // `customers:read_pii` only (the owners); the API masks them for everybody else.
    whatsapp: [r(['analytics:read'], true)],
  },
  customers: {
    // Customers have no home city yet: an all-cities grant only (Q65, admin-customers.ts `globalOnly`).
    accounts: [r(['customers:read'], true)],
    // Cash-on-delivery requests are city-scoped (founder ruling 2026-11-26).
    cod: [r(['customers:cod_approve'])],
    // Sign-ups that did not finish (founder 2026-12-24): numbers have no city, so an all-cities grant only.
    signups: [r(['signups:follow_up'], true)],
  },
  notifications: {
    // The texts of order, booking and team messages.
    messages: [r(['notifications:manage'])],
    // WhatsApp campaigns (2026-12-25): owners only, both permissions for every city (`GET /admin/campaigns`).
    campaigns: [{ any: ['customers:read_pii'], and: 'notifications:manage', allCities: true }],
  },
  delivery: {
    jobs: [r(['delivery_jobs:assign'])],
    applications: [r(['delivery_agents:manage'])],
    agents: [r(['delivery_agents:manage'])],
    payouts: [r(['delivery_payouts:manage'])],
    requests: [r(['delivery_agents:manage'])],
    // A link to Admin → Settings, so it needs what that section needs.
    settings: [r(['settings:read'])],
  },
  // Customers' vehicles: the review queues and the catalogue have different people behind them.
  garage: {
    flags: [r(['garage:review'], true)],
    odometer: [r(['garage:review'], true)],
    photos: [r(['garage:review'], true)],
    parts: [r(['garage:manage'], true)],
    papers: [r(['garage:manage'], true)],
  },
  // The Mechanic Network console's sections. The console asks `GET /admin/ustaad/console` what to show
  // (`consoleSectionsFor`); a test keeps the two equal for every staff role. `settings` is its ten settings sections.
  ustaad: {
    queue: [r(['ustaad:read', 'ustaad:moderate'])],
    holds: [r(['ustaad:read', 'ustaad:moderate'])],
    appeals: [r(['ustaad:read', 'ustaad:moderate'])],
    verify: [r(['ustaad:verify'])],
    members: [r(['ustaad:read', 'ustaad:moderate'])],
    legal: [r(['ustaad:takedown', 'ustaad:moderate'])],
    names: [r(['ustaad:read', 'ustaad:moderate'])],
    pinned: [r(['ustaad:read', 'ustaad:moderate'])],
    analytics: [r(['ustaad:analytics'])],
    month: [r(['ustaad:read', 'ustaad:moderate', 'ustaad:recognition'])],
    settings: [r(['ustaad:read', 'ustaad:settings'])],
  },
  roadside: {
    queue: [r(['roadside:read'])],
    // GET and PUT /admin/roadside/settings both need `roadside:settings` (super admin today).
    settings: [r(['roadside:settings'])],
  },
  partners: {
    // GET /admin/partner-invites needs partners:write; creating one partners:approve (button rule below).
    invites: [r(['partners:write'])],
    price_requests: [r(['prices:approve'])],
    // The seller agreement is a legal text: super admin only (`agreements:publish`, founder 2026-12-03, Q-ADM-B4).
    agreement: [r(['agreements:publish'], true)],
    shops: [r(['partners:read'])],
    workshops: [r(['partners:read'])],
    mechanics: [r(['partners:read'])],
    workshop_changes: [r(['partners:read'])],
    // What MechDost owes shops (`/admin/payouts/entries`).
    payouts: [r(['payouts:read'], true)],
  },
} as const satisfies Record<string, Record<string, AdminRules>>;

export type AdminPanelSection = keyof typeof ADMIN_PANEL_ACCESS;
export type AdminPanel<S extends AdminPanelSection> = keyof (typeof ADMIN_PANEL_ACCESS)[S];

const anyPanel = (panels: Record<string, AdminRules>): AdminRules =>
  Object.values(panels).flatMap((rules) => rules ?? []);

// ── sections (the side nav) ──────────────────────────────────────────────────────────────────────────────────────

export const ADMIN_SECTION_ACCESS = {
  overview: null,
  // My account (founder 2026-12-08): every staff member, their own profile, password, devices and access only.
  account: null,
  analytics: [r(['analytics:read'])],
  orders: [r(['orders:read'])],
  refunds: [r(['refunds:read'])],
  services: [r(['service:read'])],
  roadside: anyPanel(ADMIN_PANEL_ACCESS.roadside),
  delivery: anyPanel(ADMIN_PANEL_ACCESS.delivery),
  quotes: [r(['quotes:read'])],
  applications: [r(['applications:review'])],
  partners: anyPanel(ADMIN_PANEL_ACCESS.partners),
  catalogue: [r(['products:write'])],
  customers: anyPanel(ADMIN_PANEL_ACCESS.customers),
  reviews: [r(['reviews:moderate'])],
  support: [r(['tickets:read'])],
  coins: [r(['coins:read'])],
  coupons: [r(['coupons:write'])],
  content: [r(['content:write'])],
  layout: [r(['content:write'])],
  settings: [r(['settings:read'])],
  notifications: anyPanel(ADMIN_PANEL_ACCESS.notifications),
  staff: [r(['staff:manage'])],
  audit: [r(['audit:read'])],
  exports: [r(['exports:run'])],
  // Platform-wide data: a city manager gets 404 from the API (spec 08 "Errors", "Usage").
  errors: [r(['settings:read'], true)],
  usage: [r(['settings:read'], true)],
  ai_cost: [r(['ai_cost:read'])],
  chatbot: [r(['assistant:manage'])],
  garage: anyPanel(ADMIN_PANEL_ACCESS.garage),
  ustaad: [
    r([
      'ustaad:read',
      'ustaad:moderate',
      'ustaad:verify',
      'ustaad:settings',
      'ustaad:promotions',
      'ustaad:takedown',
      'ustaad:analytics',
    ]),
  ],
} as const satisfies Record<string, AdminRules>;

// ── actions (buttons) ──────────────────────────────────────────────────────────────────────────────────────────────

export const ADMIN_ACTION_ACCESS = {
  /** Catalogue → "Change price" and the price form (`PUT /admin/prices/{sku}`, usability stage 3). */
  price_set: [r(['prices:write'])],
  /** Usage → "Check now" calls the providers and stores a run: settings:write from an all-cities grant. */
  usage_check: [r(['settings:write'], true)],
  /** Partners → Invites → new invite pre-approves a seller. */
  partner_invite_create: [r(['partners:approve'])],
  /** Pause, suspend, resume a shop, workshop or mechanic. */
  partner_standing: [r(['partners:approve'])],
  /** Workshop pin / GSTIN change requests: approve or turn down. */
  workshop_change_decide: [r(['partners:approve'])],
  /** Content, policies: publish or unpublish (a city manager only saves drafts, spec 08). */
  content_publish: [r(['content:publish'])],
  /** Home layout is live on save (no draft): only a publisher saves it. */
  layout_save: [r(['content:publish'])],
  /** Settings: save or reset a value. */
  settings_save: [r(['settings:write'])],
} as const satisfies Record<string, AdminRules>;

export type AdminAction = keyof typeof ADMIN_ACTION_ACCESS;

/** The sections to list (in the given order). */
export function adminSectionsFor<S extends string>(sections: readonly S[], view: AdminAccessView): S[] {
  return sections.filter((s) => {
    const rules = (ADMIN_SECTION_ACCESS as Record<string, AdminRules | undefined>)[s];
    return rules === undefined ? false : meets(rules, view);
  });
}

/** The panels of a section this person can open, in table order. */
export function adminPanelsFor<S extends AdminPanelSection>(
  section: S,
  view: AdminAccessView,
): AdminPanel<S>[] {
  const panels = ADMIN_PANEL_ACCESS[section] as Record<string, AdminRules>;
  return Object.keys(panels).filter((k) => meets(panels[k] ?? null, view)) as AdminPanel<S>[];
}

/** May this person use the action? */
export function adminCan(action: AdminAction, view: AdminAccessView): boolean {
  return meets(ADMIN_ACTION_ACCESS[action], view);
}
