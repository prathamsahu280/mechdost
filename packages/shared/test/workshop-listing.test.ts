/** Whose turn it is before customers see a workshop (founder 2026-12-25): staff, the owner and the notices read this. */
import { describe, expect, it } from 'vitest';
import {
  listingNeedsOwner,
  listingStage,
  ownerNextStep,
  type WorkshopListing,
} from '../src/workshop-listing';

/** What an approval without a place leaves behind: the state of the two real workshops on 25 December. */
const placeholder: WorkshopListing = {
  addressMissing: true,
  pinAtPinCentre: true,
  pinWaiting: false,
  hoursConfirmed: false,
  locationVerified: false,
  published: false,
  status: 'approved',
};
const at = (over: Partial<WorkshopListing>): WorkshopListing => ({ ...placeholder, ...over });
const placed = { addressMissing: false, pinAtPinCentre: false, hoursConfirmed: true } as const;

describe('listingStage', () => {
  it.each([
    ['owner', {}],
    ['owner', { addressMissing: false }],
    ['owner', { pinAtPinCentre: false }],
    ['decide', { addressMissing: false, pinWaiting: true }],
    ['decide', { pinWaiting: true }],
    ['check', placed],
    ['publish', { ...placed, locationVerified: true }],
    ['live', { ...placed, locationVerified: true, published: true }],
    ['check', { ...placed, published: true }],
    ['stopped', { status: 'paused' }],
    ['stopped', { ...placed, locationVerified: true, published: true, status: 'suspended' }],
  ] as const)('%s for %o', (stage, over) => {
    expect(listingStage(at(over))).toBe(stage);
  });
  it('a pin staff checked is right, even when it lies on the centre of the PIN code', () => {
    expect(listingStage(at({ addressMissing: false, locationVerified: true }))).toBe('publish');
  });
});

describe('ownerNextStep', () => {
  it('goes address, place, hours, then nothing', () => {
    expect(ownerNextStep(at({}))).toBe('address');
    expect(ownerNextStep(at({ addressMissing: false }))).toBe('pin');
    expect(ownerNextStep(at({ addressMissing: false, pinWaiting: true }))).toBe('hours');
    expect(ownerNextStep(at({ ...placed }))).toBeNull();
  });
  it('a place sent from WhatsApp before the address still leaves the address to write', () => {
    expect(ownerNextStep(at({ pinWaiting: true }))).toBe('address');
  });
  it('asks nothing of a live, paused or suspended workshop', () => {
    expect(ownerNextStep(at({ locationVerified: true, published: true }))).toBeNull();
    expect(ownerNextStep(at({ status: 'paused' }))).toBeNull();
  });
});

describe('listingNeedsOwner', () => {
  it('only while the owner has to act: not once a place was sent, nor for a stopped workshop', () => {
    expect(listingNeedsOwner(placeholder)).toBe(true);
    expect(listingNeedsOwner(at({ pinWaiting: true }))).toBe(false);
    expect(listingNeedsOwner(at({ ...placed, hoursConfirmed: false }))).toBe(false);
    expect(listingNeedsOwner(at({ status: 'suspended' }))).toBe(false);
  });
});
