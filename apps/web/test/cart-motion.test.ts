/**
 * Cart motion (founder picks 2026-12-04 1B and 2B; decision 2026-12-05): the flight's arc, the landing clock and the
 * badge rule are pure; the switches come from the shared motion registry; the flight engine stays out of every first
 * load (spec 16 budget).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { arcFrames, onScreen } from '@/lib/cart-fly';
import {
  afterLanding,
  badgeMotion,
  clearLanding,
  expectLanding,
  FLIGHT_LANDS_MS,
  landingIn,
} from '@/lib/cart-motion';

const src = (p: string) => readFileSync(join(__dirname, '..', 'src', p), 'utf8');

describe('add-to-cart arc', () => {
  const a = { x: 200, y: 600 };
  const b = { x: 1300, y: 40 };
  const frames = arcFrames(a, b);

  it('starts on the photo and ends on the cart', () => {
    expect(frames).toHaveLength(17);
    expect(frames[0]).toMatchObject({ dx: 0, dy: 0, scale: 1, opacity: 1 });
    const last = frames.at(-1);
    expect(last?.dx).toBeCloseTo(b.x - a.x, 6);
    expect(last?.dy).toBeCloseTo(b.y - a.y, 6);
    expect(last?.scale).toBeCloseTo(0.38, 6);
    expect(last?.opacity).toBe(0.6);
  });

  it('bulges upwards (above the straight line) whichever way it flies', () => {
    for (const [from, to] of [
      [a, b],
      [b, a],
      [
        { x: 900, y: 500 },
        { x: 100, y: 30 },
      ],
      [
        { x: 100, y: 300 },
        { x: 900, y: 300 },
      ],
    ] as const) {
      const f = arcFrames(from, to)[8];
      const midLineY = (from.y + to.y) / 2;
      expect(from.y + (f?.dy ?? 0)).toBeLessThan(midLineY);
    }
  });

  it('lifts mid-air (scale peaks above the straight shrink)', () => {
    const mid = frames[8];
    expect(mid?.scale).toBeGreaterThan(1 - 0.62 * 0.5);
  });

  it('flies only between boxes on screen', () => {
    expect(onScreen({ left: 10, top: 10, width: 50, height: 50 }, 390, 844)).toBe(true);
    expect(onScreen({ left: 10, top: 900, width: 50, height: 50 }, 390, 844)).toBe(false);
    expect(onScreen({ left: 10, top: -80, width: 50, height: 50 }, 390, 844)).toBe(false);
    expect(onScreen({ left: 10, top: 10, width: 0, height: 0 }, 390, 844)).toBe(false);
  });
});

describe('landing clock', () => {
  it('counts down from press + flight after the tap and stops when the flight ends', () => {
    expect(landingIn()).toBe(0);
    expectLanding();
    expect(landingIn()).toBeGreaterThan(FLIGHT_LANDS_MS - 50);
    expect(landingIn()).toBeLessThanOrEqual(FLIGHT_LANDS_MS);
    clearLanding();
    expect(landingIn()).toBe(0);
  });

  it('releases a waiting badge as soon as the flight ends, landed or dropped, not at the ceiling', () => {
    expectLanding();
    let ran = 0;
    afterLanding(() => {
      ran += 1;
    });
    expect(ran).toBe(0);
    clearLanding();
    expect(ran).toBe(1);
    clearLanding();
    expect(ran).toBe(1);
  });

  it('a cancelled wait never runs', () => {
    expectLanding();
    let ran = false;
    const cancel = afterLanding(() => {
      ran = true;
    });
    cancel();
    clearLanding();
    expect(ran).toBe(false);
  });

  it('runs on the next tick when nothing is flying', async () => {
    clearLanding();
    let ran = false;
    afterLanding(() => {
      ran = true;
    });
    await new Promise((r) => setTimeout(r, 5));
    expect(ran).toBe(true);
  });
});

describe('cart badge', () => {
  it('pops in at 0 → n, bumps on every other change, stays still at → 0', () => {
    expect(badgeMotion(0, 1)).toBe('pop');
    expect(badgeMotion(0, 3)).toBe('pop');
    expect(badgeMotion(1, 2)).toBe('bump');
    expect(badgeMotion(3, 2)).toBe('bump');
    expect(badgeMotion(2, 0)).toBeNull();
    expect(badgeMotion(2, 2)).toBeNull();
  });
});

describe('cart motion keeps first loads light', () => {
  it('the add-to-cart island reads the shared motion switch and loads the flight only on the tap', () => {
    const island = src('components/catalogue/add-to-cart-button.tsx');
    expect(island).toMatch(/motionOn\('addToCartFlight'\)/);
    expect(island).toMatch(/import\('@\/lib\/cart-fly'\)/);
    expect(island).not.toMatch(/from '@\/lib\/cart-fly'/);
    expect(island).not.toMatch(/['"]@\/demo\/motion-switches['"]/);
  });

  it('the header cart badge reads the count switch and the landing clock, never during render', () => {
    const pill = src('components/commerce/cart-pill.tsx');
    expect(pill).toMatch(/data-cart-badge/);
    expect(pill).toMatch(/motionOn\('cartCountBump'\)/);
    expect(pill).toMatch(/afterLanding\(play\)/);
    expect(pill).toMatch(/useHydrated\(\)/);
  });

  it('the header cart imports neither the flight nor the demo switch store', () => {
    const pill = src('components/commerce/cart-pill.tsx');
    expect(pill).toMatch(/data-cart-target/);
    expect(pill).not.toMatch(/['"]@\/lib\/cart-fly['"]/);
    expect(pill).not.toMatch(/['"]@\/demo\/motion-switches['"]/);
  });
});
