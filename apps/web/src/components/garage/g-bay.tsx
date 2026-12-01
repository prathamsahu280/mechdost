'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import type { GarageVehicleDto } from '@/lib/garage/types';
import { paintFor, vehicleKind } from '@/lib/garage/page-model';
import { VehicleArt } from './g-art';

/**
 * The bay: the numbered stall with the work light, the vehicle drawn in its paint, name and plate, previous and next
 * arrows, and a swipe (the demo's roller shutter lifts each time a bay opens, and the vehicle rolls in when it is new).
 * Under the bay, dots show which of the bays is open.
 */
export function GBay({
  vehicles,
  index,
  onIndex,
  rolledIn,
  paintTick,
}: {
  vehicles: GarageVehicleDto[];
  index: number;
  onIndex: (i: number) => void;
  /** The vehicle that was just parked (it drives in under the lifting shutter). */
  rolledIn: string | null;
  /** Changes when a paint colour is saved, so the drawing repaints. */
  paintTick: number;
}) {
  const t = useTranslations('garage');
  const v = vehicles[index];
  const startX = useRef<number | null>(null);
  const [live, setLive] = useState('');
  /** Which way the last bay switch went (the vehicle glides in from that side); null on first paint. */
  const [dir, setDir] = useState<'next' | 'prev' | null>(null);
  if (!v) return null;
  const go = (i: number) => {
    if (i < 0 || i >= vehicles.length || i === index) return;
    setDir(i > index ? 'next' : 'prev');
    onIndex(i);
    const next = vehicles[i];
    if (next) setLive(`${next.make} ${next.model}`);
  };
  const bayNo = String(index + 1).padStart(2, '0');
  return (
    <div className="grid gap-3">
      <section
        className="g-bay"
        aria-label={t('g_bayAria', { name: `${v.make} ${v.model}`, n: index + 1 })}
        onTouchStart={(e) => {
          startX.current = e.touches[0]?.clientX ?? null;
        }}
        onTouchEnd={(e) => {
          if (startX.current === null) return;
          const dx = (e.changedTouches[0]?.clientX ?? startX.current) - startX.current;
          startX.current = null;
          if (Math.abs(dx) > 50) go(index + (dx < 0 ? 1 : -1));
        }}
      >
        <div className="g-cone" data-strike key={`cone-${v.id}`} />
        <div className="g-lamp" data-strike key={`lamp-${v.id}`} />
        <div
          className="g-bayno tabular-nums"
          aria-hidden="true"
          data-consistency-exempt="decorative 150 px bay numeral (illustration)"
          data-dir={dir ?? undefined}
          key={`no-${v.id}`}
        >
          {bayNo}
        </div>
        <div className="g-floor" />
        <div className="g-puddle" />
        <div
          className="g-veh"
          data-in={rolledIn === v.id ? 'true' : 'false'}
          data-dir={rolledIn === v.id || dir === null ? undefined : dir}
          key={`${v.id}-${String(rolledIn === v.id)}-${String(paintTick)}`}
        >
          <VehicleArt kind={vehicleKind(v)} paint={paintFor(v.id, v.colour)} id={`bay${String(index)}`} />
        </div>
        <div className="g-bay-nav">
          <button
            type="button"
            data-track="garage_bay_switch"
            className="g-press"
            aria-label={t('g_prev')}
            disabled={index === 0}
            onClick={() => {
              go(index - 1);
            }}
          >
            <ChevronLeft aria-hidden="true" className="size-5" />
          </button>
          <button
            type="button"
            data-track="garage_bay_switch"
            className="g-press"
            aria-label={t('g_nextBay')}
            disabled={index === vehicles.length - 1}
            onClick={() => {
              go(index + 1);
            }}
          >
            <ChevronRight aria-hidden="true" className="size-5" />
          </button>
        </div>
        <div className="g-bay-info">
          <div className="min-w-0">
            <div className="g-vname" data-user-content>
              {v.make} {v.model}
            </div>
            <div className="g-vsub">
              {/* Variant first, as in the demo ("VXi · 2021 · Petrol"; simulation I9); it is the owner's text. */}
              {v.variant ? <span data-user-content>{`${v.variant} · `}</span> : null}
              {[v.year === null ? '' : String(v.year), t(`fuel_${v.fuel}`)].filter(Boolean).join(' · ')}
            </div>
            {v.registration ? (
              <div className="g-plate" data-user-content>
                <i>IND</i>
                <b>{v.registration}</b>
              </div>
            ) : null}
          </div>
        </div>
        <div key={`shutter-${v.id}`} className="g-shutter" data-open="true" aria-hidden="true" />
      </section>
      <div className="g-dots" aria-hidden="true">
        {vehicles.map((x, k) => (
          <i key={x.id} data-on={k === index ? 'true' : 'false'} />
        ))}
      </div>
      <p role="status" className="sr-only">
        {live}
      </p>
    </div>
  );
}
