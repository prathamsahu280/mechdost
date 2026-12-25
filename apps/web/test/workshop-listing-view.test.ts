/** The owner's checklist says the truth in every state (founder 2026-12-25); done is a fill and a word, never a tick. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { WorkshopListing } from '@mechdost/shared/workshop-listing';
import { listingSteps } from '../src/lib/workshop-listing-view';

const placeholder: WorkshopListing = {
  addressMissing: true,
  pinAtPinCentre: true,
  pinWaiting: false,
  hoursConfirmed: false,
  locationVerified: false,
  published: false,
  status: 'approved',
};
const states = (over: Partial<WorkshopListing>) =>
  listingSteps({ ...placeholder, ...over })
    .map((s) => s.state)
    .join(' ');

describe('listingSteps: address, place, hours, check, live', () => {
  it.each([
    ['nothing sent', {}, 'next later later later later'],
    ['address only', { addressMissing: false }, 'done next later later later'],
    ['place sent, hours open', { addressMissing: false, pinWaiting: true }, 'done done next waiting later'],
    ['place sent on WhatsApp first', { pinWaiting: true }, 'next done later waiting later'],
    [
      'all sent',
      { addressMissing: false, pinWaiting: true, hoursConfirmed: true },
      'done done done waiting later',
    ],
    [
      'place approved, not checked yet',
      { addressMissing: false, pinAtPinCentre: false, hoursConfirmed: true },
      'done done done waiting later',
    ],
    [
      'checked, not shown yet',
      { addressMissing: false, pinAtPinCentre: false, hoursConfirmed: true, locationVerified: true },
      'done done done done waiting',
    ],
    [
      'live',
      {
        addressMissing: false,
        pinAtPinCentre: false,
        hoursConfirmed: true,
        locationVerified: true,
        published: true,
      },
      'done done done done done',
    ],
  ] as const)('%s', (_name, over, expected) => {
    expect(states(over)).toBe(expected);
  });
  it('never more than one "next"', () => {
    for (const addressMissing of [true, false])
      for (const pinWaiting of [true, false])
        for (const hoursConfirmed of [true, false])
          expect(states({ addressMissing, pinWaiting, hoursConfirmed }).split('next').length).toBeLessThan(3);
  });
  it('the block draws no tick', () => {
    const src = readFileSync(
      new URL('../src/components/portal/workshop-listing-block.tsx', import.meta.url),
      'utf8',
    );
    expect(src).not.toMatch(/✓|✔|\bCheck\b/);
  });
});
