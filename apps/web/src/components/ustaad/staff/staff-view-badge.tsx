'use client';

import { useSession } from '@/demo/session';

/**
 * "Staff view" above the network page (founder 2026-12-02): tells a staff member they browse with moderation tools on
 * (the ⋯ menus then offer "Staff tools"). Renders nothing for members, so their pages never change. Above the page,
 * not in the header: the header is full on phones (state audit 2026-12-02: overlap and paired-height findings). Text
 * comes from the server (no i18n runtime in the shell).
 */
export function StaffViewBadge({ label, hint }: { label: string; hint: string }) {
  const session = useSession();
  if (session?.role !== 'admin') return null;
  return (
    <p
      data-staff-view
      className="mb-4 flex min-h-11 flex-wrap items-center gap-x-2 rounded-xl bg-info-bg px-4 py-2 text-sm text-info"
    >
      <span className="font-bold">{label}</span>
      <span>{hint}</span>
    </p>
  );
}
