/**
 * Admin switch for My Garage vehicle photos (`garage.vehicle_photos_enabled`, 2026-12-02): the full-garage answer's
 * `vehiclePhotos` reaches the screens' view model; an older answer without it means on. Same for the bay lamp's pull
 * cord (`garage.bay_light_cord`, 2026-12-04, item 8A) as `bayLightCord`, and the demo copy of that switch.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let photos: boolean | undefined;
let cord: boolean | undefined;
vi.mock('../src/lib/orders-api', () => ({
  authed: (_locale: string, path: string, schema: { safeParse: (v: unknown) => unknown }) => {
    const body =
      path === '/me/garage/full'
        ? {
            vehicles: [],
            ...(photos === undefined ? {} : { vehiclePhotos: photos }),
            ...(cord === undefined ? {} : { bayLightCord: cord }),
          }
        : path === '/me/garage/ai-consent'
          ? { granted: false, at: null, noticeVersion: null }
          : { channels: [], leadDaysOverride: null, version: 1 };
    const parsed = schema.safeParse(body) as { success: boolean; data?: unknown };
    return Promise.resolve(parsed.success ? { ok: true, data: parsed.data } : { ok: false, code: 'SHAPE' });
  },
}));

describe('vehicle photos switch in the garage view model', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it.each([
    [true, true],
    [false, false],
    [undefined, true],
  ])('answer %s -> vehiclePhotos %s', async (given, expected) => {
    photos = given;
    const { fetchGarage } = await import('../src/lib/garage/api');
    const res = await fetchGarage('en');
    expect(res.ok, JSON.stringify(res)).toBe(true);
    if (res.ok) expect(res.data.vehiclePhotos).toBe(expected);
  });
});

describe('bay light cord switch in the garage view model', () => {
  beforeEach(() => {
    vi.resetModules();
    photos = undefined;
  });

  it.each([
    [true, true],
    [false, false],
    [undefined, true],
  ])('answer %s -> bayLightCord %s', async (given, expected) => {
    cord = given;
    const { fetchGarage } = await import('../src/lib/garage/api');
    const res = await fetchGarage('en');
    expect(res.ok, JSON.stringify(res)).toBe(true);
    if (res.ok) {
      expect(res.data.bayLightCord).toBe(expected);
      expect(res.data.vehiclePhotos).toBe(true);
    }
  });
});

describe('demo copy of the cord switch', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is on by default, saves off, and reads an older or broken value as on', async () => {
    const m = new Map<string, string>();
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (k: string) => m.get(k) ?? null,
        setItem: (k: string, v: string) => m.set(k, v),
      },
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    });
    const { garageRules, saveGarageRules } = await import('../src/demo/garage-rules');
    expect(garageRules().bayLightCord).toBe(true);
    expect(saveGarageRules({ bayLightCord: false })).toBe(true);
    expect(garageRules().bayLightCord).toBe(false);
    m.set('mechdost-demo-garage-rules', '{"other":1}');
    expect(garageRules().bayLightCord).toBe(true);
    m.set('mechdost-demo-garage-rules', 'not json');
    expect(garageRules().bayLightCord).toBe(true);
  });
});
