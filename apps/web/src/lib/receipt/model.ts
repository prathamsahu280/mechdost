import type { MyOrder } from '@mechdost/shared/checkout-api';
import { productFullName } from '@/lib/product-name';

/**
 * What the order-placed receipt prints (decision 2026-12-04, receipt A). Real order data only, integer paise. The
 * side rows (delivery, the offer, Coins) are printed only when items + delivery − offer − Coins equal the total; otherwise (a
 * cash-on-delivery fee the answer does not itemise) the receipt prints the items and the total, never a made-up line.
 */
export interface ReceiptItem {
  label: string;
  qty: number;
  amountPaise: number;
}

export type ReceiptPayment = 'cod' | 'paid_online' | 'online';

export interface ReceiptModel {
  code: string;
  /** ISO time the order was placed. */
  placedAt: string;
  items: ReceiptItem[];
  /** null = not printed (rows would not add up). */
  deliveryPaise: number | null;
  coins: { coins: number; discountPaise: number } | null;
  /** The offer or coupon by its name ("Launch offer"), 2026-12-25. */
  offer: { title: string; discountPaise: number } | null;
  totalPaise: number;
  payment: ReceiptPayment;
  business: { gstin: string; businessName: string } | null;
}

export function receiptPayment(method: string, status: string): ReceiptPayment {
  if (method === 'cod') return 'cod';
  return status === 'paid' ? 'paid_online' : 'online';
}

function reconcile(m: ReceiptModel): ReceiptModel {
  const rows =
    m.items.reduce((a, i) => a + i.amountPaise, 0) +
    (m.deliveryPaise ?? 0) -
    (m.offer?.discountPaise ?? 0) -
    (m.coins?.discountPaise ?? 0);
  return rows === m.totalPaise ? m : { ...m, deliveryPaise: null, offer: null, coins: null };
}

interface DemoOrderLike {
  code: string;
  createdAt: string;
  lines: readonly { slug: string; name: string; brand: string; qty: number; unitPaise: number }[];
  deliveryPaise: number;
  coins?: { coins: number; discountPaise: number } | null;
  totalPaise: number;
  business?: { gstin: string; businessName: string } | null;
}

/** The browser demo's order (cash on delivery). `nameFor` gives the product name in the page language. */
export function receiptFromDemo(
  order: DemoOrderLike,
  nameFor: (slug: string, name: string) => string,
): ReceiptModel {
  return reconcile({
    code: order.code,
    placedAt: order.createdAt,
    items: order.lines.map((l) => ({
      label: productFullName(l.brand, nameFor(l.slug, l.name)),
      qty: l.qty,
      amountPaise: l.unitPaise * l.qty,
    })),
    deliveryPaise: order.deliveryPaise,
    offer: null,
    coins: order.coins ? { coins: order.coins.coins, discountPaise: order.coins.discountPaise } : null,
    totalPaise: order.totalPaise,
    payment: 'cod',
    business: order.business ?? null,
  });
}

/** `GET /v1/orders/{code}`: every part's items (titles come in the page language), the placed total. */
export function receiptFromApi(
  order: Pick<
    MyOrder,
    | 'code'
    | 'placedAt'
    | 'placedTotalPaise'
    | 'paymentMethod'
    | 'paymentStatus'
    | 'business'
    | 'coins'
    | 'offer'
    | 'orders'
  >,
): ReceiptModel {
  return reconcile({
    code: order.code,
    placedAt: order.placedAt,
    items: order.orders.flatMap((p) =>
      p.items.map((it) => ({ label: it.title, qty: it.qty, amountPaise: it.totalPaise })),
    ),
    deliveryPaise: order.orders.reduce((a, p) => a + p.shippingPaise, 0),
    offer: order.offer ?? null,
    coins: order.coins ?? null,
    totalPaise: order.placedTotalPaise,
    payment: receiptPayment(order.paymentMethod, order.paymentStatus),
    business: order.business,
  });
}
