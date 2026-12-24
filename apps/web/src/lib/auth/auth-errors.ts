/**
 * Pure mapping of Firebase Auth outcomes for the sign-in flow (unit-tested without the SDK; review B15).
 */
export type CodeFail = 'otp' | 'expired' | 'rate' | 'unchecked';

/**
 * A failed phone-code check: an expired code offers "send a new code"; a wrong one asks to re-type. `unchecked`: nobody
 * said the code was wrong (no connection, an error at Google), but it may be spent, so a new one is the safe way on.
 */
export function codeFailFor(code: string | undefined): CodeFail {
  if (code === 'auth/code-expired') return 'expired';
  if (code === 'auth/invalid-verification-code') return 'otp';
  if (code === 'auth/too-many-requests') return 'rate';
  return 'unchecked';
}

export type PhoneFail = 'phone' | 'rate' | 'captcha' | 'network' | 'unavailable';

/** Why a phone-code send failed, from the Firebase error code: each common cause gets its own message. */
export function phoneSendFailFor(code: string | undefined): PhoneFail {
  switch (code) {
    case 'auth/invalid-phone-number':
      return 'phone';
    case 'auth/too-many-requests':
    case 'auth/quota-exceeded':
      return 'rate';
    case 'auth/captcha-check-failed':
    case 'auth/invalid-recaptcha-token':
    case 'auth/missing-recaptcha-token':
    case 'auth/recaptcha-not-enabled':
    case 'auth/invalid-app-credential':
    case 'auth/missing-app-credential':
      return 'captcha';
    case 'auth/network-request-failed':
      return 'network';
    case undefined:
    default:
      return 'unavailable';
  }
}

export type LinkFail =
  | 'email_in_use'
  | 'bad_email'
  | 'weak_password'
  | 'confirm_again'
  /** An earlier press already set a password (with another email): the account is there. */
  | 'account_ready'
  | 'network'
  | 'unavailable';

/** Why a new password (and email) could not be stored. `confirm_again`: the session the SMS code made is over. */
export function linkFailFor(code: string | undefined, sessionLeft: boolean): LinkFail {
  switch (code) {
    case 'auth/email-already-in-use':
    case 'auth/credential-already-in-use':
      return 'email_in_use';
    case 'auth/weak-password':
    case 'auth/password-does-not-meet-requirements':
      return 'weak_password';
    case 'auth/invalid-email':
      return 'bad_email';
    case 'auth/provider-already-linked':
      return 'account_ready';
    case 'auth/requires-recent-login':
    case 'auth/user-token-expired':
    case 'auth/user-not-found':
      return 'confirm_again';
    case undefined:
    default:
      if (!sessionLeft) return 'confirm_again';
      return isLostConnection(code) ? 'network' : 'unavailable';
  }
}

/** Only these are the person's connection; anything else is a refusal or a fault, and says so with the support number. */
export const isLostConnection = (code: string | undefined): boolean =>
  code === 'net/lost' || code === 'auth/network-request-failed';

/** The Firebase error code for analytics: only a plain `auth/...` code, never free text (no phone numbers). */
export function analyticsAuthCode(code: string | undefined): string {
  return code && /^auth\/[a-z0-9-]{1,60}$/.test(code) ? code : 'unknown';
}

/** True when this email + password is already linked (a sign-up retry after linking succeeded). */
export function passwordLinkedFor(
  providerData: readonly { providerId: string; email: string | null }[],
  email: string,
): boolean {
  const wanted = email.trim().toLowerCase();
  return providerData.some((p) => p.providerId === 'password' && p.email?.toLowerCase() === wanted);
}

/**
 * True when the session already has an email + password linked: a sign-up retry after the link step succeeded. The
 * API refuses that session (`PROVIDER_NOT_ALLOWED`), so the retry skips the phone-session profile call (2026-11-16).
 */
export function hasPasswordProvider(providerData: readonly { providerId: string }[]): boolean {
  return providerData.some((p) => p.providerId === 'password');
}
