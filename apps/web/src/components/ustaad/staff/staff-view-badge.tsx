'use client';

import { useSession } from '@/demo/session';

/**
 * "Staff view" in the network header (founder 2026-12-02): tells a staff member they browse with moderation tools on
 * (the ⋯ menu then offers "Staff tools"). Renders nothing for members, so their header never changes. Text comes from
 * the server (no i18n runtime in the header).
 */
export function StaffViewBadge({ label, hint }: { label: string; hint: string }) {
  const session = useSession();
  if (session?.role !== 'admin') return null;
  return (
    <span
      title={hint}
      data-staff-view
      className="hidden shrink-0 items-center rounded-full bg-info-bg px-2.5 py-1 text-xs font-bold text-info min-[380px]:inline-flex"
    >
      {label}
      <span className="sr-only">: {hint}</span>
    </span>
  );
}
