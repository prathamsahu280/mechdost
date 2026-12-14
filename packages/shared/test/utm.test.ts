import { describe, expect, it } from 'vitest';
import { appendQuery, botContentForPath, tagBotUrl } from '../src/utm';

const TAGS = 'utm_source=whatsapp&utm_medium=bot&utm_campaign=assistant';

describe('tagBotUrl', () => {
  it('adds the four parameters to a plain URL', () => {
    expect(tagBotUrl('https://mechdost.com/shop/x', 'product')).toBe(
      `https://mechdost.com/shop/x?${TAGS}&utm_content=product`,
    );
  });
  it('keeps an existing query string and a #hash in place', () => {
    expect(tagBotUrl('https://mechdost.com/shop?category=tyres', 'product')).toBe(
      `https://mechdost.com/shop?category=tyres&${TAGS}&utm_content=product`,
    );
    expect(tagBotUrl('https://mechdost.com/help#refunds', 'support')).toBe(
      `https://mechdost.com/help?${TAGS}&utm_content=support#refunds`,
    );
    expect(tagBotUrl('https://mechdost.com/a?b=1#h', 'faq')).toBe(
      `https://mechdost.com/a?b=1&${TAGS}&utm_content=faq#h`,
    );
  });
  it('is idempotent and never duplicates a parameter', () => {
    const once = tagBotUrl('https://mechdost.com/login', 'signup');
    expect(tagBotUrl(once, 'signup')).toBe(once);
    expect(appendQuery('https://x.in/?utm_source=mail', 'utm_source=whatsapp&utm_medium=bot')).toBe(
      'https://x.in/?utm_source=mail&utm_medium=bot',
    );
  });
  it('carries no personal data: only fixed codes', () => {
    expect(tagBotUrl('https://mechdost.com/login', 'signup')).toMatch(/^[^?]*\?(utm_[a-z]+=[a-z]+&?)+$/u);
  });
});

describe('botContentForPath', () => {
  it('maps paths to the five codes (and page for the rest), English and Hindi', () => {
    expect(botContentForPath('/login')).toBe('signup');
    expect(botContentForPath('/hi/login')).toBe('signup');
    expect(botContentForPath('/shop/exide-35ah')).toBe('product');
    expect(botContentForPath('/shop?category=tyres')).toBe('product');
    expect(botContentForPath('/orders/MD-RPR-2026-7K3QWX')).toBe('order');
    expect(botContentForPath('/support')).toBe('support');
    expect(botContentForPath('/workshops')).toBe('page');
  });
});
