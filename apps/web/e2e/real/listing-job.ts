/**
 * One workshop on its way to the customers, as the API describes it to its owner and to staff. The test says how the facts
 * change after each step and reads what the screen sent. Which step may follow which, who is told and when is tested in
 * `packages/db/test/workshop-listing.test.ts`; no server rule lives here.
 */
import {
  AdminWorkshopChangeList,
  WorkshopChangeDecided,
  type AdminWorkshopChangeDto,
} from '@mechdost/shared/admin-partners-api';
import {
  AdminWorkshopListDto,
  WorkshopChangeFiledDto,
  WorkshopProfilesDto,
  WorkshopProfileSavedDto,
  WorkshopSavedDto,
  type AdminWorkshop,
  type WorkshopProfiles,
} from '@mechdost/shared/service-api';
import type { WorkshopListing } from '@mechdost/shared/workshop-listing';
import type { Mock, MockCtx } from '../state-audit/api-mode/mock-api.ts';

const ID = '00000000-0000-4000-8000-0000000000e1';
export const CHANGE_ID = '00000000-0000-4000-8000-0000000000e2';
const HOURS = { open: '09:00', close: '19:00', days: [1, 2, 3, 4, 5, 6] };
/** Our own chat, as the API names it. */
export const CHAT = 'https://wa.me/919800000000';
export const NEW_PIN = { lat: 21.2335, lng: 81.6612 };

export function listingJob(start: Partial<WorkshopListing> = {}) {
  let facts: WorkshopListing = {
    addressMissing: true,
    pinAtPinCentre: true,
    pinWaiting: false,
    hoursConfirmed: false,
    locationVerified: false,
    published: false,
    status: 'approved',
    ...start,
  };
  let version = 1;
  const sent: { step: string; body: unknown }[] = [];
  const after = new Map<string, Partial<WorkshopListing>>();
  const has = (ctx: MockCtx, key: string) =>
    typeof ctx.body === 'object' && ctx.body !== null && key in ctx.body;
  const did = (step: string, ctx: MockCtx) => {
    sent.push({ step, body: ctx.body });
    facts = { ...facts, ...after.get(step) };
    version += 1;
  };
  const base = {
    name: 'Sahu Auto Works',
    nameHi: 'साहू ऑटो वर्क्स',
    addressLineHi: null,
    area: 'Pachpedi Naka',
    areaHi: 'पचपेड़ी नाका',
    lat: 21.2514,
    lng: 81.6296,
    phone: '+919811199999',
    gstin: null,
    hours: HOURS,
    busy: false,
    menu: [],
  };
  const address = () => (facts.addressMissing ? 'PIN 492001' : 'Shop 7, Pachpedi Naka Road');
  const profile = (): WorkshopProfiles['workshops'][number] => ({
    ...base,
    workshopId: ID,
    addressLine: address(),
    slotCapacity: 2,
    version,
    pending: [],
    state: { ...facts, declined: null },
  });
  const admin = (): AdminWorkshop => {
    const { locationVerified, published, status, ...listing } = facts;
    return {
      ...base,
      id: ID,
      cityId: '00000000-0000-4000-8000-0000000000c1',
      slug: 'sahu-auto-works',
      addressLine: address(),
      pincode: '492001',
      vehicleTypes: ['2W'],
      evBasic: false,
      pickup: false,
      gstRegistered: false,
      locationVerified,
      published,
      status,
      statusReason: null,
      homeService: false,
      homeRadiusKm: 5,
      homeVisitFeePaise: 9900,
      version,
      missingHindi: [],
      listing,
    };
  };
  const change = (): AdminWorkshopChangeDto => ({
    id: CHANGE_ID,
    workshopId: ID,
    workshopName: base.name,
    kind: 'location',
    version: 1,
    payload: { ...NEW_PIN, pincode: null, accuracyM: null, source: 'whatsapp' },
    current: { lat: base.lat, lng: base.lng },
    live: facts.published && facts.locationVerified,
    createdAt: '2026-12-25T08:00:00.000Z',
  });
  const mocks: Mock[] = [
    {
      method: 'GET',
      path: /^\/workshop\/profile$/,
      schema: WorkshopProfilesDto,
      reply: () => ({ body: { chatLink: CHAT, workshops: [profile()] } }),
    },
    {
      method: 'PUT',
      path: new RegExp(`^/workshop/profile/${ID}$`),
      schema: WorkshopProfileSavedDto,
      reply: (ctx) => {
        did(has(ctx, 'hours') ? 'hours' : 'address', ctx);
        return { body: { version } };
      },
    },
    {
      method: 'POST',
      path: new RegExp(`^/workshop/profile/${ID}/changes$`),
      schema: WorkshopChangeFiledDto,
      reply: (ctx) => {
        did('place', ctx);
        return { status: 201, body: { id: CHANGE_ID } };
      },
    },
    {
      method: 'GET',
      path: /^\/admin\/workshops$/,
      schema: AdminWorkshopListDto,
      reply: () => ({ body: { workshops: [admin()] } }),
    },
    {
      method: 'GET',
      path: /^\/admin\/workshop-changes$/,
      schema: AdminWorkshopChangeList,
      reply: () => ({ body: { changes: facts.pinWaiting ? [change()] : [] } }),
    },
    {
      method: 'POST',
      path: new RegExp(`^/admin/workshop-changes/${CHANGE_ID}/decide$`),
      schema: WorkshopChangeDecided,
      reply: (ctx) => {
        did('decide', ctx);
        return {
          body: {
            status:
              has(ctx, 'approve') && (ctx.body as { approve: boolean }).approve ? 'approved' : 'rejected',
          },
        };
      },
    },
    {
      method: 'PATCH',
      path: new RegExp(`^/admin/workshops/${ID}$`),
      schema: WorkshopSavedDto,
      reply: (ctx) => {
        did(has(ctx, 'published') ? 'show' : 'checked', ctx);
        return { body: { id: ID, version } };
      },
    },
  ];
  return {
    sent,
    mocks,
    /** The owner's workshop and the request, for a test that needs a second one of them. */
    profile,
    change,
    after: (
      step: 'address' | 'place' | 'hours' | 'decide' | 'checked' | 'show',
      then: Partial<WorkshopListing>,
    ) => {
      after.set(step, then);
    },
  };
}
