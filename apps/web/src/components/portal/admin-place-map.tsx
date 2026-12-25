'use client';

import 'maplibre-gl/dist/maplibre-gl.css';
import type { Map as MapLibreMap, StyleSpecification } from 'maplibre-gl';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { STYLE_URLS, localizeLabels } from '@/lib/map-styles';
import { mapLibreTexts, mapUi } from '@/lib/map-ui';
import { distanceM } from '@/lib/ustaad/local-view';

export interface PlacePin {
  lat: number;
  lng: number;
}

/** Orange is the place to look at; the one before it takes the ink of the theme, so it shows on the dark map too. */
const NOW = '#ea5728';

/**
 * Where a workshop says it is, for the person who checks it (founder 2026-12-25): the place it sent beside the one it has.
 * Loaded only when staff open the check; the words under it say the same without the map.
 */
export default function AdminPlaceMap({ place, before }: { place: PlacePin; before: PlacePin | null }) {
  const t = useTranslations('portal');
  const mapT = useTranslations('map');
  const locale = useLocale();
  const box = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const init = useRef({
    place,
    before,
    locale,
    controls: mapLibreTexts(mapUi(mapT)),
    now: t('wsl_pinNew'),
    was: t('wsl_pinOld'),
  });

  useEffect(() => {
    let map: MapLibreMap | null = null;
    let gone = false;
    import('maplibre-gl')
      .then((maplibre) => {
        if (gone || !box.current) return;
        const v = init.current;
        maplibre.setWorkerUrl(`/vendor/maplibre-gl-worker-${maplibre.getVersion()}.mjs`);
        map = new maplibre.Map({
          container: box.current,
          style: STYLE_URLS[document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'],
          transformStyle: (_prev: unknown, next: StyleSpecification) => localizeLabels(next, v.locale),
          center: [v.place.lng, v.place.lat],
          zoom: 16,
          maxZoom: 19,
          dragRotate: false,
          attributionControl: { compact: true },
          cooperativeGestures: true,
          locale: v.controls,
        });
        map.addControl(new maplibre.NavigationControl({ showCompass: false }), 'top-right');
        const pin = (p: PlacePin, color: string, label: string) => {
          const m = new maplibre.Marker({ color }).setLngLat([p.lng, p.lat]);
          m.getElement().setAttribute('aria-label', label);
          if (map) m.addTo(map);
        };
        if (v.before) {
          const ink = getComputedStyle(document.documentElement).getPropertyValue('--color-ink').trim();
          pin(v.before, ink, v.was);
          map.fitBounds(new maplibre.LngLatBounds().extend(v.place).extend(v.before), {
            padding: 60,
            maxZoom: 16,
            animate: false,
          });
        }
        pin(v.place, NOW, v.now);
        map.on('error', () => {
          if (map && !map.loaded()) setFailed(true);
        });
      })
      .catch(() => {
        setFailed(true);
      });
    return () => {
      gone = true;
      map?.remove();
    };
  }, []);

  const apart = before ? distanceM(place, before) / 1000 : null;
  return (
    <div className="space-y-2">
      {failed ? (
        <p role="status" className="text-sm text-muted">
          {t('wsl_mapFailed')}
        </p>
      ) : (
        <div
          ref={box}
          className="h-64 w-full overflow-hidden rounded-card border border-line-card tab:h-80"
        />
      )}
      <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink">
        <li className="flex items-center gap-2">
          <span aria-hidden="true" className="size-3 rounded-full" style={{ background: NOW }} />
          <span>
            {t('wsl_pinNew')}{' '}
            <span className="text-muted tabular-nums">
              ({place.lat.toFixed(5)}, {place.lng.toFixed(5)})
            </span>
          </span>
        </li>
        {before && apart !== null ? (
          <li className="flex items-center gap-2">
            <span aria-hidden="true" className="size-3 rounded-full bg-ink" />
            {t('wsl_pinOldAt', { km: apart.toFixed(1) })}
          </li>
        ) : null}
        <li>
          <a
            href={`https://www.openstreetmap.org/?mlat=${String(place.lat)}&mlon=${String(place.lng)}#map=18/${String(place.lat)}/${String(place.lng)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="font-bold text-accent-soft-text underline"
          >
            {t('wsl_openMap')}
          </a>
        </li>
      </ul>
    </div>
  );
}
