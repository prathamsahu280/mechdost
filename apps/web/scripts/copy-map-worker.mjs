/**
 * Serves MapLibre's web worker from /vendor (decision 2026-11-01 "Map worker"). MapLibre 6 resolves its worker
 * next to its own module via import.meta.url; Next's bundler does not emit that file, so the map never loads.
 * We copy it under a versioned name (immutable caching) and point MapLibre at it with setWorkerUrl().
 * Runs before `dev` and `build`; the output folder is git-ignored.
 */
import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const pkgPath = require.resolve('maplibre-gl/package.json');
const { version } = JSON.parse(readFileSync(pkgPath, 'utf8'));
const source = join(dirname(pkgPath), 'dist', 'maplibre-gl-worker.mjs');
const outDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'vendor');
const target = `maplibre-gl-worker-${version}.mjs`;

mkdirSync(outDir, { recursive: true });
// Drop workers from older MapLibre versions so stale files never ship.
for (const file of readdirSync(outDir)) {
  if (file.startsWith('maplibre-gl-worker-') && file !== target) rmSync(join(outDir, file));
}
copyFileSync(source, join(outDir, target));
console.log(`map worker → public/vendor/${target}`);

/**
 * pdf.js for the in-app PDF viewer (decision 2026-11-30 "In-app PDF viewer"): its worker, the 14 standard fonts and
 * the image decoders (JPEG 2000, JBIG2, colour profiles) under /vendor/pdfjs-<version>/, same origin (CSP
 * worker-src / connect-src 'self'). The QuickJS scripting files are never copied: PDF scripts never run here.
 */
const pdfPkgPath = require.resolve('pdfjs-dist/package.json');
const pdfVersion = JSON.parse(readFileSync(pdfPkgPath, 'utf8')).version;
const pdfRoot = dirname(pdfPkgPath);
const pdfOut = join(outDir, `pdfjs-${pdfVersion}`);
for (const file of readdirSync(outDir)) {
  if (file.startsWith('pdfjs-') && file !== `pdfjs-${pdfVersion}`)
    rmSync(join(outDir, file), { recursive: true });
}
mkdirSync(join(pdfOut, 'standard_fonts'), { recursive: true });
mkdirSync(join(pdfOut, 'wasm'), { recursive: true });
copyFileSync(join(pdfRoot, 'build', 'pdf.worker.min.mjs'), join(pdfOut, 'pdf.worker.min.mjs'));
for (const file of readdirSync(join(pdfRoot, 'standard_fonts')))
  copyFileSync(join(pdfRoot, 'standard_fonts', file), join(pdfOut, 'standard_fonts', file));
for (const file of [
  'openjpeg.wasm',
  'jbig2.wasm',
  'qcms_bg.wasm',
  'openjpeg_nowasm_fallback.js',
  'jbig2_nowasm_fallback.js',
])
  copyFileSync(join(pdfRoot, 'wasm', file), join(pdfOut, 'wasm', file));
console.log(`pdf.js worker, fonts, decoders → public/vendor/pdfjs-${pdfVersion}/`);
