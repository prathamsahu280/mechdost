import { WorkshopPortal } from '@/components/portal/workshop-portal';

/**
 * Workshop portal, Today tab: tiles, new requests, roadside offers (design 2026-11-27 § 6.1). The Mechanic Network card
 * that sat below them is gone (founder 2026-12-06: no Mechanic Network for workshop owners).
 */
export default function WorkshopTodayPage() {
  return <WorkshopPortal tab="today" />;
}
