import type { CodeStepReport } from '@mechdost/shared/code-attempts-api';

/**
 * Who asked for a sign-in code (founder 2026-12-24, spec 01 "Who asked for a code"). The SMS goes from this browser through Google, so
 * nobody but this browser can tell our server that a number asked for one and how far it got. Fire and forget: the SMS never
 * waits for it, and a report that fails changes nothing. Never the code itself.
 */
export type AskedFor = Pick<CodeStepReport, 'phone' | 'kind' | 'locale'>;

export function reportCodeStep(
  asked: AskedFor | null,
  step: CodeStepReport['step'],
  /** The failure's code; for `confirmed`, the token of the session the code made (the API believes nothing less). */
  { code, token }: { code?: string; token?: string } = {},
): void {
  if (!asked) return;
  const report: CodeStepReport = { ...asked, step, ...(code ? { code } : {}) };
  try {
    void fetch(`${(process.env.NEXT_PUBLIC_API_URL ?? '').replace(/\/$/, '')}/v1/auth/code-attempts`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(report),
      credentials: 'omit',
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // Some browsers refuse a kept-alive request at once: then nobody is told.
  }
}
