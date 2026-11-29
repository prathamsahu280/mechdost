/**
 * Typed fixtures of Admin → My Garage (2026-11-29; spec 08). `garage=full` has rows in every tab (a long Hindi-safe
 * workshop name under `stress=long-text`), `empty` has none, `error` fails every read. Bodies parse with the shared
 * schemas, so a fixture that drifts from the API contract fails the case.
 */
import {
  AdminFlagPage,
  AdminGaragePartList,
  AdminOdometerPage,
  AdminPaperRuleList,
  PAPER_KINDS,
  type AdminFlagDto,
  type AdminGaragePartDto,
  type AdminOdometerReadingDto,
} from '@mechdost/shared/garage';
import type { AuditCase } from '../cases.ts';
import type { Mock, Reply } from './mock-api.ts';

const ID = (n: number) => `00000000-0000-7000-8000-${String(n).padStart(12, '0')}`;
const WHEN = new Date(Date.now() - 86_400_000).toISOString();
const DAY = WHEN.slice(0, 10);

// The names and note speak the case's language: the admin header walk renders this screen on /hi (audit 2026-11-29).
const hi = (c: AuditCase) => c.locale === 'hi';
const workshop = (c: AuditCase) => ({
  id: ID(900),
  name:
    c.state.stress === 'long-text'
      ? hi(c)
        ? 'श्री गणेश ऑटोमोबाइल्स एवं दोपहिया सर्विस सेंटर, तेलीबांधा'
        : 'Shri Ganesh Automobiles and Two-Wheeler Service Centre, Telibandha'
      : hi(c)
        ? 'शर्मा गैराज'
        : 'Sharma Garage',
});

function flags(c: AuditCase, resolved: boolean): AdminFlagDto[] {
  if (c.state.garage === 'empty') return [];
  const base = {
    reason: 'wrong_reading' as const,
    note: hi(c)
      ? 'ब्रेक पैड पिछले महीने दूसरे गैराज में बदले गए थे।'
      : 'The brake pads were changed last month at another garage.',
    vehicle: { id: ID(800), name: 'Hero Splendor', registrationLast4: '1234' },
    workshop: workshop(c),
    resolution: null,
    resolutionReason: null,
    version: 1,
    createdAt: WHEN,
  };
  const open = resolved
    ? {
        status: 'reviewed' as const,
        resolution: 'voided' as const,
        resolutionReason: 'wrong_reading' as const,
      }
    : { status: 'open' as const };
  return [
    {
      ...base,
      ...open,
      id: ID(1),
      target: 'part_check',
      targetId: ID(11),
      entry: {
        kind: 'part_check',
        partCode: 'brake_pads',
        partNameEn: 'Brake pads',
        partNameHi: 'ब्रेक पैड',
        km: null,
        requestCode: null,
        on: DAY,
      },
      canVoid: !resolved,
    },
    {
      ...base,
      ...open,
      id: ID(2),
      target: 'odometer',
      targetId: ID(12),
      reason: 'wrong_vehicle',
      note: null,
      entry: {
        kind: 'odometer',
        partCode: null,
        partNameEn: null,
        partNameHi: null,
        km: 48_200,
        requestCode: 'SR-RPR-2026-4M8T2B',
        on: DAY,
      },
      canVoid: !resolved,
    },
    {
      ...base,
      ...open,
      id: ID(3),
      target: 'service_request',
      targetId: ID(13),
      reason: 'not_my_visit',
      note: null,
      entry: {
        kind: 'service_request',
        partCode: null,
        partNameEn: null,
        partNameHi: null,
        km: null,
        requestCode: 'SR-RPR-2026-4M8T2B',
        on: null,
      },
      canVoid: false,
    },
  ];
}

function readings(c: AuditCase, resolved: boolean): AdminOdometerReadingDto[] {
  if (c.state.garage === 'empty') return [];
  return [
    {
      id: ID(21),
      km: 99_000,
      readOn: DAY,
      source: 'workshop',
      previousKm: 14_500,
      previousOn: DAY,
      paceKmPer30Days: 420,
      vehicle: { id: ID(800), name: 'Hero Splendor', registrationLast4: '1234' },
      workshop: workshop(c),
      requestCode: 'SR-RPR-2026-4M8T2B',
      decision: resolved ? 'confirm' : null,
      createdAt: WHEN,
    },
    {
      id: ID(22),
      km: 52_000,
      readOn: DAY,
      source: 'workshop',
      previousKm: null,
      previousOn: null,
      paceKmPer30Days: 0,
      vehicle: { id: ID(801), name: 'Maruti Swift', registrationLast4: null },
      workshop: null,
      requestCode: null,
      decision: resolved ? 'void' : null,
      createdAt: WHEN,
    },
  ];
}

function parts(c: AuditCase): AdminGaragePartDto[] {
  if (c.state.garage === 'empty') return [];
  const base = {
    segment: 'car' as const,
    sourceNote: null,
    version: 1,
    updatedAt: WHEN,
    active: true,
    safetyCritical: false,
  };
  return [
    {
      ...base,
      id: ID(31),
      code: 'brake_pads',
      nameEn: 'Brake pads',
      nameHi: 'ब्रेक पैड',
      kmInterval: 30_000,
      monthInterval: null,
      severeFactorPct: 70,
      unit: 'mm',
      newX100: 1000,
      warnX100: 400,
      limitX100: 200,
      safetyCritical: true,
      confidence: 'verified',
      edited: true,
    },
    {
      ...base,
      id: ID(32),
      code: 'engine_oil',
      nameEn: 'Engine oil',
      nameHi: 'इंजन ऑयल',
      kmInterval: 10_000,
      monthInterval: 12,
      severeFactorPct: 60,
      unit: 'bucket',
      newX100: null,
      warnX100: null,
      limitX100: null,
      confidence: 'md_default',
      edited: false,
    },
    {
      ...base,
      id: ID(33),
      code: 'cabin_filter',
      nameEn: 'Cabin filter',
      nameHi: 'केबिन फ़िल्टर',
      kmInterval: null,
      monthInterval: 12,
      severeFactorPct: 100,
      unit: 'bucket',
      newX100: null,
      warnX100: null,
      limitX100: null,
      confidence: 'verified_secondary',
      edited: false,
      active: false,
    },
  ];
}

export function garageMocks(c: AuditCase): Mock[] {
  const fail = (): Reply => ({ status: 500, code: 'INTERNAL' });
  const failing = c.state.garage === 'error';
  return [
    {
      method: 'GET',
      path: /^\/admin\/garage\/flags$/,
      schema: AdminFlagPage,
      reply: ({ query }): Reply =>
        failing
          ? fail()
          : { body: { items: flags(c, query.get('status') === 'resolved'), nextCursor: null } },
    },
    {
      method: 'GET',
      path: /^\/admin\/garage\/odometer-reviews$/,
      schema: AdminOdometerPage,
      reply: ({ query }): Reply =>
        failing
          ? fail()
          : { body: { items: readings(c, query.get('status') === 'resolved'), nextCursor: null } },
    },
    {
      method: 'GET',
      path: /^\/admin\/garage\/parts$/,
      schema: AdminGaragePartList,
      reply: (): Reply => (failing ? fail() : { body: { items: parts(c) } }),
    },
    {
      method: 'GET',
      path: /^\/admin\/garage\/paper-rules$/,
      schema: AdminPaperRuleList,
      reply: (): Reply =>
        failing
          ? fail()
          : {
              body: {
                items:
                  c.state.garage === 'empty'
                    ? []
                    : PAPER_KINDS.map((kind, i) => ({
                        kind,
                        leadDays: i % 2 === 0 ? [30, 7, 1] : [15, 5, 1],
                        commercialOnly: kind === 'fitness' || kind === 'permit',
                        version: 1,
                        updatedAt: WHEN,
                      })),
              },
            },
    },
  ];
}
