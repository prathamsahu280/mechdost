import { isLostConnection } from './auth-errors';
import type { ApiMe, LinkResult, PasswordResult, ProfileChoice } from './firebase-client';

/**
 * The last step of sign-up in real mode (incident 2026-12-24), without React so every outcome is unit tested
 * (`test/sign-up-end.test.ts`). Two rules:
 *
 * 1. Name, language and the offers choice are saved with the session the SMS code made, before the password is linked:
 *    nothing after that can lose them. (Linking makes it a `password` session, which the API refuses.)
 * 2. Once the password is linked the account exists. Whatever fails then, the person goes to "Sign in" with the number
 *    filled in; they are never left on a form whose button cannot work.
 */
export interface SignUpClient {
  /** The session made by the SMS code is still there. */
  hasSession: () => boolean;
  /** An earlier press already linked the password. */
  sessionHasPassword: () => boolean;
  /** `failed` hears the code of a profile that did not come. */
  loadMe: (failed?: (code: string) => void) => Promise<ApiMe | 'blocked' | null>;
  saveProfile: (me: ApiMe, patch: ProfileChoice) => Promise<ApiMe | null>;
  linkEmailPassword: () => Promise<LinkResult>;
}

export type SignUpEnd =
  | { kind: 'signed_in'; me: ApiMe }
  /** The account and its password exist, but this browser is not signed in. */
  | { kind: 'account_ready' }
  | { kind: 'email_in_use' | 'bad_email' | 'weak_password' | 'blocked' | 'confirm_again' }
  /** Nothing is lost and the same button works again. `null`: the message is already on screen. */
  | { kind: 'stay'; message: 'errNetwork' | 'errUnavailable' | 'errBotCheck' | null };

export async function endSignUp(
  client: SignUpClient,
  choice: ProfileChoice,
  signIn: () => Promise<PasswordResult | null>,
): Promise<SignUpEnd> {
  if (!client.hasSession()) return { kind: 'confirm_again' };
  let saved: ApiMe | null = null;
  if (!client.sessionHasPassword()) {
    let why = '';
    const first = await client.loadMe((code) => {
      why = code;
    });
    if (first === 'blocked') return { kind: 'blocked' };
    if (!first) return { kind: 'stay', message: isLostConnection(why) ? 'errNetwork' : 'errUnavailable' };
    saved = await client.saveProfile(first, choice);
  }
  const linked = await client.linkEmailPassword();
  if (!linked.ok) {
    if (linked.reason === 'network') return { kind: 'stay', message: 'errNetwork' };
    if (linked.reason === 'unavailable') return { kind: 'stay', message: 'errUnavailable' };
    return { kind: linked.reason };
  }
  const session = await signIn();
  if (!session) return { kind: 'stay', message: null };
  if (!session.ok) {
    if (session.reason === 'blocked') return { kind: 'blocked' };
    return session.reason === 'turnstile'
      ? { kind: 'stay', message: 'errBotCheck' }
      : { kind: 'account_ready' };
  }
  if (session.status !== 'signed_in') return { kind: 'account_ready' };
  // Asked for once more because this call also stores the email; the profile that came with the sign-in will do.
  const me = (await client.loadMe()) ?? session.me ?? null;
  if (me === 'blocked') return { kind: 'blocked' };
  if (!me) return { kind: 'account_ready' };
  saved ??= await client.saveProfile(me, choice);
  return { kind: 'signed_in', me: { ...me, name: saved?.name ?? me.name } };
}
