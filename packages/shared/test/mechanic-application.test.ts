import { describe, expect, it } from 'vitest';
import { MechanicApplicationSchema } from '../src/partners';

describe('MechanicApplicationSchema (founder 2026-12-01: skills and experience are selected)', () => {
  const ok = {
    name: 'Raju Sahu',
    pincode: '492001',
    specialities: ['two_wheeler', 'engine'],
    yearsClaimed: 6,
    serviceRadiusKm: 5,
  };

  it('accepts one vehicle type, one kind of work, years and a radius; the note is optional', () => {
    expect(MechanicApplicationSchema.safeParse(ok).success).toBe(true);
    expect(MechanicApplicationSchema.parse({ ...ok, note: '  Gudhiyari side ' }).note).toBe('Gudhiyari side');
  });

  it('needs both a vehicle type and a kind of work', () => {
    expect(MechanicApplicationSchema.safeParse({ ...ok, specialities: ['engine'] }).success).toBe(false);
    expect(MechanicApplicationSchema.safeParse({ ...ok, specialities: ['two_wheeler'] }).success).toBe(false);
    expect(MechanicApplicationSchema.safeParse({ ...ok, specialities: [] }).success).toBe(false);
  });

  it('takes only the network codes, without duplicates', () => {
    expect(
      MechanicApplicationSchema.safeParse({ ...ok, specialities: ['two_wheeler', 'magic'] }).success,
    ).toBe(false);
    expect(
      MechanicApplicationSchema.safeParse({ ...ok, specialities: ['two_wheeler', 'engine', 'engine'] })
        .success,
    ).toBe(false);
  });

  it('keeps years in 0..60 and the radius to 2, 5, 10 or 20 km', () => {
    expect(MechanicApplicationSchema.safeParse({ ...ok, yearsClaimed: 0 }).success).toBe(true);
    expect(MechanicApplicationSchema.safeParse({ ...ok, yearsClaimed: 60 }).success).toBe(true);
    expect(MechanicApplicationSchema.safeParse({ ...ok, yearsClaimed: 61 }).success).toBe(false);
    expect(MechanicApplicationSchema.safeParse({ ...ok, yearsClaimed: -1 }).success).toBe(false);
    expect(MechanicApplicationSchema.safeParse({ ...ok, yearsClaimed: 2.5 }).success).toBe(false);
    for (const km of [2, 5, 10, 20])
      expect(MechanicApplicationSchema.safeParse({ ...ok, serviceRadiusKm: km }).success).toBe(true);
    expect(MechanicApplicationSchema.safeParse({ ...ok, serviceRadiusKm: 7 }).success).toBe(false);
  });

  it('refuses the old free-text body and unknown fields', () => {
    expect(
      MechanicApplicationSchema.safeParse({ name: 'Raju Sahu', pincode: '492001', details: 'x'.repeat(40) })
        .success,
    ).toBe(false);
    expect(MechanicApplicationSchema.safeParse({ ...ok, details: 'extra' }).success).toBe(false);
  });
});
