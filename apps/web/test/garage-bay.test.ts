import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import en from '../../../packages/shared/src/i18n/en.json';
import hi from '../../../packages/shared/src/i18n/hi.json';

/**
 * The garage bay with real photos (2026-12-02): guards from the lead's code review and the founder's scope rulings.
 */
const bay = readFileSync(join(__dirname, '..', 'src', 'components', 'garage', 'g-bay.tsx'), 'utf8');
const css = readFileSync(join(__dirname, '..', 'src', 'app', '[locale]', 'garage', 'garage.css'), 'utf8');

describe('garage bay', () => {
  it('builds no sound and no tap-on-parts check points (founder 2026-12-02)', () => {
    expect(bay).not.toMatch(/AudioContext|g-bay-sound|bay-sound|gb-spot|PartCard/);
  });

  it('a photo that fails to load falls back to the drawing, never a broken image', () => {
    expect(bay).toMatch(/onError=\{onFailed\}/);
    expect(bay).toMatch(/setBroken\(/);
    expect(bay).toMatch(/!broken\.has\(p\.slug\)/);
  });

  it('clears its timers and the device-tilt listener when the garage closes', () => {
    expect(bay).toMatch(/window\.clearTimeout\(id\)/);
    expect(bay).toMatch(/removeEventListener\('deviceorientation', orient\.current\)/);
    // Every timer goes through `later` (kept in a ref and cleared on unmount).
    expect(bay.match(/window\.setTimeout\(/g)?.length).toBe(1);
  });

  it('counts each tap once (data-track or track(), never both)', () => {
    expect(bay).toContain('data-track="garage_tilt_toggle"');
    expect(bay).not.toContain("id: 'garage_tilt_toggle'");
    expect(bay).not.toContain('data-track="garage_bay_switch"');
  });

  it('a saved paint never remounts or replays a photo, and the roll-in starts with the lifting shutter', () => {
    // The owner's own photo (2026-12-08) keys on its own id first; a catalogue photo or drawing as before.
    expect(bay).toMatch(
      /key=\{\s*own\s*\? `\$\{v\.id\}-\$\{own\.key\}`\s*: photo\s*\? `\$\{v\.id\}-photo`\s*: `\$\{v\.id\}-\$\{String\(paintTick\)\}`\s*\}/,
    );
    expect(bay).toMatch(/if \(next\) setRolling\(next\.id\);\s+setShutter\('up'\)/);
  });

  it('the tilt answer sits inside the bay (no layout shift) and the bay names its arrow keys (en + hi)', () => {
    const rule = css.slice(css.indexOf('.gb-tilt-msg {'), css.indexOf('}', css.indexOf('.gb-tilt-msg {')));
    expect(rule).toContain('position: absolute');
    expect(bay).toContain("aria-describedby={vehicles.length > 1 ? 'gb-keys' : undefined}");
    expect((en.garage as Record<string, string>).g_bayKeys).toBeTruthy();
    expect((hi.garage as Record<string, string>).g_bayKeys).toBeTruthy();
  });
});
