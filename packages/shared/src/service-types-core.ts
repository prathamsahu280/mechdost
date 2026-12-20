/**
 * Workshop service types, the parts that need no Zod: constants and the estimate helper. Client components import this
 * file (not `service-types.ts`) so the browser bundle does not carry Zod (spec 16 JS budget).
 */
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

/** Free-text keys workshops used before the canonical list (migration 0171 renames them); old estimate lines keep them. */
export const LEGACY_SERVICE_KEYS: Readonly<Record<string, string>> = {
  oil: 'oil_change',
  diagnosis: 'inspection_diagnosis',
  alignment: 'alignment_balancing',
  ev: 'ev_check',
  wash: 'wash_detailing',
  routine2w: 'general_service',
  routine4w: 'general_service',
};

/** A typical range for a vehicle class; 3W and anything unknown have none ("Cost after inspection"). */
export interface ServiceEstimate {
  minPaise: number;
  maxPaise: number;
}

export function estimateFor(
  s: { est2w: ServiceEstimate | null; est4w: ServiceEstimate | null },
  vehicle: '2W' | '3W' | '4W' | 'any',
): ServiceEstimate | null {
  if (vehicle === '2W') return s.est2w;
  if (vehicle === '4W') return s.est4w;
  return null;
}
