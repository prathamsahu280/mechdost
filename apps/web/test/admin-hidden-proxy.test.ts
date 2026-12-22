/**
 * The real proxy, next-intl included (`admin-hidden.test.ts` replaces it): next-intl cleans an address up before it
 * matches it (tabs, line breaks, doubled slashes, escapes), so what is typed and what is served differ (review
 * 2026-12-22). Whatever it serves, `/admin` without the staff hint is an address no page has, and `/login` in real
 * sign-in has its nonce.
 */
import { registerHooks } from 'node:module';
import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

// next-intl's middleware imports `next/server` without the extension, which only Next's bundler resolves.
registerHooks({
  resolve: (specifier, context, next) =>
    next(specifier === 'next/server' ? 'next/server.js' : specifier, context),
});
const { default: proxy } = await import('../src/proxy');

const ask = (path: string, cookie = '') =>
  proxy(new NextRequest(`https://mechdost.com${path}`, { headers: cookie ? { cookie } : {} }));
/** The path Next renders: the rewrite, or the address itself when it is passed on. */
const served = (path: string, cookie?: string) => {
  const to = ask(path, cookie).headers.get('x-middleware-rewrite');
  return to ? new URL(to).pathname : path;
};

const ENGLISH = [
  '/admin',
  '/%61dmin',
  '/ad%09min',
  '/ad%0Amin',
  '/ad%0Dmin',
  '/%09admin%09',
  '/%09/admin',
  '//admin',
  '/%61d%09min',
];
const HINDI = ['/hi/admin', '/hi/%61dmin', '/hi/ad%09min', '/h%09i/admin', '/hi/%0A/admin', '/hi//admin'];

describe('/admin without the staff hint, as next-intl serves it', () => {
  it.each(ENGLISH)('%s', (path) => {
    expect(served(path)).toBe('/en/Admin');
    expect(served(`${path}/orders`)).toBe('/en/Admin/orders');
  });
  it.each(HINDI)('%s', (path) => {
    expect(served(path)).toBe('/hi/Admin');
    expect(served(`${path}/orders`)).toBe('/hi/Admin/orders');
  });

  it('with the hint every spelling next-intl understands opens the console', () => {
    for (const path of ENGLISH) expect(served(path, 'md-staff=1'), path).toBe('/en/admin');
    for (const path of HINDI) expect(served(path, 'md-staff=1'), path).toBe('/hi/admin');
  });

  it.each(['/ad%2509min', '/adm%250Ain/orders', '/%2561dmin', '/hi/ad%2509min', '/h%2509i/admin'])(
    '%s is escaped twice: an unknown address by itself, no page to hide',
    (path) => {
      expect(served(path)).toBe(served(path, 'md-staff=1'));
      expect(served(path)).not.toMatch(/^\/(en|hi)\/admin(\/|$)/i);
    },
  );

  it('the language prefix nobody uses is redirected like on every address, without naming the other one', () => {
    for (const path of ['/en/admin', '/HI/admin', '/en/ad%09min'])
      expect(ask(path).headers.get('location'), path).toMatch(/^https:\/\/mechdost\.com\/(hi\/)?admin$/);
  });

  it('public pages are served as before', () => {
    expect(served('/shop')).toBe('/en/shop');
    expect(served('/hi/shop')).toBe('/hi/shop');
    expect(served('/%E0%A4%A')).toBe('/%E0%A4%A'); // malformed: passed on, never an exception
  });
});

describe('/login in real sign-in', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });
  it.each(['/login', '/lo%09gin', '/%6Cogin', '/%0A/login', '/hi/login', '/hi/lo%0Dgin', '/h%09i/login'])(
    '%s has the nonce policy',
    (path) => {
      vi.stubEnv('NEXT_PUBLIC_AUTH_MODE', 'firebase');
      expect(served(path)).toMatch(/^\/(en|hi)\/login$/);
      expect(ask(path).headers.get('content-security-policy')).toContain("'nonce-");
    },
  );
  it('other pages, and the demo, have none', () => {
    vi.stubEnv('NEXT_PUBLIC_AUTH_MODE', 'firebase');
    expect(ask('/shop').headers.get('content-security-policy')).toBeNull();
    vi.stubEnv('NEXT_PUBLIC_AUTH_MODE', 'demo');
    expect(ask('/login').headers.get('content-security-policy')).toBeNull();
  });
});
