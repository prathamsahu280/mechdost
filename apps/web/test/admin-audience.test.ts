import { NextIntlClientProvider } from 'next-intl';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AudienceDto, type Audience } from '@mechdost/shared/admin-audience-api';
import en from '../../../packages/shared/src/i18n/en.json';
import hi from '../../../packages/shared/src/i18n/hi.json';
import { AudienceView } from '../src/components/portal/admin-audience-api';

/**
 * Admin → Analytics → Visitors and sign-ins (founder 2026-12-03): the figures render from one API answer in English
 * and Hindi — tiles, hourly labels, the role table, top pages and sources — and "active users" without a roll-up yet
 * says so instead of showing zero.
 */
const today: Audience = AudienceDto.parse({
  range: 'today',
  from: '2026-12-03',
  to: '2026-12-03',
  bucket: 'hour',
  totals: {
    visitors: 128,
    pageViews: 410,
    newVisitors: 90,
    returningVisitors: 38,
    signIns: 17,
    signedInUsers: 12,
    signUps: 5,
    activeUsers: 21,
  },
  signInsByRole: [
    { role: 'customer', signIns: 10, users: 8 },
    { role: 'shop', signIns: 3, users: 2 },
    { role: 'workshop', signIns: 1, users: 1 },
    { role: 'mechanic', signIns: 0, users: 0 },
    { role: 'delivery', signIns: 0, users: 0 },
    { role: 'staff', signIns: 3, users: 1 },
  ],
  series: Array.from({ length: 24 }, (_, h) => ({
    key: String(h),
    visitors: h,
    signIns: h % 3,
    signUps: 0,
  })),
  topPages: [{ path: '/shop', views: 120, visitors: 60 }],
  sources: [
    { group: 'whatsapp', source: 'wa.me', visitors: 14 },
    { group: 'direct', source: null, visitors: 70 },
  ],
});

function render(data: Audience, locale: 'en' | 'hi' = 'en'): string {
  return renderToStaticMarkup(
    createElement(NextIntlClientProvider, {
      locale,
      messages: locale === 'en' ? en : hi,
      timeZone: 'Asia/Kolkata',
      children: createElement(AudienceView, { data }),
    }),
  );
}

describe('AudienceView', () => {
  it('shows the tiles, role split, pages and sources', () => {
    const html = render(today);
    expect(html).toContain('Visitors (unique devices)');
    expect(html).toContain('128');
    expect(html).toContain('90 new · 38 returning');
    expect(html).toContain('12 people signed in');
    expect(html).toContain('Visitors by hour');
    expect(html).toContain('Delivery partners');
    expect(html).toContain('/shop');
    expect(html).toContain('wa.me');
    expect(html).toContain('No site named');
  });

  it('says active users come after tonight when the roll-up has not run', () => {
    const series = Array.from({ length: 30 }, (_, i) => ({
      key: `2026-11-${String(i + 1).padStart(2, '0')}`,
      visitors: i,
      signIns: 1,
      signUps: 0,
    }));
    const html = render({
      ...today,
      range: '30d',
      bucket: 'day',
      series,
      totals: { ...today.totals, activeUsers: null },
    });
    expect(html).toContain('Shown after tonight&#x27;s update');
    expect(html).toContain('Visitors by day');
  });

  it('renders in Hindi without raw keys', () => {
    const html = render(today, 'hi');
    expect(html).toContain('विज़िटर (अलग-अलग डिवाइस)');
    expect(html).toContain('भूमिका के अनुसार साइन-इन');
    expect(html).not.toMatch(/analytics_api_aud_/);
  });
});
