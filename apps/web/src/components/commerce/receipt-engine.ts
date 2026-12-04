/**
 * The receipt's print and tear (decision 2026-12-04, receipt A), loaded only on the success screen after the
 * customer's own Place-order tap. WAAPI on transform/opacity (runs off the main thread while the page hydrates and
 * fetches); sound is synthesised with Web Audio on the audio context the tap opened (no audio files), on the same
 * clock as the motion. Port of docs/design/upgrade-2026-12-04/c-moments-v2/index.html variant A.
 */

export type ReceiptMotionState = 'printing' | 'tearing' | 'torn';

export interface ReceiptParts {
  lift: HTMLElement;
  curl: HTMLElement;
  cshade: HTMLElement;
  tick: SVGPathElement | null;
}

export interface ReceiptEngine {
  /** Jump to the end (tap on the paper, the Skip button, Escape): silent from here. */
  skip: () => void;
  /** Silence whatever is scheduled (the Sound switch turned off mid-print). */
  mute: () => void;
  /** Cancel everything (unmount). */
  stop: () => void;
}

// The curves the founder approved in the sample (ease-out for the settle, ease-in-out for the tug).
const EO = 'cubic-bezier(.32,.72,0,1)';
const EIO = 'cubic-bezier(.77,0,.175,1)';
const STEP = 'cubic-bezier(.3,.7,.4,1)';

interface Voices {
  now: () => number;
  stop: () => void;
  whirr: (s: number, dur: number) => void;
  tick: (s: number) => void;
  rip: (s: number, dur: number) => void;
  snap: (s: number) => void;
}

/** One gain per run, so a skip or the Sound switch silences what was scheduled ahead. */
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
  const nz = (t: number, dur: number, type: BiquadFilterType, f: number, q = 1) => {
    const src = c.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    const b = c.createBiquadFilter();
    b.type = type;
    b.frequency.value = f;
    b.Q.value = q;
    src.connect(b);
    src.start(t, Math.random() * 0.8);
    src.stop(t + dur + 0.05);
    return b;
  };
  const osc = (t: number, dur: number, type: OscillatorType, f0: number, f1?: number) => {
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    o.start(t);
    o.stop(t + dur + 0.05);
    return o;
  };
  return {
    now: () => c.currentTime - t0,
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
    // The feed motor: a low saw through a low-pass plus a little band noise.
    whirr(s, dur) {
      const t = at(s);
      const g = c.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.045, t + 0.015);
      g.gain.setValueAtTime(0.045, t + Math.max(0.02, dur - 0.025));
      g.gain.linearRampToValueAtTime(0, t + dur);
      g.connect(out);
      const lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 650;
      osc(t, dur, 'sawtooth', 90, 125).connect(lp);
      lp.connect(g);
      const ng = c.createGain();
      ng.gain.value = 0.7;
      nz(t, dur, 'bandpass', 1100, 1.4).connect(ng);
      ng.connect(g);
    },
    // A tick per printed line.
    tick(s) {
      const t = at(s);
      nz(t, 0.03, 'highpass', 3600).connect(env(t, 0.07, 0.001, 0.025));
    },
    // Paper tearing along the teeth.
    rip(s, dur) {
      const t = at(s);
      const g = c.createGain();
      g.gain.setValueAtTime(0, t);
      for (let x = 0; x < dur; x += 0.007) g.gain.setValueAtTime(0.14 * (0.25 + Math.random() * 0.75), t + x);
      g.gain.linearRampToValueAtTime(0, t + dur + 0.01);
      g.connect(out);
      nz(t, dur, 'bandpass', 2800, 0.8).connect(g);
    },
    // The snap free.
    snap(s) {
      const t = at(s);
      nz(t, 0.03, 'highpass', 1600).connect(env(t, 0.2, 0.001, 0.03));
      osc(t, 0.06, 'sine', 240, 80).connect(env(t, 0.16, 0.002, 0.06));
    },
  };
}

export function playReceipt(
  parts: ReceiptParts,
  opts: {
    ctx: AudioContext | null;
    soundOn: () => boolean;
    onState: (s: ReceiptMotionState) => void;
    onDone: () => void;
  },
): ReceiptEngine {
  const { lift, curl, cshade, tick } = parts;
  const anims: Animation[] = [];
  const A = (el: Element, kf: Keyframe[], o: KeyframeAnimationOptions) => {
    const a = el.animate(kf, o);
    anims.push(a);
    return a;
  };
  let snd: Voices | null = opts.ctx?.state === 'running' && opts.soundOn() ? voices(opts.ctx) : null;
  let stopped = false;
  let phase: ReceiptMotionState = 'printing';

  opts.onState('printing');
  if (tick)
    A(tick, [{ strokeDashoffset: 30 }, { strokeDashoffset: 0 }], {
      duration: 300,
      easing: EO,
      fill: 'backwards',
    });

  // Stepped feed: one animation, a move then a hold per step; the sounds are scheduled on the same clock.
  const n = 7;
  const mv = 110;
  const hold = 75;
  const per = mv + hold;
  const total = n * per;
  const dl = 240;
  const kf: Keyframe[] = [];
  for (let i = 0; i < n; i++) {
    const y0 = -101 * (1 - i / n);
    const y1 = -101 * (1 - (i + 1) / n);
    kf.push({ transform: `translateY(${String(y0)}%)`, offset: (i * per) / total, easing: STEP });
    kf.push({ transform: `translateY(${String(y1)}%)`, offset: (i * per + mv) / total, easing: 'linear' });
    snd?.whirr((dl + i * per) / 1000, mv / 1000);
    snd?.tick((dl + i * per + mv) / 1000);
  }
  kf.push({ transform: 'translateY(0)', offset: 1 });
  const feed = A(lift, kf, { duration: total, delay: dl, fill: 'backwards' });
  const curlA = A(
    curl,
    [{ transform: 'perspective(700px) rotateX(0)' }, { transform: 'perspective(700px) rotateX(-8deg)' }],
    { duration: total, delay: dl, easing: 'linear', fill: 'both' },
  );
  A(cshade, [{ opacity: 0 }, { opacity: 1 }], { duration: total, delay: dl, easing: 'linear', fill: 'both' });

  // The tear: a short tug against the teeth, the snap, a drop of a few px, then it rests as a card.
  function tear() {
    if (stopped || phase !== 'printing') return;
    phase = 'tearing';
    opts.onState('tearing');
    const s0 = snd ? snd.now() : 0;
    snd?.rip(s0, 0.15);
    snd?.snap(s0 + 0.15);
    const tugT = 'translateY(3px) rotate(-1.4deg)';
    const tug = A(lift, [{ transform: 'none' }, { transform: tugT }], {
      duration: 150,
      easing: EIO,
      fill: 'forwards',
    });
    tug.finished
      .then(() => {
        if (stopped) return;
        phase = 'torn';
        opts.onState('torn');
        tug.cancel();
        const settle = A(
          lift,
          [
            { transform: tugT },
            { transform: 'translateY(12px) rotate(.5deg)', offset: 0.4 },
            { transform: 'translateY(6px)' },
          ],
          { duration: 440, easing: EO },
        );
        curlA.cancel();
        A(
          curl,
          [
            { transform: 'perspective(700px) rotateX(-8deg)' },
            { transform: 'perspective(700px) rotateX(0)' },
          ],
          {
            duration: 440,
            easing: EO,
          },
        );
        A(cshade, [{ opacity: 1 }, { opacity: 0 }], { duration: 300, easing: 'ease', fill: 'forwards' });
        return settle.finished.then(() => {
          snd = null;
          opts.onDone();
        });
      })
      .catch(() => undefined);
  }

  feed.finished.then(tear).catch(() => undefined);

  return {
    skip() {
      if (phase !== 'printing') return;
      snd?.stop();
      snd = null;
      curlA.finish();
      feed.finish();
    },
    mute() {
      snd?.stop();
      snd = null;
    },
    stop() {
      stopped = true;
      snd?.stop();
      snd = null;
      for (const a of anims) a.cancel();
      anims.length = 0;
    },
  };
}
