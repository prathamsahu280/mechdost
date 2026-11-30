'use client';

import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { kmText, paintFor, vehicleKind } from '@/lib/garage/page-model';
import type { GarageVehicleDto } from '@/lib/garage/types';
import { VehicleArt } from './g-art';
import { GSheet } from './g-sheet';

/**
 * "My vehicles" (simulation B2 and I2, 2026-11-29; founder: "looks horrific"): one full-width row per vehicle in the
 * page's own look: the drawing in its paint, the name on one line, year · fuel · km with Indian grouping, the plate as
 * a plate, and Edit and Remove at the row's end. Remove asks first, inside the row (no second dialog), and the page
 * then keeps an Undo for a few seconds before anything is deleted (B1b: one tap removed a vehicle with its records).
 */
export function VehiclesSheet({
  vehicles,
  max,
  onClose,
  onOpen,
  onAdd,
  onEdit,
  onRemove,
}: {
  vehicles: readonly GarageVehicleDto[];
  max: number;
  onClose: () => void;
  onOpen: (v: GarageVehicleDto) => void;
  onAdd: (() => void) | null;
  onEdit: (v: GarageVehicleDto) => void;
  onRemove: (v: GarageVehicleDto) => void;
}) {
  const t = useTranslations('garage');
  const locale = useLocale();
  const [asking, setAsking] = useState<string | null>(null);
  return (
    <GSheet titleId="g-vehicles-t" onClose={onClose}>
      <div className="g-head">
        <h3 id="g-vehicles-t">{t('g_vehiclesTitle')}</h3>
        <span className="g-meta tabular-nums">{t('g_vehiclesCount', { n: vehicles.length, max })}</span>
      </div>
      <ul className="g-vlist">
        {vehicles.map((v) => {
          const name = `${v.make} ${v.model}`;
          const sub = [
            v.variant ?? '',
            v.year === null ? '' : String(v.year),
            t(`fuel_${v.fuel}`),
            kmText(v.odometerKm, locale),
          ]
            .filter(Boolean)
            .join(' · ');
          return (
            <li key={v.id} className="g-vrow">
              <button
                type="button"
                className="g-vrow-main g-press"
                // Named by what it shows (name, year · fuel · km, plate): an aria-label left that out (axe 2.5.3).
                data-track="garage_vehicles_open"
                onClick={() => {
                  onOpen(v);
                }}
              >
                <span className="g-vrow-art" aria-hidden="true">
                  <VehicleArt kind={vehicleKind(v)} paint={paintFor(v.id, v.colour)} id={`row${v.id}`} />
                </span>
                <span className="min-w-0 flex-1 text-left">
                  <span className="g-vrow-name" data-user-content>
                    {name}
                  </span>
                  <span className="g-vrow-sub tabular-nums">{sub}</span>
                  {v.registration ? (
                    <span className="g-plate" data-user-content>
                      <i>IND</i>
                      <b>{v.registration}</b>
                    </span>
                  ) : null}
                </span>
              </button>
              <div className="g-vrow-acts">
                <button
                  type="button"
                  className="g-icon-btn g-press"
                  aria-label={t('g_vehEdit', { name })}
                  data-track="garage_vehicle_edit"
                  onClick={() => {
                    onEdit(v);
                  }}
                >
                  <Pencil aria-hidden="true" className="size-4" />
                </button>
                <button
                  type="button"
                  className="g-icon-btn g-press"
                  aria-label={t('g_vehRemove', { name })}
                  aria-expanded={asking === v.id}
                  aria-controls={`g-vrow-ask-${v.id}`}
                  data-track="garage_vehicle_remove_ask"
                  onClick={() => {
                    setAsking(asking === v.id ? null : v.id);
                  }}
                >
                  <Trash2 aria-hidden="true" className="size-4" />
                </button>
              </div>
              {asking === v.id ? (
                <div
                  id={`g-vrow-ask-${v.id}`}
                  className="g-vrow-ask"
                  role="group"
                  aria-label={t('g_removeAsk', { name })}
                >
                  <p className="font-bold">{t('g_removeAsk', { name })}</p>
                  <p className="g-meta">{t('g_removeBody')}</p>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      className="g-btn g-btn-quiet g-press"
                      onClick={() => {
                        setAsking(null);
                      }}
                    >
                      {t('g_removeNo')}
                    </button>
                    <button
                      type="button"
                      className="g-btn g-btn-danger g-press"
                      data-track="garage_vehicle_remove"
                      onClick={() => {
                        setAsking(null);
                        onRemove(v);
                      }}
                    >
                      {t('g_removeYes')}
                    </button>
                  </div>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      {onAdd ? (
        <button
          type="button"
          className="g-btn g-btn-go g-press"
          data-track="garage_vehicles_add"
          onClick={onAdd}
        >
          <Plus aria-hidden="true" className="size-4" />
          {t('g_vehiclesAdd')}
        </button>
      ) : null}
      <button
        type="button"
        data-panel-cancel="garage-manage"
        className="g-btn g-btn-quiet g-press"
        onClick={onClose}
      >
        {t('manageClose')}
      </button>
    </GSheet>
  );
}
