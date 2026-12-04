/**
 * The Coins moment's motion and sound (founder 2026-12-04, coins v3 variant 4), loaded with `import()` only when a
 * delivered part's coin is about to roll. The tick in the Delivered pill hands over to the minted coin, which hops
 * out, lands on the card's divider, rolls like a wheel (angle = distance / radius) with a fading track and drops into
 * the "On the way" row; "+N" shows, then settles. WAAPI on transform/opacity only (runs off the main thread while the
 * page refreshes). Sound (a rolling rumble that follows the coin's speed and one clink) is Web Audio on the context
 * the customer's own tap opened; none without that tap. Port of docs/design/upgrade-2026-12-04/c-moments-v3-coins.
 */

export interface CoinsParts {
  /** The card (positioned): every coordinate is relative to it. */
  stage: HTMLElement;
  tick: HTMLElement;
  /** The Coins block whose dashed top border is the road. */
  line: HTMLElement;
  /** The "On the way" value the coin drops into. */
  target: HTMLElement;
  coin: HTMLElement;
  rot: HTMLElement;
  track: HTMLElement;
  chip: HTMLElement;
}

export interface CoinsEngine {
  /** Silence what is scheduled (the Sound switch turned off). */
  mute: () => void;
  /** Cancel everything (unmount). */
  stop: () => void;
}

const EO = 'cubic-bezier(.23,1,.32,1)';
const SIZE = 22;

interface Path {
  F: number;
  B: number;
  L: number;
  T: number;
  pos: (t: number) => { x: number; y: number; deg: number };
  vel: (t: number) => number;
}

/**
 * The coin's path: hops out of the pill (arc of height `hop` while falling `H`), lands at xL, bounces once (height h),
 * then rolls to xE slowing to k of its speed. Position, angle and speed (0..1) for any time t (ms).
 */
export function coinPath(p: {
  xL: number;
  xE: number;
  H: number;
  R: number;
  F: number;
  vf: number;
  v0: number;
  vb: number;
  h: number;
  hop: number;
  k: number;
  Lmax: number;
}): Path {
  const { F, vf, v0, vb, h, hop, H, R, xL, k } = p;
  const B = 200;
  const x0 = xL - vf * F;
  const xc = xL + vb * B;
  const D = Math.max(1, p.xE - xc);
  const a = 2 / (1 + k);
  const b = (1 - k) / (1 + k);
  const L = Math.min(p.Lmax, Math.max(280, (D * a) / v0));
  const T = F + B + L;
  const pos = (t: number) => {
    let x: number;
    let y: number;
    if (t < F) {
      const u = t / F;
      x = x0 + vf * t;
      y = -H * (1 - u * u) - hop * 4 * u * (1 - u);
    } else if (t < F + B) {
      const u = (t - F) / B;
      x = xL + vb * (t - F);
      y = -4 * h * u * (1 - u);
    } else {
      const u = Math.min(1, (t - F - B) / L);
      x = xc + D * (a * u - b * u * u);
      y = 0;
    }
    return { x, y, deg: ((x - x0) / R) * 57.2958 };
  };
  const vel = (t: number) =>
    t < F ? vf / v0 : t < F + B ? vb / v0 : Math.max(0, (a - 2 * b * Math.min(1, (t - F - B) / L)) / a);
  return { F, B, L, T, pos, vel };
}

interface Voices {
  stop: () => void;
  tick: (s: number) => void;
  tap: (s: number, lvl: number) => void;
  clink: (s: number) => void;
  roll: (s: number, dur: number, v: number[]) => void;
}

/** One gain per run, so the Sound switch or an unmount silences what was scheduled ahead. */
function voices(c: AudioContext): Voices {
  const out = c.createGain();
  out.gain.value = 0.6;
  out.connect(c.destination);
  const t0 = c.currentTime + 0.03;
  const noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const at = (s: number) => Math.max(c.currentTime, t0 + s);
  const env = (t: number, peak: number, a: number, dec: number) => {
    const g = c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec);
    g.connect(out);
    return g;
  };
  const nz = (t: number, dur: number, type: BiquadFilterType, f: number) => {
    const src = c.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    const bq = c.createBiquadFilter();
    bq.type = type;
    bq.frequency.value = f;
    src.connect(bq);
    src.start(t, Math.random() * 0.8);
    src.stop(t + dur + 0.05);
    return bq;
  };
  const osc = (t: number, dur: number, f0: number, f1?: number) => {
    const o = c.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(f0, t);
    if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    o.start(t);
    o.stop(t + dur + 0.05);
    return o;
  };
  return {
    stop() {
      try {
        out.gain.cancelScheduledValues(c.currentTime);
        out.gain.setValueAtTime(out.gain.value, c.currentTime);
        out.gain.linearRampToValueAtTime(0, c.currentTime + 0.03);
      } catch {
        /* context already closed */
      }
      window.setTimeout(() => {
        out.disconnect();
      }, 80);
    },
    // The tick letting go of the pill.
    tick(s) {
      const t = at(s);
      nz(t, 0.03, 'highpass', 2200).connect(env(t, 0.06, 0.001, 0.02));
    },
    // A coin landing on the card: dull, no ring.
    tap(s, lvl) {
      const t = at(s);
      nz(t, 0.05, 'lowpass', 1100).connect(env(t, lvl, 0.002, 0.045));
      osc(t, 0.07, 360, 150).connect(env(t, lvl * 0.5, 0.002, 0.05));
    },
    // The one clink on arrival.
    clink(s) {
      const t = at(s);
      [1, 2.76, 5.4, 8.9].forEach((m, i) => {
        osc(t, 0.5, 1550 * m).connect(env(t, 0.055 / (1 + i * 0.6), 0.002, 0.38 / (1 + i * 0.5)));
      });
    },
    // Rolling rumble whose loudness and brightness follow the coin's speed (v: 0..1 samples).
    roll(s, dur, v) {
      if (dur <= 0.05) return;
      const t = at(s);
      const n = v.length;
      const gc = new Float32Array(n);
      const fc = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const e = Math.min(1, i / 2, (n - 1 - i) / 2);
        gc[i] = Math.max(0, 0.05 * (v[i] ?? 0) * e);
        fc[i] = 170 + 950 * (v[i] ?? 0);
      }
      const g = c.createGain();
      const bq = c.createBiquadFilter();
      bq.type = 'lowpass';
      bq.Q.value = 0.9;
      g.gain.value = 0;
      g.gain.setValueCurveAtTime(gc, t, dur);
      bq.frequency.setValueCurveAtTime(fc, t, dur);
      const src = c.createBufferSource();
      src.buffer = noise;
      src.loop = true;
      src.connect(bq);
      bq.connect(g);
      g.connect(out);
      src.start(t, Math.random() * 0.5);
      src.stop(t + dur + 0.05);
    },
  };
}

export function playCoins(
  parts: CoinsParts,
  opts: {
    ctx: AudioContext | null;
    soundOn: () => boolean;
    /** The coin is in the row: show the number. */
    onLand: () => void;
    /** Everything has settled. */
    onDone: () => void;
  },
): CoinsEngine {
  const anims: Animation[] = [];
  const timers: number[] = [];
  const A = (el: Element, kf: Keyframe[], o: KeyframeAnimationOptions) => {
    const a = el.animate(kf, o);
    anims.push(a);
    return a;
  };
  const later = (fn: () => void, ms: number) => {
    timers.push(window.setTimeout(fn, ms));
  };
  const box = parts.stage.getBoundingClientRect();
  const rel = (el: Element) => {
    const r = el.getBoundingClientRect();
    return { x: r.left - box.left, y: r.top - box.top, w: r.width, h: r.height };
  };
  const k = rel(parts.tick);
  const line = rel(parts.line).y;
  const tgt = rel(parts.target);
  const ground = line - SIZE + 1;
  const x0 = k.x + (k.w - SIZE) / 2;
  const y0 = k.y + (k.h - SIZE) / 2;
  const xE = Math.max(x0 + 80, tgt.x + tgt.w - SIZE);
  const F = 380;
  const vf = 0.06;
  const P = coinPath({
    xL: x0 + vf * F,
    xE,
    H: ground - y0,
    R: SIZE / 2,
    F,
    vf,
    v0: 0.42,
    vb: 0.2,
    h: 10,
    hop: 30,
    k: 0,
    Lmax: 1250,
  });
  const dl = 160;
  const tA = dl + P.T;

  parts.coin.style.top = `${String(ground)}px`;
  parts.track.style.top = `${String(line - 1.5)}px`;
  // The chip sits on the On the way row, just left of its number (never over the balance above it).
  parts.chip.style.top = `${String(tgt.y + (tgt.h - parts.chip.offsetHeight) / 2)}px`;
  parts.chip.style.left = `${String(Math.max(0, tgt.x - parts.chip.offsetWidth - 8))}px`;

  // The tick hands over to the coin in the same spot, then comes back.
  A(
    parts.tick,
    [
      { opacity: 1, transform: 'none' },
      { opacity: 0, transform: 'scale(.9)', offset: 0.2 },
      { opacity: 0, transform: 'scale(.9)', offset: 0.75 },
      { opacity: 1, transform: 'none' },
    ],
    { duration: 900, delay: dl - 60, easing: EO },
  );

  // The coin, sampled into linear keyframes (breakpoints kept so the landing is a hard corner).
  const ts = new Set([0, P.F, P.F + P.B, P.T]);
  for (let x = 0; x < P.T; x += 16) ts.add(x);
  const km: Keyframe[] = [];
  const kr: Keyframe[] = [];
  for (const ti of [...ts].sort((a, b) => a - b)) {
    const s = P.pos(ti);
    const offset = ti / P.T;
    km.push({ transform: `translate(${s.x.toFixed(1)}px,${s.y.toFixed(1)}px)`, opacity: 1, offset });
    kr.push({ transform: `rotate(${s.deg.toFixed(1)}deg)`, offset });
  }
  A(parts.rot, kr, { duration: P.T, delay: dl, easing: 'linear', fill: 'both' });
  A(parts.coin, km, { duration: P.T, delay: dl, easing: 'linear', fill: 'both' });

  // Fading track: grows with the coin, then fades.
  const xc = P.pos(P.F + P.B).x;
  const w = Math.max(0, xE - xc);
  parts.track.style.left = `${String(xc + SIZE / 2)}px`;
  parts.track.style.width = `${String(w)}px`;
  const kt: Keyframe[] = [];
  for (let i = 0; i <= 14; i++) {
    const x = P.pos(P.F + P.B + (P.L * i) / 14).x;
    const sx = Math.max(0, Math.min(1, (x - xc) / (w || 1)));
    kt.push({ transform: `scaleX(${sx.toFixed(3)})`, opacity: 0.85, offset: (i / 14) * 0.6 });
  }
  kt.push({ transform: 'scaleX(1)', opacity: 0, offset: 1 });
  A(parts.track, kt, { duration: P.L / 0.6, delay: dl + P.F + P.B, easing: 'linear', fill: 'both' });

  // The coin drops into the row.
  A(
    parts.coin,
    [
      { transform: `translate(${xE.toFixed(1)}px,0)`, opacity: 1 },
      {
        transform: `translate(${xE.toFixed(1)}px,${(tgt.y - ground + 2).toFixed(1)}px) scale(.8)`,
        opacity: 0,
      },
    ],
    { duration: 220, delay: tA, easing: 'cubic-bezier(.5,0,.75,0)', fill: 'forwards' },
  );

  // "+N": shows, holds, then settles into the number beside it.
  A(
    parts.chip,
    [
      { opacity: 0, transform: 'translateY(6px) scale(.95)' },
      { opacity: 1, transform: 'none', offset: 0.22 },
      { opacity: 1, transform: 'none', offset: 0.72 },
      { opacity: 0, transform: 'translateX(12px) scale(.9)' },
    ],
    { duration: 1150, delay: tA + 80, easing: EO, fill: 'both' },
  );
  later(opts.onLand, tA + 720);
  later(opts.onDone, tA + 1150);

  let v: Voices | null = null;
  if (opts.ctx && opts.soundOn()) {
    try {
      v = voices(opts.ctx);
      v.tick((dl - 40) / 1000);
      v.tap((dl + P.F) / 1000, 0.1);
      v.tap((dl + P.F + P.B) / 1000, 0.05);
      const s = P.F + P.B;
      const speeds: number[] = [];
      for (let i = 0; i <= 24; i++) speeds.push(P.vel(s + (P.L * i) / 24) * 0.8);
      v.roll((dl + s) / 1000, P.L / 1000, speeds);
      v.clink((tA + 200) / 1000);
    } catch {
      v = null;
    }
  }

  return {
    mute() {
      v?.stop();
      v = null;
    },
    stop() {
      for (const a of anims) a.cancel();
      anims.length = 0;
      for (const t of timers) window.clearTimeout(t);
      timers.length = 0;
      v?.stop();
      v = null;
    },
  };
}
