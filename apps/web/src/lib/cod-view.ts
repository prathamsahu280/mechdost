/**
 * What checkout and Account → Payments show for cash on delivery (founder ruling 2026-11-26; spec 03 § Cash-on-
 * delivery eligibility). Pure and Zod-free: the server decides (quote + `POST /orders`); this only mirrors its order
 * of checks after the coupon and Coins the customer picked, and names the one next action.
 */
import { codCartRule, type CodCartReason, type CodPersonReason } from '@mechdost/shared/cod-eligibility';

export type CodShownReason = CodPersonReason | CodCartReason | 'over_cap' | 'pincode';

export interface QuoteCodLike {
  totalPaise: number;
  cod: {
    allowed: boolean;
    reason: 'over_cap' | 'pincode' | null;
    capPaise: number;
    eligibility?:
      | {
          eligible: boolean;
          reason: CodPersonReason | null;
          canRequest: boolean;
          askAgainAt?: string | null | undefined;
        }
      | undefined;
    minOrderPaise?: number | undefined;
    minItems?: number | undefined;
  };
}

export interface CodChoice {
  available: boolean;
  reason: CodShownReason | null;
  canRequest: boolean;
  /** DC-P6: present only while a turned-down customer has to wait; the screen says "You can ask again on {date}". */
  askAgainAt?: string;
}

/**
 * Person first (eligibility), then the PIN rule, the cap and the cart minimums on what is paid at the door (after the
 * coupon and Coins), the same order as the server's placement.
 */
export function codChoice(quote: QuoteCodLike, cart: { discountPaise: number; pieces: number }): CodChoice {
  const e = quote.cod.eligibility;
  if (e && !e.eligible)
    return {
      available: false,
      reason: e.reason ?? 'disabled',
      canRequest: e.canRequest,
      ...(e.askAgainAt ? { askAgainAt: e.askAgainAt } : {}),
    };
  if (quote.cod.reason === 'pincode') return { available: false, reason: 'pincode', canRequest: false };
  const payable = quote.totalPaise - cart.discountPaise;
  if (payable > quote.cod.capPaise) return { available: false, reason: 'over_cap', canRequest: false };
  const cartReason = codCartRule({
    payablePaise: payable,
    pieces: cart.pieces,
    minOrderPaise: quote.cod.minOrderPaise ?? 0,
    minItems: quote.cod.minItems ?? 1,
  });
  return cartReason
    ? { available: false, reason: cartReason, canRequest: false }
    : { available: true, reason: null, canRequest: false };
}

export type CodAction = 'sign_in' | 'request' | 'ustaad_join' | 'ustaad_verify';

/** The single next step for a reason (none when waiting is all there is to do, or the cart is the reason). */
export function codNextAction(reason: CodShownReason | null, canRequest: boolean): CodAction | null {
  if (reason === 'sign_in_required') return 'sign_in';
  if (canRequest) return 'request';
  if (reason === 'ustaad_not_verified') return 'ustaad_verify';
  if (reason === 'ustaad_not_member') return 'ustaad_join';
  return null;
}

/**
 * Who checkout treats as a buyer (DC-P14 / DC-B9). In real data the API is the judge and refuses only shop accounts
 * (`SELLER_CANNOT_ORDER`), so every other signed-in role (workshop owner, delivery agent, staff with a customer side)
 * uses the person's real name, addresses, Coins and cash-on-delivery answer. The browser demo has demo customers only.
 */
export function isCheckoutBuyer(role: string | undefined, realData: boolean): boolean {
  if (role === undefined || role === 'shop') return false;
  return realData || role === 'customer';
}

/** Fallback PIN for the eligibility check when the customer has no saved address yet (Raipur, the launch city). */
export const COD_FALLBACK_PINCODE = '492001';

/**
 * The PIN Account → Payments checks cash on delivery for: the signed-in customer's default delivery address, else
 * their first saved one, else none (audit 2026-12-02: real accounts always showed the demo store's 492001).
 */
export function codPincodeFrom(
  addresses: readonly { pincode: string; isDefaultShipping: boolean }[],
): string | null {
  return (addresses.find((a) => a.isDefaultShipping) ?? addresses[0])?.pincode ?? null;
}
