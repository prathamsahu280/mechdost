import { describe, expect, it } from 'vitest';
import { CLIENT_EVENT_SCHEMAS } from '../src/analytics';
import {
  CODE_ATTEMPT_FAIL_PATTERN,
  CODE_ATTEMPT_KEEP_DAYS,
  CODE_ATTEMPT_STATES,
  codeAttemptReason,
} from '../src/code-attempts';
import en from '../src/i18n/en.json';
import hi from '../src/i18n/hi.json';
import { codeAttemptFrom, codeAttemptMachine, codeAttemptMarkMachine } from '../src/state';

describe('how far a code attempt got', () => {
  it('only moves forward, and nothing leaves "finished"', () => {
    expect(codeAttemptFrom('sent')).toEqual(['requested', 'send_failed']);
    expect(codeAttemptFrom('send_failed')).toEqual(['requested']);
    expect(codeAttemptFrom('confirm_failed')).toEqual(['requested', 'sent', 'send_failed']);
    expect(codeAttemptFrom('confirmed')).toEqual(['requested', 'sent', 'send_failed', 'confirm_failed']);
    expect(codeAttemptMachine.next('finished')).toEqual([]);
  });

  it('is finished by our own sign-in only, never by a browser', () => {
    for (const from of CODE_ATTEMPT_STATES)
      expect(codeAttemptMachine.canActor(from, 'finished', 'customer')).toBe(false);
    expect(codeAttemptFrom('finished')).toHaveLength(CODE_ATTEMPT_STATES.length - 1);
  });

  it('a mark can be taken back, but never to "nobody called"', () => {
    expect(codeAttemptMarkMachine.can('sorted', 'called')).toBe(true);
    expect(codeAttemptMarkMachine.can('called', 'none')).toBe(false);
  });
});

describe('failure codes', () => {
  it('have a plain reason; a code without a word of its own is told as Google’s', () => {
    expect(codeAttemptReason('auth/invalid-verification-code')).toBe('wrong_code');
    expect(codeAttemptReason('auth/too-many-requests')).toBe('too_many');
    expect(codeAttemptReason('net/lost')).toBe('no_connection');
    expect(codeAttemptReason('store/timeout')).toBe('browser');
    expect(codeAttemptReason('auth/error-code-39')).toBe('google');
  });

  it('take what the analytics event takes, and no text', () => {
    const ok = new RegExp(CODE_ATTEMPT_FAIL_PATTERN);
    const event = (code: string) =>
      CLIENT_EVENT_SCHEMAS.auth_code_failed.safeParse({ stage: 'send', code, path: '/login' }).success;
    for (const code of ['auth/code-expired', 'net/lost', 'store/timeout', 'js/TypeError', 'unknown'])
      expect([ok.test(code), event(code)]).toEqual([true, true]);
    for (const code of ['+919876500000', 'auth/Number 98765', 'x', '', 'net/lost\nmore'])
      expect([ok.test(code), event(code)]).toEqual([false, false]);
  });
});

it('the privacy text promises the days we keep', () => {
  for (const texts of [en, hi])
    expect(texts.policies.privacy.codesBody).toContain(String(CODE_ATTEMPT_KEEP_DAYS));
});
