import { describe, expect, it } from 'vitest';
import { whatsappLossKinds } from '../src/whatsapp-loss';

const g = (role: string, shopId: string | null = null, workshopId: string | null = null) => ({
  role,
  shopId,
  workshopId,
});

describe('whatsappLossKinds', () => {
  it('a customer loses nothing extra', () => {
    expect(whatsappLossKinds([g('customer')])).toEqual([]);
  });
  it('names shops, workshops, riders, mechanics and staff once each, in a fixed order', () => {
    expect(
      whatsappLossKinds([
        g('customer'),
        g('shop_owner', 's1'),
        g('shop_staff', 's1'),
        g('workshop_owner', null, 'w1'),
      ]),
    ).toEqual(['shop', 'workshop']);
    expect(whatsappLossKinds([g('delivery_agent'), g('mechanic')])).toEqual(['rider', 'mechanic']);
    expect(whatsappLossKinds([g('super_admin'), g('shop_owner', 's2')])).toEqual(['shop', 'staff']);
  });
});
