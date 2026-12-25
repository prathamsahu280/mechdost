import { listingStage, ownerNextStep, type WorkshopListing } from '@mechdost/shared/workshop-listing';

/**
 * The five lines of "Finish your listing": what is done, what the owner does next, what waits for MechDost, what comes later.
 * Shown by fill, weight and a word, never a tick.
 */
export type ListingStepState = 'done' | 'next' | 'waiting' | 'later';
export type ListingStepId = 'address' | 'pin' | 'hours' | 'check' | 'live';

export function listingSteps(w: WorkshopListing): { id: ListingStepId; state: ListingStepState }[] {
  const next = ownerNextStep(w);
  const stage = listingStage(w);
  const own = (id: 'address' | 'pin' | 'hours', done: boolean): ListingStepState =>
    done ? 'done' : next === id ? 'next' : 'later';
  const placed = w.pinWaiting || w.locationVerified || !w.pinAtPinCentre;
  return [
    { id: 'address', state: own('address', !w.addressMissing) },
    { id: 'pin', state: own('pin', placed) },
    { id: 'hours', state: own('hours', w.hoursConfirmed) },
    {
      id: 'check',
      state: w.locationVerified ? 'done' : stage === 'decide' || stage === 'check' ? 'waiting' : 'later',
    },
    { id: 'live', state: stage === 'live' ? 'done' : stage === 'publish' ? 'waiting' : 'later' },
  ];
}
