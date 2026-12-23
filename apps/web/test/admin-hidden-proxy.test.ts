/**
 * The real proxy, next-intl included (`admin-hidden.test.ts` replaces it). Until 4.17.3 next-intl cleaned an address up
 * before it matched it (tabs, line breaks, escapes; GHSA-xccw-x2vr-f6qm), so `/ad%09min` was served as `/admin`; now
 * only doubled slashes are. Whatever it serves, `/admin` without the staff hint is an address no page has, and `/login`
 * in real sign-in has its nonce.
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
const HINDI = ['/hi/admin', '/hi/%61dmin', '/hi/ad%09min', '/hi/%0A/admin', '/hi//admin'];
/** The addresses the console really has. Every other spelling is an unknown address, to staff as well. */
const REAL = new Set(['/admin', '//admin', '/hi/admin', '/hi//admin']);
/** Next matches a page's folder name as it is written, so only this exact path is the console. */
const CONSOLE = /^\/(en|hi)\/admin(\/|$)/;

describe('/admin without the staff hint, as next-intl serves it', () => {
  it.each([...ENGLISH, ...HINDI])('%s', (path) => {
    const home = path.startsWith('/hi') ? '/hi' : '/en';
    for (const rest of ['', '/orders']) {
      const page = served(path + rest);
      expect(page).not.toMatch(CONSOLE);
      // Its own address is routed to one nobody has; another spelling is passed on as typed, like any unknown address
      // (`e2e/admin-hidden.spec.ts` compares the answers to the byte).
      if (REAL.has(path)) expect(page).toBe(`${home}/Admin${rest}`);
      else expect(page).toBe(home === '/hi' ? path + rest : `/en${path}${rest}`);
    }
  });

  it('with the hint the console opens at its own address only, not at another spelling of it', () => {
    for (const path of [...ENGLISH, ...HINDI]) {
      const page = served(path, 'md-staff=1');
      if (REAL.has(path)) expect(page, path).toBe(path.startsWith('/hi') ? '/hi/admin' : '/en/admin');
      else expect(page, path).not.toMatch(CONSOLE);
    }
  });

  it.each(['/h%09i/admin', '/%68i/admin', '/%65n/admin'])(
    '%s: a language written another way is no language, so no page has the address',
    (path) => {
      for (const cookie of ['', 'md-staff=1']) expect(served(path, cookie)).toBe(`/en${path}`);
    },
  );

  it.each(['/ad%2509min', '/adm%250Ain/orders', '/%2561dmin', '/hi/ad%2509min', '/h%2509i/admin'])(
    '%s is escaped twice: an unknown address by itself, no page to hide',
    (path) => {
      expect(served(path)).toBe(served(path, 'md-staff=1'));
      expect(served(path)).not.toMatch(/^\/(en|hi)\/admin(\/|$)/i);
    },
  );

  it('the language prefix nobody uses is redirected like on every address, without naming the other one', () => {
    for (const [path, to] of [
      ['/en/admin', '/admin'],
      ['/HI/admin', '/hi/admin'],
      ['/en/ad%09min', '/ad%09min'],
    ] as const)
      expect(ask(path).headers.get('location'), path).toBe(`https://mechdost.com${to}`);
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
  it.each(['/login', '//login', '/login/', '/hi/login', '/hi//login'])('%s has the nonce policy', (path) => {
    vi.stubEnv('NEXT_PUBLIC_AUTH_MODE', 'firebase');
    expect(served(path)).toMatch(/^\/(en|hi)\/login\/?$/);
    expect(ask(path).headers.get('content-security-policy')).toContain("'nonce-");
  });
  it.each(['/lo%09gin', '/%6Cogin', '/%0A/login', '/hi/lo%0Dgin', '/h%09i/login'])(
    '%s is not the sign-in page, so it keeps the policy of every page',
    (path) => {
      vi.stubEnv('NEXT_PUBLIC_AUTH_MODE', 'firebase');
      expect(served(path)).not.toMatch(/^\/(en|hi)\/login\/?$/);
      expect(ask(path).headers.get('content-security-policy')).toBeNull();
    },
  );
  it('other pages, and the demo, have none', () => {
    vi.stubEnv('NEXT_PUBLIC_AUTH_MODE', 'firebase');
    expect(ask('/shop').headers.get('content-security-policy')).toBeNull();
    vi.stubEnv('NEXT_PUBLIC_AUTH_MODE', 'demo');
    expect(ask('/login').headers.get('content-security-policy')).toBeNull();
  });
});
