'use client';

import { useTranslations } from 'next-intl';
import { PhotoCheck, QuoteCheck } from './customer-tools';
import { PaperRead, SummaryAndAsk } from './records-tools';

/**
 * The mount point for the My Garage page (builder G1 mounts `<GarageAiSlot vehicleId locale />`; nothing else in
 * this folder is imported by the garage page). Self-contained: its own API calls, styles and strings (`garageAi` and
 * `garageAiTools`). Every helper is a suggestion: nothing here saves to the garage, and every tool the admin has not
 * switched on answers "switched off" in words (the page does not need to know which are on).
 */
export function GarageAiSlot({ vehicleId, locale }: { vehicleId: string; locale: 'en' | 'hi' }) {
  const t = useTranslations('garageAiTools');
  return (
    <div className="space-y-5" data-garage-ai-slot>
      <h2 className="font-heading text-xl font-extrabold text-ink">{t('panelTitle')}</h2>
      <p className="text-sm text-muted">{t('needConsent')}</p>
      <SummaryAndAsk vehicleId={vehicleId} locale={locale} />
      <PaperRead vehicleId={vehicleId} locale={locale} />
      <QuoteCheck vehicleId={vehicleId} locale={locale} />
      <PhotoCheck vehicleId={vehicleId} locale={locale} />
    </div>
  );
}
