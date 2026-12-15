import { eq } from 'drizzle-orm';
import { cities } from '../schema';
import type { Tx } from './orders';
import { pinDelivery, type PinDelivery } from './remote-delivery';
import { sellOnOrderSettings } from './sell-on-order';

/**
 * What the assistant may say about delivery to one PIN code (founder 2026-12-15, spec 18 "Delivery answers"): the same
 * promise the site shows (`pinDelivery`: local city, courier with its window, or unavailable) plus the sell-on-order days
 * range of the city. Read-only; the 1-day PIN list is an admin setting read by the caller, never here.
 */
export interface AssistantDeliveryFacts {
  promise: PinDelivery['promise'];
  reason: PinDelivery['reason'];
  /** Courier window (remote PINs only). */
  courier: { daysMin: number; daysMax: number } | null;
  /** "Usually N-M days" of a product with no shop offer yet (admin settings `catalogue.sell_on_order_days_*`). */
  onOrder: { daysMin: number; daysMax: number };
}

export async function assistantDeliveryFacts(
  db: Tx,
  input: { cityCode: string; pincode: string },
): Promise<AssistantDeliveryFacts> {
  const [city] = await db
    .select({ id: cities.id })
    .from(cities)
    .where(eq(cities.code, input.cityCode))
    .limit(1);
  const [pin, soo] = await Promise.all([
    pinDelivery(db, input.pincode),
    city ? sellOnOrderSettings(db, city.id) : Promise.resolve(null),
  ]);
  return {
    promise: pin.promise,
    reason: pin.reason,
    courier:
      pin.promise === 'courier' && pin.daysMin !== null && pin.daysMax !== null
        ? { daysMin: pin.daysMin, daysMax: pin.daysMax }
        : null,
    onOrder: { daysMin: soo?.daysMin ?? 2, daysMax: soo?.daysMax ?? 4 },
  };
}
