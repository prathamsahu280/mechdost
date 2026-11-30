import { describe, expect, it } from 'vitest';
import { ustaadEligibility } from '../src/ustaad/eligibility';

/** Founder 2026-11-30: the network is for workshops (owner and staff) and approved mechanics only. */
describe('ustaadEligibility', () => {
  it('lets in a workshop owner or staff member', () => {
    expect(ustaadEligibility({ workshopRole: true, approvedMechanicApplication: false })).toEqual({
      eligible: true,
      via: 'workshop',
    });
  });

  it('lets in a person whose mechanic application was approved', () => {
    expect(ustaadEligibility({ workshopRole: false, approvedMechanicApplication: true })).toEqual({
      eligible: true,
      via: 'mechanic_application',
    });
  });

  it('prefers the workshop link when both hold', () => {
    expect(ustaadEligibility({ workshopRole: true, approvedMechanicApplication: true }).via).toBe('workshop');
  });

  it('refuses a plain customer, even one who says they are a mechanic', () => {
    expect(ustaadEligibility({ workshopRole: false, approvedMechanicApplication: false })).toEqual({
      eligible: false,
      via: null,
    });
  });
});
