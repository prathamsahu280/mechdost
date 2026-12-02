import { describe, expect, it } from 'vitest';
import { mechanicsCta } from '../src/lib/mechanics-entry';

const base = {
  hydrated: true,
  signedIn: true,
  role: 'customer',
  member: false,
  access: 'staff_preview',
} as const;

describe('mechanicsCta (/mechanics primary action, founder 2026-11-30)', () => {
  it('never asks staff to apply: open with an active session, sign in again when it expired', () => {
    expect(mechanicsCta({ ...base, role: 'admin', member: false })).toBe('open');
    expect(mechanicsCta({ ...base, role: 'customer', staffExpired: true })).toBe('staff-expired');
    expect(mechanicsCta({ ...base, role: 'admin', staffExpired: true })).toBe('staff-expired');
  });

  it('waits until hydrated so the wrong button never flashes', () => {
    expect(mechanicsCta({ ...base, hydrated: false })).toBe('checking');
  });

  it('sends a signed-out visitor to apply', () => {
    expect(mechanicsCta({ ...base, signedIn: false, role: null, member: null })).toBe('apply');
  });

  it('opens the network for a member or preview tester', () => {
    expect(mechanicsCta({ ...base, member: true })).toBe('open');
  });

  it('keeps checking while the member answer is pending', () => {
    expect(mechanicsCta({ ...base, member: null })).toBe('checking');
  });

  it('sends a customer who is not a member to apply', () => {
    expect(mechanicsCta(base)).toBe('apply');
  });

  it('opens it for a workshop account once the network is open to everyone', () => {
    expect(mechanicsCta({ ...base, role: 'workshop', access: 'open' })).toBe('open');
  });

  it('does not promise entry to a workshop account during the preview', () => {
    expect(mechanicsCta({ ...base, role: 'workshop', access: 'staff_preview' })).toBe('workshop-soon');
  });
});
