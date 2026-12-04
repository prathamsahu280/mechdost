'use client';

import type { MyOrder } from '@mechdost/shared/checkout-api';
import { useLocale } from 'next-intl';
import { useEffect, useState } from 'react';
import { receiptFromApi } from '@/lib/receipt/model';
import { ReceiptCard } from './receipt-card';

/**
 * The receipt under "Payment received. Your order is placed." after an online payment (decision 2026-12-04, receipt A).
 * Reads the order the customer just paid for; while it loads, if the read fails or the admin switch
 * `checkout.receipt_print_animation` is off, the panel stays as it was. Its own chunk, loaded only after a payment.
 */
export default function PaidReceipt({ code }: { code: string }) {
  const locale = useLocale();
  const [order, setOrder] = useState<MyOrder | null>(null);

  useEffect(() => {
    let live = true;
    void import('@/lib/orders-api').then(async ({ fetchMyOrder }) => {
      const res = await fetchMyOrder(locale, code);
      if (live && res.ok) setOrder(res.data);
    });
    return () => {
      live = false;
    };
  }, [code, locale]);

  if (!order || order.receiptPrint === false) return null;
  return (
    <div className="mt-6">
      <ReceiptCard model={receiptFromApi(order)} head={false} />
    </div>
  );
}
