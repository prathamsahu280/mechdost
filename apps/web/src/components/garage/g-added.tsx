'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useRef } from 'react';

/**
 * "Vehicle added" (founder pick 4C, 2026-12-04; admin switch `garage.vehicle_added_animation`): the rare win of adding
 * a vehicle gets a short peak moment inside the Add sheet: the ring springs in, the check draws, the title rises,
 * then the vehicle line and one next action (≈ 560 ms, CSS only, `garage.css` "Vehicle added"). The action, Escape or
 * the backdrop all continue to the bay (roll-in, confetti) exactly as before. Focus moves to the action, which is
 * described by the title and the line, so a screen reader hears what happened. Reduced motion: it simply appears.
 */
export function AddedMoment({
  name,
  plate,
  onContinue,
}: {
  name: string;
  /** The number plate as typed (upper case), or '' when none was given. */
  plate: string;
  onContinue: () => void;
}) {
  const t = useTranslations('garage');
  const go = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    go.current?.focus({ preventScroll: true });
  }, []);
  return (
    <div className="g-added" data-testid="garage-added">
      <span className="g-added-tick" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round">
          <path className="g-added-check" pathLength={24} d="M5 12.5l4.5 4.5L19 7.5" strokeLinejoin="round" />
        </svg>
        <span className="g-added-halo" />
      </span>
      <h3 id="g-add-t" className="g-added-title">
        {t('g_addedTitle')}
      </h3>
      <p id="g-added-line" className="g-added-line" data-user-content>
        {plate ? `${name} · ${plate}` : name}
      </p>
      <button
        ref={go}
        type="button"
        aria-describedby="g-add-t g-added-line"
        className="g-btn g-btn-go g-press g-added-go"
        onClick={onContinue}
      >
        {t('g_addedGo')}
      </button>
    </div>
  );
}
