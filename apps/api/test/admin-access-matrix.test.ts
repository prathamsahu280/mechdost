/**
 * Role × admin-entry matrix (audit batch B, 2026-12-02; spec 08, spec 13). The web's menus, tabs, panels and buttons
 * come from ONE shared table (`@mechdost/shared/admin-access`). This test signs in as every staff role (city-scoped
 * roles with a real city, never an all-cities grant by accident), asks the table what it would show, and probes the
 * real API route behind each entry: shown ⇔ the API lets the call past its permission and scope checks (any answer
 * other than 401/403/404; a 422 for an empty body means the guards passed). A drift in either direction fails here.
 * `/v1/me` must also carry the all-cities permissions the table reads.
 */
import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { ensureUser, grantRole, syncRbacCatalogue } from '@mechdost/db/repo';
import * as s from '@mechdost/db/schema';
import {
  ADMIN_ACTION_ACCESS,
  ADMIN_PANEL_ACCESS,
  ADMIN_SECTION_ACCESS,
  meets,
  type AdminAccessView,
  type AdminRules,
} from '@mechdost/shared/admin-access';
import { ROLES, type RoleKey } from '@mechdost/shared/rbac';
import type { UsageSources } from '../src/usage/check';
import { bearer, buildApp } from './helpers';

let ctx: Awaited<ReturnType<typeof buildApp>>;
let cityId = '';
let n = 0;

const STAFF_ROLES = (Object.keys(ROLES) as RoleKey[]).filter((k) => ROLES[k].staff);
const CITY_SCOPED = (role: RoleKey) => ROLES[role].scope === 'city';

/** One request the screen behind an entry makes first. `city` = add `?city=RPR` for a city-scoped role. */
interface Probe {
  method?: 'GET' | 'POST' | 'PUT';
  path: string;
  body?: unknown;
  city?: boolean;
}
const Z = '00000000-0000-7000-8000-000000000000';

const SECTION_PROBES: Record<keyof typeof ADMIN_SECTION_ACCESS, Probe[] | null> = {
  overview: null,
  // Every staff role reads its own access (founder 2026-12-08).
  account: [{ path: '/me/access' }],
  analytics: [{ path: '/admin/analytics/dashboard' }],
  orders: [{ path: '/admin/orders' }],
  refunds: [{ path: '/admin/refunds' }],
  services: [{ path: '/admin/service-requests' }],
  roadside: null, // from its panels
  delivery: null,
  quotes: [{ path: '/admin/quotes' }],
  applications: [{ path: '/admin/partner-applications' }],
  partners: null,
  catalogue: [{ path: '/admin/catalogue/products' }],
  customers: null,
  reviews: [{ path: '/admin/reviews' }],
  support: [{ path: '/admin/support/tickets' }],
  coins: [{ path: '/admin/coins/activity' }],
  coupons: [{ path: '/admin/coupons' }],
  content: [{ path: '/admin/content', city: true }],
  layout: [{ path: '/admin/site/layout', city: true }],
  settings: [{ path: '/admin/settings', city: true }],
  notifications: null,
  staff: [{ path: '/admin/staff' }],
  audit: [{ path: '/admin/audit' }],
  exports: [{ path: '/admin/exports/options' }],
  errors: [{ path: '/admin/errors' }],
  usage: [{ path: '/admin/usage' }],
  ai_cost: [{ path: '/admin/ai-usage' }],
  chatbot: [{ path: '/admin/assistant' }],
  garage: [{ path: '/admin/garage/flags' }, { path: '/admin/garage/parts' }],
  ustaad: [
    { path: '/admin/ustaad/console' },
    { path: '/admin/ustaad/analytics' },
    { path: '/admin/ustaad/members' },
  ],
};

const PANEL_PROBES: {
  [S in keyof typeof ADMIN_PANEL_ACCESS]: Record<keyof (typeof ADMIN_PANEL_ACCESS)[S], Probe[]>;
} = {
  analytics: {
    audience: [{ path: '/admin/analytics/audience' }],
    growth: [{ path: '/admin/analytics/growth' }],
    links: [{ path: '/admin/analytics/links' }],
    whatsapp: [{ path: '/admin/analytics/whatsapp' }, { path: '/admin/analytics/whatsapp/people' }],
  },
  garage: {
    flags: [{ path: '/admin/garage/flags' }],
    odometer: [{ path: '/admin/garage/odometer-reviews' }],
    photos: [{ path: '/admin/garage/owner-photos' }],
    parts: [{ path: '/admin/garage/parts?segment=2W' }],
    papers: [{ path: '/admin/garage/paper-rules' }],
  },
  ustaad: {
    queue: [{ path: '/admin/ustaad/moderation/reports?queue=open' }],
    holds: [{ path: '/admin/ustaad/moderation/reports?queue=held' }],
    appeals: [{ path: '/admin/ustaad/moderation/reports?queue=appealed' }],
    verify: [{ path: '/admin/ustaad/verifications' }],
    members: [{ path: '/admin/ustaad/members' }],
    legal: [{ path: '/admin/ustaad/legal' }],
    names: [{ path: '/admin/ustaad/reserved-names' }],
    pinned: [{ path: '/admin/ustaad/pinned' }],
    analytics: [{ path: '/admin/ustaad/analytics' }],
    month: [{ path: '/admin/ustaad/month/shortlist?city=RPR' }],
    settings: [{ path: '/admin/ustaad/settings' }],
  },
  customers: {
    accounts: [{ path: '/admin/customers/search?q=abcd' }],
    cod: [{ path: '/admin/cod-requests' }],
    signups: [{ path: '/admin/code-attempts' }],
  },
  notifications: {
    messages: [{ path: '/admin/notifications/templates' }],
    campaigns: [{ path: '/admin/campaigns' }, { path: '/admin/campaigns/results' }],
  },
  delivery: {
    jobs: [{ path: '/admin/delivery/jobs' }],
    applications: [{ path: '/admin/delivery/applications' }],
    agents: [{ path: '/admin/delivery/agents' }],
    payouts: [{ path: '/admin/delivery/payouts' }],
    requests: [{ path: '/admin/delivery/shop-mode-requests' }],
    settings: [{ path: '/admin/settings', city: true }],
  },
  roadside: {
    queue: [{ path: '/admin/roadside/queue' }],
    settings: [{ path: '/admin/roadside/settings?city=RPR' }, { path: '/admin/roadside/districts' }],
  },
  partners: {
    invites: [{ path: '/admin/partner-invites' }],
    price_requests: [{ path: '/admin/price-requests' }],
    agreement: [
      {
        method: 'POST',
        path: '/admin/agreements',
        body: {
          textEn: 'A matrix test agreement text, long enough.',
          textHi: 'मैट्रिक्स टेस्ट अनुबंध का पाठ, काफ़ी लंबा।',
        },
      },
    ],
    shops: [{ path: '/admin/shops' }],
    workshops: [{ path: '/admin/workshops' }],
    mechanics: [{ path: '/admin/mechanics' }],
    workshop_changes: [{ path: '/admin/workshop-changes' }],
    payouts: [{ path: '/admin/payouts/entries' }],
  },
};

const ACTION_PROBES: Record<keyof typeof ADMIN_ACTION_ACCESS, Probe[]> = {
  price_set: [{ method: 'PUT', path: '/admin/prices/NO-SUCH-SKU', body: {} }],
  usage_check: [{ method: 'POST', path: '/admin/usage/check' }],
  partner_invite_create: [{ method: 'POST', path: '/admin/partner-invites', body: {} }],
  partner_standing: [{ method: 'POST', path: `/admin/workshops/${Z}/standing`, body: {} }],
  workshop_change_decide: [{ method: 'POST', path: `/admin/workshop-changes/${Z}/decide`, body: {} }],
  content_publish: [{ method: 'POST', path: '/admin/content/hero.lead/en/publish', body: {} }],
  layout_save: [{ method: 'PUT', path: '/admin/site/layout', body: {} }],
  settings_save: [{ method: 'PUT', path: '/admin/settings/delivery.offer_timeout_min', body: {} }],
};

interface Person {
  role: RoleKey;
  headers: Record<string, string>;
  view: AdminAccessView;
}

async function signIn(role: RoleKey): Promise<Person> {
  n += 1;
  const uid = `matrix-${role}-${randomUUID().slice(0, 8)}`;
  const phone = `+9196${String(30_000_000 + n).slice(-8)}`;
  const token = ctx.verifier.add(`token-access-matrix-${uid}`, {
    firebaseUid: uid,
    phone,
    email: `${uid}@example.com`,
    emailVerified: true,
  });
  const user = await ensureUser(ctx.db, {
    firebaseUid: uid,
    phone,
    email: `${uid}@example.com`,
    emailVerified: true,
  });
  await grantRole(ctx.db, {
    userId: user.id,
    role,
    cityId: CITY_SCOPED(role) ? cityId : null,
    grantedBy: null,
  });
  const headers = { ...bearer(token), 'Content-Type': 'application/json' };
  const me = (await (await ctx.app.request('/v1/me', { headers })).json()) as {
    permissions: string[];
    allCitiesPermissions: string[];
  };
  return { role, headers, view: { permissions: me.permissions, allCities: me.allCitiesPermissions } };
}

async function passes(p: Person, probe: Probe): Promise<{ ok: boolean; status: number }> {
  const sep = probe.path.includes('?') ? '&' : '?';
  const path = probe.city && CITY_SCOPED(p.role) ? `${probe.path}${sep}city=RPR` : probe.path;
  const res = await ctx.app.request(`/v1${path}`, {
    method: probe.method ?? 'GET',
    headers: p.headers,
    ...(probe.body === undefined ? {} : { body: JSON.stringify(probe.body) }),
  });
  return { ok: ![401, 403, 404].includes(res.status), status: res.status };
}

async function anyPasses(p: Person, probes: Probe[]): Promise<{ ok: boolean; statuses: number[] }> {
  const out = await Promise.all(probes.map((probe) => passes(p, probe)));
  return { ok: out.some((o) => o.ok), statuses: out.map((o) => o.status) };
}

const people: Person[] = [];

beforeAll(async () => {
  const sources: UsageSources = { r2: null, cloudflareToken: null, diskPath: '.', emailConfigured: false };
  ctx = await buildApp({ usageSources: sources });
  await syncRbacCatalogue(ctx.db);
  const [state] = await ctx.db
    .insert(s.states)
    .values({ code: 'CG', name: 'Chhattisgarh', gstStateCode: '22' })
    .returning();
  const [city] = await ctx.db
    .insert(s.cities)
    .values({ stateId: state!.id, code: 'RPR', slug: 'raipur', name: 'Raipur', status: 'live' })
    .returning();
  cityId = city!.id;
  for (const role of STAFF_ROLES) people.push(await signIn(role));
}, 120_000);

describe('admin access table = API guards, for every staff role', () => {
  it('/v1/me lists all-cities permissions only for all-cities staff grants', () => {
    for (const p of people) {
      if (CITY_SCOPED(p.role)) expect(p.view.allCities, p.role).toEqual([]);
      else expect(p.view.allCities.length, p.role).toBeGreaterThan(0);
    }
  });

  it('sections', async () => {
    const drift: string[] = [];
    for (const p of people)
      for (const [section, probes] of Object.entries(SECTION_PROBES)) {
        if (!probes) continue;
        const shown = meets(ADMIN_SECTION_ACCESS[section as keyof typeof SECTION_PROBES], p.view);
        const api = await anyPasses(p, probes);
        if (shown !== api.ok)
          drift.push(`${p.role} · ${section}: menu ${String(shown)}, API ${api.statuses.join('/')}`);
      }
    expect(drift).toEqual([]);
  }, 120_000);

  it('panels (tabs and cards inside a section)', async () => {
    const drift: string[] = [];
    for (const p of people)
      for (const [section, panels] of Object.entries(PANEL_PROBES))
        for (const [panel, probes] of Object.entries(panels as Record<string, Probe[]>)) {
          const rules = (ADMIN_PANEL_ACCESS as Record<string, Record<string, AdminRules>>)[section]![panel]!;
          const shown = meets(rules, p.view);
          const api = await anyPasses(p, probes);
          if (shown !== api.ok)
            drift.push(
              `${p.role} · ${section}.${panel}: shown ${String(shown)}, API ${api.statuses.join('/')}`,
            );
        }
    expect(drift).toEqual([]);
  }, 120_000);

  it('actions (buttons)', async () => {
    const drift: string[] = [];
    for (const p of people)
      for (const [action, probes] of Object.entries(ACTION_PROBES)) {
        const shown = meets(ADMIN_ACTION_ACCESS[action as keyof typeof ACTION_PROBES], p.view);
        const api = await anyPasses(p, probes);
        if (shown !== api.ok)
          drift.push(`${p.role} · ${action}: button ${String(shown)}, API ${api.statuses.join('/')}`);
      }
    expect(drift).toEqual([]);
  }, 120_000);

  it('the city picker lists the role’s own cities and says whether "All cities" is allowed', async () => {
    const cm = people.find((p) => p.role === 'city_manager')!;
    const res = await ctx.app.request('/v1/admin/scope/cities?permission=content:write', {
      headers: cm.headers,
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ all: false, cities: [{ code: 'RPR', name: 'Raipur', nameHi: null }] });
    const settingsRead = await ctx.app.request('/v1/admin/scope/cities?permission=settings:read', {
      headers: cm.headers,
    });
    expect(((await settingsRead.json()) as { all: boolean }).all).toBe(false);
    const sup = people.find((p) => p.role === 'super_admin')!;
    const all = await ctx.app.request('/v1/admin/scope/cities?permission=settings:write', {
      headers: sup.headers,
    });
    expect(((await all.json()) as { all: boolean }).all).toBe(true);
    // A permission the person does not hold: 403, nothing listed.
    expect(
      (await ctx.app.request('/v1/admin/scope/cities?permission=settings:write', { headers: cm.headers }))
        .status,
    ).toBe(403);
    expect((await ctx.app.request('/v1/admin/scope/cities?permission=settings:read')).status).toBe(401);
  });
});
