import { describe, expect, it } from 'vitest';
import {
  canOfferPage,
  destinationIdOfPath,
  resolvePageLinks,
  wantsToOpenPage,
  type ResolveInput,
} from '../src/assistant-pages';
import { SITE_DESTINATIONS } from '../src/search/site-nav';
import en from '../src/i18n/en.json';
import hi from '../src/i18n/hi.json';

const titles = (book: typeof en) => (id: string) =>
  (book.siteSearch as Record<string, string>)[`dest_${id}`] ?? null;
const guestEn: ResolveInput = { locale: 'en', roles: [], labelOf: titles(en) };

describe('resolvePageLinks (spec 18, founder 2026-12-06)', () => {
  it('turns the screenshot answer into the page name with a link, never a raw path', () => {
    const r = resolvePageLinks(
      'To book, go to the Find workshops page (/workshops) and share your location.',
      guestEn,
    );
    expect(r.text).toBe('To book, go to the Find workshops page and share your location.');
    expect(r.text).not.toContain('/workshops');
    expect(r.links).toEqual([
      { id: 'workshops', href: '/workshops', label: 'Find workshops', start: 19, open: false },
    ]);
    expect(r.text.slice(19, 19 + 'Find workshops'.length)).toBe('Find workshops');
  });

  it('resolves id citations, and open citations become the Open button', () => {
    const r = resolvePageLinks(
      'Sure, here it is: [[open:workshops]]. You can also see [[page:roadside]].',
      guestEn,
    );
    expect(r.text).toBe('Sure, here it is: Find workshops. You can also see Roadside help.');
    expect(r.links.map((l) => [l.id, l.open])).toEqual([
      ['workshops', true],
      ['roadside', false],
    ]);
  });

  it('adds the /hi prefix on the Hindi site and uses the Hindi name', () => {
    const r = resolvePageLinks('बुक करने के लिए [[page:workshops]] खोलें।', {
      locale: 'hi',
      roles: [],
      labelOf: titles(hi),
    });
    expect(r.links[0]?.href).toBe('/hi/workshops');
    expect(r.text).toContain('वर्कशॉप खोजें');
    // A Hindi-site path written by the model is recognised too.
    expect(resolvePageLinks('खोलें /hi/workshops', guestEn).links[0]?.id).toBe('workshops');
  });

  it('leaves unknown paths, URLs, javascript: and longer paths as plain text', () => {
    for (const text of [
      'See /not-a-page for more.',
      'Visit https://evil.example/workshops now.',
      'Click javascript:alert(1)/workshops',
      'Open //evil.example/workshops',
      'Open /workshops/../admin',
      'Open /workshops?next=https://evil.example',
      'Open /workshops-x',
      'Open www.mechdost.in/workshops',
      'Mail me at a@b/workshops',
      '[click](https://evil.example)',
    ]) {
      const r = resolvePageLinks(text, guestEn);
      expect(r.links, text).toEqual([]);
      expect(r.text, text).toBe(text);
    }
  });

  it('an unknown citation becomes its words, never a link or the marker', () => {
    const r = resolvePageLinks('Open [[page:evil_page]] now', guestEn);
    expect(r).toEqual({ text: 'Open evil page now', links: [] });
  });

  it('a sentence full stop after a path is fine', () => {
    const r = resolvePageLinks('Go to /workshops.', guestEn);
    expect(r.text).toBe('Go to Find workshops.');
    expect(r.links).toHaveLength(1);
  });

  it('is role aware: portal and admin pages only as plain names for people who cannot open them', () => {
    const cite = '[[page:shop_orders]] and [[page:admin_console]] and [[page:track_order]]';
    const guest = resolvePageLinks(cite, guestEn);
    expect(guest.links).toEqual([]);
    expect(guest.text).not.toContain('[[');
    const customer = resolvePageLinks(cite, { ...guestEn, roles: ['customer'] });
    expect(customer.links.map((l) => l.id)).toEqual(['track_order']);
    const shop = resolvePageLinks(cite, { ...guestEn, roles: ['customer', 'shop'] });
    expect(shop.links.map((l) => l.id)).toEqual(['shop_orders', 'track_order']);
    const admin = resolvePageLinks(cite, { ...guestEn, roles: ['admin'] });
    expect(admin.links.map((l) => l.id)).not.toContain('admin_console');
  });

  it('"take me there": the first page gets open when the person asked to go', () => {
    const r = resolvePageLinks('Here is [[page:workshops]].', { ...guestEn, openRequested: true });
    expect(r.links[0]?.open).toBe(true);
  });

  it('caps the links per answer', () => {
    const r = resolvePageLinks(Array.from({ length: 12 }, () => '[[page:workshops]]').join(' '), guestEn);
    expect(r.links.length).toBeLessThanOrEqual(8);
  });
});

describe('helpers', () => {
  it('destinationIdOfPath only knows exact registry paths', () => {
    expect(destinationIdOfPath('/workshops')).toBe('workshops');
    expect(destinationIdOfPath('/workshops/')).toBe('workshops');
    expect(destinationIdOfPath('/hi/account/orders')).toBe('track_order');
    expect(destinationIdOfPath('/')).toBeNull();
    expect(destinationIdOfPath('/hi')).toBeNull();
    expect(destinationIdOfPath('/nope')).toBeNull();
  });

  it('canOfferPage never offers admin pages', () => {
    expect(canOfferPage('/admin', ['admin'])).toBe(false);
    expect(canOfferPage('/login', [])).toBe(true);
    expect(canOfferPage('/login', ['customer'])).toBe(false);
  });

  it('canOfferPage never sends a workshop account to the Mechanic Network (founder 2026-12-06)', () => {
    expect(canOfferPage('/mechanics', ['customer'])).toBe(true);
    expect(canOfferPage('/mechanics', [])).toBe(true);
    expect(canOfferPage('/mechanics', ['customer', 'workshop'])).toBe(false);
    expect(canOfferPage('/ustaad', ['customer', 'workshop'])).toBe(false);
    expect(canOfferPage('/workshops', ['customer', 'workshop'])).toBe(true);
  });

  it('wantsToOpenPage understands English, Hinglish and Hindi', () => {
    for (const t of [
      'can u navigate me to that page pls',
      'take me there',
      'open it',
      'wahan le chalo',
      'page khol do',
      'मुझे वहाँ ले चलो',
      'पेज खोलो',
    ])
      expect(wantsToOpenPage(t), t).toBe(true);
    for (const t of ['how do I book a workshop', 'battery price for swift', 'when is my order coming'])
      expect(wantsToOpenPage(t), t).toBe(false);
  });

  it('every destination has a title in both locale files', () => {
    for (const d of SITE_DESTINATIONS) {
      expect(titles(en)(d.id), d.id).toBeTruthy();
      expect(titles(hi)(d.id), d.id).toBeTruthy();
    }
  });
});
