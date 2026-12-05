/**
 * Add-to-cart flight (founder pick 2026-12-04, small touch 1B "photo arc"; decision 2026-12-05). On the first add of a
 * product, a small copy of its photo lifts off the card (or the product page's photo), shrinks and arcs into the
 * header cart; the cart squashes when it lands. Loaded with `import()` on the tap, so no page pays for it up front
 * (spec 16 budget; guard `test/cart-motion.test.ts`).
 *
 * Motion rules 12 (arcs, 500 ms) and 4 (squash, 350 ms): a quadratic curve bulging upwards by 30 % of the distance,
 * scale peaking mid-air, `cubic-bezier(0.45, 0, 0.25, 1)` on the whole path. WAAPI on `transform` and `opacity` only;
 * the copy is `position: fixed`, decorative (`alt=""`, `aria-hidden`), ignores the pointer and removes itself.
 * A product without a (loaded) photo flies the round drawing of its placeholder instead. Nothing flies when neither is
 * on screen, the header cart is not on screen, or the caller's switch check said no (reduced motion, admin switch).
 */
import { clearLanding } from './cart-motion';
import { IMG_BROKEN_ATTR } from './picture-frame';

/** The copy's largest side in CSS px (a big product-page photo flies as a small copy from its middle). */
const GHOST_MAX = 88;
/** The press shows first (`--duration-tap`); `FLIGHT_LANDS_MS` in cart-motion.ts = PRESS_MS + FLIGHT_MS. */
const PRESS_MS = 90;
const FLIGHT_MS = 500;
const SQUASH_MS = 350;
const STEPS = 16;

export interface Point {
  x: number;
  y: number;
}

/** One frame of the flight: offset from the start (px), scale and opacity. */
export interface ArcFrame {
  dx: number;
  dy: number;
  scale: number;
  opacity: number;
}

/**
 * Frames of the arc from `a` to `b` (viewport px). The control point sits on the perpendicular through the midpoint,
 * on the upper side, 30 % of the distance away; scale shrinks to 0.38 with a lift of up to 25 % in the middle;
 * the copy fades to 0.6 over the last 8 %.
 */
export function arcFrames(a: Point, b: Point, steps = STEPS): ArcFrame[] {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy) || 1;
  let nx = -dy / d;
  let ny = dx / d;
  if (ny > 0) {
    nx = -nx;
    ny = -ny;
  }
  const cx = (a.x + b.x) / 2 + nx * d * 0.3;
  const cy = (a.y + b.y) / 2 + ny * d * 0.3;
  const frames: ArcFrame[] = [];
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const m = 1 - u;
    frames.push({
      dx: m * m * a.x + 2 * m * u * cx + u * u * b.x - a.x,
      dy: m * m * a.y + 2 * m * u * cy + u * u * b.y - a.y,
      scale: (1 - 0.62 * u) * (1 + 0.25 * Math.sin(Math.PI * u)),
      opacity: u > 0.92 ? 0.6 : 1,
    });
  }
  return frames;
}

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Is a box at least partly inside the viewport and not empty? */
export function onScreen(r: Box, vw: number, vh: number): boolean {
  return (
    r.width > 0 && r.height > 0 && r.left < vw && r.top < vh && r.left + r.width > 0 && r.top + r.height > 0
  );
}

/**
 * What flies: the first loaded photo on screen in the scope (the gallery's current picture, the card's photo), else
 * the round drawing of the "no photo" placeholder (the demo catalogue has no photos). Null: nothing to fly.
 */
function flightSource(
  scope: Element,
  vw: number,
  vh: number,
): { el: Element; img: HTMLImageElement | null } | null {
  for (const el of scope.querySelectorAll('img, [data-item-placeholder]')) {
    if (el instanceof HTMLImageElement) {
      if (!el.complete || el.naturalWidth === 0 || el.hasAttribute(IMG_BROKEN_ATTR)) continue;
      if (onScreen(el.getBoundingClientRect(), vw, vh)) return { el, img: el };
      continue;
    }
    const disc = el.firstElementChild;
    if (disc && onScreen(disc.getBoundingClientRect(), vw, vh)) return { el: disc, img: null };
  }
  return null;
}

/** The header cart on screen (the header is sticky, so it normally is). */
function cartTarget(vw: number, vh: number): HTMLElement | null {
  for (const el of document.querySelectorAll<HTMLElement>('[data-cart-target]')) {
    if (onScreen(el.getBoundingClientRect(), vw, vh)) return el;
  }
  return null;
}

/**
 * Plays the flight from the photo in `scope` to the header cart, leaving 90 ms after the tap at `tappedAt`
 * (`performance.now()`; the press squash shows first). Resolves when it has landed (or did not fly).
 */
export async function flyToCart(scope: Element, tappedAt: number): Promise<void> {
  try {
    await fly(scope, tappedAt);
  } finally {
    clearLanding();
  }
}

async function fly(scope: Element, tappedAt: number): Promise<void> {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  // Decided before the press wait, so a cart badge waiting for the landing is released at once when nothing flies.
  const source = flightSource(scope, vw, vh);
  const target = cartTarget(vw, vh);
  if (!source || !target || typeof target.animate !== 'function') return;
  const wait = PRESS_MS - (performance.now() - tappedAt);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  const from = source.el.getBoundingClientRect();
  const to = target.getBoundingClientRect();
  const fit = Math.min(1, GHOST_MAX / Math.max(from.width, from.height));
  const w = from.width * fit;
  const h = from.height * fit;
  const a = { x: from.left + from.width / 2, y: from.top + from.height / 2 };
  const b = { x: to.left + to.width / 2, y: to.top + to.height / 2 };

  let ghost: HTMLElement;
  if (source.img) {
    const copy = document.createElement('img');
    copy.src = source.img.currentSrc || source.img.src;
    copy.alt = '';
    copy.decoding = 'sync';
    ghost = copy;
  } else {
    // The placeholder's disc and drawing; its classes keep the colours of either theme.
    ghost = source.el.cloneNode(true) as HTMLElement;
  }
  ghost.setAttribute('aria-hidden', 'true');
  ghost.setAttribute('data-cart-ghost', '');
  Object.assign(ghost.style, {
    position: 'fixed',
    left: `${a.x - w / 2}px`,
    top: `${a.y - h / 2}px`,
    width: `${w}px`,
    height: `${h}px`,
    margin: '0',
    objectFit: 'contain',
    borderRadius: source.img ? 'var(--radius-inset)' : '9999px',
    background: 'var(--color-surface)',
    boxShadow: 'var(--shadow-float)',
    pointerEvents: 'none',
    zIndex: '60',
    willChange: 'transform',
  });
  document.body.append(ghost);
  const flight = ghost.animate(
    arcFrames(a, b).map((f) => ({
      transform: `translate(${f.dx}px, ${f.dy}px) scale(${f.scale})`,
      opacity: f.opacity,
    })),
    { duration: FLIGHT_MS, easing: 'cubic-bezier(0.45, 0, 0.25, 1)', fill: 'forwards' },
  );
  try {
    await flight.finished;
  } catch {
    // cancelled (page hidden, navigation): nothing to land
    ghost.remove();
    return;
  }
  ghost.remove();
  if (!target.isConnected) return;
  // The cart squashes as the photo lands (motion rule 4), at 35 % strength: a nudge, not a bounce.
  target.animate(
    [
      { transform: 'scale(1, 1)' },
      { transform: 'scale(1.063, 0.944)', offset: 0.25 },
      { transform: 'scale(0.979, 1.028)', offset: 0.55 },
      { transform: 'scale(1, 1)' },
    ],
    { duration: SQUASH_MS, easing: 'ease-out' },
  );
}
