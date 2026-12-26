import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MechanicApplicationSchema } from '@mechdost/shared/partners';
import { MECHANIC_SERVICE_RADII_KM } from '@mechdost/shared/partner-codes';
import {
  USTAAD_MAX_SPECIALITIES,
  USTAAD_SEGMENT_CODES,
  USTAAD_SPECIALITY_CODES,
  USTAAD_WORK_CODES,
} from '@mechdost/shared/ustaad/codes';
import {
  emptyMechanicDraft,
  mechanicBody,
  mechanicErrors,
  mechanicSubmitError,
  type MechanicDraft,
} from '@/lib/mechanic-apply';

const filled: MechanicDraft = {
  name: 'Raju Sahu',
  pincode: '492001',
  specialities: ['two_wheeler', 'engine'],
  yearsClaimed: '6',
  serviceRadiusKm: 5,
  servicePincodes: [],
  note: '',
  consent: true,
  track: 'ustaad',
  workPlace: 'shop',
  profileConsent: true,
};

describe('mechanic application form rules (founder 2026-12-01)', () => {
  it('more skills than the API takes are an error, not a generic 400 (audit U2)', () => {
    const over: MechanicDraft = { ...filled, specialities: [...USTAAD_SPECIALITY_CODES] };
    expect(mechanicErrors(over).specialities).toBe('mechErrSkillsMax');
    const atCap: MechanicDraft = {
      ...filled,
      specialities: USTAAD_SPECIALITY_CODES.slice(0, USTAAD_MAX_SPECIALITIES),
    };
    expect(mechanicErrors(atCap).specialities).toBeUndefined();
    expect(MechanicApplicationSchema.safeParse(mechanicBody(atCap)).success).toBe(true);
    expect(MechanicApplicationSchema.safeParse(mechanicBody(over)).success).toBe(false);
  });

  it('an empty form reports every required field', () => {
    expect(mechanicErrors(emptyMechanicDraft())).toEqual({
      name: 'errName',
      pincode: 'errPincode',
      specialities: 'mechErrSkills',
      yearsClaimed: 'mechErrYears',
      serviceRadiusKm: 'mechErrRadius',
      consent: 'errConsent',
      track: 'mechErrTrack',
      workPlace: 'mechErrWorkPlace',
      profileConsent: 'mechErrProfileConsent',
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

describe('what the form sends is always accepted by the API schema (live bug 2026-12-09)', () => {
  it('every vehicle type with every kind of work, every radius, years 0 and 60, note empty and present', () => {
    for (const seg of USTAAD_SEGMENT_CODES)
      for (const work of USTAAD_WORK_CODES)
        for (const km of MECHANIC_SERVICE_RADII_KM)
          for (const years of ['0', '60'])
            for (const note of ['', 'Nothing']) {
              const d = {
                ...filled,
                specialities: [seg, work],
                serviceRadiusKm: km,
                yearsClaimed: years,
                note,
              };
              expect(mechanicErrors(d)).toEqual({});
              expect(MechanicApplicationSchema.safeParse(mechanicBody(d)).success).toBe(true);
            }
  });

  it('the founder answers: PIN 492004, 14 years, radius 2 km', () => {
    const d = {
      ...filled,
      pincode: '492004',
      specialities: ['two_wheeler', 'engine', 'electrical', 'suspension_brakes'],
      yearsClaimed: '14',
      serviceRadiusKm: 2,
    } satisfies MechanicDraft;
    expect(MechanicApplicationSchema.safeParse(mechanicBody(d)).success).toBe(true);
    expect(MechanicApplicationSchema.safeParse(mechanicBody({ ...d, note: 'Nothing' })).success).toBe(true);
  });
});

describe('a failed submit says what to do (live bug 2026-12-09)', () => {
  it('maps the API codes to their own messages', () => {
    expect(mechanicSubmitError({ status: 422, code: 'PINCODE_OUTSIDE_REGION' }).key).toBe(
      'mechErrPincodeOutside',
    );
    expect(mechanicSubmitError({ status: 403, code: 'VERIFICATION_REQUIRED' }).key).toBe('mechErrPhone');
    expect(mechanicSubmitError({ status: 409, code: 'APPLICATION_OPEN' }).key).toBe('mechErrOpen');
    expect(mechanicSubmitError({ status: 400, code: 'VALIDATION' }).key).toBe('mechErrInvalid');
    expect(mechanicSubmitError({ status: 500, code: 'INTERNAL' }).key).toBe('mechErrGeneric');
  });

  it('a rate limit tells how long to wait, in minutes or hours', () => {
    expect(mechanicSubmitError({ status: 429, code: 'RATE_LIMITED', retryAfterSeconds: 600 })).toEqual({
      key: 'mechErrRateMinutes',
      values: { minutes: 10 },
    });
    expect(mechanicSubmitError({ status: 429, code: 'RATE_LIMITED', retryAfterSeconds: 86_000 })).toEqual({
      key: 'mechErrRateHours',
      values: { hours: 24 },
    });
  });
});

describe('the base PIN is checked on the page too (founder 2026-12-21)', () => {
  it('a PIN outside Chhattisgarh gets the outside message, a bad one the usual one', () => {
    expect(mechanicErrors({ ...filled, pincode: '110001' }).pincode).toBe('mechErrPincodeOutside');
    expect(mechanicErrors({ ...filled, pincode: '49200' }).pincode).toBe('errPincode');
    expect(mechanicErrors({ ...filled, pincode: '495999' }).pincode).toBeUndefined();
  });
});

describe('areas served in the body (founder 2026-12-21)', () => {
  it('are sent only when there are some, and pass the shared schema', () => {
    expect('servicePincodes' in mechanicBody(filled)).toBe(false);
    const body = mechanicBody({ ...filled, servicePincodes: ['492001', '492004'] });
    expect(MechanicApplicationSchema.parse(body).servicePincodes).toEqual(['492001', '492004']);
  });
});

describe('what membership needs is asked in the application (founder 2026-12-26)', () => {
  it('track, work place and the profile consent are sent; the consent starts unticked', () => {
    expect(emptyMechanicDraft().profileConsent).toBe(false);
    expect(mechanicBody(filled)).toMatchObject({ track: 'ustaad', workPlace: 'shop', profileConsent: true });
  });

  it('a consent nobody gave is never sent, and the form asks for it', () => {
    const d = { ...filled, profileConsent: false };
    expect('profileConsent' in mechanicBody(d)).toBe(false);
    expect(mechanicErrors(d).profileConsent).toBe('mechErrProfileConsent');
  });
});
