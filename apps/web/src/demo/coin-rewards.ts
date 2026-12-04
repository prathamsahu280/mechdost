/**
 * DEMO COIN REWARDS (spec 20; Coins moment 2026-12-04). The browser twin of `createOrderRewards`
 * (`packages/db/src/repo/coins.ts`): when an order is delivered it earns `coinEarnOrderBp` of what its products cost
 * after coins, plus `coinFirstOrderBonus` on the customer's first delivered order, usable `coinUnlockDays` after the
 * delivery. Snapshotted on the order once (rules changed later never rewrite it). Every rate is 0 until set, so the
 * demo earns nothing by default, like the API (whose order rewards wait for the "Coin order-reward guard" decision).
 * The demo has no worker: earned coins stay "on the way" and never reach the demo balance.
 */
import { orderRewardCoins } from '@mechdost/shared/coins';
import type { DemoOrder } from './store';

export interface DemoEarnRules {
  coinValuePaise: number;
  coinEarnOrderBp: number;
  coinFirstOrderBonus: number;
  coinUnlockDays: number;
}

const DAY_MS = 86_400_000;
const delivered = (o: DemoOrder) => Boolean(o.delivery?.confirmedAt) && !o.cancellation && !o.rejection;

/** `next` is the order as it is being saved; `all` the other saved orders (for the first-order bonus). */
export function earnOnDelivery(next: DemoOrder, all: readonly DemoOrder[], rules: DemoEarnRules): DemoOrder {
  const at = next.delivery?.confirmedAt;
  if (!at || !delivered(next) || next.earnedCoins !== undefined) return next;
  const paid = next.subtotalPaise - (next.coins?.discountPaise ?? 0);
  const firstDelivered = !all.some(
    (o) => o.code !== next.code && o.customer.phone === next.customer.phone && delivered(o),
  );
  const coins =
    orderRewardCoins(paid, rules.coinEarnOrderBp, rules.coinValuePaise) +
    (firstDelivered ? Math.max(0, rules.coinFirstOrderBonus) : 0);
  if (coins <= 0) return next;
  const availableAt = new Date(Date.parse(at) + rules.coinUnlockDays * DAY_MS).toISOString();
  return { ...next, earnedCoins: { coins, availableAt } };
}

/** Only at the moment of delivery (like the API's hook in `transitionOrder`), never later on another save. */
export function earnIfJustDelivered(
  prev: DemoOrder,
  next: DemoOrder,
  all: readonly DemoOrder[],
  rules: DemoEarnRules,
): DemoOrder {
  return delivered(prev) ? next : earnOnDelivery(next, all, rules);
}
