'use client';

import { ChevronLeft, ChevronRight, ImageIcon, Smartphone } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import { photoFor, photoSources, type VehiclePhoto } from '@/content/vehicle-photos';
import { track } from '@/lib/analytics';
import { readBayLight, saveBayLight } from '@/lib/garage/bay-light';
import { bayLightsSvg } from '@/lib/garage/bay-model';
import { LAMP_WARM_MS, attachPullCord } from '@/lib/pull-cord';
import { kmText, paintFor, vehicleKind } from '@/lib/garage/page-model';
import type { GarageVehicleDto } from '@/lib/garage/types';
import { pictureShown } from '@mechdost/shared/garage/vehicle-photo-codes';
import { photoSrc as photoUrl } from '@/lib/photo-src';
import { VehicleArt } from './g-art';

/**
 * The bay (founder-approved demo v2, built on real data 2026-12-02): a ceiling lamp on a pull cord that dims the bay
 * and lights the vehicle's own headlights and tail lights, a roller shutter between vehicles, swipe / arrows / arrow
 * keys / the rail to switch, a nose-first roll-in with a brake dip, parallax, pointer tilt and opt-in device tilt, a
 * floor reflection and a contact shadow, the lamp's sheen kept inside the photo, and the photo credit under the bay.
 * The photo is a reviewed cut-out of the exact catalogue model (`content/vehicle-photos.ts`); every other vehicle keeps
 * its drawing. Transform and opacity only; reduced motion skips every animation.
 *
 * Not built on purpose (founder 2026-12-02): the tap-on-parts check points and their cards (their positions stay in
 * the data module, `spots`, and `lib/garage/bay-model.ts` reads their status, ready for later) and any sound (real
 * sounds and a "start the vehicle" interaction are a planned follow-up: they would hang off `gb-rig` and the lamp's
 * light state without changing this structure).
 *
 * Pull cord (founder pick 8A, 2026-12-04; admin switch `garage.bay_light_cord`, default on): the same lamp button is
 * pulled by its cord. Drag it down (it follows the finger for 40 px, then stiffens; past 28 px it is armed) or click /
 * tap / Enter / Space (a 120 ms tug); the cord springs back (420 ms), the shade swings (1.4 s, founder 2026-12-05)
 * and, when switching on, the tube flickers for 500 ms before the bay is lit. `aria-pressed` changes at once; only
 * the look follows the cord. The light is a visual preference kept on this device (`lib/garage/bay-light.ts`), never
 * account data. Reduced motion: instant.
 * Switch off = the lamp exactly as before (tap, swing, nothing remembered).
 */
const SIZES = '(min-width: 1024px) 420px, 92vw';
const PAUSE_MS = 330;
const DECODE_MS = 600;

const reduced = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const path = () => window.location.pathname;
const name = (v: GarageVehicleDto) => `${v.make} ${v.model}`;
const LIVE = new Set(['framed', 'pending_cutout', 'cutout', 'cutout_failed']);

/** The owner's own photo as the bay shows it (founder 2026-12-08, design § 4): cut-out on the floor, or a photo card. */
interface OwnShown {
  key: string;
  mode: 'cutout' | 'framed';
  src: string;
  thumb: string;
  face: 'left' | 'right';
  g: number;
  contact: readonly [number, number];
}

export function GBay({
  vehicles,
  index,
  onIndex,
  rolledIn,
  paintTick,
  photosOn,
  cordOn,
  ownPhotosOn = false,
  onPicture,
}: {
  vehicles: GarageVehicleDto[];
  index: number;
  onIndex: (i: number) => void;
  /** The vehicle that was just parked (it drives in under the lifting shutter). */
  rolledIn: string | null;
  /** Changes when a paint colour is saved, so the drawing repaints. */
  paintTick: number;
  /** Admin switch `garage.vehicle_photos_enabled`. */
  photosOn: boolean;
  /** Admin switch `garage.bay_light_cord` (2026-12-04): the lamp is pulled by its cord and remembered here. */
  cordOn: boolean;
  /** Admin switch `garage.own_photos_enabled` in real data mode: the owner's photo and the "Vehicle picture" tool. */
  ownPhotosOn?: boolean;
  /** Opens the Vehicle picture sheet for the shown vehicle. */
  onPicture?: () => void;
}) {
  const t = useTranslations('garage');
  const locale = useLocale();
  const bay = useRef<HTMLElement>(null);
  const veh = useRef<HTMLDivElement>(null);
  const lamp = useRef<HTMLButtonElement>(null);
  const drag = useRef<{ x: number; dx: number } | null>(null);
  const busy = useRef(false);
  const lift = useRef<(() => void) | null>(null);
  const orient = useRef<((e: DeviceOrientationEvent) => void) | null>(null);
  /** Pending timers (shutter, decode wait, tilt check): cleared when the garage closes. */
  const timers = useRef<number[]>([]);
  // The bay is drawn only in the browser (no server HTML to match), so the saved light is read on the first render.
  const [lightOn, setLightOn] = useState(() => !cordOn || readBayLight());
  /** What the bay shows while the cord works: `warm` = the tube flickering on (light already "on" for the button). */
  const [look, setLook] = useState<'on' | 'off' | 'warm'>(() => (lightOn ? 'on' : 'off'));
  const lit = useRef(lightOn);
  const lookTimer = useRef<number | null>(null);
  const cordLine = useRef<HTMLSpanElement>(null);
  const cordKnob = useRef<HTMLSpanElement>(null);
  const [hintGone, setHintGone] = useState(false);
  const [flicker, setFlicker] = useState(0);
  const [shutter, setShutter] = useState<'intro' | 'down' | 'up'>('intro');
  /** The vehicle that drives in now (set when the shutter lifts, cleared when the roll ends): never on a repaint. */
  const [rolling, setRolling] = useState<string | null>(null);
  /** Photos that failed to load in this visit: they fall back to the drawing (and no credit line). */
  const [broken, setBroken] = useState<ReadonlySet<string>>(() => new Set());
  const [tiltOn, setTiltOn] = useState(false);
  const [tiltMsg, setTiltMsg] = useState<string | null>(null);
  const [live, setLive] = useState('');
  useEffect(
    () => () => {
      for (const id of timers.current) window.clearTimeout(id);
      timers.current = [];
      if (orient.current) window.removeEventListener('deviceorientation', orient.current);
      orient.current = null;
    },
    [],
  );
  /** Every timer goes through here (kept in a ref and cleared when the garage closes). */
  const later = (fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    timers.current.push(id);
    return id;
  };
  /** The cord's pull (switch on): `aria-pressed`, the saved light, the event and the spoken line change at once; the
   * bay's look follows after the tug (`delay`), with the 500 ms tube flicker when it comes on. */
  function pullCord(delay: number) {
    const on = !lit.current;
    lit.current = on;
    setLightOn(on);
    setHintGone(true);
    saveBayLight(on);
    track('click', { id: on ? 'garage_lamp_on' : 'garage_lamp_off', path: path() });
    setLive(on ? t('g_lightOn') : t('g_lightOff'));
    if (lookTimer.current !== null) window.clearTimeout(lookTimer.current);
    lookTimer.current = null;
    const wait = (fn: () => void, ms: number) => {
      lookTimer.current = later(fn, ms);
    };
    const show = () => {
      lookTimer.current = null;
      // The lamp swings as the cord lets go (founder 2026-12-05, Q-CORD-1), on and off alike.
      swingLamp();
      if (!on || reduced()) {
        setLook(on ? 'on' : 'off');
        return;
      }
      setLook('warm');
      wait(() => {
        lookTimer.current = null;
        setLook('on');
      }, LAMP_WARM_MS);
    };
    if (delay > 0) wait(show, delay);
    else show();
  }
  const pullCordRef = useRef(pullCord);
  useEffect(() => {
    pullCordRef.current = pullCord;
  });
  // Same condition as the early return below: the lamp (and its listeners) exists only while a vehicle is shown.
  const hasVehicle = Boolean(vehicles[index]);
  useEffect(() => {
    const handle = lamp.current;
    const line = cordLine.current;
    const knob = cordKnob.current;
    if (!cordOn || !handle || !line || !knob) return;
    return attachPullCord({
      handle,
      line,
      knob,
      restPx: 34,
      reduced,
      onPull: (_via, delay) => {
        pullCordRef.current(delay);
      },
    });
  }, [cordOn, hasVehicle]);
  const v = vehicles[index];
  if (!v) return null;
  /** The fallback ladder (own cut-out, own photo, catalogue photo, drawing) with the owner's choice; a broken file
   * falls one step down for this visit. */
  const ladder = (x: GarageVehicleDto) => {
    const p = photoFor(x, photosOn);
    const cat = p && !broken.has(p.slug) ? p : null;
    const o = ownPhotosOn && x.ownPhoto && LIVE.has(x.ownPhoto.status) ? x.ownPhoto : null;
    const ownOk = o && !broken.has(`own:${o.id}`) ? o : null;
    const pick = pictureShown({ source: x.pictureSource ?? 'auto', own: ownOk, hasCatalogue: cat !== null });
    const own: OwnShown | null =
      ownOk && (pick === 'own_cutout' || pick === 'own_full')
        ? pick === 'own_cutout' && ownOk.cutoutUrl && ownOk.ground !== null
          ? {
              key: `own:${ownOk.id}`,
              mode: 'cutout',
              src: photoUrl(ownOk.cutoutUrl),
              thumb: photoUrl(ownOk.thumbUrl),
              face: ownOk.face,
              g: ownOk.ground,
              contact: ownOk.contact ?? [10, 10],
            }
          : {
              key: `own:${ownOk.id}`,
              mode: 'framed',
              src: photoUrl(ownOk.largeUrl),
              thumb: photoUrl(ownOk.thumbUrl),
              face: ownOk.face,
              g: 0.97,
              contact: [10, 10],
            }
        : null;
    return { own, cat: pick === 'catalogue' ? cat : null };
  };
  const shown = (x: GarageVehicleDto) => ladder(x).cat;
  const ownOf = (x: GarageVehicleDto) => ladder(x).own;
  const photo = shown(v);
  const own = ownOf(v);
  const bayNo = String(index + 1).padStart(2, '0');

  const setVar = (el: HTMLElement | null, k: string, val: string) => {
    el?.style.setProperty(k, val);
  };

  /** Switch bays: the shutter rolls down, the next vehicle parks, the shutter lifts once its photo has decoded. */
  function go(i: number, how: 'arrow' | 'swipe' | 'key' | 'rail') {
    const n = (i + vehicles.length) % vehicles.length;
    if (n === index || busy.current) return;
    const dir = n > index ? 1 : -1;
    const next = vehicles[n];
    // `garage_bay_switch` is sent by the page for every switch; the swipe, key and rail picks are told apart here.
    if (how !== 'arrow') track('click', { id: `garage_bay_${how}`, path: path() });
    if (next) setLive(t('g_showing', { name: name(next), n: n + 1, count: vehicles.length }));
    if (reduced()) {
      onIndex(n);
      return;
    }
    busy.current = true;
    setShutter('down');
    setVar(bay.current, '--wall-x', `${String(dir > 0 ? -24 : 24)}px`);
    later(() => {
      onIndex(n);
      setVar(bay.current, '--wall-x', '0px');
      let lifted = false;
      // The shutter lifts and the vehicle starts its roll-in together, once the photo has decoded (or after 600 ms).
      const up = () => {
        if (lifted) return;
        lifted = true;
        lift.current = null;
        if (next) setRolling(next.id);
        setShutter('up');
        busy.current = false;
      };
      if (next && (shown(next) || ownOf(next))) {
        lift.current = up;
        later(up, DECODE_MS);
      } else up();
    }, PAUSE_MS);
  }

  /** The shade's swing (`gb-swing`, 1.4 s); a new pull restarts it. Nothing under reduced motion. */
  function swingLamp() {
    const el = lamp.current;
    if (!el || reduced()) return;
    el.removeAttribute('data-swing');
    el.getBoundingClientRect(); // restart the swing animation
    el.setAttribute('data-swing', '');
  }

  function toggleLamp() {
    const on = !lightOn;
    setLightOn(on);
    setHintGone(true);
    track('click', { id: on ? 'garage_lamp_on' : 'garage_lamp_off', path: path() });
    const el = lamp.current;
    if (el && !reduced()) {
      swingLamp();
      el.setAttribute('data-pull', '');
      later(() => {
        el.removeAttribute('data-pull');
      }, 180);
    }
    if (on && !reduced()) setFlicker((f) => f + 1);
    setLive(on ? t('g_lightOn') : t('g_lightOff'));
  }

  function tilt(nx: number, ny: number) {
    if (reduced()) return;
    setVar(veh.current, '--ry', `${(nx * 10).toFixed(2)}deg`);
    setVar(veh.current, '--rx', `${(-ny * 4).toFixed(2)}deg`);
    setVar(bay.current, '--wall-x', `${(-nx * 10).toFixed(1)}px`);
  }

  function onPointerDown(e: PointerEvent<HTMLElement>) {
    if ((e.target as HTMLElement).closest('button, a') || e.pointerType === 'mouse') return;
    drag.current = { x: e.clientX, dx: 0 };
    bay.current?.setAttribute('data-drag', '');
  }
  function onPointerMove(e: PointerEvent<HTMLElement>) {
    const d = drag.current;
    if (!d) {
      if (e.pointerType !== 'mouse' || !bay.current) return;
      const r = bay.current.getBoundingClientRect();
      tilt((e.clientX - r.left) / r.width - 0.5, (e.clientY - r.top) / r.height - 0.5);
      return;
    }
    d.dx = e.clientX - d.x;
    if (reduced()) return;
    setVar(veh.current, '--drag', `${String(d.dx)}px`);
    setVar(bay.current, '--wall-x', `${String(d.dx * 0.25)}px`);
  }
  function endDrag() {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    bay.current?.removeAttribute('data-drag');
    setVar(veh.current, '--drag', '0px');
    setVar(bay.current, '--wall-x', '0px');
    if (d.dx < -60) go(index + 1, 'swipe');
    else if (d.dx > 60) go(index - 1, 'swipe');
  }
  function onKeyDown(e: KeyboardEvent<HTMLElement>) {
    if (e.target !== bay.current) return;
    if (e.key === 'ArrowRight') go(index + 1, 'key');
    if (e.key === 'ArrowLeft') go(index - 1, 'key');
  }

  function stopTilt() {
    if (orient.current) window.removeEventListener('deviceorientation', orient.current);
    orient.current = null;
    setTiltOn(false);
    tilt(0, 0);
  }
  /** Device tilt is opt-in (iOS asks first, inside this click); pointer tilt works on its own on desktops. */
  function toggleTilt() {
    if (tiltOn) {
      stopTilt();
      return;
    }
    setTiltMsg(null);
    const say = (k: 'g_tiltDenied' | 'g_tiltNone') => {
      setTiltMsg(t(k));
      setLive(t(k));
    };
    const DOE = (
      window as unknown as {
        DeviceOrientationEvent?: { requestPermission?: () => Promise<'granted' | 'denied'> };
      }
    ).DeviceOrientationEvent;
    if (!DOE) {
      say('g_tiltNone');
      return;
    }
    const start = () => {
      let heard = false;
      const handler = (e: DeviceOrientationEvent) => {
        if (e.gamma === null) return;
        heard = true;
        const clamp = (n: number) => Math.max(-1, Math.min(1, n));
        tilt(clamp(e.gamma / 30) * 0.5, clamp(((e.beta ?? 45) - 45) / 30) * 0.5);
      };
      orient.current = handler;
      window.addEventListener('deviceorientation', handler);
      setTiltOn(true);
      // No reading within a second (a desktop, or a frame that blocks motion sensors): back off and say why.
      later(() => {
        if (!heard && orient.current === handler) {
          stopTilt();
          say('g_tiltNone');
        }
      }, 1000);
    };
    if (typeof DOE.requestPermission === 'function')
      DOE.requestPermission()
        .then((r) => {
          if (r === 'granted') start();
          else say('g_tiltDenied');
        })
        .catch(() => {
          say('g_tiltDenied');
        });
    else start();
  }

  // The vehicle drives in nose first: from the right when it faces left, else from the left (the drawings face right).
  const fromRight = (own ?? photo)?.face === 'left';
  const stage = own ?? photo;
  const vehStyle = {
    '--from': fromRight ? '130%' : '-130%',
    '--dip': fromRight ? '-0.9deg' : '0.9deg',
    ...(stage
      ? {
          '--g': String(stage.g),
          '--cl': `${String(stage.contact[0])}%`,
          '--cr': `${String(stage.contact[1])}%`,
        }
      : {}),
  } as CSSProperties;
  const rollNow = rolling === v.id || rolledIn === v.id;

  return (
    <div className="grid gap-3">
      <section
        ref={bay}
        className="g-bay gb"
        data-off={(cordOn ? look !== 'on' : !lightOn) ? '' : undefined}
        data-warm={cordOn && look === 'warm' ? '' : undefined}
        data-flicker={flicker > 0 ? '' : undefined}
        tabIndex={0}
        aria-roledescription={t('g_bayLabel')}
        aria-label={t('g_bayAria', { name: name(v), n: index + 1 })}
        aria-describedby={vehicles.length > 1 ? 'gb-keys' : undefined}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onPointerLeave={() => {
          if (!drag.current && !tiltOn) tilt(0, 0);
        }}
      >
        <div className="gb-wall" aria-hidden="true" data-consistency-exempt="garage scene illustration">
          <div className="gb-window" />
          <div
            className="gb-bayno tabular-nums"
            data-consistency-exempt="decorative bay numeral (illustration)"
          >
            {bayNo}
          </div>
        </div>
        <div className="gb-floor" aria-hidden="true" data-consistency-exempt="garage scene illustration" />
        <div className="gb-dim" aria-hidden="true" data-consistency-exempt="garage scene illustration" />
        <div
          className="gb-cone"
          aria-hidden="true"
          data-consistency-exempt="garage scene illustration"
          key={`cone-${String(flicker)}`}
        />
        <div
          className="gb-pool"
          aria-hidden="true"
          data-consistency-exempt="garage scene illustration"
          key={`pool-${String(flicker)}`}
        />

        <div
          ref={veh}
          className="gb-veh"
          data-consistency-exempt="vehicle photo or drawing (illustration)"
          data-art={stage ? undefined : ''}
          data-roll={rollNow ? '' : undefined}
          style={vehStyle}
          // A saved paint repaints the drawing only; a photo never remounts (and never replays its roll-in) for it.
          key={own ? `${v.id}-${own.key}` : photo ? `${v.id}-photo` : `${v.id}-${String(paintTick)}`}
          onAnimationEnd={(e) => {
            if (e.target === e.currentTarget) setRolling(null);
          }}
        >
          <div className="gb-rig">
            {own ? (
              <OwnStage
                own={own}
                alt={`${t('g_photoYours')}: ${name(v)}`}
                flicker={flicker}
                onLoaded={() => lift.current?.()}
                onFailed={() => {
                  setBroken((b) => new Set(b).add(own.key));
                  lift.current?.();
                }}
              />
            ) : photo ? (
              <PhotoStage
                photo={photo}
                u={`bay${String(index)}`}
                flicker={flicker}
                onLoaded={() => lift.current?.()}
                onFailed={() => {
                  setBroken((b) => new Set(b).add(photo.slug));
                  lift.current?.();
                }}
              />
            ) : (
              <VehicleArt kind={vehicleKind(v)} paint={paintFor(v.id, v.colour)} id={`bay${String(index)}`} />
            )}
          </div>
        </div>

        {/* After the vehicle in the DOM: the name and plate paint above the photo (z-index too). */}
        <div className="gb-title">
          <div className="g-vname" data-user-content>
            {name(v)}
          </div>
          <div className="g-vsub">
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

        <button
          ref={lamp}
          type="button"
          className="gb-lamp"
          data-consistency-exempt="ceiling lamp drawing (illustration)"
          data-cord={cordOn ? '' : undefined}
          aria-pressed={lightOn}
          aria-label={cordOn ? t('g_lampCord') : t('g_lamp')}
          // With the cord the pull is wired in `attachPullCord` (drag, click, keys); without it, today's tap.
          onClick={cordOn ? undefined : toggleLamp}
          onAnimationEnd={(e) => {
            e.currentTarget.removeAttribute('data-swing');
          }}
        >
          <span className="gb-wire" aria-hidden="true" />
          <span className="gb-shade" aria-hidden="true" />
          <span className="gb-bulb" aria-hidden="true" />
          <span className="gb-cord" aria-hidden="true" ref={cordLine} />
          {cordOn ? <span className="gb-knob" aria-hidden="true" ref={cordKnob} /> : null}
        </button>
        <span
          className="gb-hint"
          data-consistency-exempt="garage scene illustration"
          data-gone={hintGone ? '' : undefined}
          aria-hidden="true"
        >
          {t('g_lampHint')}
        </span>

        <div className="g-bay-nav">
          <button
            type="button"
            className="g-press"
            aria-label={t('g_prev')}
            disabled={vehicles.length < 2}
            onClick={() => {
              go(index - 1, 'arrow');
            }}
          >
            <ChevronLeft aria-hidden="true" className="size-5" />
          </button>
          <button
            type="button"
            className="g-press"
            aria-label={t('g_nextBay')}
            disabled={vehicles.length < 2}
            onClick={() => {
              go(index + 1, 'arrow');
            }}
          >
            <ChevronRight aria-hidden="true" className="size-5" />
          </button>
        </div>
        {tiltMsg ? (
          <p className="gb-tilt-msg" role="status">
            {tiltMsg}
          </p>
        ) : null}
        <div
          className="gb-shutter"
          data-consistency-exempt="garage scene illustration"
          data-s={shutter}
          aria-hidden="true"
          onAnimationEnd={() => {
            if (shutter === 'intro') setShutter('up');
          }}
        />
      </section>

      <div className="gb-under">
        <p className="gb-credit">
          {own ? (
            t('g_photoYours')
          ) : photo ? (
            <a
              href={photo.credit.pageUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-track="garage_photo_credit"
            >
              {t('g_photoBy')} <span lang="en">{photo.credit.author}</span>,{' '}
              {photo.credit.licence === 'Public domain' ? (
                t('g_photoPd')
              ) : (
                <span lang="en">{photo.credit.licence}</span>
              )}{' '}
              · {t('g_photoEdited')}
            </a>
          ) : null}
        </p>
        {ownPhotosOn && onPicture ? (
          <button
            type="button"
            className="gb-tool g-press"
            onClick={onPicture}
            data-track="garage_picture_open"
          >
            <ImageIcon aria-hidden="true" className="size-4" />
            {t('g_picTitle')}
          </button>
        ) : null}
        {'DeviceOrientationEvent' in window ? (
          <button
            type="button"
            className="gb-tool g-press"
            aria-pressed={tiltOn}
            onClick={toggleTilt}
            data-track="garage_tilt_toggle"
          >
            <Smartphone aria-hidden="true" className="size-4" />
            {t('g_tilt')}
          </button>
        ) : null}
      </div>
      {vehicles.length > 1 ? (
        <p id="gb-keys" className="sr-only">
          {t('g_bayKeys')}
        </p>
      ) : null}

      {vehicles.length > 1 ? (
        <>
          <div className="g-dots" aria-hidden="true">
            {vehicles.map((x, k) => (
              <i key={x.id} data-on={k === index ? 'true' : 'false'} />
            ))}
          </div>
          <ul className="gb-rail" aria-label={t('g_railLabel')}>
            {vehicles.map((x, k) => {
              const ph = shown(x);
              const mine = ownOf(x);
              return (
                <li key={x.id}>
                  <button
                    type="button"
                    aria-current={k === index ? 'true' : undefined}
                    onClick={() => {
                      go(k, 'rail');
                    }}
                  >
                    <span
                      className="gb-mini"
                      aria-hidden="true"
                      data-consistency-exempt="vehicle thumbnail (illustration)"
                    >
                      {mine ? (
                        <img
                          src={mine.thumb}
                          alt=""
                          width={320}
                          height={200}
                          loading="lazy"
                          decoding="async"
                          className="object-cover"
                        />
                      ) : ph ? (
                        <img
                          src={`/vehicles/${ph.slug}-640.webp`}
                          alt=""
                          width={640}
                          height={400}
                          loading="lazy"
                          decoding="async"
                        />
                      ) : (
                        <VehicleArt
                          kind={vehicleKind(x)}
                          paint={paintFor(x.id, x.colour)}
                          id={`rail${String(k)}`}
                        />
                      )}
                    </span>
                    <strong data-user-content>{name(x)}</strong>
                    <span className="gb-rail-sub tabular-nums">{kmText(x.odometerKm, locale)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      ) : null}
      <p role="status" className="sr-only">
        {live}
      </p>
    </div>
  );
}

/** The photo with its reflection, contact shadow, masked sheen and lamp-off shade, and its own lights. */
function PhotoStage({
  photo,
  u,
  flicker,
  onLoaded,
  onFailed,
}: {
  photo: VehiclePhoto;
  u: string;
  flicker: number;
  onLoaded: () => void;
  /** The photo could not load: the bay shows the drawing instead (never a broken image). */
  onFailed: () => void;
}) {
  const src = photoSources(photo.slug);
  const holder = useRef<HTMLSpanElement>(null);
  const sources = (
    <>
      <source type="image/avif" srcSet={src.avif} sizes={SIZES} />
      <source type="image/webp" srcSet={src.webp} sizes={SIZES} />
    </>
  );
  return (
    <>
      <picture className="gb-refl" aria-hidden="true">
        {sources}
        <img src={src.fallback} alt="" width={1280} height={800} decoding="async" draggable={false} />
      </picture>
      <span className="gb-contact" aria-hidden="true" ref={holder} />
      <picture className="gb-photo">
        {sources}
        <img
          src={src.fallback}
          alt={`${photo.make} ${photo.model}`}
          width={1280}
          height={800}
          fetchPriority="high"
          decoding="async"
          draggable={false}
          onLoad={(e) => {
            // The masked layers reuse the file the browser picked (no second download).
            const box = holder.current?.closest<HTMLElement>('.gb-veh');
            if (box) {
              box.style.setProperty('--mask', `url("${e.currentTarget.currentSrc}")`);
              box.setAttribute('data-masked', '');
            }
            onLoaded();
          }}
          onError={onFailed}
        />
      </picture>
      <span className="gb-sheen" aria-hidden="true" key={`sheen-${String(flicker)}`} />
      <span className="gb-shade-layer" aria-hidden="true" />
      {/* Built from our own numbers only (bayLightsSvg), never from user text, like the drawings in g-art. */}
      <span
        className="contents"
        aria-hidden="true"
        dangerouslySetInnerHTML={{ __html: bayLightsSvg(u, { ...photo.lights, g: photo.g }) }}
      />
    </>
  );
}

/**
 * The owner's own photo on the bay floor (founder 2026-12-08, design § 4): a cut-out uses the catalogue photos' stage
 * (16:10 canvas, ground line, contact shadow, reflection, sheen and lamp-off shade masked by its alpha; no lamp beams,
 * since we do not know where its lamps are); without a cut-out it is a pinned photo card on the same floor line.
 */
function OwnStage({
  own,
  alt,
  flicker,
  onLoaded,
  onFailed,
}: {
  own: OwnShown;
  alt: string;
  flicker: number;
  onLoaded: () => void;
  onFailed: () => void;
}) {
  const holder = useRef<HTMLSpanElement>(null);
  if (own.mode === 'framed')
    return (
      <>
        <span className="gb-contact" aria-hidden="true" />
        <span className="gb-photo gb-framed">
          <img
            src={own.src}
            alt={alt}
            width={1280}
            height={800}
            decoding="async"
            draggable={false}
            onLoad={onLoaded}
            onError={onFailed}
          />
        </span>
      </>
    );
  return (
    <>
      <span className="gb-refl" aria-hidden="true">
        <img src={own.src} alt="" width={1280} height={800} decoding="async" draggable={false} />
      </span>
      <span className="gb-contact" aria-hidden="true" ref={holder} />
      <span className="gb-photo">
        <img
          src={own.src}
          alt={alt}
          width={1280}
          height={800}
          decoding="async"
          draggable={false}
          onLoad={(e) => {
            const box = holder.current?.closest<HTMLElement>('.gb-veh');
            if (box) {
              box.style.setProperty('--mask', `url("${e.currentTarget.currentSrc}")`);
              box.setAttribute('data-masked', '');
            }
            onLoaded();
          }}
          onError={onFailed}
        />
      </span>
      <span className="gb-sheen" aria-hidden="true" key={`sheen-${String(flicker)}`} />
      <span className="gb-shade-layer" aria-hidden="true" />
    </>
  );
}
