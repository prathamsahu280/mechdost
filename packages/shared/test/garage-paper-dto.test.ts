import { describe, expect, it } from 'vitest';
import { PaperInput, PaperPatch } from '../src/garage';

describe('PaperPatch / PaperInput mirror the vehicle_papers CHECKs (Q-AUDIT-1 item 4)', () => {
  it('an empty issuer clears the issuer instead of failing the 1..80 CHECK', () => {
    expect(PaperPatch.parse({ version: 1, issuer: '' }).issuer).toBeNull();
    expect(PaperPatch.parse({ version: 1, issuer: '   ' }).issuer).toBeNull();
    expect(PaperPatch.parse({ version: 1, issuer: 'HDFC Ergo' }).issuer).toBe('HDFC Ergo');
  });

  it('a date together with "not needed" is refused in zod, in the patch and the create', () => {
    expect(PaperPatch.safeParse({ version: 1, notNeeded: true, validUntil: '2027-01-01' }).success).toBe(
      false,
    );
    expect(PaperPatch.safeParse({ version: 1, notNeeded: true, validUntil: null }).success).toBe(true);
    expect(PaperPatch.safeParse({ version: 1, notNeeded: true }).success).toBe(true);
    expect(PaperPatch.safeParse({ version: 1, notNeeded: false, validUntil: '2027-01-01' }).success).toBe(
      true,
    );
    expect(PaperInput.safeParse({ kind: 'puc', validUntil: '2027-01-01', notNeeded: true }).success).toBe(
      false,
    );
    expect(PaperInput.safeParse({ kind: 'puc', validUntil: null, notNeeded: true }).success).toBe(true);
  });
});
