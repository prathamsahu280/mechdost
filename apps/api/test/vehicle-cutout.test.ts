/**
 * Cut-out seam (founder 2026-12-08, design § 3.3–3.4): the quality gate's codes, the alpha statistics, the bay canvas
 * normalisation (16:10, 6 % padding, ground line, contact insets) on a synthetic RGBA "vehicle", and the env switch
 * that only knows `off` today.
 */
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import {
  alphaStats,
  cutoutProviderFromEnv,
  noopCutoutProvider,
  normaliseCutout,
  qualityGate,
} from '../src/photos/cutout';

/** A transparent 1000 × 700 frame with a body (rectangle) and two "wheels" touching the same bottom row. */
async function fakeVehicle(opts: { touchEdges?: boolean; specks?: boolean } = {}) {
  const w = 1000;
  const h = 700;
  const shapes = [
    `<rect x="${opts.touchEdges ? 0 : 200}" y="${opts.touchEdges ? 0 : 250}" width="${opts.touchEdges ? 1000 : 600}" height="${opts.touchEdges ? 700 : 250}" fill="#c33"/>`,
    '<circle cx="300" cy="520" r="60" fill="#111"/>',
    '<circle cx="700" cy="520" r="60" fill="#111"/>',
  ];
  if (opts.specks)
    for (let i = 0; i < 40; i += 1)
      shapes.push(`<rect x="${String(20 + i * 24)}" y="40" width="12" height="160" fill="#333"/>`);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${String(w)}" height="${String(h)}">${shapes.join('')}</svg>`;
  return sharp(Buffer.from(svg)).ensureAlpha().png().toBuffer();
}

describe('qualityGate', () => {
  it.each([
    [{ coverageBp: 3000, mainBlobBp: 9900, edgesTouched: 0 }, true, null],
    [{ coverageBp: 300, mainBlobBp: 9900, edgesTouched: 0 }, false, 'low_coverage'],
    [{ coverageBp: 9500, mainBlobBp: 9900, edgesTouched: 0 }, false, 'low_coverage'],
    [{ coverageBp: 3000, mainBlobBp: 6000, edgesTouched: 0 }, false, 'fragmented'],
    [{ coverageBp: 3000, mainBlobBp: 9900, edgesTouched: 3 }, false, 'cut_off'],
  ] as const)('%j → ok %s (%s)', (stats, ok, reason) => {
    const r = qualityGate(stats);
    expect(r.ok).toBe(ok);
    if (!r.ok) expect(r.reason).toBe(reason);
  });
});

describe('alphaStats', () => {
  it('counts coverage, the main blob and the edges touched', () => {
    // 4 × 3 plane: a 2-pixel blob in the top-left corner (top + left) and a 1-pixel speck on the right edge.
    const a = new Uint8Array([255, 255, 0, 0, 0, 0, 0, 255, 0, 0, 0, 0]);
    expect(alphaStats(a, 4, 3)).toEqual({ coverageBp: 2500, mainBlobBp: 6667, edgesTouched: 3 });
  });
});

describe('normaliseCutout', () => {
  it('places the vehicle on the 1280 × 800 canvas with 6 % padding, measures ground and contact, passes the gate', async () => {
    const out = await normaliseCutout(await fakeVehicle());
    const meta = await sharp(out.webp).metadata();
    expect(meta).toMatchObject({ format: 'webp', width: 1280, height: 800, hasAlpha: true });
    // Standing on the bottom padding line (6 % of 800 = 48 px → ground at 752 px = 940 thousandths).
    expect(out.groundX1000).toBeGreaterThanOrEqual(935);
    expect(out.groundX1000).toBeLessThanOrEqual(942);
    // The wheels sit inside the body width: contact insets on both sides, roughly symmetric.
    expect(out.contactLBp).toBeGreaterThan(600);
    expect(Math.abs(out.contactLBp - out.contactRBp)).toBeLessThan(300);
    expect(qualityGate(out.stats)).toEqual({ ok: true });
  });

  it('a "vehicle" filling the whole photo is cut off; scattered specks are fragmented', async () => {
    // The gate runs on the provider's own frame: a mask touching every edge means the photo cut the vehicle off.
    const raw = async (png: Buffer) => sharp(png).extractChannel('alpha').raw().toBuffer();
    const full = alphaStats(await raw(await fakeVehicle({ touchEdges: true })), 1000, 700);
    expect(qualityGate(full)).toEqual({ ok: false, reason: 'cut_off' });
    expect(full.edgesTouched).toBe(4);
    const specks = alphaStats(
      await sharp(await fakeVehicle({ specks: true }))
        .extractChannel('alpha')
        .raw()
        .toBuffer(),
      1000,
      700,
    );
    expect(qualityGate(specks)).toEqual({ ok: false, reason: 'fragmented' });
  });

  it('refuses a fully transparent picture', async () => {
    const empty = await sharp({
      create: { width: 50, height: 30, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
    })
      .png()
      .toBuffer();
    await expect(normaliseCutout(empty)).rejects.toThrow(/no solid pixels/);
  });
});

describe('provider switch', () => {
  it('only "off" exists: unknown values stay off, nothing is enabled', () => {
    expect(noopCutoutProvider).toMatchObject({ id: 'off', enabled: false });
    expect(cutoutProviderFromEnv(undefined).enabled).toBe(false);
    expect(cutoutProviderFromEnv('cf_bria').id).toBe('off');
  });
});
