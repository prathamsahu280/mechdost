/**
 * The 5-step Ustaad join (spec 23 § 4 flow 1, § 4a; plan task B1): one required consent, the three optional ones
 * start unticked, no age field anywhere, the body is exactly the strict API DTO, and each step blocks only on its own
 * fields.
 */
import { describe, expect, it } from 'vitest';
import { JoinDto } from '@mechdost/shared/ustaad/dto/members';
import { USTAAD_MAX_SPECIALITIES, USTAAD_SPECIALITY_CODES } from '@mechdost/shared/ustaad/codes';
import {
  emptyJoinDraft,
  JOIN_STEPS,
  joinBody,
  joinErrorKey,
  joinOpensHome,
  joinErrorStep,
  mechanicApplyView,
  stepErrors,
  type JoinDraft,
} from '../src/lib/ustaad/join';

const OPTS = { turnstileToken: 'human-token-123', via: 'ustaad' } as const;
const filled = (): JoinDraft => ({
  ...emptyJoinDraft(),
  track: 'ustaad',
  specialities: ['two_wheeler', 'electrical'],
  displayName: 'Ramesh Sahu',
  garageName: 'Sahu Auto',
  pincode: '492001',
  areaLabel: 'Pandri',
  yearsClaimed: '8',
  workPlace: 'shop',
  verifyMethods: ['owner'],
  consents: { ...emptyJoinDraft().consents, ustaad_profile: true },
});

describe('Ustaad join draft', () => {
  it('has five steps in the prototype order', () => {
    expect(JOIN_STEPS).toEqual(['who', 'work', 'details', 'verify', 'choices']);
  });

  it('starts with every consent unticked (the required one too) and no track picked', () => {
    const d = emptyJoinDraft();
    expect(d.consents).toEqual({
      ustaad_profile: false,
      ustaad_directory: false,
      ustaad_training: false,
      ustaad_offers: false,
    });
    expect(d.track).toBeNull();
  });

  it('never asks for an age or a date of birth (ruling 2026-11-26)', () => {
    const keys = [...Object.keys(emptyJoinDraft()), ...Object.keys(JoinDto.shape)];
    for (const k of keys) expect(k).not.toMatch(/^(age|ageYears|dob)$|birth|adult/i);
  });

  it('a prefill from an old application fills name and PIN (steps 3–4)', () => {
    const d = emptyJoinDraft({ name: 'Old Applicant', pincode: '492004' });
    expect(d).toMatchObject({ displayName: 'Old Applicant', pincode: '492004' });
  });

  it('the work step agrees with the API: at most USTAAD_MAX_SPECIALITIES, and the API refuses more (audit U2, 2026-12-10)', () => {
    expect(USTAAD_SPECIALITY_CODES.length).toBeGreaterThan(USTAAD_MAX_SPECIALITIES); // the cap really bites
    const all = [...USTAAD_SPECIALITY_CODES];
    const atCap = { ...filled(), specialities: all.slice(0, USTAAD_MAX_SPECIALITIES) };
    expect(stepErrors('work', atCap)).toEqual({});
    expect(JoinDto.safeParse(joinBody(atCap, OPTS)).success).toBe(true);
    const over = { ...filled(), specialities: all.slice(0, USTAAD_MAX_SPECIALITIES + 1) };
    expect(stepErrors('work', over)).toEqual({ specialities: 'errWorkMax' });
    expect(JoinDto.safeParse(joinBody(over, OPTS)).success).toBe(false);
  });

  it('each step blocks only on its own fields', () => {
    const d = emptyJoinDraft();
    expect(Object.keys(stepErrors('who', d))).toEqual(['track']);
    expect(Object.keys(stepErrors('work', d))).toEqual(['specialities']);
    expect(Object.keys(stepErrors('details', d)).sort()).toEqual(
      ['areaLabel', 'displayName', 'pincode', 'workPlace', 'yearsClaimed'].sort(),
    );
    expect(stepErrors('verify', d)).toEqual({}); // "Do it later" is a fine answer
    expect(Object.keys(stepErrors('choices', d))).toEqual(['ustaad_profile']);
    for (const s of JOIN_STEPS) expect(stepErrors(s, filled())).toEqual({});
  });

  it('a bad PIN and years out of range are refused', () => {
    expect(stepErrors('details', { ...filled(), pincode: '12345' })).toHaveProperty('pincode');
    expect(stepErrors('details', { ...filled(), yearsClaimed: '61' })).toHaveProperty('yearsClaimed');
  });

  it('only the required consent ticked → a valid body for the strict API DTO', () => {
    const body = joinBody(filled(), { turnstileToken: 'human-token-123', via: 'partners_apply' });
    expect(JoinDto.safeParse(body).success).toBe(true);
    expect(body.consents).toEqual({
      ustaad_profile: true,
      ustaad_directory: false,
      ustaad_training: false,
      ustaad_offers: false,
    });
    expect(body.via).toBe('partners_apply');
    expect(body).not.toHaveProperty('fromApplication');
    expect(
      joinBody(filled(), {
        turnstileToken: 'x'.repeat(12),
        via: 'ustaad',
        fromApplication: 'PA-RPR-2026-MECHA1',
      }),
    ).toHaveProperty('fromApplication', 'PA-RPR-2026-MECHA1');
  });

  it('an empty garage name is sent as null, the certificate proof never', () => {
    const body = joinBody(
      { ...filled(), garageName: '  ', verifyMethods: ['owner', 'vouch'] },
      { turnstileToken: 'human-token-123', via: 'ustaad' },
    );
    expect(body.garageName).toBeNull();
    expect(body.verifyMethods).toEqual(['owner', 'vouch']);
  });

  it('API codes map to friendly messages', () => {
    expect(joinErrorKey('USTAAD_REGION')).toBe('errRegion');
    expect(joinErrorKey('NAME_RESERVED')).toBe('errName');
    expect(joinErrorKey('USTAAD_ALREADY_MEMBER')).toBe('errAlready');
    expect(joinErrorKey('USTAAD_INVITE_INVALID')).toBe('errInvite');
    expect(joinErrorKey('SOMETHING_ELSE')).toBe('errGeneric');
  });
});

describe('/partners/apply/mechanic (spec 23 § 4a, lead 2026-11-26)', () => {
  it('shows the mechanic application in every access mode (founder 2026-11-30)', () => {
    // Founder 2026-11-30: the application comes first in every mode (the network is for approved mechanics).
    expect(mechanicApplyView('open')).toBe('application');
    expect(mechanicApplyView('staff_preview')).toBe('application');
    expect(mechanicApplyView('off')).toBe('application');
  });
});

describe('an existing member opening the join (bug 2026-12-08)', () => {
  it('a real member goes to the network home', () => {
    expect(joinOpensHome({ member: { id: 'm1' }, staffPreview: false })).toBe(true);
  });
  it('a non-member, a staff preview, the demo sample and a failed check keep the steps', () => {
    expect(joinOpensHome({ member: null, staffPreview: false })).toBe(false);
    expect(joinOpensHome({ member: null, staffPreview: true })).toBe(false);
    expect(joinOpensHome({ member: { id: 'demo' }, staffPreview: true })).toBe(false);
    expect(joinOpensHome(null)).toBe(false);
  });
});

describe('server errors about earlier answers (forms review 2026-11-26)', () => {
  it('a reserved name or a closed area sends the person back to step 3 with the field marked', () => {
    expect(joinErrorStep('NAME_RESERVED')).toEqual({ step: 'details', field: 'displayName', key: 'errName' });
    expect(joinErrorStep('USTAAD_REGION')).toEqual({ step: 'details', field: 'pincode', key: 'errRegion' });
    expect(joinErrorStep('USTAAD_ALREADY_MEMBER')).toBeNull();
  });
});
