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

  // Founder 2026-12-06: "We won't give Mechanic Network access to workshop owners" (reverses 2026-11-30).
  it('never opens it for a workshop account, open network or preview, and never asks it to apply', () => {
    expect(mechanicsCta({ ...base, role: 'workshop', access: 'open' })).toBe('workshop-not-offered');
    expect(mechanicsCta({ ...base, role: 'workshop', access: 'staff_preview' })).toBe('workshop-not-offered');
  });

  it('a workshop owner who is also an approved mechanic (the API answers) opens it (Q-USTAAD-WS-1)', () => {
    expect(mechanicsCta({ ...base, role: 'workshop', access: 'open', member: true })).toBe('open');
    expect(mechanicsCta({ ...base, role: 'workshop', member: null })).toBe('checking');
  });
});
