/**
 * Admin switch for My Garage vehicle photos (`garage.vehicle_photos_enabled`, 2026-12-02): the full-garage answer's
 * `vehiclePhotos` reaches the screens' view model; an older answer without it means on.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

let photos: boolean | undefined;
vi.mock('../src/lib/orders-api', () => ({
  authed: (_locale: string, path: string, schema: { safeParse: (v: unknown) => unknown }) => {
    const body =
      path === '/me/garage/full'
        ? photos === undefined
          ? { vehicles: [] }
          : { vehicles: [], vehiclePhotos: photos }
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
