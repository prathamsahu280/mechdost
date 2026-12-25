/**
 * Bug 2026-11-23 (user): "suppose im in admin section and i sign out … that page's data still shows for a bit after
 * sign out". Sign-out now hides the page and clears the session at once, waits for the Firebase sign-out (capped), then
 * loads the home page fresh so nothing of the signed-out account stays on screen or in memory.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const events: string[] = [];
let firebaseSignOut: () => Promise<boolean> = () => Promise.resolve(true);

vi.mock('../src/lib/auth/mode', () => ({ AUTH_MODE: 'firebase' }));
vi.mock('../src/demo/session', () => ({
  signOut: () => {
    events.push('session-cleared');
  },
  sessionSnapshot: () => ({ id: 'a1', email: 'staff@example.com' }),
  accountsSnapshot: () => [],
}));
vi.mock('../src/lib/push/leftover', () => ({ stopPush: () => undefined }));
vi.mock('../src/demo/store', () => ({
  clearCart: () => {
    events.push('cart-cleared');
  },
}));
vi.mock('../src/lib/cart-sync', () => ({ resetCartSync: () => undefined }));
vi.mock('../src/lib/live/live-hub', () => ({ resetLive: () => undefined }));
vi.mock('../src/lib/wishlist-store', () => ({ resetWishlist: () => undefined }));
vi.mock('../src/lib/mechanic-counter', () => ({
  forgetMechanicCard: () => {
    events.push('mechanic-card-forgotten');
  },
}));
vi.mock('../src/lib/ustaad/staff', () => ({
  resetUstaadStaffCaps: () => {
    events.push('staff-caps-forgotten');
  },
}));
let forgetPush: () => Promise<void> = () => Promise.resolve();
vi.mock('../src/lib/push/forget-device', () => ({ forgetPushDevice: () => forgetPush() }));
vi.mock('../src/lib/auth/firebase-client', () => ({ signOutReal: () => firebaseSignOut() }));

const attributes = new Map<string, string>();
beforeEach(() => {
  events.length = 0;
  forgetPush = () => Promise.resolve();
  const store = new Map<string, string>([
    ['firebase:authUser:key:[DEFAULT]', '{}'],
    ['mechdost-theme', 'dark'],
    ['mechdost-ustaad-draft:post', 'unsent tip'],
    ['mechdost-ustaad-draft:dm:t1', 'unsent message'],
    ['md-admin-filters:support', '{"flags":["late"]}'],
    ['md-admin-filters:coins', '{"query":"Asha Verma","flags":[]}'],
    ['md-admin-recent', '{"v":1,"ids":["refunds"]}'],
  ]);
  vi.stubGlobal('localStorage', {
    get length() {
      return store.size;
    },
    key: (i: number) => [...store.keys()][i] ?? null,
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
      events.push(`ls-removed:${k}`);
    },
  });
  vi.stubGlobal('indexedDB', {
    deleteDatabase: (name: string) => {
      events.push(`idb-deleted:${name}`);
      const req: { onsuccess?: () => void } = {};
      setTimeout(() => req.onsuccess?.(), 0);
      return req;
    },
  });
  attributes.clear();
  vi.stubGlobal('document', {
    documentElement: {
      lang: 'hi',
      setAttribute: (k: string, v: string) => {
        attributes.set(k, v);
        events.push(`attr:${k}`);
      },
    },
  });
  vi.stubGlobal('window', {
    location: {
      replace: (to: string) => {
        events.push(`replace:${to}`);
      },
    },
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('sign-out leaves nothing of the account on screen', () => {
  it('hides the page and clears the session before waiting, then loads home fresh after Firebase signs out', async () => {
    let release: () => void = () => undefined;
    firebaseSignOut = () =>
      new Promise<boolean>((resolve) => {
        release = () => {
          events.push('firebase-signed-out');
          resolve(true);
        };
      });
    const { signOutEverywhere } = await import('../src/lib/auth/sign-out');
    const done = signOutEverywhere();
    expect(events.slice(0, 2)).toEqual(['attr:data-signing-out', 'session-cleared']);
    await new Promise((r) => setTimeout(r, 0));
    expect(events.some((e) => e.startsWith('replace:'))).toBe(false);
    release();
    await done;
    expect(events.slice(-2)).toEqual(['firebase-signed-out', 'replace:/hi']);
  });

  it('forgets the mechanic card and the staff capabilities, also when a session ends without a reload', async () => {
    const { forgetAccountOnDevice } = await import('../src/lib/auth/sign-out');
    forgetAccountOnDevice();
    await new Promise((r) => setTimeout(r, 0));
    expect(events).toContain('mechanic-card-forgotten');
    expect(events).toContain('staff-caps-forgotten');
  });

  it('the inline draft prefix matches the draft store', async () => {
    const { DRAFT_PREFIX } = await import('../src/lib/ustaad/draft');
    expect(readFileSync(join(__dirname, '..', 'src', 'lib', 'auth', 'sign-out.ts'), 'utf8')).toContain(
      `startsWith('${DRAFT_PREFIX}')`,
    );
  });

  it('forgets the Ustaad composer drafts (the next person on a shared phone must not see them), keeps the theme', async () => {
    firebaseSignOut = () => Promise.resolve(true);
    const { signOutEverywhere } = await import('../src/lib/auth/sign-out');
    await signOutEverywhere();
    expect(events).toContain('ls-removed:mechdost-ustaad-draft:post');
    expect(events).toContain('ls-removed:mechdost-ustaad-draft:dm:t1');
    expect(events).not.toContain('ls-removed:mechdost-theme');
  });

  it('forgets the admin list filters of this staff member (shared devices), keeps the theme', async () => {
    firebaseSignOut = () => Promise.resolve(true);
    const { signOutEverywhere } = await import('../src/lib/auth/sign-out');
    await signOutEverywhere();
    expect(events).toContain('ls-removed:md-admin-filters:support');
    expect(events).toContain('ls-removed:md-admin-filters:coins');
    expect(events).not.toContain('ls-removed:mechdost-theme');
  });

  it('forgets the admin screens opened last, by sign-out and when the session ended elsewhere', async () => {
    const { ADMIN_RECENT_KEY } = await import('../src/lib/admin-recent');
    const { signOutEverywhere } = await import('../src/lib/auth/sign-out');
    await signOutEverywhere('/hi/admin');
    expect(events).toContain(`ls-removed:${ADMIN_RECENT_KEY}`);

    // The other way out: Firebase says "nobody" while the site still says "signed in" (`session-ended.ts`, the real one).
    events.length = 0;
    localStorage.setItem(ADMIN_RECENT_KEY, '{"v":1,"ids":["refunds"]}');
    vi.stubGlobal('CustomEvent', vi.fn());
    vi.stubGlobal('window', {
      dispatchEvent: () => true,
      sessionStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined },
    });
    const { noteFirebaseUser } = await import('../src/lib/auth/session-ended');
    noteFirebaseUser(null);
    expect(events).toContain(`ls-removed:${ADMIN_RECENT_KEY}`);
  });

  it('the inline admin filter prefix matches the list filter store', async () => {
    const { FILTER_STORAGE_PREFIX } = await import('../src/components/portal/admin-ia/list-filter');
    expect(readFileSync(join(__dirname, '..', 'src', 'lib', 'auth', 'sign-out.ts'), 'utf8')).toContain(
      `startsWith('${FILTER_STORAGE_PREFIX}')`,
    );
  });

  it('a hanging push clean-up never skips the Firebase sign-out (security review 2026-11-23)', async () => {
    vi.useFakeTimers();
    forgetPush = () => new Promise<void>(() => undefined);
    firebaseSignOut = () => {
      events.push('firebase-signed-out');
      return Promise.resolve(true);
    };
    const { signOutEverywhere } = await import('../src/lib/auth/sign-out');
    const done = signOutEverywhere();
    await vi.advanceTimersByTimeAsync(2500);
    await done;
    expect(events.slice(-2)).toEqual(['firebase-signed-out', 'replace:/hi']);
    expect(events.some((e) => e.startsWith('idb-deleted'))).toBe(false);
  });

  it('a hanging Firebase sign-out deletes the saved Firebase session before the reload (fail closed)', async () => {
    vi.useFakeTimers();
    firebaseSignOut = () => new Promise<boolean>(() => undefined);
    const { signOutEverywhere } = await import('../src/lib/auth/sign-out');
    const done = signOutEverywhere();
    await vi.advanceTimersByTimeAsync(8000);
    await done;
    expect(events).toContain('ls-removed:firebase:authUser:key:[DEFAULT]');
    expect(events).not.toContain('ls-removed:mechdost-theme');
    expect(events).toContain('idb-deleted:firebaseLocalStorageDb');
    expect(events.at(-1)).toBe('replace:/hi');
    expect(events.indexOf('idb-deleted:firebaseLocalStorageDb')).toBeLessThan(events.indexOf('replace:/hi'));
  });

  it('a Firebase sign-out that failed is finished here, and the account is never read back (incident 2026-12-24)', async () => {
    firebaseSignOut = () => Promise.resolve(false);
    const { signOutEverywhere } = await import('../src/lib/auth/sign-out');
    await signOutEverywhere();
    expect(events).toContain('ls-removed:firebase:authUser:key:[DEFAULT]');
    expect(events).toContain('idb-deleted:firebaseLocalStorageDb');
    // The mark `steady-store.ts` reads as "signed out, whatever the database still holds".
    const { AUTH_COPY_PREFIX } = await import('../src/lib/auth/steady-store');
    const key = `${AUTH_COPY_PREFIX}firebase:authUser:${process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? ''}:[DEFAULT]`;
    expect(localStorage.getItem(key)).toBe('null');
  });

  it('the page content is hidden while signing out, and the menu hides it before loading the sign-out code', () => {
    const css = readFileSync(join(__dirname, '..', 'src', 'app', '[locale]', 'globals.css'), 'utf8');
    expect(css).toMatch(/html\[data-signing-out\] main\s*\{\s*visibility: hidden;/);
    const panel = readFileSync(
      join(__dirname, '..', 'src', 'components', 'auth', 'account-menu-panel.tsx'),
      'utf8',
    );
    const click = panel.slice(panel.indexOf('data-track="header_sign_out"'));
    expect(click.indexOf("setAttribute('data-signing-out'")).toBeGreaterThan(-1);
    expect(click.indexOf("setAttribute('data-signing-out'")).toBeLessThan(
      click.indexOf("import('@/lib/auth/sign-out')"),
    );
    expect(panel).not.toMatch(/router\.push\(prefix/);
  });
});
