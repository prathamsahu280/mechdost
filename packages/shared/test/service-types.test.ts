import { describe, expect, it } from 'vitest';
import {
  CreateServiceTypeBody,
  PublicServiceTypeDto,
  UpdateServiceTypeBody,
  estimateFor,
  POPULAR_SLOTS,
} from '../src/service-types';
import { SERVICE_TYPE_SEEDS, seedPublicServiceTypes } from '../src/service-types-seed';

const DEVANAGARI = /[\u0900-\u097F]/;

describe('service type seeds (founder 2026-12-20)', () => {
  it('are the 13 services, each valid for the admin editor, with Hindi everywhere', () => {
    expect(SERVICE_TYPE_SEEDS).toHaveLength(13);
    for (const s of SERVICE_TYPE_SEEDS) {
      const parsed = CreateServiceTypeBody.safeParse({
        key: s.key,
        group: s.group,
        vehicleTypes: s.vehicleTypes,
        icon: s.icon,
        tone: s.tone,
        name: s.name,
        nameHi: s.nameHi,
        description: s.description,
        descriptionHi: s.descriptionHi,
        includedEn: s.includedEn,
        includedHi: s.includedHi,
        est2w: s.est2w ? { minPaise: s.est2w[0], maxPaise: s.est2w[1] } : null,
        est4w: s.est4w ? { minPaise: s.est4w[0], maxPaise: s.est4w[1] } : null,
        minutesLow: s.minutes[0],
        minutesHigh: s.minutes[1],
        popularOrder: s.popularOrder,
        sortOrder: s.sortOrder,
        active: true,
      });
      expect(parsed.success, s.key).toBe(true);
      expect(DEVANAGARI.test(s.nameHi) && DEVANAGARI.test(s.descriptionHi), s.key).toBe(true);
      expect(
        s.includedHi.every((x) => DEVANAGARI.test(x)),
        s.key,
      ).toBe(true);
      expect(s.includedHi).toHaveLength(s.includedEn.length);
    }
  });

  it('keys and sort orders are unique, and the popular six are 1 to 6', () => {
    expect(new Set(SERVICE_TYPE_SEEDS.map((s) => s.key)).size).toBe(13);
    expect(new Set(SERVICE_TYPE_SEEDS.map((s) => s.sortOrder)).size).toBe(13);
    const popular = SERVICE_TYPE_SEEDS.filter((s) => s.popularOrder !== null)
      .map((s) => s.popularOrder)
      .sort();
    expect(popular).toEqual(Array.from({ length: POPULAR_SLOTS }, (_, i) => i + 1));
  });

  it('the public shape parses and follows the language', () => {
    for (const locale of ['en', 'hi'] as const)
      for (const p of seedPublicServiceTypes(locale))
        expect(PublicServiceTypeDto.safeParse(p).success).toBe(true);
    expect(seedPublicServiceTypes('hi')[0]?.name).toBe('सामान्य सर्विस');
  });

  it('starts with no estimate, so every service reads "Cost after inspection"; a range follows its vehicle class', () => {
    const all = seedPublicServiceTypes('en');
    expect(all.every((s) => estimateFor(s, '2W') === null && estimateFor(s, '4W') === null)).toBe(true);
    const ac = { est2w: null, est4w: { minPaise: 80_000, maxPaise: 450_000 } };
    expect(estimateFor(ac, '2W')).toBeNull();
    expect(estimateFor(ac, '4W')).toEqual({ minPaise: 80_000, maxPaise: 450_000 });
    expect(estimateFor(ac, '3W')).toBeNull();
  });

  it('an edit must name the version and refuses unknown fields and a reversed range', () => {
    expect(UpdateServiceTypeBody.safeParse({ name: 'X' }).success).toBe(false);
    expect(UpdateServiceTypeBody.safeParse({ name: 'Xy', expectedVersion: 1, id: 'a' }).success).toBe(false);
    expect(
      UpdateServiceTypeBody.safeParse({ est2w: { minPaise: 9, maxPaise: 1 }, expectedVersion: 1 }).success,
    ).toBe(false);
    expect(
      UpdateServiceTypeBody.safeParse({ minutesLow: 60, minutesHigh: 30, expectedVersion: 1 }).success,
    ).toBe(false);
    expect(UpdateServiceTypeBody.safeParse({ name: 'Xy', expectedVersion: 1 }).success).toBe(true);
  });
});

describe('reserved workshop slug', () => {
  it('"services" is refused (it is the path of the per-service pages)', async () => {
    const { CreateWorkshopSchema } = await import('../src/service-requests');
    const shape = CreateWorkshopSchema.shape.slug;
    expect(shape.safeParse('services').success).toBe(false);
    expect(shape.safeParse('services-hub').success).toBe(true);
  });
});
