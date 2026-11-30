'use client';

import { Gauge, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { track } from '@/lib/analytics';
import { dismissStrip, kmPrompt, setupStrip, stripDismissed, type SetupStep } from '@/lib/garage/page-model';
import type { GarageVehicleDto } from '@/lib/garage/types';
import { useDateLabel, useNumber } from './garage-ui';

/**
 * "Update your km" (founder 2026-11-30): shown while the monthly km reminder is open; one tap opens the odometer entry.
 * The same reminder goes by the channels the owner chose (bell, push, email) from the daily sweep.
 */
export function GKmPrompt({ vehicle, onOdometer }: { vehicle: GarageVehicleDto; onOdometer: () => void }) {
  const t = useTranslations('garage');
  const fmt = useNumber();
  const dateLabel = useDateLabel();
  const p = kmPrompt(vehicle);
  if (!p) return null;
  return (
    <section className="g-card g-prompt" aria-labelledby="g-km-h">
      <Gauge aria-hidden="true" className="size-6 shrink-0 text-(--g-lamp)" />
      <div className="min-w-0 flex-1">
        <h2 id="g-km-h" className="font-heading text-lg font-extrabold">
          {t('g_kmTitle')}
        </h2>
        {p.on ? (
          <p className="text-sm text-(--g-soft)">{t('g_kmBody', { km: fmt(p.km), date: dateLabel(p.on) })}</p>
        ) : null}
      </div>
      <button
        type="button"
        className="g-btn g-btn-go g-press"
        onClick={() => {
          track('click', { id: 'garage_km_prompt_open', path: window.location.pathname });
          onOdometer();
        }}
      >
        {t('g_kmCta')}
      </button>
    </section>
  );
}

/**
 * The one-time set-up strip right after parking a vehicle (simulation r2, 2026-11-30): the steps still to do, each one
 * tap away; gone once all are done or hidden (kept per device: there is no account column for it).
 */
export function GSetupStrip({
  vehicle,
  now,
  onStep,
  onHide,
}: {
  vehicle: GarageVehicleDto;
  now: Date;
  onStep: (step: SetupStep) => void;
  /** Saves the hide on the account (real data); the device keeps its own copy for the demo and offline. */
  onHide?: () => void;
}) {
  const t = useTranslations('garage');
  const [hidden, setHidden] = useState(() => vehicle.setupStripHidden === true || stripDismissed(vehicle.id));
  const steps = setupStrip(vehicle, now, hidden);
  if (steps.length === 0) return null;
  return (
    <section className="g-card g-strip" aria-labelledby="g-strip-h">
      <div className="flex items-center justify-between gap-2">
        <h2 id="g-strip-h" className="font-heading text-lg font-extrabold">
          {t('g_stripTitle')}
        </h2>
        <button
          type="button"
          className="g-x g-press"
          aria-label={t('g_stripHide')}
          onClick={() => {
            dismissStrip(vehicle.id);
            setHidden(true);
            onHide?.();
            track('click', { id: 'garage_strip_hide', path: window.location.pathname });
          }}
        >
          <X aria-hidden="true" className="size-4" />
        </button>
      </div>
      <ul className="mt-2 flex flex-wrap gap-2">
        {steps.map((s) => (
          <li key={s}>
            <button
              type="button"
              className="g-opt g-press"
              onClick={() => {
                track('click', { id: `garage_strip_${s}`, path: window.location.pathname });
                onStep(s);
              }}
            >
              {t(`g_strip_${s}`)}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
