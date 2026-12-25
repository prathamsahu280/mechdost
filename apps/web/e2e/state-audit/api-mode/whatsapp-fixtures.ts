/**
 * Typed fixtures of the WhatsApp tab audit row (founder 2026-12-25): Admin → Analytics → WhatsApp (`API-ADM-WHATSAPP`:
 * `whatsapp=empty|few|full|error`, `people=full|masked|off|error`, long numbers and names as the stress state). Every body is checked
 * with the shared schemas, so a masked page with a full number in it fails here too.
 */
import {
  WhatsappPeopleDto,
  WhatsappReportDto,
  type WhatsappPeople,
  type WhatsappPerson,
  type WhatsappReport,
} from '@mechdost/shared/admin-whatsapp-api';
import { shiftDate } from '@mechdost/shared/analytics-range';
import { maskPhone } from '@mechdost/shared/contact-mask';
import { istDateString } from '@mechdost/shared/time';
import { WHATSAPP_TEMPLATES } from '@mechdost/shared/whatsapp';
import { WA_RECEIVED_KINDS, WA_RESULTS, type WaPeopleFilter } from '@mechdost/shared/whatsapp-report';
import type { AuditCase } from '../cases.ts';
import type { Mock, Reply } from './mock-api.ts';

const NONE = { messages: 0, people: 0, delivered: 0, read: 0, failed: 0 };
const isTeam = (key: string) => key.startsWith('staff.');

export function whatsappBody(
  mode: string,
  long: boolean,
  range?: { from: string; to: string },
): WhatsappReport {
  const today = istDateString(new Date());
  const from = range?.from ?? shiftDate(today, -29);
  const to = range?.to ?? today;
  const days = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;
  const k = long ? 123_456 : 1;
  const empty = mode === 'empty';
  // Every type we have a name for, and one from before: names of all lengths stand in one table.
  const keys = empty
    ? []
    : mode === 'few'
      ? ['order.confirmed', 'staff.application_new']
      : [...Object.keys(WHATSAPP_TEMPLATES).filter((key) => !key.startsWith('ops.')), 'old.retired_event'];
  const types = keys.map((template, i): WhatsappReport['types'][number] => {
    const messages = k * (keys.length - i);
    const failed = i % 4 === 0 ? k : 0;
    return {
      template,
      staff: isTeam(template),
      messages,
      people: Math.max(1, Math.floor((messages - failed) / 2)),
      delivered: messages - failed,
      read: Math.floor((messages - failed) / 2),
      failed,
      billable: i % 3 === 0 ? messages - failed : 0,
      categories: i % 5 === 0 ? [] : i % 7 === 0 ? ['marketing', 'utility'] : ['utility'],
    };
  });
  const sum = (team: boolean) =>
    types
      .filter((t) => t.staff === team)
      .reduce(
        (all, t) => ({
          messages: all.messages + t.messages,
          people: Math.max(all.people, t.people),
          delivered: all.delivered + t.delivered,
          read: all.read + t.read,
          failed: all.failed + t.failed,
        }),
        NONE,
      );
  const results = empty
    ? []
    : WA_RESULTS.slice(0, mode === 'few' ? 2 : WA_RESULTS.length).map((result, i) => ({
        result,
        messages: k * (40 - i * 5),
      }));
  const messages = results.reduce((all, r) => all + r.messages, 0);
  return {
    range: { from, to, days },
    sent: sum(false),
    received: {
      messages,
      people: empty ? 0 : k * 14,
      withAccount: empty ? 0 : k * 3,
      withoutAccount: empty ? 0 : k * 11,
      answered: empty ? 0 : messages - 5 * k,
    },
    staff: { ...sum(true), received: mode === 'full' ? k * 4 : 0 },
    days: Array.from({ length: days }, (_, i) => ({
      day: shiftDate(from, i),
      sent: empty ? 0 : k * (i % 4),
      received: empty ? 0 : k * (i % 7),
    })),
    types,
    results,
    receivedSince: mode === 'full' ? shiftDate(from, 3) : null,
  };
}

/** Sixty numbers, Indian and one foreign: 10, then 25, then 25. */
export function whatsappPeopleBody(
  access: string,
  long: boolean,
  q: { filter?: WaPeopleFilter; cursor?: string | null; limit?: number } = {},
): WhatsappPeople {
  if (access === 'off') return { access: 'off', items: [], nextCursor: null };
  const now = Date.now();
  const names = long
    ? [
        'श्रीमती अन्नपूर्णादेवी विश्वनाथप्रताप चंद्रवंशी-बघेल',
        'Venkatanarasimharajuvaripeta Subrahmanyam-Chandrasekharan',
      ]
    : ['Asha Verma', 'रवि साहू'];
  const templates = ['order.confirmed', 'account.ready_photo', 'order.out_for_delivery'] as const;
  const all = Array.from({ length: 60 }, (_, i) => {
    // The ninth was never reached: every message to them failed, and they never wrote.
    const never = i === 8;
    const sent = never || i % 3 === 0 ? 0 : i % 5;
    const failed = never ? 2 : i % 7 === 2 ? 1 : 0;
    const received = never ? 0 : sent === 0 ? 1 + (i % 6) : i % 2;
    const account = i % 4 !== 0;
    return {
      id: `0193f3a0-0000-7000-8000-${String(i).padStart(12, '0')}`,
      phone: i === 7 ? '+14155550123' : `+9198${String(10_000_000 + i * 7_919_137).slice(-8)}`,
      name: account && i % 8 !== 1 ? (names[i % 2] ?? null) : null,
      account,
      staff: i % 11 === 5,
      sent: long ? sent * 123_456 : sent,
      failed: long ? failed * 123_456 : failed,
      received: long ? received * 123_456 : received,
      answered: long ? received * 123_456 : received,
      firstAt: new Date(now - (i + 3) * 7_200_000).toISOString(),
      lastAt: new Date(now - i * 3_600_000).toISOString(),
      last:
        sent + failed > 0
          ? ({ by: 'us', template: templates[i % 3] ?? templates[0] } as const)
          : ({ by: 'them', kind: WA_RECEIVED_KINDS[i % 4] ?? 'text' } as const),
    };
  }).filter((p) => {
    const f = q.filter ?? 'all';
    return (f === 'all' || f === 'received' || p.sent > 0) && (f === 'all' || f === 'sent' || p.received > 0);
  });
  const at = Number(q.cursor ?? 0);
  const end = at + (q.limit ?? 10);
  const items = all.slice(at, end);
  const nextCursor = end < all.length ? String(end) : null;
  return access === 'masked'
    ? {
        access: 'masked',
        items: items.map((p) => ({ ...p, phone: maskPhone(p.phone) ?? '', name: null })),
        nextCursor,
      }
    : { access: 'full', items: items satisfies WhatsappPerson[], nextCursor };
}

export function whatsappMocks(c: AuditCase): Mock[] {
  const mode = c.state.whatsapp ?? 'full';
  const people = c.state.people ?? 'full';
  const long = c.state.stress === 'long-text';
  const contact = people === 'masked' ? [] : ['customers:read_pii'];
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
          roles: [
            { role: people === 'masked' ? 'marketing' : 'super_admin', shopId: null, workshopId: null },
          ],
          permissions: ['analytics:read', 'analytics:growth', ...contact],
          allCitiesPermissions: ['analytics:read', 'analytics:growth', ...contact],
        },
      }),
    },
    {
      method: 'GET',
      path: /^\/admin\/analytics\/whatsapp$/,
      schema: WhatsappReportDto,
      reply: ({ query }): Reply => {
        if (mode === 'error') return { status: 503, code: 'QUERY_TIMEOUT' };
        const from = query.get('from');
        const to = query.get('to');
        return { body: whatsappBody(mode, long, from && to ? { from, to } : undefined) };
      },
    },
    {
      method: 'GET',
      path: /^\/admin\/analytics\/whatsapp\/people$/,
      schema: WhatsappPeopleDto,
      reply: ({ query }): Reply =>
        people === 'error'
          ? { status: 500, code: 'INTERNAL' }
          : {
              body: whatsappPeopleBody(people, long, {
                filter: (query.get('filter') ?? 'all') as WaPeopleFilter,
                cursor: query.get('cursor'),
                limit: Number(query.get('limit') ?? 10),
              }),
            },
    },
  ];
}
