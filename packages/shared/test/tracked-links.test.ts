/**
 * The links we know by name (Admin → Analytics → Links, founder 2026-12-24): a link is its source, medium, campaign AND
 * content together, every tagged link the product sends is on the list, and every name exists in both languages.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LinksReportDto } from '../src/admin-links-api';
import { CLIENT_EVENT_SCHEMAS } from '../src/analytics';
import { firstTouchFromSearch, isUtmCode, parseFirstTouch, utm, UTM_CODE } from '../src/first-touch';
import { KNOWN_LINKS, LINK_GOALS, linkGroupOf, linkKey, linkTags, type LinkTags } from '../src/tracked-links';
import { BOT_UTM_CONTENTS, tagBotUrl } from '../src/utm';

const keys = new Map(KNOWN_LINKS.map((l) => [linkKey(l), l]));
const nameOf = (url: string) =>
  keys.get(linkKey(linkTags(new URL(url, 'https://mechdost.com').search)))?.name.en;

describe('known links', () => {
  it('no two entries are the same link, and every tag is one the website stores', () => {
    expect(keys.size).toBe(KNOWN_LINKS.length);
    for (const l of KNOWN_LINKS) {
      expect(l.source, l.name.en).toMatch(UTM_CODE);
      for (const tag of [l.medium, l.campaign, l.content])
        if (tag !== '') expect(tag, l.name.en).toMatch(UTM_CODE);
    }
  });

  it('every name is there in English and Hindi, and no name is used twice', () => {
    for (const l of KNOWN_LINKS) {
      expect(l.name.en.length).toBeGreaterThan(3);
      expect(l.name.hi, l.name.en).toMatch(/[\u0900-\u097F]/u);
      expect(l.name.hi, l.name.en).not.toMatch(/[A-Za-z]/u);
    }
    for (const lang of ['en', 'hi'] as const)
      expect(new Set(KNOWN_LINKS.map((l) => l.name[lang])).size).toBe(KNOWN_LINKS.length);
  });

  it('knows every link we hand out: read back from the finished posters and QR pictures (2026-12-24)', () => {
    const printed = {
      '/hi/shop?category=batteries&utm_source=poster&utm_medium=qr&utm_campaign=battery': 'Poster 1: battery',
      '/hi/shop?category=lubricants&utm_source=poster&utm_medium=qr&utm_campaign=oil': 'Poster 2: engine oil',
      '/hi/shop?category=batteries&segment=truck_bus&utm_source=poster&utm_medium=qr&utm_campaign=truck':
        'Poster 3: truck battery',
      '/raipur?utm_source=poster&utm_medium=qr&utm_campaign=mechanic': 'Poster 4: garage stock',
      '/hi/roadside?utm_source=poster&utm_medium=qr&utm_campaign=roadside': 'Poster 5: roadside help',
      '/hi/ustaad?utm_source=poster&utm_medium=qr&utm_campaign=network_fault':
        'Poster 6: Mechanic Network, fault',
      '/hi/partners/apply/mechanic?utm_source=poster&utm_medium=qr&utm_campaign=network_ustad':
        'Poster 7: Mechanic Network, ustad',
      '/hi/quotes/new?utm_source=poster&utm_medium=qr&utm_campaign=formal_garage':
        'Poster 8: garages (Hindi)',
      '/shop?utm_source=poster&utm_medium=qr&utm_campaign=formal_english': 'Poster 9: MechDost (English)',
      '/hi/partners?utm_source=poster&utm_medium=qr&utm_campaign=formal_partner': 'Poster 10: partners',
      '/?utm_source=qr&utm_campaign=site': 'QR code: website',
      '/raipur?utm_source=qr&utm_campaign=raipur': 'QR code: Raipur page',
      '/shop?utm_source=qr&utm_campaign=shop': 'QR code: shop',
      '/partners/apply/mechanic?utm_source=qr&utm_campaign=mechanic': 'QR code: mechanic sign-up',
      '/partners/apply/garage?utm_source=qr&utm_campaign=garage': 'QR code: workshop sign-up',
      '/partners/apply/seller?utm_source=qr&utm_campaign=seller': 'QR code: parts shop sign-up',
      '/ustaad?utm_source=qr&utm_campaign=network': 'QR code: Mechanic Network',
      '/quotes/new?utm_source=qr&utm_campaign=quote': 'QR code: bulk price request',
      '/?utm_source=instagram&utm_medium=social&utm_campaign=bio': 'Instagram page',
    };
    for (const [url, name] of Object.entries(printed)) expect(nameOf(url), url).toBe(name);
  });

  it('the mechanic QR code and poster 4 share a campaign name and are two links', () => {
    expect(nameOf('/partners/apply/mechanic?utm_source=qr&utm_campaign=mechanic')).toBe(
      'QR code: mechanic sign-up',
    );
    expect(nameOf('/raipur?utm_source=poster&utm_medium=qr&utm_campaign=mechanic')).toBe(
      'Poster 4: garage stock',
    );
  });

  it('knows every link of the WhatsApp assistant', () => {
    for (const content of BOT_UTM_CONTENTS)
      expect(nameOf(tagBotUrl('/shop', content)), content).toMatch(/^WhatsApp assistant: /);
  });

  it('every tagged link written in the code is on the list (a new message needs a name here)', () => {
    const src = join(__dirname, '..', 'src');
    const found = new Set<string>();
    for (const file of readdirSync(src).filter((f) => f.endsWith('.ts') && f !== 'tracked-links.ts'))
      for (const [, query = ''] of readFileSync(join(src, file), 'utf8').matchAll(
        /\?(?:review=\w+&)?(utm_source=[\w&=.-]+)/gu,
      ))
        if (!query.endsWith('=')) found.add(query);
    // The product alert notice takes its campaign from the caller: price or stock.
    for (const campaign of ['price_alert', 'stock_alert'])
      found.add(`utm_source=notification&utm_medium=inapp&utm_campaign=${campaign}`);
    expect(found.size).toBeGreaterThan(10);
    for (const query of found) {
      const link = keys.get(linkKey(linkTags(`?${query}`)));
      expect(link, query).toBeDefined();
      expect(link?.group, query).toBe('own');
    }
  });
});

describe('a link the list does not know', () => {
  const tags = (t: Partial<LinkTags>): LinkTags => ({
    source: 'x',
    medium: '',
    campaign: '',
    content: '',
    ...t,
  });

  it('keeps an empty tag as a value: with and without a medium are two links', () => {
    expect(linkTags('?utm_source=qr&utm_campaign=site')).toEqual({
      source: 'qr',
      medium: '',
      campaign: 'site',
      content: '',
    });
    expect(linkKey(tags({ source: 'qr', campaign: 'site' }))).not.toBe(
      linkKey(tags({ source: 'qr', medium: 'site' })),
    );
  });

  it('is one of our own messages only when its medium says so', () => {
    expect(linkGroupOf(tags({ source: 'email', medium: 'notification', campaign: 'new_one' }))).toBe('own');
    expect(linkGroupOf(tags({ source: 'notification', medium: 'inapp' }))).toBe('own');
    expect(linkGroupOf(tags({ source: 'instagram', medium: 'story', campaign: 'diwali' }))).toBe('given');
  });
});

/** A phone number in a tag, whole or split as people write it: 98765-43210. */
const NUMBERS = [
  '9876543210',
  'x_1234567',
  '98765-43210',
  '987.654.3210',
  '98765_43210',
  'call-98765-43210',
  '98765--43210',
];

describe('a tag with a phone number in it', () => {
  it('is no tag, also when the number is split by a dash, a dot or an underscore', () => {
    for (const tag of NUMBERS) {
      expect(isUtmCode(tag), tag).toBe(false);
      expect(utm(tag), tag).toBeUndefined();
      expect(parseFirstTouch({ ftSource: tag }), tag).toBeNull();
      expect(parseFirstTouch({ ftSource: 'qr', ftCampaign: tag }), tag).toEqual({ ftSource: 'qr' });
    }
    // As it stands in an address, the dash written as %2D.
    expect(firstTouchFromSearch('?utm_source=98765%2D43210')).toBeNull();
    expect(linkTags('?utm_source=qr&utm_campaign=98765%2D43210').campaign).toBe('');
  });

  it('a date, a year and an ordinary name with numbers stay', () => {
    for (const tag of ['2026-12-25', 'diwali_2026', '2026.12', 'shop-12_100ah', '5w-30'])
      expect(utm(tag), tag).toBe(tag);
  });
});

/** What the browser sends, and what the report answers. */
describe('goal events', () => {
  const LINK = { ftSource: 'qr', ftCampaign: 'quote' };

  it('a goal is a code from the list, the public code of the thing made, and the first link', () => {
    const goal = CLIENT_EVENT_SCHEMAS.goal_reached;
    expect(goal.safeParse({ goal: 'bulk_price', code: 'QT-RPR-2026-ABC123', ...LINK }).success).toBe(true);
    expect(goal.safeParse({ goal: 'mechanic_application', code: 'PA-RPR-2026-ABC123' }).success).toBe(true);
    // The booking has its own event; free words, a phone number or an extra field never pass.
    expect(goal.safeParse({ goal: 'workshop_booking', code: 'SR-RPR-2026-ABC123' }).success).toBe(false);
    expect(goal.safeParse({ goal: 'bulk_price', code: '9876543210' }).success).toBe(false);
    expect(goal.safeParse({ goal: 'bulk_price', code: 'QT-RPR-2026-ABC123', name: 'Asha' }).success).toBe(
      false,
    );
    expect(
      goal.safeParse({ goal: 'bulk_price', code: 'QT-RPR-2026-ABC123', ftSource: 'Asha V' }).success,
    ).toBe(false);
  });

  it('a tag with a phone number in it is refused at the API too, on visits, orders and goals', () => {
    const visit = { path: '/', locale: 'en', srcGroup: 'campaign' };
    for (const tag of NUMBERS) {
      expect(CLIENT_EVENT_SCHEMAS.page_view.safeParse({ ...visit, utmSource: tag }).success, tag).toBe(false);
      expect(
        CLIENT_EVENT_SCHEMAS.page_view.safeParse({ ...visit, utmSource: 'qr', utmCampaign: tag }).success,
        tag,
      ).toBe(false);
      expect(
        CLIENT_EVENT_SCHEMAS.goal_reached.safeParse({
          goal: 'bulk_price',
          code: 'QT-RPR-2026-ABC123',
          ftSource: tag,
        }).success,
        tag,
      ).toBe(false);
    }
    expect(CLIENT_EVENT_SCHEMAS.page_view.safeParse({ ...visit, utmSource: 'diwali_2026' }).success).toBe(
      true,
    );
  });

  it('a booking carries the first link too', () => {
    const booking = CLIENT_EVENT_SCHEMAS.booking_confirmed;
    const props = { code: 'SR-RPR-2026-ABC123', workshop: 'sharma-motors', demo: false };
    expect(booking.safeParse(props).success).toBe(true);
    expect(booking.safeParse({ ...props, ...LINK }).success).toBe(true);
  });
});

describe('the report answer', () => {
  const goals = Object.fromEntries(LINK_GOALS.map((g) => [g, 0]));
  const counts = { visits: 4, visitors: 3, signUps: 1, orders: 1, orderPaise: 48_900, goals };
  const row = {
    ...counts,
    group: 'given',
    source: 'qr',
    medium: '',
    campaign: 'site',
    content: '',
    name: { en: 'QR code: website', hi: 'क्यूआर कोड: वेबसाइट' },
  };
  const report = {
    range: { from: '2026-12-01', to: '2026-12-24', days: 24 },
    links: [row, { ...row, source: 'instagram', campaign: 'diwali', name: null }],
    other: { ...counts, tags: 2 },
    totals: { signUps: 9, orders: 4, orderPaise: 190_000 },
  };

  it('accepts counts and tags, and refuses a tag that is not one (nobody writes text into the admin)', () => {
    expect(LinksReportDto.parse(report)).toEqual(report);
    expect(LinksReportDto.safeParse({ ...report, other: null }).success).toBe(true);
    for (const campaign of ['<b>hi</b>', 'Buy now', 'x'.repeat(41), ...NUMBERS])
      expect(LinksReportDto.safeParse({ ...report, links: [{ ...row, campaign }] }).success, campaign).toBe(
        false,
      );
    expect(LinksReportDto.safeParse({ ...report, links: [{ ...row, source: '' }] }).success).toBe(false);
  });
});
