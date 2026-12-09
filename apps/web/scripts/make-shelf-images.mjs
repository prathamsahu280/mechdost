// Builds the generic, brand-free "Parts for your car" shelf pictures (founder 2026-12-09) from the generated workshop-scene PNGs.
// Run: node apps/web/scripts/make-shelf-images.mjs <dir with qwen-{oil,battery,tyre}-{2w,3w,4w}-s<seed>.png>
// The scene (dark glossy workshop floor, warm rim light, navy blurred garage) is baked into the image, so nothing is
// cut out or cropped: each square picture is resized to 320 and 640 px and written as WebP and AVIF into
// public/garage/shelf as `{category}-{type}-{n}-{size}.{webp|avif}` (n = 1.. in seed order). Uses `sharp` from apps/api
// (adds no dependency to the web app). Prompts and provenance: docs/runbooks/shelf-images.md.
import { createRequire } from 'node:module';
import { readdirSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, '..', 'public', 'garage', 'shelf');
const sharp = createRequire(join(here, '..', '..', 'api', 'package.json'))('sharp');
const src = process.argv[2];
if (!src) throw new Error('usage: make-shelf-images.mjs <source dir>');

const pattern = /^qwen-(oil|battery|tyre)-([234]w)-s(\d+)\.png$/;
const files = readdirSync(src)
  .filter((f) => pattern.test(f))
  .sort((a, b) => {
    const [, ca, ta, sa] = pattern.exec(a);
    const [, cb, tb, sb] = pattern.exec(b);
    return `${ca}-${ta}`.localeCompare(`${cb}-${tb}`) || Number(sa) - Number(sb);
  });
if (files.length === 0) throw new Error('no qwen-*.png files found in the source dir');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const counts = {};

for (const f of files) {
  const [, category, type] = pattern.exec(f);
  const key = `${category}-${type}`;
  const n = (counts[key] ?? 0) + 1;
  counts[key] = n;
  for (const size of [320, 640]) {
    const image = sharp(join(src, f)).resize(size, size, { fit: 'cover' });
    await image
      .clone()
      .webp({ quality: 80, effort: 6 })
      .toFile(join(out, `${key}-${n}-${size}.webp`));
    await image
      .clone()
      .avif({ quality: 50, effort: 6 })
      .toFile(join(out, `${key}-${n}-${size}.avif`));
  }
  console.log(f, '->', `${key}-${n}`);
}
console.log('Variants per type (SHELF_VARIANTS in src/lib/garage/shelf-images.ts):', JSON.stringify(counts));
