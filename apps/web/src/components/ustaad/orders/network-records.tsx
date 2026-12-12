'use client';

import { OrdersList, ServicesList } from '@/components/account/record-lists';

/**
 * "My orders" and "My services" inside the Mechanic Network shell (founder 2026-12-13). The same list components as
 * the account sections (rows, "Show more", "Order again"), so a member moves between the feed, their orders and their
 * services in the network's own frame without a reload feel. A tiny wrapper so the server pages stay server components.
 */
export function NetworkOrders() {
  return <OrdersList />;
}

export function NetworkServices() {
  return <ServicesList />;
}
