/**
 * `/admin` looks like it does not exist to anyone who is not staff (founder 2026-12-22; decisions, spec 13). The rules,
 * the proxy, the hint cookie's life (deploy day, sign-in, switch, revoke, sign-out) and the places that must not name
 * the console. The HTML itself is compared in `e2e/admin-hidden.spec.ts`.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';
import { readSearchNavOverrides, searchNavPart } from '@mechdost/shared/site-nav-overrides';
import robots from '../src/app/robots';
import { readAdminPages } from '../src/lib/admin-search-items';
import { adminHidden, missingTwin } from '../src/lib/admin-hidden';
import { isConsolePath, missingPage, staffForward } from '../src/lib/auth/landing';
import proxy from '../src/proxy';

// next-intl's middleware cannot load outside Next (it imports `next/server` without the extension): its three answers,
// as `i18n/routing.ts` sets it up. The real one runs in `e2e/admin-hidden.spec.ts`.
vi.mock('next-intl/middleware', () => ({
  default: () => (req: NextRequest) => {
    const { pathname, search } = req.nextUrl;
    if (/^\/hi(\/|$)/.test(pathname)) return NextResponse.next();
    if (req.cookies.get('NEXT_LOCALE')?.value === 'hi')
      return NextResponse.redirect(new URL(`/hi${pathname}${search}`, req.url));
    return NextResponse.rewrite(new URL(`/en${pathname}${search}`, req.url));
  },
}));

const src = (p: string) => readFileSync(join(__dirname, '../src', p), 'utf8');

describe('who the server hides it from', () => {
  it.each([undefined, '', '0', 'true', '11'])('hint %j: hidden', (hint) => {
    expect(adminHidden(hint)).toBe(true);
  });
  it('only the exact value shows it', () => {
    expect(adminHidden('1')).toBe(false);
  });

  it.each([
    ['/admin', '/en/Admin'],
    ['/admin/', '/en/Admin/'],
    ['/admin/orders', '/en/Admin/orders'],
    ['/admin/nope/deep', '/en/Admin/nope/deep'],
    ['/hi/admin', '/hi/Admin'],
    ['/hi/admin/orders', '/hi/Admin/orders'],
    ['/admin/a%20b', '/en/Admin/a%20b'],
    ['/en/admin/orders', '/en/Admin/orders'],
    ['/admin/%E0%A4%A', '/en/Admin/%E0%A4%A'],
  ])('%s is answered as %s, which no page has', (path, twin) => {
    expect(missingTwin(path)).toBe(twin);
  });
  it.each([
    '/',
    '/hi',
    '/administrator',
    '/admin-x',
    '/shop/admin',
    '/partner/shop',
    '/hi/shop',
    '/Admin',
    // Other spellings: neither next-intl (4.17.3 on) nor Next's router serves them as the console, with or without the
    // hint (asked of the real server 2026-12-23), so they are answered as they are, like any unknown address.
    '/%61dmin',
    '/en/%61dmin',
    '/hi/%61%64min/orders',
    '/%68i/admin',
    '/ad%09min',
    '/adm%0Ain/orders',
    '/hi/ad%0Dmin',
    '/h%09i/admin',
    '/hi/%09/admin',
    '/%2561dmin',
    '/ad%2509min',
    '/hi/ad%250Amin',
    '/admin%2Forders',
    '/%',
    '/%E0%A4%A/admin',
    '/hi/%zz',
  ])('%s is not touched', (path) => {
    expect(missingTwin(path)).toBeNull();
  });
});

describe('the proxy', () => {
  const ask = (path: string, cookie = '', headers: Record<string, string> = {}) =>
    proxy(
      new NextRequest(`https://mechdost.com${path}`, {
        headers: { ...headers, ...(cookie ? { cookie } : {}) },
      }),
    );
  const target = (path: string, cookie?: string) => ask(path, cookie).headers.get('x-middleware-rewrite');

  it('guests, customers and partners are routed to an address without a page, in both languages', () => {
    for (const cookie of ['', 'md-signed-in=1', 'md-signed-in=1; md-partner=shop', 'md-staff=0']) {
      expect(target('/admin/orders?order=X', cookie), cookie).toBe(
        'https://mechdost.com/en/Admin/orders?order=X',
      );
      expect(target('/hi/admin', cookie), cookie).toBe('https://mechdost.com/hi/Admin');
      expect(ask('/hi/admin', cookie).headers.has('x-middleware-next'), cookie).toBe(false);
    }
  });

  it('an escaped spelling is passed on as typed (no page has it), and a malformed escape never throws', () => {
    expect(target('/%61dmin/orders')).toBe('https://mechdost.com/en/%61dmin/orders');
    for (const path of ['/%E0%A4%A', '/admin/%E0%A4%A', '/hi/%']) expect(() => ask(path), path).not.toThrow();
  });

  it('the same goes for a client-side navigation (RSC request)', () => {
    const res = ask('/admin/orders', '', { rsc: '1' });
    expect(res.headers.get('x-middleware-rewrite')).toBe('https://mechdost.com/en/Admin/orders');
  });

  it('staff reach the console', () => {
    expect(target('/admin/orders', 'md-staff=1')).toBe('https://mechdost.com/en/admin/orders');
    expect(target('/hi/admin', 'md-staff=1') ?? '').not.toContain('Admin');
  });

  it('the language redirect is the one every address gets and never shows the other address', () => {
    const res = ask('/admin', 'NEXT_LOCALE=hi');
    expect(res.headers.get('location')).toBe('https://mechdost.com/hi/admin');
  });
});

describe('the hint cookie', () => {
  const store = new Map<string, string>();
  let jar: Map<string, string>;
  let reload: ReturnType<typeof vi.fn>;
  let written: string[];
  const staffCookie = () => jar.get('md-staff') === '1';

  /** One page load of this browser: fresh modules, the same cookies and storage. */
  async function pageLoad(pathname: string) {
    vi.resetModules();
    reload = vi.fn();
    written = [];
    const win = Object.assign(new EventTarget(), { localStorage: storage, sessionStorage: storage });
    vi.stubGlobal('window', win);
    vi.stubGlobal('localStorage', storage);
    vi.stubGlobal('sessionStorage', storage);
    vi.stubGlobal('location', { pathname, reload, origin: 'https://mechdost.com' });
    vi.stubGlobal('document', {
      addEventListener: () => undefined,
      documentElement: {
        getAttribute: () => null,
        setAttribute: () => undefined,
        removeAttribute: () => undefined,
        dataset: {},
      },
      get cookie() {
        return [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
      },
      set cookie(line: string) {
        written.push(line);
        const [pair = ''] = line.split(';');
        const [name = '', value = ''] = pair.split('=');
        if (line.includes('max-age=0')) jar.delete(name);
        else jar.set(name, value);
      },
    });
    return import('../src/demo/session');
  }
  const storage = {
    get length() {
      return store.size;
    },
    key: (i: number) => [...store.keys()][i] ?? null,
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  };
  const me = (
    roles: { role: string; shopId: string | null; workshopId: string | null }[],
    expired = false,
  ) => ({
    authUid: 'uid-a',
    name: 'A',
    phone: '+919876500000',
    email: 'a@example.com',
    emailVerified: true,
    language: 'en',
    roles,
    ...(expired ? { staffSessionExpired: true } : {}),
  });
  const STAFF = [{ role: 'super_admin', shopId: null, workshopId: null }];

  beforeEach(() => {
    store.clear();
    jar = new Map();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sign-in: staff get it; customers, sellers, workshops and mechanics do not', async () => {
    const s = await pageLoad('/login');
    s.adoptRealAccount(me(STAFF));
    expect(staffCookie()).toBe(true);
    for (const roles of [
      [],
      [{ role: 'shop_owner', shopId: 's', workshopId: null }],
      [{ role: 'workshop_owner', shopId: null, workshopId: 'w' }],
      [{ role: 'mechanic', shopId: null, workshopId: null }],
    ]) {
      s.adoptRealAccount(me(roles));
      expect(staffCookie(), JSON.stringify(roles)).toBe(false); // also: switching from staff to this account
    }
  });

  it('deploy day: staff signed in before the hint existed get it on any page', async () => {
    (await pageLoad('/login')).adoptRealAccount(me(STAFF));
    jar.delete('md-staff');
    (await pageLoad('/shop')).sessionSnapshot();
    expect(staffCookie()).toBe(true);
    expect(reload).not.toHaveBeenCalled();
  });

  it.each(['/admin', '/admin/orders', '/hi/admin/orders'])(
    'deploy day: %s opened first loads once more, and only once',
    async (path) => {
      (await pageLoad('/login')).adoptRealAccount(me(STAFF));
      jar.delete('md-staff');
      (await pageLoad(path)).sessionSnapshot();
      expect(reload).toHaveBeenCalledTimes(1);
      (await pageLoad(path)).sessionSnapshot();
      expect(reload).not.toHaveBeenCalled();
    },
  );

  it('staff: written again on every page load (Safari drops a script cookie after 7 days), without a reload', async () => {
    (await pageLoad('/login')).adoptRealAccount(me(STAFF));
    for (const path of ['/', '/admin/orders']) {
      (await pageLoad(path)).sessionSnapshot();
      expect(written.filter((c) => c.startsWith('md-staff=')).join(), path).toMatch(
        /^md-staff=1; path=\/; max-age=31536000;/,
      );
      expect(reload, path).not.toHaveBeenCalled();
    }
  });

  it('a customer browser never writes it', async () => {
    (await pageLoad('/login')).adoptRealAccount(me([]));
    (await pageLoad('/')).sessionSnapshot();
    expect(written.join()).not.toContain('md-staff');
  });

  it('a browser that refuses cookies never reloads in a loop', async () => {
    (await pageLoad('/login')).adoptRealAccount(me(STAFF));
    jar = Object.assign(new Map<string, string>(), { set: () => jar });
    (await pageLoad('/admin')).sessionSnapshot();
    expect(reload).not.toHaveBeenCalled();
  });

  it('an ended staff session keeps it, so the calm "sign in again" card still shows', async () => {
    (await pageLoad('/login')).adoptRealAccount(me([], true));
    expect(staffCookie()).toBe(true);
    jar.delete('md-staff');
    (await pageLoad('/admin')).sessionSnapshot();
    expect(staffCookie()).toBe(true);
  });

  it('a guest or customer with a stale or hand-set hint loses it on the next page', async () => {
    jar.set('md-staff', '1');
    (await pageLoad('/')).sessionSnapshot();
    expect(staffCookie()).toBe(false);
  });

  it('sign-out clears it', async () => {
    const s = await pageLoad('/login');
    s.adoptRealAccount(me(STAFF));
    s.signOut();
    expect(staffCookie()).toBe(false);
  });

  it('a revoked role clears it for good; a role granted later comes with the next sign-in', async () => {
    let s = await pageLoad('/login');
    s.adoptRealAccount(me(STAFF));
    s.dropStaffRole(me([]));
    expect(s.sessionSnapshot()?.role).toBe('customer');
    expect(staffCookie()).toBe(false);
    s = await pageLoad('/admin');
    s.sessionSnapshot();
    expect(staffCookie()).toBe(false);
    s.adoptRealAccount(me(STAFF));
    expect(staffCookie()).toBe(true);
  });
});

describe('the "Sign in" of a not-found page', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  const from = (referrer: string) => {
    vi.stubGlobal('document', { referrer });
    vi.stubGlobal('location', { origin: 'https://mechdost.com' });
    return missingPage();
  };
  it('is there for a browser that is already signed in too (a role granted since, a lost sign-in session)', () => {
    expect(src('components/site/not-found-view.tsx')).not.toMatch(/mn-out|mn-in|useSession/);
  });

  it('returns to the missing address with its query, on this site only', () => {
    expect(from('https://mechdost.com/admin/orders?order=MD-1')).toBe('/admin/orders?order=MD-1');
    expect(from('https://evil.example/admin')).toBeNull();
    expect(from('')).toBeNull();
  });
});

describe('staff alert links: /login?next=/admin/…', () => {
  const HOLDS = '/admin/ustaad?section=holds';
  it('a live staff session goes straight to the section, in both languages', () => {
    expect(staffForward(HOLDS, true, true)).toBe(HOLDS);
    expect(staffForward(`/hi${HOLDS}`, true, true)).toBe(`/hi${HOLDS}`);
    expect(staffForward('/admin', true, true)).toBe('/admin');
  });
  it('an unconfirmed or ended session, and everyone else, stays on the sign-in page', () => {
    expect(staffForward(HOLDS, true, false)).toBeNull();
    expect(staffForward(HOLDS, false, true)).toBeNull();
  });
  it('the sign-in page never fetches a console page ahead without the hint: the browser would keep the 404', () => {
    expect([isConsolePath('/hi/admin/orders'), isConsolePath('/admin?x=1'), isConsolePath('/')]).toEqual([
      true,
      true,
      false,
    ]);
    const flow = src('components/auth/login-flow.tsx');
    expect(flow.match(/router\.prefetch\(/g)).toHaveLength(2);
    expect(flow).toContain('if (!isConsolePath(likely)) router.prefetch(likely);');
  });
  it.each([
    'https://evil.example/admin',
    '//evil.example/admin',
    '/\\evil.example/admin',
    '/admin/..//evil.example',
    '/admin/../shop',
    '/administrator',
    '/shop?x=/admin',
    '',
    null,
  ])('never forwards to %j', (next) => {
    expect(staffForward(next, true, true)).toBeNull();
  });
});

describe('nothing public names the console', () => {
  it('robots.txt does not list it', () => {
    expect(JSON.stringify(robots())).not.toMatch(/admin/i);
  });

  it('the header data in every page holds no console section', () => {
    const header = src('components/site/header.tsx');
    expect(header).not.toMatch(/ADMIN_SECTIONS|admin_\$|portal\(`nav_/);
    expect(header).toContain("overrides: searchNavPart(overrides, 'site')");
    expect(header).toContain('adminSectionOf(d.href) !== null');
  });

  it("the admin's own wording for console pages goes only into the staff answer", () => {
    const link = (id: string, href: string) => ({ id, href, titleEn: id, titleHi: id, keywords: [] });
    const doc = {
      entries: { admin_console: { titleEn: 'Control room' }, shop: { titleEn: 'All parts' } },
      custom: [
        link('orders', '/admin/orders'),
        link('holds', '/hi/admin/ustaad?section=holds'),
        link('tyres', '/tyres'),
      ],
    };
    const site = searchNavPart(doc, 'site');
    const staff = searchNavPart(doc, 'console');
    expect(site).toEqual({ entries: { shop: { titleEn: 'All parts' } }, custom: [doc.custom[2]] });
    expect(staff).toEqual({
      entries: { admin_console: { titleEn: 'Control room' } },
      custom: doc.custom.slice(0, 2),
    });
    // The palette reads it from the whole staff answer.
    expect(readSearchNavOverrides({ items: [], pages: [], ...staff })).toEqual(staff);
  });

  it('the storefront edit shortcut gets its console address in the staff-only chunk, never from the server', () => {
    for (const file of ['components/catalogue/product-card.tsx', 'app/[locale]/shop/[slug]/page.tsx'])
      expect(src(file), file).not.toMatch(/adminEditPath|['"`]\/admin/);
  });

  it('staff get the console home and its sections from the staff-only answer', () => {
    const pages = readAdminPages({
      pages: [
        { id: 'admin_console', title: 'Admin console' },
        { id: 'admin_orders', title: 'Orders', section: 'orders' },
        { id: 'admin_x', title: 'X', section: 'not_a_section' },
        { id: 'admin_orders', title: '' },
      ],
    });
    expect(pages.map((p) => p.id)).toEqual(['admin_console', 'admin_orders']);
    expect(readAdminPages(null)).toEqual([]);
  });

  it('Caddy drops the header that names the rewrite, on the website only', () => {
    const caddy = readFileSync(join(__dirname, '../../../deploy/Caddyfile'), 'utf8');
    const site = (host: string) => new RegExp(`^${host} \\{[\\s\\S]*?^\\}`, 'm').exec(caddy)?.[0] ?? '';
    const proxied = /^\treverse_proxy \{[\s\S]*?^\t\}/m.exec(site('mechdost\\.com'))?.[0] ?? '';
    expect(proxied).toMatch(/^\t\theader_down -X-Middleware-Rewrite$/m);
    expect(site('api\\.mechdost\\.com')).toContain('reverse_proxy');
    expect(caddy.match(/header_down/g)).toHaveLength(1);
  });

  it('every unknown address keeps the "Page not found" tab title after hydration', () => {
    expect(src('app/[locale]/[...rest]/page.tsx')).toContain(
      "export { generateMetadata } from '../not-found'",
    );
  });

  it('the not-found copy says nothing about staff, in both languages', () => {
    for (const m of [en, hi]) {
      const text = Object.values(m.pages.notFound).join(' ');
      expect(text).not.toMatch(/staff|admin|console|स्टाफ|एडमिन/i);
    }
  });

  it('the layout, every page and every generateMetadata check the hint first', () => {
    const guard = /^\s*await guardAdminPage\(\);/;
    const first = (file: string, fn: RegExp) => {
      const text = src(file);
      const at = fn.exec(text);
      expect(at, `${file} ${String(fn)}`).not.toBeNull();
      const body = text.slice((at?.index ?? 0) + (at?.[0].length ?? 0));
      expect(body, `${file} ${String(fn)}`).toMatch(guard);
    };
    first('app/[locale]/admin/layout.tsx', /function AdminLayout\([^)]*\) \{/);
    for (const page of ['app/[locale]/admin/page.tsx', 'app/[locale]/admin/[section]/page.tsx']) {
      first(page, /function generateMetadata\([^)]*\): Promise<Metadata> \{/);
      first(page, /export default async function \w+\([^)]*\) \{/);
    }
  });

  it('metadata names nothing: the server has seen a cookie, not proof', () => {
    expect(src('app/[locale]/admin/admin-section.tsx')).toMatch(
      /ADMIN_METADATA: Metadata = \{ title: \{ absolute: 'MechDost' \}/,
    );
  });
});
