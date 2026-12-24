/**
 * RBAC catalogue — single source of truth for permissions and system roles
 * (docs/specs/13-rbac-security-abuse.md, docs/research/ecommerce-baseline.md §7).
 * The database tables `permissions`, `roles` and `role_permissions` are synced from this file by the seed;
 * the API resolves a user's grants from the database on every request (claims are only a UI hint).
 */

export const PERMISSIONS = {
  'account:read': 'Read own profile, addresses and vehicles',
  'account:write': 'Edit own profile, addresses and vehicles',
  'orders:place': 'Place product orders',
  'orders:read': 'Read orders in scope',
  'orders:route': 'Route orders to shops, reroute or reject them',
  'orders:cancel': 'Cancel orders on behalf of customers',
  'orders:fulfil': 'Pack, ship and deliver orders assigned to the shop',
  'orders:export': 'Export order data',
  'assignments:respond': 'Accept or decline orders offered to the shop',
  'inventory:write': 'Edit stock, prices and coverage for the shop',
  'service:request': 'Create service requests',
  'service:read': 'Read service requests in scope',
  'service:route': 'Route service requests to workshops',
  'service:cancel': 'Cancel a service request with a reason (refunds a paid bill through the refunds queue)',
  'service:respond': 'Propose slots or decline service requests offered to the workshop',
  'service:work': 'Run job cards: vehicle received, estimates, progress, bills',
  'service_menu:write': 'Edit the workshop service menu, hours and photos',
  'vehicle_inspection:write':
    'Record part checks and the odometer on a vehicle in a job the workshop holds (My Vehicles)',
  'roadside:request': 'Ask for roadside help',
  'roadside:read': 'Read roadside requests in scope',
  'roadside:dispatch': 'Send roadside requests to workshops',
  'roadside:cancel': 'Cancel a roadside request nobody accepted (refund request for the advance)',
  'roadside:settings': 'Edit the roadside settings of a city',
  'roadside:respond': 'Accept or decline roadside offers and run roadside jobs for a workshop',
  'quotes:request': 'Ask MechDost for a bulk price and negotiate it',
  'quotes:read': 'Read bulk quotes in scope',
  'quotes:negotiate': 'Reply to bulk quotes, send price offers and withdraw quotes',
  'returns:request': 'Request returns or replacements',
  'returns:review': 'Approve or reject returns and replacements',
  'refunds:read': 'Read refunds',
  'refunds:initiate': 'Initiate refunds up to the approval threshold',
  'refunds:approve': 'Approve refunds above the threshold (four-eyes)',
  'payments:read': 'Read payments and reconciliation',
  'payouts:read': 'Read partner payouts and settlements',
  'payouts:manage': 'Create and release partner payouts',
  'invoices:read': 'Read invoices and credit notes',
  'gst:export': 'Export GST and TCS reports',
  'products:write': 'Create and edit products, photos and fitments',
  'prices:write': 'Set customer prices per city and PIN code',
  'products:publish': 'Publish or unpublish products',
  'products:import': 'Bulk import products',
  'categories:write': 'Edit categories and brands',
  'partners:read': 'Read shops, workshops and mechanics',
  'partners:write': 'Edit partner profiles',
  'partners:approve': 'Approve, verify, suspend or publish partners',
  'prices:approve': 'Approve or reject prices that sellers ask for',
  'applications:review': 'Review partner applications',
  'customers:read': 'Read customer accounts with masked contact details',
  'customers:read_pii': 'Read unmasked customer phone numbers and emails',
  'customers:block': 'Block or unblock customers',
  // Founder 2026-12-24: people who asked for a sign-in code and did not get in are not customers yet; their number is shown so that
  // somebody can call. Numbers carry no city, so the API also needs an all-cities grant (spec 13).
  'signups:follow_up':
    'See who asked for a sign-in code and did not get in, with their mobile number, and mark who was called',
  'customers:cod_approve': 'Approve, reject or revoke cash-on-delivery requests from customers (city-scoped)',
  'tickets:create': 'Open support tickets',
  'tickets:read': 'Read support tickets in scope',
  'tickets:reply': 'Reply to support tickets and add internal notes',
  'tickets:assign': 'Assign and escalate support tickets',
  'reviews:write': 'Write reviews for own orders and services',
  'reviews:moderate': 'Approve, edit or hide reviews',
  'content:write': 'Edit site content, banners, FAQ and policies',
  'content:publish': 'Publish site content',
  // The seller agreement is a legal text: super admin only (founder 2026-12-03, Q-ADM-B4). Only `ALL` carries it.
  'agreements:publish': 'Publish a new version of the seller agreement (English and Hindi)',
  'coupons:write': 'Create and edit coupons and campaigns',
  'coins:read': 'Read customer MechDost Coins balances and history',
  'coins:adjust': 'Grant or deduct MechDost Coins by hand (audited)',
  'coins:rules': 'Edit how MechDost Coins are earned, redeemed and expire',
  'notifications:manage': 'Edit notification templates and send test messages',
  'settings:read': 'Read platform and city settings',
  'settings:write': 'Edit platform and city settings',
  'flags:write': 'Edit feature flags and kill switches',
  'cities:manage': 'Launch cities and manage pincodes',
  'staff:manage': 'Invite, deactivate and scope staff',
  'roles:manage': 'Edit roles and permissions',
  'audit:read': 'Read the audit log',
  'exports:run': 'Download CSV exports of orders, refunds, service requests, partners and customers',
  'analytics:read': 'Read dashboards and reports',
  // Admin → AI usage & cost and Admin → Chatbot (founder 2026-12-01): finance and super admin.
  'ai_cost:read': 'Read AI usage and cost per feature (today, week, month)',
  'assistant:manage': 'Edit the assistant FAQ answers and notes; approve or dismiss FAQ suggestions',
  // Growth tab (founder 2026-12-01): site-wide visitors, sign-ups, retention; needs an all-cities grant too.
  'analytics:growth': 'Read growth analytics: visitors, sign-ups, retention, funnels and time metrics',
  // Ustaad Network (spec 23 § 3). Member permissions sit on the `mechanic` role; levels, track and status are checked
  // in the repositories on every call, never cached in the token.
  // My Vehicles admin (2026-11-29): vehicles belong to no city, so both need an all-cities grant (spec 08, spec 15).
  'garage:manage':
    'Edit the My Vehicles parts catalogue (intervals, limits, names) and the paper reminder lead days',
  'garage:review': 'Review owner flags on workshop entries and suspect odometer readings; void or keep them',
  'ustaad:use': 'Use the mechanics network: read, post, react, follow, message, report, ask and learn',
  'ustaad:answer': 'Answer questions in the mechanics network (the repository also checks the track)',
  'ustaad:vouch': 'Vouch for another mechanic (the repository checks level and account age)',
  'ustaad:jobs_post': 'Post jobs in the mechanics network (the repository also checks the employer)',
  'ustaad:read':
    'Read network members (masked phone), posts incl. held or removed, reports, queues and zone counts',
  'ustaad:moderate':
    'Keep, remove, hold or restore network content; warn, restrict or ban; decide reports and appeals',
  'ustaad:verify': 'Decide mechanic verification requests, revoke verification and confirm level reviews',
  'ustaad:location_exact': "See a mechanic's exact garage pin (every view audited)",
  'ustaad:promotions': 'Create and schedule MechDost promotions in network slots',
  'ustaad:settings': 'Edit every network setting and its admin tables (levels, badges, tags, words)',
  'ustaad:takedown': 'Execute a legal takedown order on network content (fast path)',
  // Network analytics (founder 2026-12-02): counts only, city-scoped like the other staff network permissions.
  'ustaad:analytics':
    'Read network analytics: members, activity, content, engagement, retention, moderation workload (counts only)',
  // Ustaad of the Month (founder 2026-12-08): the pick grants Coins, and coin grants are super admin only (user
  // 2026-11-14), so only the super admin holds it by default (Q-UOTM-1). The shortlist itself needs `ustaad:read`.
  'ustaad:recognition':
    'Pick the Ustaad of the Month for a city (grants the admin-set MechDost Coins, audited)',
  // Delivery agents (spec 24). Agent permissions are their own `deliveries:*` keys and never `orders:*`: a grant with
  // no shop or workshop holding an `orders:*` permission would read as a staff city scope (`cityScopeFrom`).
  'deliveries:read': 'Read own delivery offers and jobs (contact details by stage)',
  'deliveries:respond': 'Accept or decline delivery offers and go online or offline',
  'deliveries:fulfil': 'Pick up, deliver or report a failed delivery for own jobs; upload own documents',
  'delivery_agents:manage':
    'Review delivery-agent applications, invite agents, verify documents, pause or suspend agents, set shop delivery mode',
  'delivery_jobs:assign':
    'Offer delivery jobs to agents, withdraw offers, decide failed deliveries and overrides',
  'delivery_payouts:manage':
    'Record manual payouts to delivery agents (reversing rows for corrections) and read them',
} as const satisfies Record<string, string>;

export type Permission = keyof typeof PERMISSIONS;

/** Which identifier a grant of this role must carry (enforced by the role-assignment service). */
export type RoleScope = 'global' | 'city' | 'shop' | 'workshop' | 'self';

interface RoleDefinition {
  readonly name: string;
  readonly description: string;
  readonly scope: RoleScope;
  readonly staff: boolean;
  readonly permissions: readonly Permission[];
}

const ALL = Object.keys(PERMISSIONS) as Permission[];

const CUSTOMER: readonly Permission[] = [
  'account:read',
  'account:write',
  'orders:place',
  'service:request',
  'roadside:request',
  'quotes:request',
  'returns:request',
  'tickets:create',
  'reviews:write',
];

const OPS: readonly Permission[] = [
  'orders:read',
  'orders:route',
  'orders:cancel',
  'orders:export',
  'exports:run',
  'service:read',
  'service:route',
  'service:cancel',
  'roadside:read',
  'roadside:dispatch',
  'roadside:cancel',
  'quotes:read',
  'quotes:negotiate',
  'returns:review',
  'refunds:read',
  'refunds:initiate',
  'payments:read',
  'invoices:read',
  'partners:read',
  'partners:write',
  'partners:approve',
  'applications:review',
  'customers:read',
  // Cash-on-delivery requests (founder ruling 2026-11-26): ops and city managers decide them, city-scoped.
  'customers:cod_approve',
  'tickets:read',
  'tickets:reply',
  'tickets:assign',
  'settings:read',
  'analytics:read',
  'coins:read',
  'delivery_agents:manage',
  'delivery_jobs:assign',
];

export const ROLES = {
  super_admin: {
    name: 'Super admin',
    description: 'Full control over the platform',
    scope: 'global',
    staff: true,
    permissions: ALL,
  },
  ops_manager: {
    name: 'Operations manager',
    description: 'Routing, orders, service requests, partners and returns',
    scope: 'global',
    staff: true,
    // Prices (shop costs, customer prices, seller price requests) are super admin + catalogue manager only
    // (user 2026-11-14). Ustaad: ops read the network (spec 23 § 3); `OPS` itself is spread into city_manager, so
    // the read is added here only.
    // Founder 2026-12-02 ("proper moderation"): ops also moderate the network and read its analytics.
    permissions: [
      ...OPS,
      'signups:follow_up',
      'ustaad:read',
      'ustaad:moderate',
      'ustaad:analytics',
      'garage:review',
    ],
  },
  city_manager: {
    name: 'City manager',
    description: 'Operations for the assigned city only',
    scope: 'city',
    staff: true,
    // Founder 2026-12-02: a city manager reads the network and its analytics for the assigned city only.
    permissions: [...OPS, 'cities:manage', 'content:write', 'ustaad:read', 'ustaad:analytics'],
  },
  support_agent: {
    name: 'Support agent',
    description: 'Tickets and customer help with masked contact details',
    scope: 'global',
    staff: true,
    permissions: [
      'orders:read',
      'service:read',
      'refunds:read',
      'refunds:initiate',
      'invoices:read',
      'customers:read',
      'signups:follow_up',
      'tickets:read',
      'tickets:reply',
      'partners:read',
      'coins:read',
      'garage:review',
      // Founder 2026-12-02: support is the grievance desk; it moderates the network (four-eyes partner at launch).
      'ustaad:read',
      'ustaad:moderate',
    ],
  },
  finance: {
    name: 'Finance',
    description: 'Payments, refunds approval, payouts and GST',
    scope: 'global',
    staff: true,
    permissions: [
      'orders:read',
      'orders:export',
      'exports:run',
      'refunds:read',
      'refunds:initiate',
      'refunds:approve',
      'payments:read',
      'payouts:read',
      'payouts:manage',
      'delivery_payouts:manage',
      'invoices:read',
      'gst:export',
      'partners:read',
      'analytics:read',
      'analytics:growth',
      'audit:read',
      'coins:read',
      'ai_cost:read',
    ],
  },
  catalogue_manager: {
    name: 'Catalogue manager',
    description: 'Products, categories, brands, fitments and imports',
    scope: 'global',
    staff: true,
    permissions: [
      'products:write',
      'products:publish',
      'products:import',
      'categories:write',
      'partners:read',
      // Shop costs and customer prices, and seller price requests (user 2026-11-14).
      'prices:write',
      'prices:approve',
      'garage:manage',
      'reviews:moderate',
      'analytics:read',
    ],
  },
  marketing: {
    name: 'Marketing',
    description: 'Content, coupons, campaigns and notifications',
    scope: 'global',
    staff: true,
    permissions: [
      'content:write',
      'content:publish',
      'coupons:write',
      'coins:read',
      // Coin grants and deductions are super admin only (user 2026-11-14); marketing keeps the rules.
      'coins:rules',
      'notifications:manage',
      'reviews:moderate',
      'analytics:read',
      // Growth tab (founder 2026-12-01): counts only, incl. network member and post counts — never network content.
      'analytics:growth',
      // Ustaad promotions slots only (spec 23 § 3); marketing never reads network content.
      'ustaad:promotions',
      // Network analytics counts (founder 2026-12-02), never content, names or phones.
      'ustaad:analytics',
    ],
  },
  community_manager: {
    name: 'Community manager',
    description: 'Moderation and verification of the Ustaad mechanics network, for the assigned city',
    // City scoped like city_manager; a grant with no city covers all cities. Never `customers:read_pii`, never
    // `exports:run`; phone numbers masked; DM content only from an open report (SR-38).
    scope: 'city',
    staff: true,
    permissions: [
      'ustaad:read',
      'ustaad:moderate',
      'ustaad:verify',
      'ustaad:location_exact',
      'ustaad:takedown',
      'ustaad:analytics',
    ],
  },
  seller_owner: {
    name: 'Shop owner',
    description: 'Runs a shop: orders, stock, staff',
    scope: 'shop',
    staff: false,
    permissions: [
      'orders:read',
      'assignments:respond',
      'orders:fulfil',
      'inventory:write',
      'returns:review',
      'payouts:read',
      'invoices:read',
      'tickets:create',
      'tickets:read',
    ],
  },
  seller_staff: {
    name: 'Shop staff',
    description: 'Handles a shop’s orders and stock',
    scope: 'shop',
    staff: false,
    permissions: ['orders:read', 'assignments:respond', 'orders:fulfil', 'inventory:write', 'tickets:create'],
  },
  workshop_owner: {
    name: 'Workshop owner',
    description: 'Runs a workshop: requests, job cards, menu, staff',
    scope: 'workshop',
    staff: false,
    permissions: [
      'service:read',
      'service:respond',
      'service:work',
      'vehicle_inspection:write',
      'roadside:respond',
      'service_menu:write',
      'payouts:read',
      'invoices:read',
      'tickets:create',
      'tickets:read',
    ],
  },
  workshop_staff: {
    name: 'Workshop staff',
    description: 'Handles a workshop’s requests and job cards',
    scope: 'workshop',
    staff: false,
    permissions: [
      'service:read',
      'service:respond',
      'service:work',
      'vehicle_inspection:write',
      'roadside:respond',
      'tickets:create',
    ],
  },
  mechanic: {
    name: 'Mechanic',
    description: 'Mechanic Network member (joining grants it; spec 23)',
    scope: 'self',
    staff: false,
    permissions: [
      'account:read',
      'account:write',
      'tickets:create',
      'ustaad:use',
      'ustaad:answer',
      'ustaad:vouch',
      'ustaad:jobs_post',
    ],
  },
  delivery_agent: {
    name: 'Delivery agent',
    description: 'MechDost delivery agent: own offers and jobs only (spec 24; accepting an invite grants it)',
    // Self scope: the agent's city and jobs come from `delivery_agents` and the job rows, never from the grant.
    scope: 'self',
    staff: false,
    permissions: [
      'account:read',
      'account:write',
      'tickets:create',
      'deliveries:read',
      'deliveries:respond',
      'deliveries:fulfil',
    ],
  },
  customer: {
    name: 'Customer',
    description: 'Every signed-in user; implicit, never stored per user',
    scope: 'self',
    staff: false,
    permissions: CUSTOMER,
  },
} as const satisfies Record<string, RoleDefinition>;

export type RoleKey = keyof typeof ROLES;
export const ROLE_KEYS = Object.keys(ROLES) as RoleKey[];
export const CUSTOMER_ROLE = 'customer' satisfies RoleKey;

export function isPermission(value: string): value is Permission {
  return Object.hasOwn(PERMISSIONS, value);
}

export function isRoleKey(value: string): value is RoleKey {
  return Object.hasOwn(ROLES, value);
}

/**
 * One role held by a user, optionally limited to a city, shop or workshop (mirrors `user_roles`).
 * `permissions` come from the database (`role_permissions`), so admin-defined custom roles work too.
 */
export interface Grant {
  role: string;
  permissions: readonly Permission[];
  cityId: string | null;
  shopId: string | null;
  workshopId: string | null;
}

/** Every signed-in user implicitly holds the customer role; it is never stored per user. */
export function customerGrant(): Grant {
  return {
    role: CUSTOMER_ROLE,
    permissions: ROLES.customer.permissions,
    cityId: null,
    shopId: null,
    workshopId: null,
  };
}

/** The thing being acted on; omitted fields are not checked (the repository must still scope its query). */
export interface Target {
  cityId?: string | null;
  shopId?: string | null;
  workshopId?: string | null;
}

function named(value: string | null | undefined): value is string {
  return value !== undefined && value !== null;
}

function covers(grantValue: string | null, target: string | null | undefined): boolean {
  if (grantValue === null) return true; // unscoped on this axis
  if (!named(target)) return true; // caller did not name a target on this axis
  return grantValue === target;
}

/**
 * Shop accounts (owner, staff) never buy on the website (user 2026-11-22): the API refuses their cart, checkout,
 * coupon and bulk-quote requests with `SELLER_CANNOT_ORDER`, and the web hides the buying actions. Workshop accounts
 * are not sellers (they may order parts for their own use as customers).
 */
export const SELLER_ROLES: readonly string[] = ['seller_owner', 'seller_staff'];

/** True when any grant is a shop role. Pure; used by the API guard and the web's role check. */
export function isSellerAccount(grants: readonly Pick<Grant, 'role'>[]): boolean {
  return grants.some((g) => SELLER_ROLES.includes(g.role));
}

/** Does any grant give `permission` over `target`? Pure; used by API middleware and services. */
export function can(grants: readonly Grant[], permission: Permission, target: Target = {}): boolean {
  return grants.some(
    (g) =>
      g.permissions.includes(permission) &&
      covers(g.cityId, target.cityId) &&
      covers(g.shopId, target.shopId) &&
      covers(g.workshopId, target.workshopId) &&
      // A shop grant never covers a workshop target and vice versa.
      !(g.shopId !== null && named(target.workshopId)) &&
      !(g.workshopId !== null && named(target.shopId)),
  );
}

/** Union of permissions across grants (for `/v1/me` and UI hints — never for authorization of a target). */
export function permissionsOf(grants: readonly Grant[]): Set<Permission> {
  const out = new Set<Permission>();
  for (const g of grants) for (const p of g.permissions) out.add(p);
  return out;
}

/**
 * Permissions held through an all-cities STAFF grant (no city, shop or workshop on the grant; a known non-staff role
 * never counts): the same rule as `cityScopeFrom(grants, p).all` in the repositories. `/v1/me` lists them so admin
 * menus hide platform-wide screens from city-scoped staff (audit batch B, 2026-12-02). Never an authorization check.
 */
export function allCitiesPermissionsOf(grants: readonly Grant[]): Set<Permission> {
  const out = new Set<Permission>();
  for (const g of grants) {
    if (g.cityId !== null || g.shopId !== null || g.workshopId !== null) continue;
    if (isRoleKey(g.role) && !ROLES[g.role].staff) continue;
    for (const p of g.permissions) out.add(p);
  }
  return out;
}
