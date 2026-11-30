import { WorkshopPortal } from '@/components/portal/workshop-portal';
import { WorkshopNetworkCard } from '@/components/portal/workshop/workshop-network-card';

/**
 * Workshop portal, Today tab: tiles, new requests, roadside offers (design 2026-11-27 § 6.1); below them the way into
 * the Mechanic Network for the owner and staff (founder 2026-11-30).
 */
export default function WorkshopTodayPage() {
  return (
    <>
      <WorkshopPortal tab="today" />
      <WorkshopNetworkCard />
    </>
  );
}
