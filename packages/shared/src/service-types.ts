/**
 * Workshop service types (founder 2026-12-20, option E; spec 06 "Service types"): the canonical, admin-managed list
 * that the Workshops tab and the Home page show as tiles, that every workshop's menu line points at (its `key`), and
 * that the finder filters by. DTOs for the public read (`GET /v1/service-types`) and the admin editor.
 * Money is integer paise; estimates are typical ranges shown as "Estimated cost", never as a price.
 */
import { z } from 'zod';
import { VEHICLE_TYPES } from './vehicles';
import { VersionInt } from './version';

export const SERVICE_TYPE_KEY_RE = /^[a-z0-9]+(?:_[a-z0-9]+)*$/;
export const SERVICE_TYPE_GROUPS = ['care', 'fix', 'tyrebat', 'comfort'] as const;
export type ServiceTypeGroup = (typeof SERVICE_TYPE_GROUPS)[number];
/** Fixed icon set (lucide names the web maps to components); the admin picks from it. */
export const SERVICE_TYPE_ICONS = [
  'clipboard-list',
  'droplet',
  'disc',
  'battery-charging',
  'circle-dot',
  'scan-search',
  'snowflake',
  'move-horizontal',
  'zap',
  'cog',
  'hammer',
  'sparkles',
  'plug',
  'wrench',
  'gauge',
  'car',
] as const;
export type ServiceTypeIcon = (typeof SERVICE_TYPE_ICONS)[number];
/** The calm icon tones of the design system (`ICON_TONES`); no new colours. */
export const SERVICE_TYPE_TONES = [
  'slate',
  'amber',
  'green',
  'blue',
  'teal',
  'plum',
  'rose',
  'olive',
] as const;
export type ServiceTypeTone = (typeof SERVICE_TYPE_TONES)[number];
export const SERVICE_TYPE_VEHICLES = ['2W', '4W'] as const;
/** Home page row and the first block of the Workshops tab. */
export const POPULAR_SLOTS = 6;

const text = (min: number, max: number) => z.string().trim().min(min).max(max);
const paise = z.number().int().min(0).max(100_000_000);
const Range = z.object({ minPaise: paise, maxPaise: paise });
const RangeChecked = Range.refine((r) => r.maxPaise >= r.minPaise, { error: 'high below low' });

export interface ServiceTypeSeed {
  key: string;
  group: ServiceTypeGroup;
  vehicleTypes: readonly ('2W' | '4W')[];
  icon: ServiceTypeIcon;
  tone: ServiceTypeTone;
  name: string;
  nameHi: string;
  description: string;
  descriptionHi: string;
  includedEn: readonly string[];
  includedHi: readonly string[];
  est2w: readonly [number, number] | null;
  est4w: readonly [number, number] | null;
  minutes: readonly [number, number];
  popularOrder: number | null;
  sortOrder: number;
}

/** One service as the public sees it, already in the asked language. */
export const PublicServiceTypeDto = z.object({
  key: z.string(),
  group: z.enum(SERVICE_TYPE_GROUPS),
  vehicleTypes: z.array(z.enum(SERVICE_TYPE_VEHICLES)),
  icon: z.enum(SERVICE_TYPE_ICONS),
  tone: z.enum(SERVICE_TYPE_TONES),
  name: z.string(),
  description: z.string(),
  included: z.array(z.string()),
  /** Typical range for two-wheelers / cars; null = "Cost after inspection". */
  est2w: Range.nullable(),
  est4w: Range.nullable(),
  minutesLow: z.number().int(),
  minutesHigh: z.number().int(),
  /** 1..6 for the popular tiles, null otherwise. */
  popularOrder: z.number().int().nullable(),
});
export type PublicServiceType = z.infer<typeof PublicServiceTypeDto>;

export const ServiceTypesDto = z.object({
  services: z.array(PublicServiceTypeDto),
  /** Admin switch `ui.button_shine`: the calm shine on the primary button. */
  buttonShine: z.boolean(),
});
export type ServiceTypes = z.infer<typeof ServiceTypesDto>;

/** Admin row: both languages, standing and version. */
export const AdminServiceTypeDto = z.object({
  id: z.string(),
  key: z.string(),
  group: z.enum(SERVICE_TYPE_GROUPS),
  vehicleTypes: z.array(z.enum(SERVICE_TYPE_VEHICLES)),
  icon: z.enum(SERVICE_TYPE_ICONS),
  tone: z.enum(SERVICE_TYPE_TONES),
  name: z.string(),
  nameHi: z.string(),
  description: z.string(),
  descriptionHi: z.string(),
  includedEn: z.array(z.string()),
  includedHi: z.array(z.string()),
  est2w: Range.nullable(),
  est4w: Range.nullable(),
  minutesLow: z.number().int(),
  minutesHigh: z.number().int(),
  popularOrder: z.number().int().nullable(),
  sortOrder: z.number().int(),
  active: z.boolean(),
  version: z.number().int(),
  /** Workshops whose active menu uses this key (so the admin sees the supply before switching it off). */
  workshopCount: z.number().int(),
});
export type AdminServiceType = z.infer<typeof AdminServiceTypeDto>;
export const AdminServiceTypeListDto = z.object({ services: z.array(AdminServiceTypeDto) });

const Included = z.array(text(2, 120)).min(1).max(8);
const Fields = {
  group: z.enum(SERVICE_TYPE_GROUPS),
  vehicleTypes: z.array(z.enum(SERVICE_TYPE_VEHICLES)).min(1).max(2),
  icon: z.enum(SERVICE_TYPE_ICONS),
  tone: z.enum(SERVICE_TYPE_TONES),
  name: text(2, 60),
  nameHi: text(2, 60),
  description: text(5, 200),
  descriptionHi: text(5, 200),
  includedEn: Included,
  includedHi: Included,
  est2w: RangeChecked.nullable(),
  est4w: RangeChecked.nullable(),
  minutesLow: z.number().int().min(5).max(10_080),
  minutesHigh: z.number().int().min(5).max(10_080),
  popularOrder: z.number().int().min(1).max(POPULAR_SLOTS).nullable(),
  sortOrder: z.number().int().min(0).max(999),
  active: z.boolean(),
};
const minutesOrdered = (v: { minutesLow?: number; minutesHigh?: number }) =>
  v.minutesLow === undefined || v.minutesHigh === undefined || v.minutesHigh >= v.minutesLow;

export const CreateServiceTypeBody = z
  .object({ key: z.string().min(2).max(40).regex(SERVICE_TYPE_KEY_RE), ...Fields })
  .strict()
  .refine(minutesOrdered, { error: 'max below min', path: ['minutesHigh'] });
export type CreateServiceTypeInput = z.infer<typeof CreateServiceTypeBody>;

export const UpdateServiceTypeBody = z
  .object({ ...z.object(Fields).partial().shape, expectedVersion: VersionInt })
  .strict()
  .refine(minutesOrdered, { error: 'max below min', path: ['minutesHigh'] });
export type UpdateServiceTypeInput = z.infer<typeof UpdateServiceTypeBody>;

export const ServiceTypeKeyParam = z.object({
  key: z.string().min(2).max(40).regex(SERVICE_TYPE_KEY_RE),
});

/** Estimate range for a vehicle type; 3W and anything unknown have none ("Cost after inspection"). */
export function estimateFor(
  s: Pick<PublicServiceType, 'est2w' | 'est4w'>,
  vehicle: (typeof VEHICLE_TYPES)[number] | 'any',
): { minPaise: number; maxPaise: number } | null {
  if (vehicle === '2W') return s.est2w;
  if (vehicle === '4W') return s.est4w;
  return null;
}
