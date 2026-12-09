/**
 * What the address form says under a PIN (decision 2026-12-09 "Open Chhattisgarh"): local delivery says nothing extra,
 * a courier PIN says the window, a PIN outside Chhattisgarh says "across Chhattisgarh only for now"; the new messages
 * and settings exist in English and Hindi.
 */
import { describe, expect, it } from 'vitest';
import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';
import { OPERATIONAL_SETTINGS } from '@mechdost/shared/settings';
import { placeView, type PinPlace } from '@/lib/geo/pin-place';
import { categoryOfKey } from '@/lib/admin-settings-registry';

const known = (
  delivery: NonNullable<Extract<PinPlace, { kind: 'known' }>['place']['delivery']>,
  over = {},
): PinPlace => ({
  kind: 'known',
  pincode: '495001',
  place: {
    city: 'Bilaspur',
    state: 'Chhattisgarh',
    serviceable: delivery.promise !== 'unavailable',
    delivery,
    ...over,
  },
});

describe('placeView promise notes', () => {
  it('local delivery adds no note', () => {
    const v = placeView(
      known({ promise: 'local', reason: null, daysMin: null, daysMax: null }, { city: 'Raipur' }),
    );
    expect(v).toMatchObject({ city: 'Raipur', note: null });
  });

  it('a courier PIN names the window and still fills city and state', () => {
    const v = placeView(known({ promise: 'courier', reason: null, daysMin: 3, daysMax: 6 }));
    expect(v).toMatchObject({
      city: 'Bilaspur',
      state: 'Chhattisgarh',
      note: 'courier',
      days: { min: 3, max: 6 },
    });
  });

  it('a PIN outside Chhattisgarh says so; a switched-off one keeps the generic note', () => {
    expect(
      placeView(known({ promise: 'unavailable', reason: 'outside_state', daysMin: null, daysMax: null }))
        .note,
    ).toBe('outsideState');
    expect(
      placeView(known({ promise: 'unavailable', reason: 'switched_off', daysMin: null, daysMax: null })).note,
    ).toBe('notServed');
  });

  it('an older API answer without a promise behaves as before', () => {
    const old: PinPlace = {
      kind: 'known',
      pincode: '492001',
      place: { city: 'Raipur', state: 'Chhattisgarh', serviceable: true },
    };
    expect(placeView(old)).toMatchObject({ note: null });
  });
});

describe('open Chhattisgarh copy and settings', () => {
  it('has every new message in English and Hindi', () => {
    for (const [ns, key] of [
      ['addressForm', 'courier'],
      ['addressForm', 'outsideState'],
      ['checkout', 'courierNote'],
      ['portal', 'remoteTag'],
      ['portal', 'remoteFilter'],
      ['request', 'api_err_SERVICE_NO_WORKSHOP_NEARBY'],
    ] as const) {
      const e = (en as unknown as Record<string, Record<string, string>>)[ns]?.[key];
      const h = (hi as unknown as Record<string, Record<string, string>>)[ns]?.[key];
      expect(e, `${ns}.${key} en`).toBeTruthy();
      expect(h, `${ns}.${key} hi`).toBeTruthy();
    }
  });

  it('registers the switches with their defaults and a category', () => {
    expect(OPERATIONAL_SETTINGS['orders.remote_pincodes_enabled']).toMatchObject({
      kind: 'boolean',
      default: true,
    });
    expect(OPERATIONAL_SETTINGS['checkout.remote_cod_enabled']).toMatchObject({
      kind: 'boolean',
      default: false,
    });
    for (const key of [
      'orders.remote_pincodes_enabled',
      'service.remote_pincodes_enabled',
      'roadside.remote_pincodes_enabled',
      'checkout.remote_shipping_paise',
      'checkout.remote_delivery_days_min',
      'checkout.remote_delivery_days_max',
      'checkout.remote_cod_enabled',
    ])
      expect(categoryOfKey(key)).not.toBe('other');
  });
});
