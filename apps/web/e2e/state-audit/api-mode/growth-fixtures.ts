/**
 * Typed fixtures of the Growth tab audit row (founder 2026-12-01): Admin → Analytics → Growth (`API-ADM-GROWTH`:
 * `growth=empty|full|young|error`, long numbers as the stress state). The staff member holds `analytics:growth`
 * (the `/me` permissions list), so the tab shows; every body is typed with the shared DTO and checked by its schema.
 */
import { GrowthDto, type Growth } from '@mechdost/shared/growth-api';
import { funnelDropOffs } from '@mechdost/shared/growth';
import type { AuditCase } from '../cases.ts';
import type { Mock, Reply } from './mock-api.ts';

const DAY_MS = 86_400_000;
const NOW = Date.parse('2026-12-01T06:00:00Z');
const day = (i: number) => new Date(NOW - i * DAY_MS).toISOString().slice(0, 10);

function body(mode: string, long: boolean, granularity: Growth['granularity']): Growth {
  const k = long ? 1_234 : 1;
  const zero = mode === 'empty';
  const v = (n: number) => (zero ? 0 : n * k);
  const shopping = funnelDropOffs(
    (['visit', 'product_view', 'cart', 'checkout', 'order'] as const).map((step, i) => ({
      step,
      count: v([420, 260, 48, 30, 21][i] ?? 0),
    })),
  );
  const signup = funnelDropOffs(
    (['auth_view', 'code_sent', 'code_verified', 'signup'] as const).map((step, i) => ({
      step,
      count: v([90, 61, 44, 37][i] ?? 0),
    })),
  );
  const young = mode === 'young';
  return {
    range: { from: day(29), to: day(0), days: 30 },
    granularity,
    rolledUpTo: young ? null : day(1),
    includesToday: true,
    tiles: {
      visitors: v(420),
      visitorsExact: true,
      newVisitors: v(300),
      returningVisitors: v(160),
      signups: v(37),
      conversionBp: zero ? null : 881,
      dau: v(18),
      wau: v(110),
      mau: v(420),
      stickinessBp: zero ? null : 429,
      activated: v(19),
      activeUsers: v(6),
      sessions: v(640),
      pagesPerSessionX100: zero ? null : 310,
      bounceBp: zero ? null : 4200,
      sessionSecondsP50: zero ? null : 95,
      sessionSecondsP75: zero ? null : 260,
      signupSecondsP50: zero ? null : 3_600,
      activationHoursP50: zero ? null : 30,
      checkoutSecondsP50: zero ? null : 140,
      returningBp: zero ? null : 3478,
      churnBp: zero || young ? null : 2100,
      repeatPurchaseBp: zero || young ? null : 1400,
      secondOrderDaysP50: zero || young ? null : 24,
    },
    series: Array.from({ length: granularity === 'day' ? 30 : granularity === 'week' ? 5 : 2 }, (_, i) => ({
      period: day(29 - i),
      visitors: v(10 + (i % 7) * 3),
      newVisitors: v(7 + (i % 5)),
      signups: v(i % 3),
      activated: v(i % 2),
      activeUsers: v(4 + (i % 3)),
    })),
    funnels: {
      shopping,
      signup,
      shoppingByDevice: zero
        ? []
        : [
            { device: 'mobile', funnel: shopping },
            { device: 'desktop', funnel: shopping },
          ],
      signupByDevice: zero ? [] : [{ device: 'mobile', funnel: signup }],
    },
    cohorts: zero
      ? []
      : Array.from({ length: 5 }, (_, i) => ({
          week: day(7 * i + 1),
          visitors: {
            size: v(60 - i * 5),
            d1: young || i === 0 ? null : 2400,
            d7: young || i < 2 ? null : 1100,
            d14: young || i < 3 ? null : 800,
            d30: young || i < 5 ? null : 500,
          },
          users: {
            size: i === 4 ? 6 : v(8),
            d1: young ? null : 5000,
            d7: young || i < 2 ? null : 3000,
            d14: young || i < 3 ? null : 2500,
            d30: null,
          },
        })),
    breakdowns: {
      source: zero
        ? []
        : [
            { key: 'whatsapp', visitors: v(180), sessions: v(260) },
            { key: 'direct', visitors: v(140), sessions: v(220) },
            { key: 'search', visitors: v(100), sessions: v(160) },
          ],
      device: zero
        ? []
        : [
            { key: 'mobile', visitors: v(360), sessions: v(560), bounces: v(240) },
            { key: 'desktop', visitors: v(60), sessions: v(80), bounces: v(30) },
          ],
      section: zero
        ? []
        : [
            { key: 'shop', engagedSecondsP50: 48, views: v(900) },
            { key: 'services', engagedSecondsP50: 35, views: v(300) },
            { key: 'ustaad', engagedSecondsP50: 120, views: v(240) },
          ],
    },
    network: {
      members: v(55),
      newMembers: v(12),
      memberDau: v(14),
      posts: v(80),
      cohortMembers: v(12),
      retD7Bp: zero || young ? null : 5800,
      retD30Bp: zero || young ? null : 4100,
    },
  };
}

export function growthMocks(c: AuditCase): Mock[] {
  const mode = c.state.growth ?? 'full';
  const long = c.state.stress === 'long-text';
  return [
    {
      method: 'GET',
      path: /^\/me$/,
      reply: (): Reply => ({
        body: {
          name: 'Audit User',
          phone: '+919876543210',
          email: 'audit@example.com',
          emailVerified: true,
          language: c.locale,
          version: 1,
          roles: [{ role: 'super_admin', shopId: null, workshopId: null }],
          permissions: ['analytics:read', 'analytics:growth'],
        },
      }),
    },
    {
      method: 'GET',
      path: /^\/admin\/analytics\/growth$/,
      schema: GrowthDto,
      reply: ({ query }): Reply => {
        if (mode === 'error') return { status: 503, code: 'QUERY_TIMEOUT' };
        const g = query.get('granularity');
        return { body: body(mode, long, g === 'week' || g === 'month' ? g : 'day') };
      },
    },
  ];
}
