'use client';

import { useTranslations } from 'next-intl';

/**
 * The mount point of the My Garage AI features (builder G2 replaces this file; the page only imports
 * `GarageAiSlot`). The stub shows the same "Coming soon" card the Ask area had, so nothing changes until the AI
 * components arrive. The page keeps the consent switch above it, so the slot does not have to.
 */
export function GarageAiSlot({ vehicleId }: { vehicleId: string; locale: string }) {
  const t = useTranslations('garage');
  return (
    <div data-garage-ai-slot={vehicleId}>
      <p className="mt-2 inline-flex min-h-7 items-center rounded-full bg-pill px-3 text-xs font-bold text-ink">
        {t('comingSoon')}
      </p>
      <p className="mt-3 text-sm text-muted">{t('askBody')}</p>
    </div>
  );
}
