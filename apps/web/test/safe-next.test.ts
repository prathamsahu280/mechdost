import { describe, expect, it } from 'vitest';
import { safeNext } from '../src/demo/session';
import { buildMetaTemplates } from '@mechdost/shared/whatsapp-meta';
import { CONSOLE_SECTIONS } from '../src/lib/admin-ustaad-console';
import { codeFailFor, linkFailFor, passwordLinkedFor } from '../src/lib/auth/auth-errors';

describe('post-login destination (review B1: open redirect)', () => {
  it('refuses anything that could leave the site', () => {
    for (const bad of [
      '/\t/evil.example',
      '/\n/evil.example',
      '/\r/evil.example',
      '/\u0000/evil.example',
      '//evil.example',
      String.raw`/\evil.example`,
      'https://evil.example',
      'evil.example',
      '',
      null,
    ]) {
      expect(safeNext(bad), JSON.stringify(bad)).toBeNull();
    }
  });

  it('keeps same-site paths with their query and hash', () => {
    expect(safeNext('/account?tab=orders')).toBe('/account?tab=orders');
    expect(safeNext('/hi/shop/castrol-activ-4t-20w40-900ml#reviews')).toBe(
      '/hi/shop/castrol-activ-4t-20w40-900ml#reviews',
    );
  });
});

describe('sign-up errors (review B15)', () => {
  it('a refused email or password names its reason; only a lost connection is called one (review 2026-12-24)', () => {
    for (const [code, reason] of [
      ['auth/email-already-in-use', 'email_in_use'],
      ['auth/invalid-email', 'bad_email'],
      ['auth/weak-password', 'weak_password'],
      ['auth/provider-already-linked', 'account_ready'],
      ['auth/requires-recent-login', 'confirm_again'],
      ['auth/network-request-failed', 'network'],
      ['auth/too-many-requests', 'unavailable'],
      ['auth/internal-error', 'unavailable'],
      ['', 'unavailable'],
    ] as const)
      expect(linkFailFor(code, true), code).toBe(reason);
    expect(linkFailFor('auth/network-request-failed', false)).toBe('confirm_again'); // the session is gone
  });
  it('an expired code says so, so the "send a new code" path is reachable', () => {
    expect(codeFailFor('auth/code-expired')).toBe('expired');
    expect(codeFailFor('auth/invalid-verification-code')).toBe('otp');
    expect(codeFailFor('auth/too-many-requests')).toBe('rate');
    expect(codeFailFor('auth/network-request-failed')).toBe('unchecked');
  });

  it('a retry after the password was already linked counts as linked (same email only)', () => {
    const data = [
      { providerId: 'phone', email: null },
      { providerId: 'password', email: 'Ravi@Example.com' },
    ];
    expect(passwordLinkedFor(data, 'ravi@example.com')).toBe(true);
    expect(passwordLinkedFor(data, 'other@example.com')).toBe(false);
    expect(passwordLinkedFor([{ providerId: 'phone', email: null }], 'ravi@example.com')).toBe(false);
  });
});

describe('post-login destination: normalised paths (security review 2026-12-03, L2)', () => {
  it('refuses paths that normalise to a protocol-relative URL', () => {
    for (const next of ['/a/..//evil.com', '/.//evil.com', '/%2e%2e//evil.com', '/x/../..//evil.com/path'])
      expect(safeNext(next), next).toBeNull();
  });
  it('still accepts ordinary paths', () => {
    expect(safeNext('/account/orders?tab=open#top')).toBe('/account/orders?tab=open#top');
    expect(safeNext('/a/../shop')).toBe('/shop');
  });
});

describe('staff WhatsApp review links (2026-12-22)', () => {
  it('the sign-in page accepts the decoded console path of every template link', () => {
    const links = buildMetaTemplates()
      .filter((x) => x.key.startsWith('staff.ustaad_'))
      .flatMap((x) => x.payload.components)
      .flatMap((c) => (c.type === 'BUTTONS' ? c.buttons : []))
      .flatMap((b) => (b.type === 'URL' ? [new URL(b.url)] : []));
    expect(links.length).toBeGreaterThanOrEqual(6);
    for (const url of links) {
      const next = safeNext(url.searchParams.get('next'));
      const target = new URL(next ?? '', 'http://x');
      expect(target.pathname).toBe(`${url.pathname.startsWith('/hi') ? '/hi' : ''}/admin/ustaad`);
      expect(CONSOLE_SECTIONS).toContain(target.searchParams.get('section'));
    }
  });
});
