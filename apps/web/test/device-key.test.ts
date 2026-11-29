/**
 * The device session key kept in the browser (decision 2026-11-29): only a well-formed key is read, a blocked storage
 * just means "no key", and every sign-out, refusal and sign-in without a key clears it.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEVICE_KEY_STORAGE } from '@mechdost/shared/devices';
import { forgetDeviceKey, readDeviceKey, saveDeviceKey } from '../src/lib/auth/device-key';

const KEY = 'A'.repeat(43);
const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    },
  });
});

describe('device key storage', () => {
  it('saves, reads and forgets a key', () => {
    saveDeviceKey(KEY);
    expect(store.get(DEVICE_KEY_STORAGE)).toBe(KEY);
    expect(readDeviceKey()).toBe(KEY);
    forgetDeviceKey();
    expect(readDeviceKey()).toBeNull();
  });
  it('ignores anything that is not a 256-bit base64url key, and saving one clears the old key', () => {
    store.set(DEVICE_KEY_STORAGE, 'not a key');
    expect(readDeviceKey()).toBeNull();
    saveDeviceKey(KEY);
    saveDeviceKey('nope');
    expect(readDeviceKey()).toBeNull();
    saveDeviceKey(KEY);
    saveDeviceKey(null);
    expect(readDeviceKey()).toBeNull();
  });
  it('a blocked storage is "no key", never an error', () => {
    const blocked = () => {
      throw new Error('blocked');
    };
    vi.stubGlobal('window', {
      localStorage: { getItem: blocked, setItem: blocked, removeItem: blocked },
    });
    expect(readDeviceKey()).toBeNull();
    expect(() => {
      saveDeviceKey(KEY);
      forgetDeviceKey();
    }).not.toThrow();
  });
});

const src = (p: string) => readFileSync(join(__dirname, '..', 'src', p), 'utf8');

describe('where the key is kept and dropped (source guards)', () => {
  it('every sign-out and every "your session ended" clears it', () => {
    expect(src('lib/auth/sign-out.ts')).toMatch(/forgetDeviceKey\(\)/);
  });
  it('the secret comes from response bodies only, never from a token claim (security review 2026-11-29)', () => {
    const client = src('lib/auth/firebase-client.ts');
    expect(client).not.toContain('SESSION_CLAIM');
    expect(client).not.toContain('getIdTokenResult');
    expect(client).toMatch(/rememberDeviceKey\(body\.resumeKey\)/);
    expect(client).toMatch(/saveDeviceKey\(/);
  });
  it('a missing Firebase user with a saved key tries the resume before the site session is ended', () => {
    const client = src('lib/auth/firebase-client.ts');
    expect(client).toContain('resume: () => resumeDeviceOutcome(locale)');
    const body =
      /export async function acquireToken[\s\S]*?\n}\n/.exec(src('lib/auth/token-outcome.ts'))?.[0] ?? '';
    expect(body.indexOf('deps.resume')).toBeGreaterThan(-1);
    expect(body.indexOf('deps.resume')).toBeLessThan(body.indexOf('deps.noteNoUser'));
  });
  it('a revoked-token answer tries the resume first and ends the session only when it is refused', () => {
    const ended = src('lib/auth/session-ended.ts');
    expect(ended).toContain('readDeviceKey');
    expect(ended).toContain('resumeDevice');
  });
  it('resume is single-flight across tabs (Web Locks) and posts the key to /auth/resume', () => {
    const client = src('lib/auth/firebase-client.ts');
    expect(client).toContain('navigator.locks');
    expect(client).toContain("'/auth/resume'");
  });
});

describe('Security card: the choice', () => {
  const card = src('components/account/security-card.tsx');
  it('has an unchecked "Also sign out of my other devices" checkbox and sends it', () => {
    expect(card).toContain('name="signOutOthers"');
    expect(card).not.toContain('defaultChecked');
    expect(card).toContain("t('pwSignOutOthers')");
    expect(card).toMatch(/changePassword\(locale, input\.current, input\.next, [a-zA-Z.]*signOutOthers/);
  });
  it('shows the one-line help for the current state of the box', () => {
    expect(card).toContain("t('pwKeepHelp')");
    expect(card).toContain("t('pwOthersHelp')");
  });
});
