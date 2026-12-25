import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ADMIN_RECENT_KEY,
  ADMIN_RECENT_MAX,
  readAdminRecent,
  rememberPlace,
  rememberScreen,
} from '../src/lib/admin-recent';

let store: Map<string, string>;
beforeEach(() => {
  store = new Map();
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
    },
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the admin screens opened last on this device', () => {
  it('newest first, each once, at most six', () => {
    for (const s of ['orders', 'refunds', 'support', 'orders', 'staff', 'audit', 'usage', 'errors'])
      rememberScreen(s);
    expect(readAdminRecent()).toEqual(['errors', 'usage', 'audit', 'staff', 'orders', 'support']);
    expect(readAdminRecent()).toHaveLength(ADMIN_RECENT_MAX);
  });

  it('a tab chosen in the search is kept as the tab, not once more as its screen', () => {
    rememberPlace('customers.tab.cod');
    rememberScreen('customers');
    expect(readAdminRecent()).toEqual(['customers.tab.cod']);
    rememberScreen('orders');
    rememberScreen('customers');
    expect(readAdminRecent()).toEqual(['customers', 'orders', 'customers.tab.cod']);
  });

  it('Home is not kept', () => {
    rememberScreen('overview');
    expect(readAdminRecent()).toEqual([]);
  });

  it('only codes are read back: nothing a person could have typed', () => {
    store.set(
      ADMIN_RECENT_KEY,
      JSON.stringify({ v: 1, ids: ['orders', 'Asha Verma', 7, '+919876543210', 'coins'] }),
    );
    expect(readAdminRecent()).toEqual(['orders', 'coins']);
    store.set(ADMIN_RECENT_KEY, 'not json');
    expect(readAdminRecent()).toEqual([]);
  });
});
