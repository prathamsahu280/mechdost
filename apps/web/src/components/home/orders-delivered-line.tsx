import { getLocale, getTranslations } from 'next-intl/server';
import { publishedOrdersDelivered } from '@/lib/site-config-content';

/**
 * "42 orders delivered in Raipur this month" among the hero's bullets (growth item 10; spec 02 "Honest counts"). A Server Component: it
 * is in the page's HTML or it is not there at all, so nothing moves and no script ships. The API answers only from the admin minimum up.
 */
export async function OrdersDeliveredLine({ className }: { className?: string }) {
  const locale = await getLocale();
  const proof = await publishedOrdersDelivered(locale === 'hi' ? 'hi' : 'en');
  if (!proof) return null;
  const t = await getTranslations('home.hero');
  return (
    <li data-proof="orders_month" className={className}>
      {t('ordersDelivered', { count: proof.count, city: proof.city })}
    </li>
  );
}
