/**
 * Release 2 follow-ups of the account switch (2026-12-22): another person signing in over one who never signed out
 * takes none of the earlier one's browser data, and an unanswered staff check does not keep the console open for good.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { keepsConsole } from '@/components/portal/admin-gate';
import { muteLeaveQuestion } from '@/components/site/analytics-listener';
import { forgetAccountKeys } from '@/lib/auth/sign-out';

afterEach(() => {
  vi.unstubAllGlobals();
});

const storage = (entries: [string, string][]) => {
  const data = new Map(entries);
  return {
    data,
    get length() {
      return data.size;
    },
    key: (i: number) => [...data.keys()][i] ?? null,
    removeItem: (k: string) => {
      data.delete(k);
    },
  };
};

describe('what an account leaves in the browser', () => {
  it('its recently viewed list, merge mark, drafts and admin filters go; the device keeps the rest', () => {
    const local = storage([
      ['mechdost-recent', '[]'],
      ['mechdost-recent-off', '1'],
      ['mechdost-ustaad-draft:post', 'tip'],
      ['mechdost-ustaad-draft:dm:t1', 'message'],
      ['md-admin-filters:support', '{}'],
      ['mechdost-theme', 'dark'],
      ['mechdost-cart', '[]'],
    ]);
    const tab = storage([['mechdost-recent-merged', '1']]);
    vi.stubGlobal('localStorage', local);
    vi.stubGlobal('window', { localStorage: local, sessionStorage: tab });
    forgetAccountKeys();
    expect([...local.data.keys()]).toEqual(['mechdost-recent-off', 'mechdost-theme', 'mechdost-cart']);
    expect(tab.data.size).toBe(0);
  });
});

describe('the "Leave site?" question', () => {
  it('is muted only on a page hidden by an account switch', () => {
    let hidden = false;
    vi.stubGlobal('document', { documentElement: { hasAttribute: () => hidden } });
    const stopImmediatePropagation = vi.fn();
    const event = { stopImmediatePropagation } as unknown as Event;
    muteLeaveQuestion(event);
    expect(stopImmediatePropagation).not.toHaveBeenCalled(); // A's own unsent words are still asked about
    hidden = true;
    muteLeaveQuestion(event);
    expect(stopImmediatePropagation).toHaveBeenCalledTimes(1);
  });
});

describe('the console after the staff check', () => {
  it('outlives a lost role only when the API answered', () => {
    expect(keepsConsole('ok')).toBe(true);
    expect(keepsConsole('expired')).toBe(true);
    expect(keepsConsole('unknown')).toBe(false);
    expect(keepsConsole('checking')).toBe(false);
  });
});
