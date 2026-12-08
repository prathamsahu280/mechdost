import { describe, expect, it } from 'vitest';
import { stripLocale } from '../src/lib/locale-path';
import { ustaadGateView } from '../src/lib/ustaad/gate-view';

/**
 * What the client gate draws (spec 23 § 4a-bis / § 4a-ter, bug 2026-12-08): the Home is never "page not found" for a
 * signed-out visitor, also when the gate (not the server) decides: demo builds and a stale signed-in hint cookie.
 */
describe('ustaadGateView', () => {
  it('lets allowed viewers through', () => {
    expect(ustaadGateView('allow', true, '/ustaad')).toBe('children');
    expect(ustaadGateView('allow', true, '/ustaad/jobs')).toBe('children');
  });

  it('shows the placeholder, not a 404, to a signed-out visitor on the Home during the staff preview', () => {
    expect(ustaadGateView('hidden', false, '/ustaad')).toBe('sign_in');
    expect(ustaadGateView('hidden', false, stripLocale('/hi/ustaad'))).toBe('sign_in');
    expect(ustaadGateView('hidden', false, stripLocale('/en/ustaad'))).toBe('sign_in');
  });

  it('keeps the 404 for a signed-out visitor on every other network page', () => {
    expect(ustaadGateView('hidden', false, '/ustaad/jobs')).toBe('not_found');
    expect(ustaadGateView('hidden', false, '/ustaad/messages/0193a000-0000-7000-8000-000000000301')).toBe(
      'not_found',
    );
  });

  it('gives a signed-in non-member their own entry card on any page', () => {
    expect(ustaadGateView('hidden', true, '/ustaad')).toBe('entry');
    expect(ustaadGateView('hidden', true, '/ustaad/jobs')).toBe('entry');
  });

  it('asks for sign-in when the network is open', () => {
    expect(ustaadGateView('sign_in', false, '/ustaad/jobs')).toBe('sign_in');
  });
});
