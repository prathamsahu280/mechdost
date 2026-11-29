/**
 * SIM-LEAD-1 (2026-11-27): after the email link is opened, a tab or device that was already open kept saying
 * "verify your email" because the Firebase ID token's `email_verified` claim was stale. Three ways out:
 * (a) a "check again" button, (b) a throttled re-check when the tab regains focus while unverified,
 * (c) a same-browser ping from the tab where the link was opened.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import en from '../../../packages/shared/src/i18n/en.json';
import hi from '../../../packages/shared/src/i18n/hi.json';
import {
  EMAIL_VERIFIED_CHANNEL,
  RECHECK_MIN_GAP_MS,
  createRecheckThrottle,
  type VerifiedPing,
  announceEmailVerified,
  watchEmailVerified,
} from '../src/lib/auth/email-verify-sync';

const src = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');

describe('createRecheckThrottle', () => {
  it('lets the first check through, then blocks for the gap, then allows again', () => {
    let t = 10_000;
    const allow = createRecheckThrottle(RECHECK_MIN_GAP_MS, () => t);
    expect(allow()).toBe(true);
    t += RECHECK_MIN_GAP_MS - 1;
    expect(allow()).toBe(false);
    t += 1;
    expect(allow()).toBe(true);
    expect(allow()).toBe(false);
  });

  it('is at least 60 seconds', () => {
    expect(RECHECK_MIN_GAP_MS).toBeGreaterThanOrEqual(60_000);
  });
});

describe('same-browser ping', () => {
  it('announce reaches a watcher through the ping port and stop detaches it', () => {
    const listeners = new Set<(m: VerifiedPing) => void>();
    const port = {
      post: (m: VerifiedPing) => {
        listeners.forEach((l) => {
          l(m);
        });
      },
      listen: (l: (m: VerifiedPing) => void) => {
        listeners.add(l);
        return () => listeners.delete(l);
      },
    };
    let hits = 0;
    const stop = watchEmailVerified(() => {
      hits += 1;
    }, port);
    announceEmailVerified(port);
    expect(hits).toBe(1);
    stop();
    announceEmailVerified(port);
    expect(hits).toBe(1);
    expect(EMAIL_VERIFIED_CHANNEL).toMatch(/verified/);
  });

  it('never throws when there is no BroadcastChannel or storage', () => {
    expect(() => {
      announceEmailVerified();
    }).not.toThrow();
    expect(() => {
      watchEmailVerified(() => undefined)();
    }).not.toThrow();
  });
});

describe('wiring (source guards)', () => {
  it('the status hook re-checks on focus only while not verified, throttled, and listens for the ping', () => {
    const hook = src('lib/auth/use-email-status.ts');
    expect(hook).toContain('createRecheckThrottle');
    expect(hook).toContain('watchEmailVerified');
    expect(hook).toMatch(/kind !== 'verified'/);
  });

  it('the verify card has a check-again button with an analytics id and a status line', () => {
    const card = src('components/account/verify-email.tsx');
    expect(card).toContain('data-track="account_verify_email_check_again"');
    expect(card).toContain('verifyEmailCheckAgain');
    expect(card).toContain('onCheck');
  });

  it('the page that applies the link tells the other tabs', () => {
    expect(src('components/auth/email-action.tsx')).toContain('announceEmailVerified');
  });

  it('a check forces a token refresh before asking the API', () => {
    const client = src('lib/auth/firebase-client.ts');
    expect(client).toMatch(/if \(user\.emailVerified\) await fetchMe\(true\)/);
  });

  it('has English and Hindi strings', () => {
    for (const k of ['verifyEmailCheckAgain', 'verifyEmailChecking', 'verifyEmailStillWaiting']) {
      expect((en.account as Record<string, string>)[k]).toBeTruthy();
      expect((hi.account as Record<string, string>)[k]).toBeTruthy();
    }
  });
});
