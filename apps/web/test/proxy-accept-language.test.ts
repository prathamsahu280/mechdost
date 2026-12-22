import { registerHooks } from 'node:module';
import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';

/**
 * GHSA-xg96-vg5r-gpm6 (next-intl <= 4.16.2): the proxy matches `Accept-Language` against our languages on every page
 * request without a language cookie. The old matcher compared every requested language with every one of ours, so one
 * ~14 KB header (Node allows 16 KB) held the server, and everyone else's requests with it. These run the real proxy.
 */
// next-intl's middleware imports `next/server` without the extension, which only Next's bundler resolves.
registerHooks({
  resolve: (specifier, context, next) =>
    next(specifier === 'next/server' ? 'next/server.js' : specifier, context),
});
const { default: proxy } = await import('../src/proxy');

const letters = 'abcdefghijklmnopqrstuvwxyz';
const letter = (n: number) => letters.charAt(n % 26);

/** About 14 KB of distinct, well-formed languages (`aba-AA`, …), none of them ours; `seed` defeats the result cache. */
function longHeader(seed: number): string {
  const tags: string[] = [];
  for (let i = 0, size = 0; size < 14_000; i++) {
    const n = i + seed * 7_919;
    const tag = `${letter(n)}${letter(n / 26)}${letter(n / 676)}-${letter(n)}${letter(n / 26)}`;
    tags.push(tag);
    size += tag.length + 1;
  }
  return tags.join(',');
}

const ask = (acceptLanguage: string, path = '/') =>
  proxy(new NextRequest(`https://mechdost.com${path}`, { headers: { 'accept-language': acceptLanguage } }));

const target = (res: Response) => res.headers.get('x-middleware-rewrite') ?? res.headers.get('location');

describe('the proxy and Accept-Language', () => {
  it('a 14 KB header costs the server about as much as reading it, not a stall', () => {
    ask('en'); // first call: module and data set-up
    const times = [1, 2, 3, 4, 5].map((seed) => {
      const header = longHeader(seed);
      expect(header.length).toBeGreaterThan(13_900);
      const started = performance.now();
      expect(target(ask(header))).toBe('https://mechdost.com/en');
      return performance.now() - started;
    });
    // Measured against plain work on the same number of languages, because a fixed limit in milliseconds failed on a slow
    // CI runner (129 ms, 2026-12-22). Fastest of five each: 4.16.3 takes 1.5 to 2 times the plain work, 4.16.2 takes
    // 19 to 26 times.
    const plain = [11, 12, 13, 14, 15].map((seed) => {
      const tags = longHeader(seed).split(',');
      const started = performance.now();
      for (const tag of tags) new Intl.Locale(tag).maximize().toString();
      return performance.now() - started;
    });
    expect(Math.min(...times) / Math.min(...plain)).toBeLessThan(8);
  });

  it('still picks the visitor language', () => {
    expect(target(ask('hi-IN,hi;q=0.9,en;q=0.5'))).toBe('https://mechdost.com/hi');
    expect(target(ask('en-IN,en;q=0.9,hi;q=0.5'))).toBe('https://mechdost.com/en');
    expect(target(ask('ta-IN,ta;q=0.9'))).toBe('https://mechdost.com/en');
    expect(target(ask('*'))).toBe('https://mechdost.com/en');
  });
});
