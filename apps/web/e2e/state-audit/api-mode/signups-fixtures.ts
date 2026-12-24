/**
 * Admin → Customers → Unfinished sign-ups (founder 2026-12-24; row `API-ADM-SIGNUPS`): every way a code can fail, a masked number of a
 * finished account, marks of today and of an earlier attempt, and the refusals of the mark.
 */
import type { CodeAttempt, CodeAttemptMarked } from '@mechdost/shared/code-attempts-api';
import { CodeAttemptListDto, CodeAttemptMarkedDto } from '@mechdost/shared/code-attempts-api';
import type { AuditCase } from '../cases.ts';
import type { Mock, Reply } from './mock-api.ts';

const at = (minutesAgo: number) => new Date(Date.now() - minutesAgo * 60_000).toISOString();

export function attempt(n: number, over: Partial<CodeAttempt> = {}): CodeAttempt {
  return {
    id: `0190c0de-0000-7000-8000-${String(n).padStart(12, '0')}`,
    phone: `+9198110000${String(n).padStart(2, '0')}`,
    phoneMasked: false,
    kind: 'signup',
    status: 'sent',
    language: 'hi',
    deviceKind: 'mobile',
    failStep: null,
    failCode: null,
    requestCount: 1,
    wrongCodeCount: 0,
    requestedAt: at(n * 90),
    lastEventAt: at(n * 90 - 2),
    account: 'none',
    mark: null,
    markNote: null,
    markedAt: null,
    markedBy: null,
    markVersion: 0,
    earlierMark: null,
    ...over,
  };
}

/** `long`: the longest name a person can have, and a code nobody knows (the API sends `auth/other`). */
function attempts(view: string, long: boolean): CodeAttempt[] {
  const by = long ? 'Venkatanarasimharajuvaripeta Subrahmanyam Chandrasekharan Iyer' : 'Asha Verma';
  const failed = (failStep: 'send' | 'confirm', failCode: string) =>
    ({ status: failStep === 'send' ? 'send_failed' : 'confirm_failed', failStep, failCode }) as const;
  const unfinished = [
    attempt(1, { status: 'requested', requestedAt: at(3), lastEventAt: at(2) }),
    attempt(2, failed('send', long ? 'auth/other' : 'auth/error-code-39')),
    attempt(3, {
      ...failed('confirm', 'auth/invalid-verification-code'),
      requestCount: 3,
      wrongCodeCount: 4,
      deviceKind: 'desktop',
      language: 'en',
      earlierMark: { mark: 'called', note: 'no_answer', at: at(1_600), by },
    }),
    attempt(4, {
      status: 'confirmed',
      account: 'started',
      mark: 'called',
      markNote: 'call_again',
      markedAt: at(20),
      markedBy: by,
      markVersion: 1,
    }),
    attempt(5, { phone: '••••••0005', phoneMasked: true, account: 'ready' }),
  ];
  if (view !== 'all') return unfinished;
  const masked = (n: number) =>
    ({ phone: `••••••000${String(n)}`, phoneMasked: true, account: 'ready' }) as const;
  return [
    ...unfinished,
    attempt(6, { status: 'finished', ...masked(6) }),
    attempt(7, { kind: 'reset', ...masked(7), ...failed('send', 'auth/too-many-requests') }),
    attempt(8, { kind: 'staff', status: 'confirmed', deviceKind: 'tablet', ...masked(8) }),
    attempt(9, {
      mark: 'sorted',
      markNote: 'our_test',
      markedAt: at(30),
      markedBy: null,
      markVersion: 2,
      deviceKind: 'other',
    }),
  ];
}

export function signupMocks(c: AuditCase): Mock[] {
  const { signups, form, stress } = c.state;
  return [
    {
      method: 'GET',
      path: /^\/admin\/code-attempts$/,
      schema: CodeAttemptListDto,
      reply: ({ query }): Reply => {
        if (signups === 'error') return { status: 503, code: 'UNAVAILABLE' };
        const items =
          signups === 'empty' ? [] : attempts(query.get('view') ?? 'unfinished', stress === 'long-text');
        return {
          ...(signups === 'loading' ? { delayMs: 120_000 } : {}),
          body: { items, nextCursor: signups === 'all' ? 'bmV4dA' : null },
        };
      },
    },
    {
      method: 'POST',
      path: /^\/admin\/code-attempts\/[^/]+\/mark$/,
      schema: CodeAttemptMarkedDto,
      reply: ({ body }): Reply => {
        if (form === 'taken') return { status: 409, code: 'STALE_MARK' };
        if (form === 'failed') return { status: 503, code: 'UNAVAILABLE' };
        const sent = (body ?? { mark: 'called', note: 'other' }) as Pick<CodeAttemptMarked, 'mark' | 'note'>;
        return { body: { mark: sent.mark, note: sent.note, markVersion: 1 } };
      },
    },
  ];
}
