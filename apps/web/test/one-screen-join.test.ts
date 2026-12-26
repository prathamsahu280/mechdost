import { describe, expect, it } from 'vitest';
import { JoinDto } from '@mechdost/shared/ustaad/dto/members';
import { emptyJoinDraft, joinBody, oneScreenErrors, type JoinDraft } from '@/lib/ustaad/join';

/** The one-screen join of an approved mechanic (spec 23 § 4a-quater). Invented person. */
const known: JoinDraft = {
  ...emptyJoinDraft(),
  track: 'ustaad',
  specialities: ['two_wheeler', 'engine'],
  displayName: 'Test Mistri',
  pincode: '492001',
  areaLabel: 'Pandri',
  yearsClaimed: '6',
  workPlace: 'shop',
};
const ticked: JoinDraft = { ...known, consents: { ...known.consents, ustaad_profile: true } };

describe('one-screen join', () => {
  it('with the consent ticked nothing is missing and the API takes the body', () => {
    expect(oneScreenErrors(ticked)).toEqual({});
    const body = joinBody(ticked, { turnstileToken: 'test-token-1234567890', via: 'ustaad' });
    expect(JoinDto.safeParse({ ...body, source: 'page' }).success).toBe(true);
  });

  it('without the consent the only thing asked is the consent', () => {
    expect(oneScreenErrors(known)).toEqual({ ustaad_profile: 'errConsent' });
  });

  it('an application that never asked track and place of work asks for exactly those', () => {
    expect(oneScreenErrors({ ...ticked, track: null, workPlace: null })).toEqual({
      track: 'errTrack',
      workPlace: 'errWorkPlace',
    });
  });
});
