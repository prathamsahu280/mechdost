/**
 * The read side of the demo customer blocks: what an account may do now (`customerAllowed`). Apart from the write side
 * and the admin hook in `customer-blocks.ts` because the header's session read needs only this (JS budget, spec 16).
 */
import {
  blockEffects,
  CUSTOMER_BLOCK_LEVELS,
  CUSTOMER_BLOCK_REASONS,
  type CustomerBlockLevel,
  type CustomerBlockReason,
} from '@mechdost/shared/customers';

export interface DemoCustomerBlock {
  id: string;
  accountId: string;
  level: CustomerBlockLevel;
  reasonCode: CustomerBlockReason;
  note: string | null;
  endsAt: string | null;
  by: string;
  at: string;
  liftedAt: string | null;
  liftedBy: string | null;
  liftedReason: string | null;
}

export const CUSTOMER_BLOCKS_KEY = 'mechdost-demo-customer-blocks';
const EMPTY: readonly DemoCustomerBlock[] = [];
let cache: { raw: string | null; value: readonly DemoCustomerBlock[] } = { raw: null, value: EMPTY };

const isBlock = (v: unknown): v is DemoCustomerBlock => {
  if (typeof v !== 'object' || v === null) return false;
  const b = v as Record<string, unknown>;
  return (
    typeof b.id === 'string' &&
    typeof b.accountId === 'string' &&
    (CUSTOMER_BLOCK_LEVELS as readonly unknown[]).includes(b.level) &&
    (CUSTOMER_BLOCK_REASONS as readonly unknown[]).includes(b.reasonCode) &&
    typeof b.by === 'string' &&
    typeof b.at === 'string'
  );
};

export function all(): readonly DemoCustomerBlock[] {
  if (typeof window === 'undefined') return EMPTY;
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(CUSTOMER_BLOCKS_KEY);
  } catch {
    return EMPTY;
  }
  if (raw === cache.raw) return cache.value;
  let value: readonly DemoCustomerBlock[] = EMPTY;
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (Array.isArray(parsed)) value = parsed.filter(isBlock);
  } catch {
    value = EMPTY;
  }
  cache = { raw, value };
  return value;
}

export const inForce = (b: DemoCustomerBlock, now = Date.now()) =>
  b.liftedAt === null && (b.endsAt === null || Date.parse(b.endsAt) > now);

/** Levels in force for an account (not lifted, not expired). */
export function activeLevels(accountId: string | null | undefined): CustomerBlockLevel[] {
  if (!accountId) return [];
  return [
    ...new Set(
      all()
        .filter((b) => b.accountId === accountId && inForce(b))
        .map((b) => b.level),
    ),
  ];
}

/** What an account may do now: sign in, order, pay cash on delivery. */
export function customerAllowed(accountId: string | null | undefined) {
  return blockEffects(activeLevels(accountId));
}
