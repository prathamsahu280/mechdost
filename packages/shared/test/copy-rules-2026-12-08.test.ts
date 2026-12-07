/**
 * Founder copy rulings 2026-12-08 (decisions "Mechanic Network: Hunar Points, Ustaad Adda …"), pinned so they cannot
 * drift back:
 * - the points are "Hunar Points" / "हुनर" everywhere a member or staff member reads them (code name Izzat);
 * - in Hindi the network is "उस्ताद अड्डा", never "मैकेनिक नेटवर्क";
 * - the Create tab's accessible name contains its visible word (WCAG 2.5.3 Label in Name);
 * - no text promises returns: no returns or exchanges, faulty/damaged/wrong parts only through support (spec 05).
 */
import { describe, expect, it } from 'vitest';
import en from '../src/i18n/en.json';
import hi from '../src/i18n/hi.json';

interface Tree {
  [key: string]: string | Tree;
}

function leaves(tree: Tree, prefix = ''): Map<string, string> {
  const out = new Map<string, string>();
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') out.set(path, value);
    else for (const [k, v] of leaves(value, path)) out.set(k, v);
  }
  return out;
}

const enLeaves = leaves(en);
const hiLeaves = leaves(hi);
const locales = [
  ['en', enLeaves],
  ['hi', hiLeaves],
] as const;

function value(m: Map<string, string>, key: string): string {
  const v = m.get(key);
  if (v === undefined) throw new Error(`missing ${key}`);
  return v;
}

describe('Mechanic Network tab names (WCAG 2.5.3 Label in Name)', () => {
  it.each(locales)('%s: the Create tab accessible name contains the visible word', (_l, m) => {
    const visible = value(m, 'ustaad.shell.tab_create');
    const aria = value(m, 'ustaad.shell.tab_create_aria');
    expect(aria.toLocaleLowerCase()).toContain(visible.toLocaleLowerCase());
  });

  it.each(locales)('%s: the header points chip keeps its {count} placeholder', (_l, m) => {
    expect(value(m, 'ustaad.shell.izzatChip')).toContain('{count}');
  });

  it('the Hindi tabs use the founder words', () => {
    expect(value(hiLeaves, 'ustaad.shell.tab_ask')).toBe('मदद माँगो');
    expect(value(hiLeaves, 'ustaad.shell.tab_create_aria')).toBe('आज का काम दिखाओ');
    expect(value(hiLeaves, 'ustaad.shell.tab_learn')).toBe('उस्ताद की क्लास');
    expect(value(hiLeaves, 'ustaad.shell.tab_jobs')).toBe('नौकरी');
    expect(value(hiLeaves, 'ustaad.shell.tab_me')).toBe('मेरा कार्ड');
    expect(value(hiLeaves, 'ustaad.shell.saved')).toBe('मेरी डायरी');
    expect(value(hiLeaves, 'ustaad.home.storiesTitle')).toBe('बेंच पर आज');
    expect(value(hiLeaves, 'ustaad.shell.rulesLink')).toContain('अड्डे के उसूल');
  });

  it('the empty feed promises the admin-set first-post reward through a placeholder, never a fixed number', () => {
    expect(value(enLeaves, 'ustaad.feed.emptyBodyReward')).toContain('{points}');
    expect(value(hiLeaves, 'ustaad.feed.emptyBodyReward')).toContain('{points}');
    expect(value(hiLeaves, 'ustaad.card.status_requested_vouch')).toContain('{needed}');
  });
});

describe('Hunar Points and Ustaad Adda names', () => {
  it('no English text says Izzat (code names in {placeholders} are fine)', () => {
    const bad = [...enLeaves].filter(([, v]) => /izzat/i.test(v.replace(/\{izzat[^}]*\}/g, '')));
    expect(bad).toEqual([]);
  });

  it('no Hindi text says इज़्ज़त for the points (the plain word "respect" in the rules title stays)', () => {
    const bad = [...hiLeaves].filter(
      ([k, v]) => /इज़्ज़त|इज्जत/.test(v) && k !== 'policies.communityRules.respectTitle',
    );
    expect(bad).toEqual([]);
  });

  it('no Hindi text says मैकेनिक नेटवर्क', () => {
    expect([...hiLeaves].filter(([, v]) => v.includes('मैकेनिक नेटवर्क'))).toEqual([]);
  });
});

describe('no returns promise (spec 05: no returns or exchanges)', () => {
  const RETURN_WINDOW_EN = [
    /\b\d+[- ]day returns?\b/i,
    /\breturns? within\b/i,
    /\breturn (it|them|the part|the product|your order)? ?within\b/i,
    /\beasy returns?\b/i,
    /\breturnable\b/i,
    /\bcan(not|'t)? be returned within\b/i,
  ];
  const RETURN_WINDOW_HI = [/(वापसी|वापस)[^।]{0,40}\d+\s*दिन/, /\d+\s*दिन[^।]{0,40}(वापसी|वापस कर)/];

  // A day window next to "return" is only allowed when the same text says there are no returns or exchanges (the
  // faulty-part claim window). The 2026-12-08 bug: "Tell us within 7 days … cannot be returned".
  const DAYS_EN = /\b(\d+|\{days\}) days?\b/i;
  const NO_RETURNS_EN = /no returns|(not|n't|cannot) (be )?returned or exchanged/i;
  const DAYS_HI = /(\d+|\{days\})\s*दिन/;
  const NO_RETURNS_HI = /वापस या बदल[ाे] नहीं|वापसी या बदलाव नहीं/;
  // Goods going back ("वापस नहीं होतीं", "वापस करें", "वापसी"), not "वापस लाएँ" (bring a visitor back).
  const RETURN_HI = /वापसी|वापस (नहीं|हो|कर|ले)/;
  const enBad = (v: string) =>
    RETURN_WINDOW_EN.some((r) => r.test(v)) ||
    (DAYS_EN.test(v) && /\breturn/i.test(v) && !NO_RETURNS_EN.test(v));
  const hiBad = (v: string) =>
    RETURN_WINDOW_HI.some((r) => r.test(v)) ||
    (DAYS_HI.test(v) && RETURN_HI.test(v) && !NO_RETURNS_HI.test(v));

  it('the guard catches the old texts', () => {
    expect(
      enBad(
        'Tell us within 7 days from your order page. After a quick check we replace it or refund you. Opened lubricants and installed batteries cannot be returned.',
      ),
    ).toBe(true);
    expect(enBad('7-day returns on every part')).toBe(true);
    expect(hiBad('7 दिनों के अंदर अपने ऑर्डर पेज से बताएँ। जाँच के बाद हम बदल देंगे। खुले हुए लुब्रिकेंट वापस नहीं होतीं।')).toBe(
      true,
    );
    expect(hiBad('7 दिन में वापसी')).toBe(true);
  });

  // "Returned within 30 days" there means a customer came back to a workshop, not goods going back.
  const NOT_GOODS = ['workshopAnalytics.', 'growth.'];
  const goods = (k: string) => !NOT_GOODS.some((p) => k.startsWith(p));

  it('English texts never offer a return window', () => {
    const bad = [...enLeaves].filter(([k, v]) => goods(k) && enBad(v));
    expect(bad).toEqual([]);
  });

  it('Hindi texts never offer a return window', () => {
    const bad = [...hiLeaves].filter(([k, v]) => goods(k) && hiBad(v));
    expect(bad).toEqual([]);
  });

  it('the home FAQ on fit says no returns and names the faulty-part window', () => {
    const a3 = value(enLeaves, 'home.faq.a3');
    expect(a3).toMatch(/not returned or exchanged/);
    expect(a3).toContain('{days}');
    expect(value(hiLeaves, 'home.faq.a3')).toContain('{days}');
  });
});
