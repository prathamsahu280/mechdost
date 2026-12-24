/**
 * A new password is typed once, with the eye to look at it (founder 2026-12-24: "we can ask the password once with the show
 * password eye"): sign-up, reset by phone code, reset by email link. "Change password" in Account keeps its second field.
 * What a person sees is checked in the browser: `e2e/sign-up-never-stuck.api.ts`.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import en from '../../../packages/shared/src/i18n/en.json';
import hi from '../../../packages/shared/src/i18n/hi.json';

const SRC = join(__dirname, '..', 'src');
const files = readdirSync(SRC, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.tsx'));
const newPasswordFields = (file: string) =>
  readFileSync(join(SRC, file), 'utf8').match(/autoComplete="new-password"/g)?.length ?? 0;

describe('a new password is asked for once', () => {
  it('one field on every screen that sets a password; two only in Account → Security', () => {
    const counts = Object.fromEntries(
      files.map((f) => [f.replaceAll('\\', '/'), newPasswordFields(f)] as const).filter(([, n]) => n > 0),
    );
    expect(counts).toEqual({
      'components/auth/login-flow.tsx': 1,
      'components/auth/email-action.tsx': 1,
      'components/account/security-card.tsx': 2,
    });
  });

  it('the text of the second field is gone in both languages; "do not match" stays for Account', () => {
    for (const texts of [en, hi]) {
      expect(texts.auth).not.toHaveProperty('confirmPassword');
      expect(texts.auth.errConfirm).not.toBe('');
    }
  });
});
