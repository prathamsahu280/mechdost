/**
 * The links we know by name (Admin → Analytics → Links, founder 2026-12-24): a link is its source, medium, campaign AND
 * content together, every tagged link the product sends is on the list, and every name exists in both languages.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LinksReportDto } from '../src/admin-links-api';
import { CLIENT_EVENT_SCHEMAS } from '../src/analytics';
import { UTM_CODE } from '../src/first-touch';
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

  it('knows the links on the posters, the QR codes and the Instagram page (addresses as printed)', () => {
    expect(nameOf('/hi/shop?category=batteries&utm_source=poster&utm_medium=qr&utm_campaign=battery')).toBe(
      'Poster 1: battery',
    );
    expect(
      nameOf(
        '/hi/shop?category=batteries&segment=truck_bus&utm_source=poster&utm_medium=qr&utm_campaign=truck',
      ),
    ).toBe('Poster 3: truck battery');
    expect(nameOf('/?utm_source=qr&utm_campaign=site')).toBe('QR code: website');
    expect(nameOf('/?utm_source=instagram&utm_medium=social&utm_campaign=bio')).toBe('Instagram page');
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
    for (const campaign of ['<b>hi</b>', 'Buy now', 'x'.repeat(41)])
      expect(LinksReportDto.safeParse({ ...report, links: [{ ...row, campaign }] }).success, campaign).toBe(
        false,
      );
    expect(LinksReportDto.safeParse({ ...report, links: [{ ...row, source: '' }] }).success).toBe(false);
  });
});
