import { describe, expect, it } from 'vitest';
import {
  InviteSchema,
  SellerApplicationSchema,
  WORKSHOP_APPLICANT_ROLES,
  WorkshopApplicantRoleSchema,
  WorkshopApplicationSchema,
  isWorkshopApplicantRole,
} from '../src/partners';

const valid = {
  name: 'Ravi Sahu',
  phone: '9876543210',
  email: 'ravi@example.com',
  businessName: 'Sahu Auto Parts',
  shopName: 'Sahu Auto Parts',
  gstStatus: 'registered',
  gstNumber: '22ABVCS4888H1ZL',
  addressLine: 'Shop 4, GE Road, Pandri',
  pincode: '492004',
  location: { lat: 21.25, lng: 81.65, accuracyM: 12, source: 'gps' },
  productSlugs: ['castrol-activ-4t-20w40-900ml', 'exide-xltz4a-2w-battery'],
  consent: true,
};

describe('seller application (design 2026-11-13)', () => {
  it('parses a valid application and normalises the phone to +91', () => {
    const app = SellerApplicationSchema.parse(valid);
    expect(app.phone).toBe('+919876543210');
    expect(app.gstNumber).toBe('22ABVCS4888H1ZL');
  });

  it('the GST number must match the chosen status', () => {
    expect(SellerApplicationSchema.safeParse({ ...valid, gstNumber: '221234567890' }).success).toBe(false);
    expect(
      SellerApplicationSchema.safeParse({ ...valid, gstStatus: 'enrolled', gstNumber: '221234567890' })
        .success,
    ).toBe(true);
    expect(SellerApplicationSchema.safeParse({ ...valid, gstNumber: '22ABVCS4888H1ZM' }).success).toBe(false);
  });

  it('needs at least one product, without duplicates', () => {
    expect(SellerApplicationSchema.safeParse({ ...valid, productSlugs: [] }).success).toBe(false);
    expect(
      SellerApplicationSchema.safeParse({
        ...valid,
        productSlugs: ['castrol-activ-4t-20w40-900ml', 'castrol-activ-4t-20w40-900ml'],
      }).success,
    ).toBe(false);
  });

  it('refuses unknown keys, missing consent, bad PIN and a location without a source', () => {
    expect(SellerApplicationSchema.safeParse({ ...valid, status: 'approved' }).success).toBe(false);
    expect(SellerApplicationSchema.safeParse({ ...valid, consent: false }).success).toBe(false);
    expect(SellerApplicationSchema.safeParse({ ...valid, pincode: '012345' }).success).toBe(false);
    expect(
      SellerApplicationSchema.safeParse({ ...valid, location: { lat: 21.25, lng: 81.65, accuracyM: 12 } })
        .success,
    ).toBe(false);
  });

  it('an invite needs a name, an email and an Indian mobile number', () => {
    expect(
      InviteSchema.parse({ name: 'Asha', email: 'asha@example.com', phone: '+919812345670' }).phone,
    ).toBe('+919812345670');
    expect(InviteSchema.safeParse({ name: 'Asha', email: 'not-an-email', phone: '9812345670' }).success).toBe(
      false,
    );
    expect(
      InviteSchema.safeParse({ name: 'Asha', email: 'asha@example.com', phone: '5812345670' }).success,
    ).toBe(false);
  });
});

describe('workshop applicant role (founder 2026-12-06)', () => {
  it('is a code: owner or manager, nothing else', () => {
    expect(WORKSHOP_APPLICANT_ROLES).toEqual(['owner', 'manager']);
    expect(WorkshopApplicantRoleSchema.parse('owner')).toBe('owner');
    expect(WorkshopApplicantRoleSchema.parse('manager')).toBe('manager');
    for (const bad of ['Owner', 'staff', '', null, undefined])
      expect(WorkshopApplicantRoleSchema.safeParse(bad).success, String(bad)).toBe(false);
    expect(isWorkshopApplicantRole('manager')).toBe(true);
    expect(isWorkshopApplicantRole('mechanic')).toBe(false);
  });
});

describe('WorkshopApplicationSchema (founder 2026-12-17: the workshop applies on the page)', () => {
  const PLACE = { lat: 21.2335, lng: 81.6612, accuracyM: 12, source: 'gps' };
  const ok = {
    name: 'Raju Sahu',
    business: 'Sahu Auto Works',
    pincode: '492004',
    addressLine: 'Shop 7, Pachpedi Naka Road, Tikrapara',
    landmark: 'Opposite the petrol pump',
    location: PLACE,
    applicantRole: 'owner',
    vehicles: ['2W', 'EV'],
    details: 'Two-wheeler service and repair, 12 years in Raipur.',
    labourPromise: true,
    consent: true,
  };
  it('accepts the form payload, with or without the labour promise tick', () => {
    expect(WorkshopApplicationSchema.safeParse(ok).success).toBe(true);
    const { labourPromise: _l, ...without } = ok;
    expect(WorkshopApplicationSchema.safeParse(without).success).toBe(true);
  });
  it('accepts the form of a page from before 2026-12-25, without an address and a place (the API is deployed first)', () => {
    const { addressLine: _a, landmark: _l, location: _p, ...old } = ok;
    expect(WorkshopApplicationSchema.safeParse(old).success).toBe(true);
  });
  it.each([
    ['short name', { name: 'R' }],
    ['no business', { business: '' }],
    ['an address of three letters', { addressLine: 'Rd.' }],
    ['latitude and longitude the wrong way round', { location: { ...PLACE, lat: 81.6612, lng: 21.2335 } }],
    ['a field that would publish it', { published: true }],
    ['a status of its own', { status: 'approved' }],
    ['a place outside India', { location: { lat: 51.5, lng: -0.1, accuracyM: 5, source: 'pin' } }],
    [
      'an unknown way of placing the pin',
      { location: { lat: 21.2, lng: 81.6, accuracyM: 5, source: 'guess' } },
    ],
    ['bad PIN', { pincode: '012345' }],
    ['unknown role', { applicantRole: 'cleaner' }],
    ['no vehicles', { vehicles: [] }],
    ['unknown vehicle', { vehicles: ['5W'] }],
    ['duplicate vehicle', { vehicles: ['2W', '2W'] }],
    ['short details', { details: 'too short' }],
    ['no consent', { consent: false }],
    ['a typed phone (the account phone is used)', { phone: '9876543210' }],
  ])('refuses %s', (_n, patch) => {
    expect(WorkshopApplicationSchema.safeParse({ ...ok, ...patch }).success).toBe(false);
  });
});

describe('service pincodes (founder 2026-12-21)', () => {
  const base = {
    name: 'Raju Sahu',
    business: 'Sahu Auto Works',
    pincode: '492004',
    addressLine: 'Shop 7, Pachpedi Naka Road, Tikrapara',
    landmark: 'Opposite the petrol pump',
    location: { lat: 21.2335, lng: 81.6612, accuracyM: 12, source: 'gps' },
    applicantRole: 'owner',
    vehicles: ['2W'],
    details: 'Two-wheeler service and repair, twelve years in Raipur.',
    consent: true,
  } as const;
  it('are six-digit strings, deduped, at most 30', () => {
    const ok = WorkshopApplicationSchema.parse({ ...base, servicePincodes: ['492001', '492004', '492001'] });
    expect(ok.servicePincodes).toEqual(['492001', '492004']);
    expect(WorkshopApplicationSchema.safeParse({ ...base, servicePincodes: ['49200'] }).success).toBe(false);
    const many = Array.from({ length: 31 }, (_, i) => String(490000 + i));
    expect(WorkshopApplicationSchema.safeParse({ ...base, servicePincodes: many }).success).toBe(false);
  });
});
