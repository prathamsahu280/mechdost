'use client';

import type { ReactNode } from 'react';
import { usePartnerStatus, type PartnerKind } from '@/demo/partner-status';

/** Hides a server-rendered partner card once the admin suspends that partner (demo: browser-stored status). */
export function HideIfSuspended({
  kind,
  slug,
  children,
}: {
  kind: PartnerKind;
  slug: string;
  children: ReactNode;
}) {
  return usePartnerStatus(kind, slug).status === 'suspended' ? null : <>{children}</>;
}
