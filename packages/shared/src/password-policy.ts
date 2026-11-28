/**
 * The password policy (decision 2026-11-01, Q22; NIST SP 800-63B-4 / OWASP: length over composition rules, a blocklist of
 * common and context-specific values, no forced rotation). One copy for the sign-up forms (web) and the API, which
 * enforces it on `POST /v1/me/password` (change password, 2026-11-29).
 */
export const PASSWORD_MIN = 8; // decided 2026-11-01 (Q22): 8, with blocklist, lockout and a code on new devices
export const PASSWORD_MAX = 64;

/** Most common passwords (subset of public breach lists) plus brand words; checked case-insensitively. */
const COMMON = new Set([
  '12345678',
  '123456789',
  '1234567890',
  '11111111',
  '00000000',
  '87654321',
  '12341234',
  '11223344',
  'password',
  'password1',
  'password123',
  'passw0rd',
  'qwerty123',
  'qwertyui',
  'iloveyou',
  'abcd1234',
  'abc12345',
  'welcome1',
  'welcome123',
  'sunshine',
  'princess',
  'football',
  'baseball',
  'superman',
  'admin123',
  'administrator',
  'letmein1',
  'trustno1',
  'changeme',
  '1q2w3e4r',
  'zaq12wsx',
  'asdfghjk',
  'india123',
  'india@123',
  'bharat123',
  'raipur123',
  'mechdost',
  'mechdost1',
  'mechdost123',
  'mechdost@123',
  'jaishreeram',
  'krishna123',
  'ganesh123',
  'saibaba123',
]);

export type PasswordProblem = 'short' | 'long' | 'common' | 'personal';

/** Policy check. `personal` = contains the phone number, the email name or the person's name. */
export function passwordProblem(
  password: string,
  context: { phone?: string; email?: string; name?: string } = {},
): PasswordProblem | null {
  // Count what a person sees as characters (graphemes), so Hindi passphrases and emoji are measured fairly.
  const length = [...new Intl.Segmenter().segment(password)].length;
  if (length < PASSWORD_MIN) return 'short';
  if (length > PASSWORD_MAX) return 'long';
  const lower = password.toLowerCase();
  if (
    COMMON.has(lower) ||
    /^(.)\1+$/.test(password) ||
    /^(0123|1234|2345|3456|4567|5678|6789)+\d*$/.test(password)
  )
    return 'common';
  const parts = [
    context.phone,
    context.phone?.slice(-6),
    context.email?.split('@')[0],
    ...(context.name?.split(/\s+/) ?? []),
  ].filter((p): p is string => typeof p === 'string' && p.length >= 4);
  if (parts.some((p) => lower.includes(p.toLowerCase()))) return 'personal';
  return null;
}
