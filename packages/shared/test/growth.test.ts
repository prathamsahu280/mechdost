/**
 * Growth analytics maths (founder 2026-12-01): traffic source of a session, page sections, IST period bucketing,
 * ratios, stickiness, funnel drop-offs and medians.
 */
import { describe, expect, it } from 'vitest';
import {
  bucketSum,
  classifyTrafficSource,
  daysOf,
  firstTouchFromSearch,
  funnelDropOffs,
  median,
  pageSection,
  parseFirstTouch,
  periodStart,
  ratioBp,
  stickinessBp,
} from '../src/growth';
import { CLIENT_EVENT_SCHEMAS } from '../src/analytics';
import { isLikelyBotUserAgent } from '../src/devices';

const self = 'mechdost.in';

describe('classifyTrafficSource', () => {
  it('is direct without a referrer or from our own host', () => {
    expect(classifyTrafficSource({ search: '', referrer: '', selfHost: self })).toEqual({
      srcGroup: 'direct',
    });
    expect(
      classifyTrafficSource({ search: '', referrer: 'https://www.mechdost.in/shop', selfHost: self }),
    ).toEqual({ srcGroup: 'direct' });
  });

  it('groups referrer hosts and keeps only the host', () => {
    expect(
      classifyTrafficSource({ search: '', referrer: 'https://www.google.co.in/search?q=x', selfHost: self }),
    ).toEqual({ srcGroup: 'search', refHost: 'google.co.in' });
    expect(
      classifyTrafficSource({ search: '', referrer: 'https://l.instagram.com/?u=1', selfHost: self })
        .srcGroup,
    ).toBe('social');
    expect(classifyTrafficSource({ search: '', referrer: 'https://wa.me/', selfHost: self }).srcGroup).toBe(
      'whatsapp',
    );
    expect(
      classifyTrafficSource({ search: '', referrer: 'https://autoblog.example/post', selfHost: self }),
    ).toEqual({
      srcGroup: 'referral',
      refHost: 'autoblog.example',
    });
  });

  it('lets UTM parameters win and drops values that look like data', () => {
    expect(
      classifyTrafficSource({
        search: '?utm_source=WhatsApp&utm_medium=broadcast&utm_campaign=diwali_2026',
        referrer: '',
        selfHost: self,
      }),
    ).toEqual({
      srcGroup: 'whatsapp',
      utmSource: 'whatsapp',
      utmMedium: 'broadcast',
      utmCampaign: 'diwali_2026',
    });
    expect(
      classifyTrafficSource({ search: '?utm_source=newsletter', referrer: '', selfHost: self }).srcGroup,
    ).toBe('campaign');
    const phone = classifyTrafficSource({ search: '?utm_source=9876543210', referrer: '', selfHost: self });
    expect(phone).toEqual({ srcGroup: 'direct' });
    expect(classifyTrafficSource({ search: '?utm_source=a b@c', referrer: '', selfHost: self })).toEqual({
      srcGroup: 'direct',
    });
  });
});

describe('pageSection', () => {
  it('maps the first path segment', () => {
    expect(pageSection('/')).toBe('home');
    expect(pageSection('/shop/exide-mileage')).toBe('shop');
    expect(pageSection('/ustaad/post/1')).toBe('ustaad');
    expect(pageSection('/login')).toBe('auth');
    expect(pageSection('/something-new')).toBe('other');
  });
});

describe('periods (IST calendar days)', () => {
  it('starts weeks on Monday and months on the 1st', () => {
    expect(periodStart('2026-12-01', 'week')).toBe('2026-11-30'); // Tuesday → Monday
    expect(periodStart('2026-11-30', 'week')).toBe('2026-11-30');
    expect(periodStart('2026-12-06', 'week')).toBe('2026-11-30'); // Sunday
    expect(periodStart('2026-12-17', 'month')).toBe('2026-12-01');
    expect(periodStart('2026-12-17', 'day')).toBe('2026-12-17');
  });

  it('sums additive values per period, zero-filled', () => {
    const days = daysOf('2026-11-28', '2026-12-02');
    expect(days).toHaveLength(5);
    const v: Record<string, number> = { '2026-11-28': 2, '2026-11-30': 3, '2026-12-02': 4 };
    expect(bucketSum(days, (d) => v[d] ?? 0, 'week')).toEqual([
      { period: '2026-11-23', value: 2 },
      { period: '2026-11-30', value: 7 },
    ]);
    expect(bucketSum(days, (d) => v[d] ?? 0, 'month')).toEqual([
      { period: '2026-11-01', value: 5 },
      { period: '2026-12-01', value: 4 },
    ]);
  });
});

describe('ratios', () => {
  it('returns basis points and null on an empty base', () => {
    expect(ratioBp(1, 3)).toBe(3333);
    expect(ratioBp(0, 0)).toBeNull();
  });

  it('stickiness is average DAU over MAU', () => {
    expect(stickinessBp([10, 20, 30], 100)).toBe(2000);
    expect(stickinessBp([], 100)).toBeNull();
    expect(stickinessBp([5], 0)).toBeNull();
  });

  it('finds the step where most people leave', () => {
    const r = funnelDropOffs([
      { step: 'visit', count: 100 },
      { step: 'product_view', count: 60 },
      { step: 'cart', count: 12 },
      { step: 'checkout', count: 10 },
    ]);
    expect(r.steps.map((s) => s.dropBp)).toEqual([null, 4000, 8000, 1667]);
    expect(r.worst).toBe('cart');
    expect(funnelDropOffs([{ step: 'visit', count: 0 }]).worst).toBeNull();
  });

  it('median of whole numbers', () => {
    expect(median([])).toBeNull();
    expect(median([5, 1, 3])).toBe(3);
    expect(median([1, 2, 3, 4])).toBe(3);
  });
});

describe('new events in the catalogue (no personal data)', () => {
  it('accepts the growth events and refuses extra fields', () => {
    expect(
      CLIENT_EVENT_SCHEMAS.page_engaged.safeParse({ path: '/shop/x', section: 'shop', seconds: 12 }).success,
    ).toBe(true);
    expect(
      CLIENT_EVENT_SCHEMAS.page_engaged.safeParse({ path: '/', section: 'home', seconds: 99_999 }).success,
    ).toBe(false);
    expect(
      CLIENT_EVENT_SCHEMAS.auth_code_sent.safeParse({ kind: 'signup', resend: false, path: '/login' })
        .success,
    ).toBe(true);
    expect(
      CLIENT_EVENT_SCHEMAS.auth_code_sent.safeParse({
        kind: 'signup',
        resend: false,
        path: '/login',
        phone: '+91',
      }).success,
    ).toBe(false);
    expect(
      CLIENT_EVENT_SCHEMAS.auth_signin_completed.safeParse({
        method: 'password',
        actor: 'staff',
        path: '/login',
      }).success,
    ).toBe(true);
    expect(
      CLIENT_EVENT_SCHEMAS.page_view.safeParse({
        path: '/',
        locale: 'en',
        srcGroup: 'search',
        refHost: 'google.com',
      }).success,
    ).toBe(true);
    expect(
      CLIENT_EVENT_SCHEMAS.page_view.safeParse({ path: '/', locale: 'en', utmSource: 'Has Spaces' }).success,
    ).toBe(false);
  });
});

describe('isLikelyBotUserAgent', () => {
  it('drops crawlers, headless browsers, tools and an empty UA; keeps real browsers', () => {
    for (const ua of [
      '',
      'Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)',
      'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0.0.0 Safari/537.36',
      'Mozilla/5.0 (Linux; Android 11; moto g power (2022)) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/109.0.0.0 Mobile Safari/537.36 Chrome-Lighthouse',
      'WhatsApp/2.23.20.0',
      'python-requests/2.31.0',
    ])
      expect(isLikelyBotUserAgent(ua)).toBe(true);
    for (const ua of [
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
    ])
      expect(isLikelyBotUserAgent(ua)).toBe(false);
  });
});

describe('WhatsApp bot link tags (founder 2026-12-14)', () => {
  it('the bot tags classify as the whatsapp group and keep utm_content', () => {
    expect(
      classifyTrafficSource({
        search: '?utm_source=whatsapp&utm_medium=bot&utm_campaign=assistant&utm_content=signup',
        referrer: '',
        selfHost: self,
      }),
    ).toEqual({
      srcGroup: 'whatsapp',
      utmSource: 'whatsapp',
      utmMedium: 'bot',
      utmCampaign: 'assistant',
      utmContent: 'signup',
    });
  });

  it('first touch: valid UTM source only, codes only, re-validated from storage', () => {
    expect(firstTouchFromSearch('?x=1')).toBeNull();
    expect(firstTouchFromSearch('?utm_source=9876543210')).toBeNull();
    expect(firstTouchFromSearch('?utm_source=whatsapp&utm_medium=bot&utm_content=product')).toEqual({
      ftSource: 'whatsapp',
      ftMedium: 'bot',
      ftContent: 'product',
    });
    expect(parseFirstTouch({ ftSource: 'whatsapp', ftMedium: 'Bad Value', at: 1 })).toEqual({
      ftSource: 'whatsapp',
    });
    expect(parseFirstTouch(null)).toBeNull();
    expect(parseFirstTouch({ ftSource: '+919876543210' })).toBeNull();
  });

  it('sign-up and order events accept the first touch and nothing else', () => {
    expect(
      CLIENT_EVENT_SCHEMAS.auth_signup_completed.safeParse({
        path: '/login',
        ftSource: 'whatsapp',
        ftContent: 'signup',
      }).success,
    ).toBe(true);
    expect(
      CLIENT_EVENT_SCHEMAS.purchase_submitted.safeParse({
        code: 'MD-RPR-2026-7K3QWX',
        valuePaise: 100,
        demo: false,
        businessPurchase: false,
        ftSource: 'whatsapp',
      }).success,
    ).toBe(true);
    expect(CLIENT_EVENT_SCHEMAS.auth_signup_completed.safeParse({ path: '/login', phone: '1' }).success).toBe(
      false,
    );
  });
});
