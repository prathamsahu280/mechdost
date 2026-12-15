/**
 * Where a person lands after signing in (founder 2026-12-02: "the customers after signing in should land at the home
 * page right"), and the server's own timing split read from the sign-in answer.
 */
import { describe, expect, it } from 'vitest';
import { CLIENT_EVENT_SCHEMAS } from '@mechdost/shared/analytics';
import { signupLink } from '@mechdost/shared/assistant-sales';
import { startTiming } from '../src/lib/auth/auth-timing';
import { afterSignInPath } from '../src/lib/auth/landing';
import { parseServerTiming, serverTimingProps } from '../src/lib/auth/server-timing';

describe('the WhatsApp assistant sign-up link returns to the part (founder 2026-12-15)', () => {
  it.each([
    ['en', '/shop/exide-xplore-xltz4a', '/login'],
    ['hi', '/hi/shop/exide-xplore-xltz4a', '/hi/login'],
  ] as const)('%s: link, login page, back on the product page', (locale, product, loginPath) => {
    const url = new URL(signupLink('https://mechdost.com', locale, product));
    // 1. the link opens the sign-in page of the right language with the sign-up tags;
    expect(url.pathname).toBe(loginPath);
    expect(url.searchParams.get('utm_content')).toBe('signup');
    expect(url.searchParams.get('utm_source')).toBe('whatsapp');
    // 2. the login page reads `next` through the same safe check;
    // 3. and sends the person to that product after signing in.
    expect(afterSignInPath({ next: url.searchParams.get('next'), role: 'customer', locale })).toBe(product);
  });

  it('a link with no product signs up and lands on the home page', () => {
    const url = new URL(signupLink('https://mechdost.com', 'en', null));
    expect(afterSignInPath({ next: url.searchParams.get('next'), role: 'customer', locale: 'en' })).toBe('/');
  });
});

describe('after sign-in: where to go', () => {
  it('a customer without a return path lands on the home page of their language', () => {
    expect(afterSignInPath({ next: null, role: 'customer', locale: 'en' })).toBe('/');
    expect(afterSignInPath({ next: null, role: 'customer', locale: 'hi' })).toBe('/hi');
  });

  it('a brand-new account lands on the home page too (founder 2026-12-02, Q-LAND-1); a return path still wins', () => {
    expect(afterSignInPath({ next: null, role: 'customer', locale: 'en' })).toBe('/');
    expect(afterSignInPath({ next: null, role: 'customer', locale: 'hi' })).toBe('/hi');
    expect(afterSignInPath({ next: '/checkout', role: 'customer', locale: 'en' })).toBe('/checkout');
    // @ts-expect-error the sign-up exception is gone: no `signUp` option any more
    afterSignInPath({ next: null, role: 'customer', locale: 'en', signUp: true });
  });

  it('staff land on the admin home, partners on their portal', () => {
    expect(afterSignInPath({ next: null, role: 'admin', locale: 'en' })).toBe('/admin');
    expect(afterSignInPath({ next: null, role: 'admin', locale: 'hi' })).toBe('/hi/admin');
    expect(afterSignInPath({ next: null, role: 'shop', locale: 'en' })).toBe('/partner/shop');
    expect(afterSignInPath({ next: null, role: 'workshop', locale: 'hi' })).toBe('/hi/partner/workshop');
    expect(afterSignInPath({ next: null, role: 'delivery_agent', locale: 'en' })).toBe('/partner/delivery');
  });

  it('a same-site return path wins for every role (checkout, booking, network, admin)', () => {
    expect(afterSignInPath({ next: '/checkout', role: 'customer', locale: 'en' })).toBe('/checkout');
    expect(afterSignInPath({ next: '/hi/services/book?w=1', role: 'customer', locale: 'hi' })).toBe(
      '/hi/services/book?w=1',
    );
    expect(afterSignInPath({ next: '/ustaad', role: 'shop', locale: 'en' })).toBe('/ustaad');
    expect(afterSignInPath({ next: '/admin/orders?s=new#top', role: 'admin', locale: 'en' })).toBe(
      '/admin/orders?s=new#top',
    );
  });

  it('refuses open redirects and falls back to the role landing', () => {
    for (const bad of [
      '//evil.example',
      'https://evil.example/',
      String.raw`/\evil.example`,
      '/\t/evil.example',
      'javascript:alert(1)',
      'evil.example',
      '',
    ]) {
      expect(afterSignInPath({ next: bad, role: 'customer', locale: 'en' }), bad).toBe('/');
      expect(afterSignInPath({ next: bad, role: 'admin', locale: 'en' }), bad).toBe('/admin');
    }
  });

  it('never returns to the sign-in page itself (no loop)', () => {
    for (const loop of ['/login', '/login?next=%2Fcheckout', '/hi/login', '/hi/login/', '/login#x'])
      expect(afterSignInPath({ next: loop, role: 'customer', locale: 'en' }), loop).toBe('/');
  });
});

describe('Server-Timing from the sign-in answer', () => {
  it('reads the named stages, ignores junk, and maps them to the auth_timing props', () => {
    const map = parseServerTiming(
      'rl;dur=3.2, bot;dur=180, db;dur=12.7, pw;dur=410.4, stf;dur=200, sess;dur=9, tok;dur=2, total;dur=640, x;desc="y", bad;dur=abc',
    );
    expect(map).toEqual({ rl: 3.2, bot: 180, db: 12.7, pw: 410.4, stf: 200, sess: 9, tok: 2, total: 640 });
    expect(serverTimingProps(map)).toEqual({
      srvMs: 640,
      srvRateMs: 3,
      srvBotMs: 180,
      srvDbMs: 13,
      srvPwMs: 410,
      srvStaffMs: 200,
      srvSessionMs: 9,
      srvTokenMs: 2,
    });
    expect(parseServerTiming(null)).toEqual({});
    expect(serverTimingProps({})).toEqual({});
  });

  it('the server split and the token exchange ride on auth_timing and pass the shared schema', () => {
    let t = 0;
    const timing = startTiming('password', () => t);
    timing.note({ exchangeMs: 350.6, ...serverTimingProps({ total: 640, pw: 410 }) });
    t = 1200;
    const props = timing.done('ok');
    expect(props).toMatchObject({ exchangeMs: 351, srvMs: 640, srvPwMs: 410, totalMs: 1200 });
    expect(CLIENT_EVENT_SCHEMAS.auth_timing.safeParse({ ...props, path: '/login' }).success).toBe(true);
  });
});
