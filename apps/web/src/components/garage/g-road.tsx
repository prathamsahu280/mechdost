'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { formatPrice } from '@/lib/format';
import {
  nextUp,
  roadLanes,
  roadLaneTops,
  roadGroups,
  roadPositions,
  shopCategory,
  shopHref,
  typicalCostRupees,
  type RoadGroup,
} from '@/lib/garage/page-model';
import {
  pickVariant,
  shelfAvifSrcSet,
  shelfImageBase,
  shelfImageLoader,
  shelfVariantCount,
  type ShelfCategory,
} from '@/lib/garage/shelf-images';
import type { GarageVehicleDto, GarageVehicleType } from '@/lib/garage/types';
import { useDateLabel, useNumber, usePartName, usePrefix } from './garage-ui';

function useSubjectName() {
  const t = useTranslations('garage');
  const partName = usePartName();
  return (subject: string) => (subject === 'service' ? t('g_job_service') : partName(subject));
}

/** A stop's label is at most 84 px wide; on the narrowest phone the road is about 256 px, so widths are in percent of that. */
const ROAD_MIN_PX = 256;
const LABEL_MAX_PX = 84;
const LABEL_MIN_PX = 48;
const CHAR_PX = 6.6;
/** First-paint guess of a lane's top before the stops are measured (their lamp is inside the button below lane 0). */
const laneTop = (lane: number) => (lane === 0 ? 70 : 120 + (lane - 1) * 70);
/** The lamp of a first-lane stop sits 22 px above its box (`.g-job i`); a lower-lane stop carries it inside. */
const LAMP_LIFT = 22;
/** Room kept between two stops on one lane, in px. */
const STOP_GAP_PX = 6;

/** The key is `pos:label|pos:label…`: the positions (percent) of the stops, in road order. */
const positionsOf = (key: string): number[] =>
  key === '' ? [] : key.split('|').map((p) => Number(p.split(':')[0]));

interface Measured {
  lanes: number[];
  tops: number[];
  height: number;
}

/**
 * Lanes from the stops' real widths and heights once they are on screen, again on every resize (UI state audit
 * 2026-11-29: the width guess let long and Hindi labels overlap at 320 and 390 px, and a fixed 70 px lane step let
 * three-line labels run into the lane below).
 */
function useMeasuredLanes(key: string) {
  const track = useRef<HTMLDivElement>(null);
  const [measured, setMeasured] = useState<Measured | null>(null);
  const [measuredKey, setMeasuredKey] = useState(key);
  if (measuredKey !== key) {
    // Other stops: drop the old measurement so the first paint uses the guess, then measure again.
    setMeasuredKey(key);
    setMeasured(null);
  }
  useLayoutEffect(() => {
    const spots = positionsOf(key);
    const el = track.current;
    if (!el) return;
    const measure = () => {
      const width = el.clientWidth;
      const stops = [...el.querySelectorAll<HTMLElement>('.g-job')];
      if (width === 0 || stops.length !== spots.length) return;
      const spans = stops.map((b) => ((b.offsetWidth + STOP_GAP_PX) / width) * 100);
      const lanes = roadLanes(spots, spans);
      // Height of each stop in its new lane: a first-lane box is the full height less the lifted lamp.
      const full = stops.map((b) => b.offsetHeight + (b.hasAttribute('data-lane') ? 0 : LAMP_LIFT));
      const heights = full.map((h, i) => (lanes[i] === 0 ? h - LAMP_LIFT : h));
      const { tops, height } = roadLaneTops(lanes, heights);
      setMeasured((prev) =>
        prev?.height === height && prev.lanes.join() === lanes.join() && prev.tops.join() === tops.join()
          ? prev
          : { lanes, tops, height },
      );
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => {
      ro.disconnect();
    };
  }, [key]);
  return { track, measured };
}

const STATUS_KEY = { due: 'g_stDue', soon: 'g_stSoon', ok: 'g_stOk' } as const;

/** "Road ahead": the lit road to the next stops by kilometres; a stop is a button that opens its sheet. */
export function GRoad({ vehicle, onStop }: { vehicle: GarageVehicleDto; onStop: (g: RoadGroup) => void }) {
  const t = useTranslations('garage');
  const fmt = useNumber();
  const name = useSubjectName();
  const groups = roadGroups(vehicle);
  const pos = roadPositions(
    vehicle.odometerKm,
    groups.map((g) => g.km),
  );
  const me = pos(vehicle.odometerKm);
  const labels = groups.map((g) => g.subjects.map(name).join(' + '));
  const lanes = roadLanes(
    groups.map((g) => pos(g.km)),
    labels.map((l) => {
      const words = l.split(' ').map((w) => w.length);
      const widest = Math.max(1, ...words);
      const px = Math.min(LABEL_MAX_PX, Math.max(LABEL_MIN_PX, widest * CHAR_PX));
      return (Math.max(px, 44) / ROAD_MIN_PX) * 100;
    }),
  );
  const { track, measured } = useMeasuredLanes(
    groups.map((g, i) => `${String(pos(g.km))}:${labels[i] ?? ''}`).join('|'),
  );
  const laneOf = (i: number) => (measured ? (measured.lanes[i] ?? 0) : (lanes[i] ?? 0));
  const topOf = (i: number) => (measured ? (measured.tops[laneOf(i)] ?? 70) : laneTop(laneOf(i)));
  const deepest = Math.max(0, ...lanes);
  const height = measured ? measured.height : laneTop(deepest) + (deepest === 0 ? 50 : 72);
  // No stops: no road card. "Next up" right under it already says nothing is planned and what to do, once
  // (simulation I3, 2026-11-29: the same empty message showed twice).
  if (groups.length === 0) return null;
  return (
    <section className="g-card" aria-labelledby="g-road-h">
      <div className="g-head">
        <h2 id="g-road-h">{t('roadTitle')}</h2>
        <span className="g-meta">{t('g_tapStop')}</span>
      </div>
      {
        <div ref={track} className="g-track" style={{ height }}>
          <div className="g-lane" />
          <div className="g-lit" style={{ width: `${String(me)}%` }} />
          <div className="g-me" style={{ left: `${String(me)}%` }}>
            <span className="tabular-nums">
              {t('g_you')} · {fmt(vehicle.odometerKm)}
            </span>
            <b />
          </div>
          {groups.map((g, gi) => (
            <button
              key={g.km}
              type="button"
              data-track="garage_road_stop"
              className="g-job g-press"
              data-st={g.tone}
              data-lane={laneOf(gi) === 0 ? undefined : ''}
              style={{ left: `${String(pos(g.km))}%`, top: `${String(topOf(gi))}px` }}
              // The name starts with the visible text (label, then the km mark) so voice control finds it (WCAG 2.5.3).
              aria-label={`${labels[gi] ?? ''} ${fmt(g.km)}, ${g.away === 0 ? t('g_stDue') : t('g_byKm', { km: fmt(g.away) })}`}
              onClick={() => {
                onStop(g);
              }}
            >
              <i />
              <span className="l">{labels[gi]}</span>{' '}
              {/* The space keeps the visible text "label km" equal to the name's start (axe label-content-name-mismatch). */}
              <span className="km tabular-nums">{fmt(g.km)}</span>
            </button>
          ))}
        </div>
      }
    </section>
  );
}

/** "Next up": the most urgent job, with a typical cost in Raipur and one button (book, or shop for the part). */
export function GNext({ vehicle, now }: { vehicle: GarageVehicleDto; now: Date }) {
  const t = useTranslations('garage');
  const fmt = useNumber();
  const dateLabel = useDateLabel();
  const prefix = usePrefix();
  const name = useSubjectName();
  const top = nextUp(vehicle, now);
  if (!top)
    return (
      <section className="g-next" aria-labelledby="g-next-h">
        <h3 id="g-next-h">{t('g_nextNone')}</h3>
        <p>{t('g_nextNoneBody')}</p>
      </section>
    );
  const cost = typicalCostRupees(vehicle.type, top.subject);
  const category = shopCategory(top.subject);
  return (
    <section className="g-next" aria-labelledby="g-next-h">
      <span className="g-chip" data-st={top.tone}>
        <span aria-hidden="true">●</span> {t(STATUS_KEY[top.tone])}
      </span>
      <h3 id="g-next-h">{name(top.subject)}</h3>
      <p className="tabular-nums">
        {top.kmLeft === null
          ? ''
          : top.kmLeft > 0
            ? t('g_byKm', { km: fmt(top.kmLeft) })
            : t('g_overKm', { km: fmt(-top.kmLeft) })}
        {top.dueDate
          ? ` ${top.kmLeft === null ? t('g_onDate', { date: dateLabel(top.dueDate) }) : t('g_orBy', { date: dateLabel(top.dueDate) })}`
          : ''}
      </p>
      {cost === null ? null : (
        <div className="g-cost">
          <span>
            {t('g_estCost')} <b className="tabular-nums">{formatPrice(cost * 100)}</b>
            <br />
            <span className="text-xs text-(--g-faint)">{t('g_estNote')}</span>
          </span>
        </div>
      )}
      {category ? (
        <Link
          href={shopHref(prefix, vehicle.type, category)}
          data-track="garage_next_shop"
          className="g-btn g-btn-go g-press"
        >
          {t('g_shopFit')}
        </Link>
      ) : (
        <Link
          href={`${prefix}/workshops`}
          data-track="garage_book_service"
          className="g-btn g-btn-go g-press"
        >
          {t('g_book')}
        </Link>
      )}
    </section>
  );
}

const SHELF = [
  { key: 'oil', subject: 'engine_oil', label: 'g_shelf_oil', alt: 'g_shelfAlt_oil' },
  { key: 'battery', subject: 'battery', label: 'g_shelf_battery', alt: 'g_shelfAlt_battery' },
  { key: 'tyre', subject: 'tyres', label: 'g_shelf_tyre', alt: 'g_shelfAlt_tyre' },
] as const;

/** About a third of the page from 560 px, about half on phones (`.g-shelf` columns); the 320 px file covers both. */
const SIZES = '(min-width: 560px) 200px, 48vw';

/**
 * One shelf card's picture: a generic, brand-free studio photo for this kind of part and vehicle (founder 2026-12-09:
 * "generic image but realistic and it shouldnt show any brand"). The server renders the first variant; after mount the
 * card switches to one picked for this page view, so the shelf rotates between the variants without a hydration
 * mismatch. The frame is fixed, so the swap moves nothing. `alt` names the generic part, never a brand.
 */
function ShelfPicture({ k, type, alt }: { k: ShelfCategory; type: GarageVehicleType; alt: string }) {
  const count = shelfVariantCount(k, type);
  const [variant, setVariant] = useState(1);
  useEffect(() => {
    setVariant(pickVariant(count, Math.random()));
  }, [count]);
  const base = shelfImageBase(k, type, variant);
  return (
    <picture>
      <source type="image/avif" srcSet={shelfAvifSrcSet(base)} sizes={SIZES} />
      <Image
        src={base}
        loader={shelfImageLoader}
        alt={alt}
        width={160}
        height={160}
        sizes={SIZES}
        loading="lazy"
        className="g-pic-img"
      />
    </picture>
  );
}

/** The shelf: oil, battery and tyres for this kind of vehicle, each a link into the shop narrowed to it. */
export function GShelf({ vehicle }: { vehicle: GarageVehicleDto }) {
  const t = useTranslations('garage');
  const prefix = usePrefix();
  const type = t(`g_type_${vehicle.type}`);
  return (
    <section className="grid gap-3" aria-labelledby="g-shelf-h">
      <div className="g-head">
        <h2 id="g-shelf-h">{t('g_shelfTitle', { type })}</h2>
        <span className="g-meta">{t('g_shelfMeta')}</span>
      </div>
      <div className="g-shelf">
        {SHELF.map((s) => {
          const category = shopCategory(s.subject) ?? 'spare-parts';
          return (
            <Link
              key={s.key}
              href={shopHref(prefix, vehicle.type, category)}
              data-track="garage_shelf_item"
              className="g-prod g-press"
            >
              <span className="g-pic">
                <ShelfPicture key={vehicle.id} k={s.key} type={vehicle.type} alt={t(s.alt)} />
              </span>
              <span className="text-[13.5px] font-semibold leading-snug">{t(s.label)}</span>
              <span className="text-[12px] font-bold text-(--g-ok)">
                {/* The vehicle type never breaks at its hyphen ("two-" / "wheeler" at 768 px, simulation r2). */}
                ✓{' '}
                {t.rich('g_shelfFor', {
                  type,
                  k: (chunks) => <span className="whitespace-nowrap">{chunks}</span>,
                })}
              </span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
