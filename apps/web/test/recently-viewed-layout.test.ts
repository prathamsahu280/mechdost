/**
 * Source guard (founder 2026-12-13): "Recently viewed" is ONE horizontal row of tiles (never a wrapping grid that
 * grows with the list), with scroll-snap, a visible themed scrollbar, items that do not shrink, and no viewport
 * breakpoint column counts (state audit 2026-12-01: columns by breakpoint overlapped in narrow columns).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const read = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
const source = read('../src/components/personalisation/recently-viewed.tsx');
const css = read('../src/app/[locale]/globals.css');

describe('Recently viewed row', () => {
  it('is a single scrolling row with snap and the visible scrollbar class', () => {
    expect(source).toContain('recent-rail');
    expect(source).toContain('flex scroll-px-3 snap-x snap-mandatory');
    expect(source).toContain('overflow-x-auto');
  });
  it('lets its section shrink inside a grid column (a wide row must never widen the page: audit 2026-12-13)', () => {
    expect(source).toContain('className="min-w-0 mt-14"');
  });
  it("is a positioned scroller, so the tiles' visually-hidden text cannot widen the page (audit 2026-12-13)", () => {
    expect(source).toContain('recent-rail relative flex');
  });
  it('has no grid of columns, so it cannot wrap into an endless list', () => {
    expect(source).not.toMatch(/grid-cols-/);
  });
  it('sizes tiles by the container: about 2.7 on a phone (a peek invites swiping), 5, then 6 (founder 2026-12-13: a little smaller), and never shrinks', () => {
    expect(source).toContain('/2.7)] shrink-0 snap-start');
    expect(source).toContain('@xl:w-[calc((100%-3rem)/5)]');
    expect(source).toContain('@3xl:w-[calc((100%-3.75rem)/6)]');
    expect(source).toContain('@container');
  });
  it('shows a themed, visible scrollbar (not hidden)', () => {
    expect(css).toMatch(/\.recent-rail\s*\{[^}]*scrollbar-width: thin/);
    expect(css).toMatch(/\.recent-rail::-webkit-scrollbar-thumb/);
    expect(source).not.toContain('no-scrollbar');
  });
  it('drifts only for a fine pointer that can hover, never on touch', () => {
    expect(source).toContain('(hover: hover) and (pointer: fine)');
    expect(source).toContain('!fine || reduced');
  });
  it('Clear is a text link in the accent-soft-text token (no border, no fill), with a 44 px target', () => {
    expect(source).toContain(
      'min-h-11 items-center rounded-button px-3 text-sm font-bold text-accent-soft-text underline-offset-4 hover:underline',
    );
  });
  it('has no Pause/Play control: the drift is a once-only intro of five seconds at most (WCAG 2.2.2 exemption)', () => {
    expect(source).not.toMatch(/labels\.(pause|play)/);
    expect(source).not.toContain('lucide-react');
    expect(source).toContain('driftDone');
    expect(source).toContain('DRIFT_STOP_EVENTS');
    expect(source).toContain('prefers-reduced-motion: reduce');
  });
  it('keeps the one drift across effect re-runs and ends it when a pointer or focus is already on the row', () => {
    expect(source).toContain('if (state.startedAt !== 0) driftDone.current = true;');
    expect(source).toContain("rail.matches(':hover')");
    expect(source).toContain("rail.matches(':focus-within')");
  });
});
