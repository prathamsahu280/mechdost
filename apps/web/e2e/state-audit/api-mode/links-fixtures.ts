/**
 * Typed fixtures of the Links tab audit row (founder 2026-12-24): Admin → Analytics → Links (`API-ADM-LINKS`:
 * `links=empty|few|full|error`, long numbers and tags as the stress state). The staff member holds `analytics:growth` for every
 * city, so the tab shows; every body is checked with the shared schema.
 */
import { LinksReportDto, type LinkCounts, type LinksReport } from '@mechdost/shared/admin-links-api';
import { istDateString } from '@mechdost/shared/time';
import { KNOWN_LINKS, LINK_GOALS } from '@mechdost/shared/tracked-links';
import type { AuditCase } from '../cases.ts';
import type { Mock, Reply } from './mock-api.ts';

const DAY_MS = 86_400_000;

function counts(k: number, i: number, goals: boolean): LinkCounts {
  return {
    visits: k * (100 - i * 2),
    visitors: k * (95 - i * 2),
    signUps: k * (i % 5),
    orders: k * (i % 3),
    orderPaise: k * (i % 3) * 1_249_900,
    goals: Object.fromEntries(
      LINK_GOALS.map((g, j) => [g, goals && i % (j + 2) === 0 ? k * (j + 1) : 0]),
    ) as LinkCounts['goals'],
  };
}

export function linksBody(mode: string, long: boolean, range?: { from: string; to: string }): LinksReport {
  const now = Date.now();
  const k = long ? 1_234 : 1;
  const known = mode === 'empty' ? [] : mode === 'few' ? KNOWN_LINKS.slice(0, 2) : KNOWN_LINKS;
  const links: LinksReport['links'] = known.map(({ name, ...link }, i) => ({
    ...counts(k, i, mode === 'full'),
    ...link,
    name,
  }));
  if (mode === 'full') {
    const tag = long ? 'a-very-long-campaign-name-of-forty-signs' : 'diwali';
    links.splice(3, 0, {
      ...counts(k, 3, false),
      source: long ? tag : 'instagram',
      medium: long ? tag : 'story',
      campaign: tag,
      content: long ? tag : '',
      group: 'given',
      name: null,
    });
  }
  const from = range?.from ?? istDateString(new Date(now - 29 * DAY_MS));
  const to = range?.to ?? istDateString(new Date(now));
  return {
    range: { from, to, days: Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS) + 1 },
    links,
    other: mode === 'full' ? { ...counts(k, 44, false), tags: 7 } : null,
    totals: { signUps: k * 140, orders: k * 60, orderPaise: k * 60 * 1_249_900 },
  };
}

export function linksMocks(c: AuditCase): Mock[] {
  const mode = c.state.links ?? 'full';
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
          allCitiesPermissions: ['analytics:read', 'analytics:growth'],
        },
      }),
    },
    {
      method: 'GET',
      path: /^\/admin\/analytics\/links$/,
      schema: LinksReportDto,
      reply: ({ query }): Reply => {
        if (mode === 'error') return { status: 503, code: 'QUERY_TIMEOUT' };
        const from = query.get('from');
        const to = query.get('to');
        return {
          body: linksBody(mode, c.state.stress === 'long-text', from && to ? { from, to } : undefined),
        };
      },
    },
  ];
}
