/**
 * Admin → Analytics → WhatsApp (founder 2026-12-25): one answer of the API as a page, in both languages. Big figures first, our own
 * team apart, every message type by its name, each received message in one line of "what became of them", and people whose number
 * and name stand there only when the API sent them.
 */
import { NextIntlClientProvider } from 'next-intl';
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  WhatsappPeopleDto,
  WhatsappReportDto,
  type WhatsappReport,
} from '@mechdost/shared/admin-whatsapp-api';
import { WA_PEOPLE_FILTERS, WA_RECEIVED_KINDS, WA_RESULTS } from '@mechdost/shared/whatsapp-report';
import en from '../../../packages/shared/src/i18n/en.json';
import hi from '../../../packages/shared/src/i18n/hi.json';
import { WhatsappView } from '../src/components/portal/admin-whatsapp-api';
import { PeopleRows } from '../src/components/portal/admin-whatsapp-people';
import { latinOffenders } from './hindi-allowlist';

const figures = { messages: 0, people: 0, delivered: 0, read: 0, failed: 0 };
const report: WhatsappReport = WhatsappReportDto.parse({
  range: { from: '2026-12-24', to: '2026-12-25', days: 2 },
  sent: { messages: 12, people: 7, delivered: 11, read: 8, failed: 1 },
  received: { messages: 65, people: 14, withAccount: 3, withoutAccount: 11, answered: 61 },
  staff: { messages: 13, people: 2, delivered: 13, read: 4, failed: 0, received: 5 },
  days: [
    { day: '2026-12-24', sent: 5, received: 40 },
    { day: '2026-12-25', sent: 7, received: 25 },
  ],
  types: [
    {
      ...figures,
      template: 'order.confirmed',
      staff: false,
      messages: 9,
      people: 6,
      delivered: 9,
      read: 7,
      billable: 4,
      categories: ['utility'],
    },
    {
      ...figures,
      template: 'account.ready_photo',
      staff: false,
      messages: 2,
      people: 2,
      delivered: 2,
      read: 1,
      billable: 0,
      categories: ['marketing', 'utility'],
    },
    {
      ...figures,
      template: 'old.retired_event',
      staff: false,
      messages: 1,
      failed: 1,
      billable: 0,
      categories: [],
    },
    {
      ...figures,
      template: 'staff.application_new',
      staff: true,
      messages: 13,
      people: 2,
      delivered: 13,
      read: 4,
      billable: 13,
      categories: ['utility'],
    },
  ],
  results: [
    { result: 'answered', messages: 44 },
    { result: 'photo', messages: 10 },
    { result: 'faq', messages: 7 },
    { result: 'person', messages: 4 },
  ],
  receivedSince: null,
});
const quiet: WhatsappReport = {
  ...report,
  sent: figures,
  staff: { ...figures, received: 0 },
  received: { messages: 0, people: 0, withAccount: 0, withoutAccount: 0, answered: 0 },
  types: [],
  results: [],
};

const page = (child: ReactElement, locale: 'en' | 'hi' = 'en') =>
  renderToStaticMarkup(
    createElement(NextIntlClientProvider, {
      locale,
      messages: locale === 'en' ? en : hi,
      timeZone: 'Asia/Kolkata',
      children: child,
    }),
  );
const render = (data: WhatsappReport, locale: 'en' | 'hi' = 'en', onWiden?: () => void) =>
  page(createElement(WhatsappView, { data, ...(onWiden ? { onWiden } : {}) }), locale);
/** What a reader sees, without codes and people's own words, which are marked as such. */
const words = (html: string) =>
  html
    .replace(/<([a-z]+)[^>]*(?:lang="en"|data-user-content)[^>]*>.*?<\/\1>/gu, ' ')
    .replace(/<[^>]+>/gu, ' ');
const between = (html: string, from: string, to: string) => html.slice(html.indexOf(from), html.indexOf(to));

describe('WhatsappView', () => {
  it('opens with the figures: what we sent with its shares, then what people wrote with and without an account', () => {
    const text = words(render(report)).replace(/\s+/g, ' ');
    expect(text).toContain('Messages sent 12');
    expect(text).toContain('People reached 7');
    expect(text).toContain('Delivered 11 92% of those sent');
    expect(text).toContain('Read 8 73% of those delivered');
    expect(text).toContain('Failed 1');
    expect(text).toContain('Messages received 65 61 answered automatically');
    expect(text).toContain('People who wrote 14 3 with an account, 11 without one');
    expect(text.indexOf('Messages sent')).toBeLessThan(text.indexOf('Messages received'));
  });

  it('keeps our own team apart, in the figures and in the table of types', () => {
    const html = render(report);
    expect(words(html).replace(/\s+/g, ' ')).toContain(
      'Our own team, not counted above Sent to them 13 People 2 Written by them 5',
    );
    const ours = html.indexOf('Messages to our own team, by type');
    expect(ours).toBeGreaterThan(html.indexOf('What we sent, by type'));
    expect(html.indexOf('Staff alert: new application')).toBeGreaterThan(ours);
    // No team, no empty box.
    const alone = render({ ...report, staff: { ...figures, received: 0 }, types: report.types.slice(0, 3) });
    expect(alone).not.toContain('Our own team');
    expect(alone).not.toContain('Messages to our own team');
  });

  it('names every message type; the note of a long name stands under it, a retired key never alone', () => {
    const html = render(report);
    expect(html).toContain('Order confirmed');
    expect(html).toContain('Utility picture welcome');
    expect(html).toContain('new customer; plain account information');
    expect(html).toContain('A message type we no longer send');
    expect(html).toMatch(/lang="en"[^>]*>old\.retired_event</);
    expect(html).not.toContain('order.confirmed');
    expect(html).toContain('Marketing, Utility');
    expect(html).toContain('Not reported');
    // Counts only: what Meta charged in rupees is not known here.
    expect(html).not.toContain('₹');
  });

  it('shows the six types we send most, and says how many there are', () => {
    const many = Array.from({ length: 9 }, (_, i) => ({
      ...report.types[0]!,
      template: `old.type_${String(i)}`,
    }));
    const html = render({ ...report, types: many });
    expect(html).toContain('old.type_5');
    expect(html).not.toContain('old.type_6');
    expect(html).toContain('Show all 9 types');
    expect(render(report)).not.toContain('Show all');
  });

  it('says what became of the messages, the most frequent first, with its share', () => {
    const html = render(report);
    const list = between(html, 'What became of the messages', 'Nothing after').replace(/\s+/g, ' ');
    expect(words(list)).toMatch(/Answered by the assistant\s*44\s*68%/);
    expect(list.indexOf('Answered by the assistant')).toBeLessThan(list.indexOf('Ready-made answer'));
    expect(html).not.toContain('Still waiting');
  });

  it('says what is not here: no texts, what is not counted, and from when, only if the days are older', () => {
    const html = render(report);
    expect(html).toContain('What people wrote is never shown here.');
    expect(html).toContain('Not counted: reactions');
    expect(html).not.toContain('kept for a limited time');
    expect(render({ ...report, receivedSince: '2026-10-02' })).toContain('start on 2 Oct 2026');
  });

  it('with no message at all: one sentence and one way on, no zeros', () => {
    const html = render(quiet, 'en', () => undefined);
    expect(html).toContain('No WhatsApp message in these days.');
    expect(html).toContain('Show the last 90 days');
    expect(html).not.toContain('Messages sent');
    expect(render(quiet)).not.toContain('<button');
    // Only our own team was written to: that is something.
    expect(render({ ...quiet, staff: report.staff })).toContain('Our own team, not counted above');
  });

  it('is all Hindi on /hi, except codes and people’s own words', () => {
    for (const data of [report, quiet, { ...report, receivedSince: '2026-10-02' }])
      expect(latinOffenders(words(render(data, 'hi', () => undefined)))).toEqual([]);
  });
});

const at = '2026-12-25T06:30:00.000Z';
const line = {
  firstAt: at,
  lastAt: at,
  sent: 1,
  failed: 0,
  received: 2,
  answered: 2,
  account: true,
  staff: false,
};
const last = { by: 'us', template: 'order.confirmed' };
const full = WhatsappPeopleDto.parse({
  access: 'full',
  items: [
    { ...line, id: '0193f3a0-0000-7000-8000-000000000001', phone: '+919812345621', name: 'Asha Verma', last },
    {
      ...line,
      id: '0193f3a0-0000-7000-8000-000000000002',
      phone: '+919766554433',
      name: null,
      account: false,
      last: { by: 'them', kind: 'photo' },
    },
    {
      ...line,
      id: '0193f3a0-0000-7000-8000-000000000003',
      phone: '+919812300000',
      name: null,
      staff: true,
      last,
    },
  ],
  nextCursor: null,
});
const masked = WhatsappPeopleDto.parse({
  access: 'masked',
  items: full.items.map((p, i) => ({ ...p, phone: `••••••562${String(i)}`, name: null })),
  nextCursor: null,
});
const people = (data: typeof full, locale: 'en' | 'hi' = 'en') =>
  data.access === 'off'
    ? ''
    : page(createElement(PeopleRows, { full: data.access === 'full', items: data.items }), locale);

describe('PeopleRows', () => {
  it('an owner reads number and name, who has no account, who is our team, and the last message', () => {
    const html = people(full);
    expect(html).toContain('+91 98123 45621');
    expect(html).toMatch(/data-user-content[^>]*>Asha Verma</);
    expect(html).toContain('No account');
    expect(html).toContain('Account without a name');
    expect(html).toContain('Our team');
    expect(html).toContain('They sent a photo');
    expect(html).toContain('Order confirmed');
  });

  it('a masked number stands as it came: no name, no "without a name", nothing guessed', () => {
    const html = people(masked);
    expect(html).toContain('••••••5620');
    expect(html).toContain('Has an account');
    expect(html).not.toContain('Account without a name');
    expect(html).not.toContain('Asha');
  });

  it('a message that failed is said on the row, never added to those we sent', () => {
    const row = { ...full.items[0]!, sent: 3, failed: 1 };
    const html = people({ ...full, items: [row] } as typeof full);
    expect(words(html).replace(/\s+/g, ' ')).toMatch(/ 3 1 failed /);
    expect(words(people({ ...full, items: [row] } as typeof full, 'hi'))).toContain('1 नहीं पहुँचा');
    expect(people(full)).not.toContain('failed');
  });

  it('is all Hindi on /hi', () => {
    for (const data of [full, masked, { ...full, items: [{ ...full.items[0]!, failed: 2 }] } as typeof full])
      expect(latinOffenders(words(people(data, 'hi')))).toEqual([]);
  });
});

describe('texts', () => {
  it('every result, filter and kind of message has its words in both languages', () => {
    for (const t of [en.adminWhatsapp, hi.adminWhatsapp] as Record<string, string>[]) {
      for (const r of WA_RESULTS) expect(t[`result_${r}`], r).toBeTruthy();
      for (const f of WA_PEOPLE_FILTERS) expect(t[`filter_${f}`], f).toBeTruthy();
      for (const k of WA_RECEIVED_KINDS) expect(t[`last_${k}`], k).toBeTruthy();
    }
  });
});
