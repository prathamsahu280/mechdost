/**
 * Admin → Analytics → Links (founder 2026-12-24): one answer of the API as a page, in both languages. Two groups, the plain name
 * or the tags as text, only the goals that have numbers, the rare tags in the last row, the share without a link, and the notes
 * that say what is not counted.
 */
import { NextIntlClientProvider } from 'next-intl';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LinksReportDto, type LinksReport } from '@mechdost/shared/admin-links-api';
import { LINK_GOALS } from '@mechdost/shared/tracked-links';
import en from '../../../packages/shared/src/i18n/en.json';
import hi from '../../../packages/shared/src/i18n/hi.json';
import { LinksView } from '../src/components/portal/admin-links-api';
import { latinOffenders } from './hindi-allowlist';

const none = Object.fromEntries(LINK_GOALS.map((g) => [g, 0]));
const counts = { visits: 0, visitors: 0, signUps: 0, orders: 0, orderPaise: 0, goals: none };
const tags = { source: 'poster', medium: 'qr', campaign: 'battery', content: '' };
const report: LinksReport = LinksReportDto.parse({
  range: { from: '2026-12-26', to: '2027-01-01', days: 7 },
  links: [
    {
      ...counts,
      ...tags,
      group: 'given',
      visits: 41,
      visitors: 33,
      signUps: 4,
      orders: 2,
      orderPaise: 1_234_500,
      name: { en: 'Poster 1: battery', hi: 'पोस्टर 1: बैटरी' },
    },
    {
      ...counts,
      source: 'qr',
      medium: '',
      campaign: 'fair',
      content: '',
      group: 'given',
      visits: 3,
      visitors: 3,
      name: null,
    },
    {
      ...counts,
      source: 'email',
      medium: 'notification',
      campaign: 'welcome',
      content: '',
      group: 'own',
      visits: 6,
      visitors: 5,
      goals: { ...none, bulk_price: 1 },
      name: { en: 'Email: welcome', hi: 'ईमेल: स्वागत' },
    },
  ],
  other: { ...counts, visits: 2, visitors: 2, tags: 2 },
  totals: { signUps: 10, orders: 5, orderPaise: 5_000_000 },
});

function render(data: LinksReport, locale: 'en' | 'hi' = 'en', onWiden?: () => void): string {
  return renderToStaticMarkup(
    createElement(NextIntlClientProvider, {
      locale,
      messages: locale === 'en' ? en : hi,
      timeZone: 'Asia/Kolkata',
      children: createElement(LinksView, { data, ...(onWiden ? { onWiden } : {}) }),
    }),
  );
}
/** What a reader sees, without the text that is a code and marked as such. */
const words = (html: string) =>
  html.replace(/<([a-z]+)[^>]*lang="en"[^>]*>.*?<\/\1>/gu, ' ').replace(/<[^>]+>/gu, ' ');

describe('LinksView', () => {
  it('shows both groups, names and tags, and the numbers of the real orders', () => {
    const html = render(report);
    expect(html).toContain('Links we give out');
    expect(html).toContain('Our own messages');
    expect(html).toContain('Poster 1: battery');
    expect(html).toContain('poster / qr / battery');
    expect(html).toContain('₹12,345');
    // No medium is a value of its own, never a silent gap.
    expect(html).toContain('qr / – / fair');
    expect(html.indexOf('Poster 1: battery')).toBeLessThan(html.indexOf('Email: welcome'));
  });

  it('shows a goal only when some link has it, and the rare tags as the last row', () => {
    const html = render(report);
    expect(html).toContain('Bulk price requests');
    expect(html).not.toContain('Roadside requests</th>');
    expect(html).not.toContain('Mechanic applications</th>');
    expect(html).toContain('Other tags, added together (2)');
    // True for all that lands there: rare ones, those beyond the fortieth, and phone numbers.
    expect(html).toContain('fewer than 3 visitors, not among the 40 largest, or with a phone number');
    expect(render({ ...report, other: null })).not.toContain('Other tags');
  });

  it('says what came without a link, who is missing, and from when online orders count', () => {
    const html = render(report);
    expect(html).toContain('4 through a link, 6 without one');
    expect(html).toContain('2 through a link, 3 without one');
    expect(html).toContain('₹12,345 through a link, ₹37,655 without one');
    expect(html).toContain('allowed analytics');
    expect(html).toContain('26 Dec 2026');
    expect(html).toContain('Visits and sign-ups from before that day are too low as well.');
  });

  it('never says less than nothing came without a link', () => {
    const html = render({ ...report, totals: { signUps: 1, orders: 0, orderPaise: 0 } });
    expect(html).toContain('4 through a link, 0 without one');
  });

  it('with no link at all: the totals stay, one sentence, and one way on', () => {
    const empty = { ...report, links: [], other: null };
    const html = render(empty, 'en', () => undefined);
    expect(html).toContain('Nobody came through a tagged link in these days.');
    expect(html).toContain('Show the last 90 days');
    expect(html).toContain('0 through a link, 10 without one');
    expect(render(empty)).not.toContain('<button');
  });

  it('is all Hindi on /hi, except the tags, which are marked as codes', () => {
    for (const data of [report, { ...report, links: [], other: null }]) {
      const html = render(data, 'hi', () => undefined);
      expect(latinOffenders(words(html))).toEqual([]);
    }
    expect(render(report, 'hi')).toContain('पोस्टर 1: बैटरी');
  });
});
