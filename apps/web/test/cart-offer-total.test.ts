import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ORDERED_ASKED } from '@/lib/ordered-hint';

/** What the pretend API says to "would my next order be my first?"; every question is counted. */
const api = vi.hoisted((): { asked: number; answer: unknown } => ({
  asked: 0,
  answer: { ok: true, data: { open: true } },
}));
vi.mock('@/lib/orders-api', () => ({
  authed: () => {
    api.asked += 1;
    return Promise.resolve(api.answer);
  },
}));

/** A page with these cookies and this tab memory; `marks` are the attributes on `<html>`. */
function page(cookie: string, stored: Record<string, string> = {}) {
  const marks = new Set<string>();
  const memory = new Map(Object.entries(stored));
  vi.stubGlobal('document', {
    cookie,
    documentElement: {
      setAttribute: (name: string) => marks.add(name),
      removeAttribute: (name: string) => marks.delete(name),
    },
  });
  vi.stubGlobal('window', { innerHeight: 800 });
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => memory.get(key) ?? null,
    setItem: (key: string, value: string) => memory.set(key, value),
    removeItem: (key: string) => memory.delete(key),
  });
  return { marks, memory };
}
const card = {
  matches: (selector: string) => selector === '.first-offer-cart',
  getBoundingClientRect: () => ({ top: 300 }),
} as unknown as Element;
const ask = async () => (await import('@/lib/first-order-runtime')).askFirstOrder('en', card);

afterEach(() => {
  vi.unstubAllGlobals();
  api.asked = 0;
  api.answer = { ok: true, data: { open: true } };
});

describe('whose cart has the offer taken off its total (founder 2026-12-26)', () => {
  it('nobody is signed in: not known, nothing is asked, the full total stays', async () => {
    const { marks } = page('NEXT_LOCALE=en');
    await ask();
    expect(api.asked).toBe(0);
    expect(marks.has('data-first-order')).toBe(false);
  });

  it('signed in, and the API says the next order is the first: the lower total, remembered in this tab', async () => {
    const first = page('md-signed-in=1');
    await ask();
    expect(first.marks.has('data-first-order')).toBe(true);
    expect(first.memory.get(ORDERED_ASKED)).toBe('open');
    const next = page('md-signed-in=1', { [ORDERED_ASKED]: 'open' });
    await ask();
    expect(next.marks.has('data-first-order')).toBe(true);
    expect(api.asked).toBe(1);
  });

  it('signed in, but no answer: like somebody we do not know, and the next page asks again', async () => {
    api.answer = { ok: false, code: 'NETWORK' };
    const { marks, memory } = page('md-signed-in=1');
    await ask();
    expect(marks.size).toBe(0);
    expect(memory.has(ORDERED_ASKED)).toBe(false);
    // The word an older page left in this tab says nothing about the answer.
    page('md-signed-in=1', { [ORDERED_ASKED]: '1' });
    await ask();
    expect(api.asked).toBe(2);
  });

  it('signed in, and it is not the first: card and line go in their place, the total is the full one', async () => {
    api.answer = { ok: true, data: { open: false } };
    const { marks, memory } = page('md-signed-in=1');
    await ask();
    expect(marks.has('data-first-order')).toBe(false);
    expect(marks.has('data-offer-ended')).toBe(true);
    expect(memory.get(ORDERED_ASKED)).toBe('ordered');
  });

  it('a sign-in or sign-out forgets it', async () => {
    const { marks, memory } = page('md-signed-in=1');
    await ask();
    const { forgetOrdered } = await import('@/lib/ordered-hint');
    forgetOrdered();
    expect(marks.has('data-first-order')).toBe(false);
    expect(memory.has(ORDERED_ASKED)).toBe(false);
  });
});

describe('the rule that draws it', () => {
  const css = readFileSync(join(__dirname, '../src/app/[locale]/globals.css'), 'utf8');

  it('the lower total is hidden unless the mark is there and nothing speaks against it', () => {
    expect(css).toMatch(/\n\.offer-known \{\s*visibility: hidden;\s*\}/);
    const rule =
      /html\[data-first-order\]:not\(([^{]*)\) \{\s*& \.offer-known \{\s*visibility: visible;/.exec(css);
    for (const mark of [
      '[data-offer-over]',
      '[data-offer-ended]',
      '[data-ordered]',
      "[data-partner~='shop']",
      "[data-partner~='mechanic']",
    ])
      expect(rule?.[1]).toContain(mark);
  });

  it('both sums share one place, so nothing moves when the answer comes', () => {
    expect(css).toMatch(/\.offer-both > \* \{\s*grid-area: 1 \/ 1;/);
  });
});
