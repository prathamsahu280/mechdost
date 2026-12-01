import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MechanicApplicationSchema } from '@mechdost/shared/partners';
import { emptyMechanicDraft, mechanicBody, mechanicErrors, type MechanicDraft } from '@/lib/mechanic-apply';

const filled: MechanicDraft = {
  name: 'Raju Sahu',
  pincode: '492001',
  specialities: ['two_wheeler', 'engine'],
  yearsClaimed: '6',
  serviceRadiusKm: 5,
  note: '',
  consent: true,
};

describe('mechanic application form rules (founder 2026-12-01)', () => {
  it('an empty form reports every required field', () => {
    expect(mechanicErrors(emptyMechanicDraft())).toEqual({
      name: 'errName',
      pincode: 'errPincode',
      specialities: 'mechErrSkills',
      yearsClaimed: 'mechErrYears',
      serviceRadiusKm: 'mechErrRadius',
      consent: 'errConsent',
    });
  });

  it('needs a vehicle type and a kind of work, not just one of them', () => {
    expect(mechanicErrors({ ...filled, specialities: ['engine'] }).specialities).toBe('mechErrSkills');
    expect(mechanicErrors({ ...filled, specialities: ['two_wheeler'] }).specialities).toBe('mechErrSkills');
    expect(mechanicErrors(filled)).toEqual({});
  });

  it('years: an empty choice is not 0; 0 and 60 are fine; 61 is not', () => {
    expect(mechanicErrors({ ...filled, yearsClaimed: '' }).yearsClaimed).toBe('mechErrYears');
    expect(mechanicErrors({ ...filled, yearsClaimed: '0' }).yearsClaimed).toBeUndefined();
    expect(mechanicErrors({ ...filled, yearsClaimed: '60' }).yearsClaimed).toBeUndefined();
    expect(mechanicErrors({ ...filled, yearsClaimed: '61' }).yearsClaimed).toBe('mechErrYears');
  });

  it('the body passes the shared schema; a blank note is left out', () => {
    const body = mechanicBody({ ...filled, note: '   ' });
    expect(body).not.toHaveProperty('note');
    expect(MechanicApplicationSchema.safeParse(body).success).toBe(true);
    expect(mechanicBody({ ...filled, note: ' near the bus stand ' }).note).toBe('near the bus stand');
  });
});

describe('travel-radius options fit their box (audit 46655118833)', () => {
  it('the options row wraps and never uses a fixed-column grid', () => {
    const src = readFileSync(
      new URL('../src/components/partners/mechanic-application-form.tsx', import.meta.url),
      'utf8',
    );
    const row = src.slice(src.indexOf('id="mech-radius"'), src.indexOf('mechRadiusHint'));
    expect(row).toContain('flex flex-wrap');
    expect(row).not.toMatch(/grid-cols/);
  });
});
