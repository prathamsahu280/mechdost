/**
 * In-app PDF viewer (founder 2026-11-30: "u need to have inbuilt pdf viewer too"). Pure helpers: which pages to draw,
 * how big, and the pdf.js options that keep a hostile file harmless (decision 2026-11-30 "In-app PDF viewer").
 */

/** Pages drawn around the one on screen: the visible page, one before and one after (the rest stay empty boxes). */
export function pagesToDraw(visible: number, total: number, around = 1): number[] {
  if (total < 1) return [];
  const v = Math.max(1, Math.min(total, visible));
  const out: number[] = [];
  for (let p = Math.max(1, v - around); p <= Math.min(total, v + around); p += 1) out.push(p);
  return out;
}

/** The CSS scale that makes a page as wide as the box (never wider than 2× its natural size). */
export function fitScale(pageWidth: number, boxWidth: number): number {
  if (pageWidth <= 0 || boxWidth <= 0) return 1;
  return Math.min(2, boxWidth / pageWidth);
}

/** Canvas pixels per CSS pixel: the device ratio times the zoom, capped so one page stays within ~16 MP. */
export function renderRatio(
  devicePixelRatio: number,
  zoom: number,
  cssSize: { width: number; height: number },
): number {
  const want = Math.max(1, devicePixelRatio) * Math.max(1, zoom);
  const area = Math.max(1, cssSize.width * cssSize.height);
  const cap = Math.sqrt(16_000_000 / area);
  return Math.max(0.5, Math.min(want, cap));
}

export const PDF_ZOOM_STEPS = [1, 1.5, 2, 3] as const;

export function nextPdfZoom(zoom: number, direction: 1 | -1): number {
  const i = PDF_ZOOM_STEPS.findIndex((z) => z >= zoom - 1e-6);
  const at = i < 0 ? PDF_ZOOM_STEPS.length - 1 : i;
  const next = Math.max(0, Math.min(PDF_ZOOM_STEPS.length - 1, at + direction));
  return PDF_ZOOM_STEPS[next] ?? 1;
}

/** The page whose top is closest above the middle of the scroll box (1-based). */
export function pageAtScroll(tops: readonly number[], scrollTop: number, boxHeight: number): number {
  const mid = scrollTop + boxHeight / 3;
  let page = 1;
  tops.forEach((top, i) => {
    if (top <= mid) page = i + 1;
  });
  return page;
}

/** Largest PDF the viewer opens (the API refuses above the same size; uploads are capped at 5 MB). */
export const PDF_VIEW_MAX_BYTES = 16 * 1024 * 1024;

/** A file starts with "%PDF-" or it is not opened (the API checked it at upload; this is the client's own check). */
export function looksLikePdf(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  );
}

/**
 * Where the build copies pdf.js's worker, standard fonts and image decoders (scripts/copy-map-worker.mjs): same
 * origin, versioned, so CSP worker-src / connect-src 'self' covers them.
 */
export function pdfjsAssetBase(version: string): string {
  return `/vendor/pdfjs-${version}/`;
}

/**
 * pdf.js document options for member uploads: no XFA forms, no annotation scripting (the viewer never loads the
 * scripting sandbox and the build never copies QuickJS), images capped, fonts and decoders only from our own
 * `assetBase`, errors stop the parse. pdf.js 6 has no `eval` font path any more (the CVE-2024-4367 class), so
 * `isEvalSupported` no longer exists.
 */
export function safeDocumentOptions(data: Uint8Array, assetBase?: string) {
  return {
    data,
    ...(assetBase
      ? {
          standardFontDataUrl: `${assetBase}standard_fonts/`,
          wasmUrl: `${assetBase}wasm/`,
          useWorkerFetch: true,
        }
      : {}),
    enableXfa: false,
    stopAtErrors: true,
    maxImageSize: 40_000_000,
    canvasMaxAreaInBytes: 64_000_000,
    disableAutoFetch: true,
    disableStream: true,
    useSystemFonts: false,
    isOffscreenCanvasSupported: false,
  } as const;
}
