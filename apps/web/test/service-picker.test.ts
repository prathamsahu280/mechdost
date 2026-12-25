/**
 * One service picker on /workshops (founder 2026-12-25: "these two are repetitive and right next to each other"): every
 * service is on the page once, and the chips only choose which of them are seen.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { seedPublicServiceTypes } from '@mechdost/shared/service-types-seed';
import type { PublicServiceType } from '@mechdost/shared/service-types';
import { SERVICE_TYPE_GROUPS } from '@mechdost/shared/service-types-core';
import { isServiceChip, servicePicker, type ServiceChip } from '../src/lib/service-picker';

const seed = seedPublicServiceTypes('en');
/** The names a customer sees with a chip and a vehicle class chosen, in order. */
const seen = (services: readonly PublicServiceType[], chip: ServiceChip, vehicle: '2W' | '4W') =>
  servicePicker(services)
    .tiles.filter((t) => t.chips.includes(chip) && t.service.vehicleTypes.includes(vehicle))
    .map((t) => t.service.key);

describe('the tiles', () => {
  it('no service stands on the page twice, and none is missing', () => {
    const keys = servicePicker(seed).tiles.map((t) => t.service.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect([...keys].sort()).toEqual(seed.map((s) => s.key).sort());
  });
  it('starts with the six the founder chose, in the admin order', () => {
    for (const v of ['2W', '4W'] as const)
      expect(seen(seed, 'popular', v)).toEqual([
        'general_service',
        'oil_change',
        'tyres',
        'battery',
        'brakes',
        'inspection_diagnosis',
      ]);
  });
  it('shows each group for a bike and for a car, the asked-for ones first', () => {
    expect(seen(seed, 'care', '2W')).toEqual(['general_service', 'oil_change']);
    expect(seen(seed, 'fix', '4W')).toEqual([
      'brakes',
      'inspection_diagnosis',
      'electrical',
      'clutch_gearbox',
      'accident_repair',
    ]);
    expect(seen(seed, 'tyrebat', '2W')).toEqual(['tyres', 'battery']);
    expect(seen(seed, 'tyrebat', '4W')).toEqual(['tyres', 'battery', 'alignment_balancing']);
    expect(seen(seed, 'comfort', '2W')).toEqual(['wash_detailing', 'ev_check']);
    expect(seen(seed, 'comfort', '4W')).toEqual(['ac', 'wash_detailing', 'ev_check']);
  });
  it('every service is behind a chip', () => {
    for (const { chips, service } of servicePicker(seed).tiles)
      expect(chips, service.key).toContain(service.group);
  });
});

describe('the chips', () => {
  it('popular first, then the groups; one that has nothing for a vehicle class is marked with the other class', () => {
    expect(servicePicker(seed).chips.map((c) => c.id)).toEqual(['popular', ...SERVICE_TYPE_GROUPS]);
    expect(servicePicker(seed).chips.every((c) => c.only === undefined)).toBe(true);
    const carOnly = seed.filter((s) => s.group !== 'comfort' || s.key === 'ac');
    expect(servicePicker(carOnly).chips.find((c) => c.id === 'comfort')?.only).toBe('4W');
  });
  it('a chip without services is left out, "popular" too when the admin marked none', () => {
    const none = seed.map((s) => ({ ...s, popularOrder: null })).filter((s) => s.group !== 'care');
    expect(servicePicker(none).chips.map((c) => c.id)).toEqual(['fix', 'tyrebat', 'comfort']);
  });
  it('an address can name them, and nothing else', () => {
    for (const id of ['popular', ...SERVICE_TYPE_GROUPS]) expect(isServiceChip(id)).toBe(true);
    for (const id of [null, '', 'all', 'constructor', 'toString']) expect(isServiceChip(id)).toBe(false);
  });
  it('each has its rule in the stylesheet, so a chosen chip always shows its tiles', () => {
    const css = readFileSync(new URL('../src/app/[locale]/globals.css', import.meta.url), 'utf8');
    for (const id of ['popular', ...SERVICE_TYPE_GROUPS])
      expect(css).toContain(`#services[data-group='${id}'] [data-chips]:not([data-chips~='${id}'])`);
  });
});
