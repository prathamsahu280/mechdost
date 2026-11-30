'use client';

import { useSelectedLayoutSegment } from 'next/navigation';
import type { ReactNode } from 'react';

/** Route areas whose people are staff or partners, not shoppers (founder 2026-11-30). */
export const STAFF_SEGMENTS: readonly string[] = ['admin', 'partner'];

/**
 * Staff and partner pages on phones end with a slim footer instead of the shop footer (founder 2026-11-30, visual
 * review: the green WhatsApp help card and the shop link columns closed every admin page on a phone). The
 * full footer stays from 760 px. Both are server-rendered and passed in; this only picks by the route segment, so nothing flashes.
 */
export function FooterGate({ full, slim }: { full: ReactNode; slim: ReactNode }) {
  const segment = useSelectedLayoutSegment();
  if (!segment || !STAFF_SEGMENTS.includes(segment)) return <>{full}</>;
  return (
    <>
      <div className="tab:hidden">{slim}</div>
      <div className="hidden tab:block">{full}</div>
    </>
  );
}

/**
 * Hides its children on phones on staff and partner pages (the announcement bar: founder 2026-11-30, four rows of
 * chrome before any admin content on a phone). Shop pages always show them.
 */
export function StaffPhoneHidden({ children }: { children: ReactNode }) {
  const segment = useSelectedLayoutSegment();
  if (!segment || !STAFF_SEGMENTS.includes(segment)) return <>{children}</>;
  return <div className="hidden tab:block">{children}</div>;
}
