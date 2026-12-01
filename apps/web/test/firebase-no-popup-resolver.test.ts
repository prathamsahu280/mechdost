import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * WebKit audit 2026-12-01: "Refused to load https://apis.google.com/js/api.js … script-src" on iPhone Safari.
 * `getAuth()` installs the popup/redirect resolver, which Firebase starts proactively on Safari and iOS (gapi + an
 * auth iframe). MechDost signs in by phone only, so the auth is built without a resolver: no blocked script, one
 * download fewer on iPhones, and no need to open the CSP to apis.google.com.
 */
describe('Firebase auth has no popup/redirect resolver', () => {
  const src = readFileSync(join(__dirname, '..', 'src', 'lib', 'auth', 'firebase-client.ts'), 'utf8');
  it('initialises auth without getAuth() and without browserPopupRedirectResolver', () => {
    expect(src).not.toMatch(/\bgetAuth\(/);
    expect(src).not.toMatch(/browserPopupRedirectResolver/);
    expect(src).toMatch(/initializeAuth\(/);
  });
});
