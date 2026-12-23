'use client';

import type { ReactNode } from 'react';
import { useSiteSettings, type SiteSettings } from '@/demo/site-settings';

/** A whole-number setting inside translated copy, e.g. `t.rich('…<min>15</min>…', { min: … })`. */
export function SettingValue({
  setting,
  fallback,
}: {
  setting: Extract<keyof SiteSettings, 'acceptMinutes' | 'bulkMinUnits'>;
  fallback: ReactNode;
}) {
  const value = useSiteSettings()[setting];
  return <>{Number.isFinite(value) ? value : fallback}</>;
}
