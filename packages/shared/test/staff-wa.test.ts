/**
 * Staff WhatsApp alerts (founder 2026-12-10): the three templates pass Meta's offline checks in English and Hindi with a
 * Approve/Route quick reply before the View link, the words and replies exist in both languages, and every value that goes
 * into a parameter is one clean short line.
 */
import { describe, expect, it } from 'vitest';
import {
  alertWords,
  cleanParam,
  fillWords,
  istWhen,
  itemsWord,
  phoneWord,
  rupeesWord,
  shopWord,
  staffReply,
} from '../src/staff-wa-words';
import { STAFF_WA_RESULTS, replyKeyFor } from '../src/staff-wa';
import { WHATSAPP_TEMPLATES, utilityTemplateProblem, whatsAppParamProblem } from '../src/whatsapp';
import { buildMetaTemplates, metaTemplateProblems, whatsAppBodyText } from '../src/whatsapp-meta';

const STAFF_KEYS = ['staff.application_new', 'staff.order_to_route', 'staff.order_back'] as const;

describe('staff alert templates', () => {
  it('are utility templates for staff alerts, each with an action', () => {
    for (const key of STAFF_KEYS) {
      expect(WHATSAPP_TEMPLATES[key]).toMatchObject({ category: 'utility', audience: 'staff_alert' });
      expect('action' in WHATSAPP_TEMPLATES[key]).toBe(true);
    }
  });

  it('pass the body checks (utility wording, placeholders) and the dry run in en and hi', () => {
    const built = buildMetaTemplates().filter((b) => (STAFF_KEYS as readonly string[]).includes(b.key));
    expect(built).toHaveLength(6);
    for (const b of built) {
      expect(metaTemplateProblems(b.payload), `${b.payload.name}/${b.payload.language}`).toEqual([]);
      const body = whatsAppBodyText(b.key, b.payload.language);
      expect(utilityTemplateProblem(body)).toBeNull();
      const buttons = b.payload.components.find((c) => c.type === 'BUTTONS');
      expect(buttons?.type === 'BUTTONS' && buttons.buttons.map((x) => x.type)).toEqual([
        'QUICK_REPLY',
        'URL',
      ]);
      expect(body.length).toBeLessThanOrEqual(1024);
    }
  });

  it('keep the quick-reply label static and short, and the View link on the admin pages', () => {
    for (const b of buildMetaTemplates().filter((x) => (STAFF_KEYS as readonly string[]).includes(x.key))) {
      const buttons = b.payload.components.find((c) => c.type === 'BUTTONS');
      if (buttons?.type !== 'BUTTONS') throw new Error('no buttons');
      const [reply, link] = buttons.buttons;
      expect(reply?.text.length).toBeLessThanOrEqual(25);
      expect(link?.type === 'URL' && link.url.startsWith('https://mechdost.com/admin/')).toBe(true);
    }
  });
});

describe('staff alert words', () => {
  it('have the same keys in English and Hindi', () => {
    const keys = (o: unknown): string[] =>
      Object.entries(o as Record<string, unknown>).flatMap(([k, v]) =>
        typeof v === 'object' && v !== null ? keys(v).map((x) => `${k}.${x}`) : [k],
      );
    expect(keys(alertWords('hi')).sort()).toEqual(keys(alertWords('en')).sort());
    for (const result of STAFF_WA_RESULTS) {
      const key = replyKeyFor(result);
      if (!key) continue;
      expect(staffReply('en', key, { name: 'A', time: 't', shop: 's', minutes: 5 }).length).toBeGreaterThan(
        5,
      );
      expect(staffReply('hi', key, { name: 'A', time: 't', shop: 's', minutes: 5 })).not.toBe(
        staffReply('en', key, { name: 'A', time: 't', shop: 's', minutes: 5 }),
      );
    }
  });

  it('never put a full phone number, a newline or a long value into a parameter', () => {
    expect(phoneWord('en', '+919876543210')).toBe('ending 3210');
    expect(phoneWord('hi', '+919876543210')).toContain('3210');
    expect(phoneWord('en', '+919876543210')).not.toContain('98765');
    const messy = cleanParam(`Ravi\n\tSahu   ${'x'.repeat(100)}`);
    expect(messy.length).toBeLessThanOrEqual(60);
    expect(whatsAppParamProblem(messy)).toBeNull();
    expect(cleanParam('   ')).toBe('-');
  });

  it('never cuts an emoji in half when it shortens a value (a lone surrogate is rejected by Postgres jsonb)', () => {
    for (let at = 55; at <= 62; at += 1) {
      const cut = cleanParam(`${'a'.repeat(at)}😀tail${'b'.repeat(20)}`);
      expect(cut.length).toBeLessThanOrEqual(60);
      expect(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/.test(cut)).toBe(false);
    }
  });

  it('format items, money, shop and time for staff', () => {
    expect(itemsWord('en', ['Exide battery'])).toBe('1 item: Exide battery');
    expect(itemsWord('en', ['A', 'B', 'C'])).toBe('3 items: A, B');
    expect(itemsWord('hi', ['A', 'B', 'C'])).toBe('3 आइटम: A, B');
    expect(rupeesWord(425_000)).toBe('₹4,250');
    expect(rupeesWord(425_050)).toBe('₹4,250.50');
    expect(shopWord('en', { name: 'Sharma Auto Parts', distanceKm: 2.4 })).toBe(
      'Sharma Auto Parts, 2.4 km away',
    );
    expect(shopWord('en', null)).toContain('View');
    expect(istWhen('en', new Date('2026-12-10T11:00:00Z'))).toMatch(/10 Dec/);
    expect(fillWords('a {x} {y}', { x: 1 })).toBe('a 1 {y}');
  });

  it('never answers a flood or a number we do not know', () => {
    expect(replyKeyFor('unknown_sender')).toBeNull();
    expect(replyKeyFor('rate_limited')).toBeNull();
    expect(replyKeyFor('bad_signature')).toBe('not_allowed');
  });
});
