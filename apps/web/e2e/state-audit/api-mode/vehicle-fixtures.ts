/**
 * Vehicle catalogue mocks (founder 2026-12-01): the picker's public lists, the signed-in customer's saved vehicles
 * (one-tap chips) and Admin → Catalogue → Vehicles. `vehicleQuietMocks` answers every page that shows a picker or the
 * catalogue panel with a small calm list; the rows about the picker (`API-VEHICLE-PICKER`, `API-VEHICLE-ADMIN`) list
 * their own first. Every body carries its shared schema (hard rule 4).
 */
import { VehiclesDto } from '@mechdost/shared/account-api';
import {
  AdminVehicleCustomListDto,
  AdminVehicleMakeListDto,
  AdminVehicleModelListDto,
  CatalogueMakeListDto,
  CatalogueModelListDto,
} from '@mechdost/shared/vehicle-catalogue-api';
import type { AuditCase } from '../cases.ts';
import type { Mock, Reply } from './mock-api.ts';

type Dto<S extends { parse(value: unknown): unknown }> = ReturnType<S['parse']>;

const uuid = (n: number) => `0190b000-0000-7000-8000-${String(n).padStart(12, '0')}`;
const long = (c: AuditCase) => c.state.stress === 'long-text';

const MAKES: Dto<typeof CatalogueMakeListDto>['items'] = [
  { id: uuid(1), name: 'Honda', nameHi: 'होंडा', aliases: ['honda'], popular: true },
  { id: uuid(2), name: 'Hero MotoCorp', nameHi: 'हीरो मोटोकॉर्प', aliases: ['hero'], popular: true },
  { id: uuid(3), name: 'TVS', nameHi: null, aliases: ['tvs'], popular: true },
  { id: uuid(4), name: 'Royal Enfield', nameHi: null, aliases: ['bullet', 're'], popular: false },
];

const MODELS = (c: AuditCase): Dto<typeof CatalogueModelListDto>['items'] => [
  {
    id: uuid(101),
    name: long(c) ? 'Activa 6G Smart Key Deluxe Special Edition' : 'Activa 6G',
    nameHi: null,
    aliases: ['activa'],
    body: 'scooter',
    fuels: ['petrol'],
    yearFrom: 2020,
    yearTo: null,
    yearsApprox: false,
    popular: true,
  },
  {
    id: uuid(102),
    name: 'Shine',
    nameHi: null,
    aliases: [],
    body: 'motorcycle',
    fuels: ['petrol'],
    yearFrom: 2006,
    yearTo: null,
    yearsApprox: true,
    popular: true,
  },
  {
    id: uuid(103),
    name: 'Activa 3G',
    nameHi: null,
    aliases: [],
    body: 'scooter',
    fuels: ['petrol'],
    yearFrom: 2014,
    yearTo: 2016,
    yearsApprox: false,
    popular: false,
  },
];

const SAVED: Dto<typeof VehiclesDto>['vehicles'] = [
  {
    id: uuid(201),
    type: '2W',
    fuel: 'petrol',
    make: 'Honda',
    model: 'Activa 6G',
    variant: null,
    year: 2021,
    registration: 'CG04AB1234',
    odometerKm: 12_400,
    bodyStyle: 'scooter',
    colour: null,
    setupStripHidden: false,
    vehicleModelId: uuid(101),
    version: 1,
  },
  {
    id: uuid(202),
    type: '4W',
    fuel: 'cng_lpg',
    make: 'Maruti Suzuki',
    model: 'Wagon R',
    variant: null,
    year: 2019,
    registration: 'CG07XY9876',
    odometerKm: 54_000,
    bodyStyle: null,
    colour: null,
    setupStripHidden: false,
    vehicleModelId: null,
    version: 1,
  },
];

function pickerLists(c: AuditCase, failing: boolean): Mock[] {
  return [
    {
      method: 'GET',
      path: /^\/vehicles\/makes$/,
      schema: CatalogueMakeListDto,
      reply: (): Reply =>
        failing
          ? { status: 500, code: 'INTERNAL' }
          : { body: { items: MAKES } satisfies Dto<typeof CatalogueMakeListDto> },
    },
    {
      method: 'GET',
      path: /^\/vehicles\/models$/,
      schema: CatalogueModelListDto,
      reply: (): Reply => ({ body: { items: MODELS(c) } satisfies Dto<typeof CatalogueModelListDto> }),
    },
  ];
}

/** Calm answers for every page that shows the picker or the admin panel. */
export function vehicleQuietMocks(c: AuditCase): Mock[] {
  return [
    ...pickerLists(c, false),
    {
      method: 'GET',
      path: /^\/me\/vehicles$/,
      schema: VehiclesDto,
      reply: (): Reply => ({ body: { vehicles: [] } satisfies Dto<typeof VehiclesDto> }),
    },
    ...adminLists(c, 'some'),
  ];
}

/** `API-VEHICLE-PICKER`: the list (or a failing one) and the saved vehicles when the state asks for chips. */
export function vehiclePickerMocks(c: AuditCase): Mock[] {
  return [
    ...pickerLists(c, c.state.picker === 'error'),
    {
      method: 'GET',
      path: /^\/me\/vehicles$/,
      schema: VehiclesDto,
      reply: (): Reply => ({
        body: { vehicles: c.state.picker === 'saved' ? SAVED : [] } satisfies Dto<typeof VehiclesDto>,
      }),
    },
  ];
}

function adminLists(c: AuditCase, data: string): Mock[] {
  const fail = data === 'error';
  return [
    {
      method: 'GET',
      path: /^\/admin\/vehicles\/makes$/,
      schema: AdminVehicleMakeListDto,
      reply: (): Reply =>
        fail
          ? { status: 500, code: 'INTERNAL' }
          : {
              body: {
                items: MAKES.map((m, i) => ({
                  id: m.id,
                  name: m.name,
                  nameHi: m.nameHi,
                  aliases: m.aliases,
                  popularTypes: m.popular ? ['2W' as const] : [],
                  sortOrder: i + 1,
                  active: i !== 3,
                  source: 'seed',
                  models: data === 'empty' ? 0 : 3,
                  edited: i === 0,
                  version: 1,
                })),
              } satisfies Dto<typeof AdminVehicleMakeListDto>,
            },
    },
    {
      method: 'GET',
      path: /^\/admin\/vehicles\/models$/,
      schema: AdminVehicleModelListDto,
      reply: (): Reply => ({
        body: {
          items:
            data === 'empty'
              ? []
              : MODELS(c).map((m) => ({
                  ...m,
                  makeId: uuid(1),
                  makeName: 'Honda',
                  type: '2W' as const,
                  active: true,
                  source: 'seed',
                  sources: ['K'],
                  edited: false,
                  version: 1,
                })),
        } satisfies Dto<typeof AdminVehicleModelListDto>,
      }),
    },
    {
      method: 'GET',
      path: /^\/admin\/vehicles\/typed$/,
      schema: AdminVehicleCustomListDto,
      reply: (): Reply =>
        fail
          ? { status: 500, code: 'INTERNAL' }
          : {
              body: {
                items:
                  data === 'empty'
                    ? []
                    : [
                        {
                          id: uuid(301),
                          type: '3W',
                          makeText: long(c) ? 'Shree Ganesh Electric Vehicles Raipur' : 'Shree Ganesh',
                          modelText: 'E-Rickshaw Deluxe',
                          makeId: null,
                          makeName: null,
                          useCount: 7,
                          lastSurface: 'service_request',
                          firstSeenAt: '2026-11-20T06:30:00.000Z',
                          lastSeenAt: '2026-11-30T06:30:00.000Z',
                          status: 'open',
                          resolvedModelId: null,
                          version: 1,
                        },
                        {
                          id: uuid(302),
                          type: '2W',
                          makeText: 'Honda',
                          modelText: 'Activa 7G',
                          makeId: uuid(1),
                          makeName: 'Honda',
                          useCount: 2,
                          lastSurface: 'garage',
                          firstSeenAt: '2026-11-28T06:30:00.000Z',
                          lastSeenAt: '2026-11-29T06:30:00.000Z',
                          status: 'open',
                          resolvedModelId: null,
                          version: 1,
                        },
                      ],
              } satisfies Dto<typeof AdminVehicleCustomListDto>,
            },
    },
  ];
}

/** `API-VEHICLE-ADMIN`: the panel with some rows, none, or a failing list. */
export function vehicleAdminMocks(c: AuditCase): Mock[] {
  return adminLists(c, c.state.data ?? 'some');
}
