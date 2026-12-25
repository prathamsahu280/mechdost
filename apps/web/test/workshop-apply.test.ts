import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { WorkshopApplicationSchema } from '@mechdost/shared/partners';
import { workshopApplicationBody, workshopSubmitError } from '@/lib/workshop-apply';
import en from '../../../packages/shared/src/i18n/en.json';
import hi from '../../../packages/shared/src/i18n/hi.json';

const values = {
  name: ' Raju Sahu ',
  business: ' Sahu Auto Works ',
  pincode: '492001',
  applicantRole: 'manager',
  vehicles: ['2W', 'EV', '2W'],
  details: ' Two-wheeler service and repair, twelve years in Raipur. ',
  labourPromise: false,
  addressLine: ' Shop 7, Pachpedi Naka Road ',
  landmark: ' ',
  location: { lat: 21.2335, lng: 81.6612, accuracyM: 12, source: 'gps' },
} as const;

describe('the real workshop application (founder 2026-12-17, Q111)', () => {
  it('the request body is what the API schema accepts: trimmed, no phone, deduplicated vehicles', () => {
    const body = workshopApplicationBody(values);
    expect(body).toEqual({
      name: 'Raju Sahu',
      business: 'Sahu Auto Works',
      pincode: '492001',
      addressLine: 'Shop 7, Pachpedi Naka Road',
      location: { lat: 21.2335, lng: 81.6612, accuracyM: 12, source: 'gps' },
      applicantRole: 'manager',
      vehicles: ['2W', 'EV'],
      details: 'Two-wheeler service and repair, twelve years in Raipur.',
      consent: true,
    });
    expect(WorkshopApplicationSchema.safeParse(body).success).toBe(true);
    expect('phone' in body).toBe(false);
  });

  it('a landmark is sent when there is one', () => {
    expect(workshopApplicationBody({ ...values, landmark: 'Near the pump' }).landmark).toBe('Near the pump');
  });

  it('the labour promise tick is sent only when ticked', () => {
    expect(workshopApplicationBody({ ...values, labourPromise: true }).labourPromise).toBe(true);
    expect('labourPromise' in workshopApplicationBody(values)).toBe(false);
  });

  it('API failures become locale keys, never server text', () => {
    expect(workshopSubmitError({ status: 422, code: 'LABOUR_PROMISE_REQUIRED' }).key).toBe(
      'labourPromiseRequired',
    );
    expect(workshopSubmitError({ status: 422, code: 'PINCODE_OUTSIDE_REGION' }).key).toBe(
      'mechErrPincodeOutside',
    );
    expect(workshopSubmitError({ status: 422, code: 'LOCATION_OUTSIDE_REGION' }).key).toBe(
      'wsErrLocationOutside',
    );
    expect(workshopSubmitError({ status: 409, code: 'APPLICATION_OPEN' }).key).toBe('mechErrOpen');
    expect(workshopSubmitError({ status: 403, code: 'VERIFICATION_REQUIRED' }).key).toBe('mechErrPhone');
    expect(workshopSubmitError({ status: 400, code: 'VALIDATION' }).key).toBe('mechErrInvalid');
    expect(workshopSubmitError({ status: 429, code: 'RATE_LIMITED', retryAfterSeconds: 300 })).toEqual({
      key: 'mechErrRateMinutes',
      values: { minutes: 5 },
    });
    expect(workshopSubmitError({ status: 500, code: 'X' }).key).toBe('mechErrGeneric');
  });

  it('real sign-in builds show the real form, not a support hand-off, and the copy exists in both languages', () => {
    const src = readFileSync('src/components/partners/application-form.tsx', 'utf8');
    expect(src).toContain("kind === 'garage' && AUTH_MODE === 'firebase'");
    expect(src).not.toMatch(/WhatsApp|whatsapp|workshopSupport|WorkshopSupportHandoff/);
    for (const k of [
      'wsApproved',
      'wsStatusLink',
      'wsPhoneNote',
      'mechSignIn',
      'mechSignInCta',
      'mechPending',
    ]) {
      expect((en.apply as Record<string, string>)[k], k).toBeTruthy();
      expect((hi.apply as Record<string, string>)[k], k).toBeTruthy();
    }
    for (const k of Object.keys(en.apply).filter((x) => x.startsWith('garageSupport')))
      expect(k).toBeUndefined();
  });

  it('the admin console shows the workshop approval and its vehicle labels in both languages', () => {
    for (const k of [
      'appApprovingWorkshop',
      'appApproveHelpWorkshop',
      'appVehicles',
      'appVehicle_2W',
      'appVehicle_3W',
      'appVehicle_4W',
      'appVehicleEV',
    ]) {
      expect((en.portal as Record<string, string>)[k], k).toBeTruthy();
      expect((hi.portal as Record<string, string>)[k], k).toBeTruthy();
    }
  });
});
