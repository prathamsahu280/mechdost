import { describe, expect, it } from 'vitest';
import { ustaadEligibility } from '../src/ustaad/eligibility';

/**
 * Founder 2026-12-06 ("we won't give Mechanic Network access to workshop owners"; reverses 2026-11-30): only people
 * whose mechanic application staff approved. A workshop grant is not an input any more, so it can never let anyone in.
 */
describe('ustaadEligibility', () => {
  it('lets in a person whose mechanic application was approved', () => {
    expect(ustaadEligibility({ approvedMechanicApplication: true })).toEqual({
      eligible: true,
      via: 'mechanic_application',
    });
  });

  it('refuses everyone else: a plain customer, a workshop owner or staff member without an approved application', () => {
    expect(ustaadEligibility({ approvedMechanicApplication: false })).toEqual({
      eligible: false,
      via: null,
    });
  });
});
