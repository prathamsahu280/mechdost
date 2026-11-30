import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';
import { USTAAD_CLIENT_EVENT_SCHEMAS } from '@mechdost/shared/ustaad/analytics';
import {
  PDF_VIEW_MAX_BYTES,
  fitScale,
  looksLikePdf,
  nextPdfZoom,
  pageAtScroll,
  pagesToDraw,
  renderRatio,
  safeDocumentOptions,
} from '@/lib/ustaad/pdf-viewer';
import { samplePdf } from '@/lib/ustaad/sample-pdf';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

// Founder 2026-11-30: "u need to have inbuilt pdf viewer too" — PDF posts open inside the network.
describe('in-app PDF viewer', () => {
  it('draws only the page on screen and its neighbours', () => {
    expect(pagesToDraw(1, 10)).toEqual([1, 2]);
    expect(pagesToDraw(5, 10)).toEqual([4, 5, 6]);
    expect(pagesToDraw(10, 10)).toEqual([9, 10]);
    expect(pagesToDraw(99, 3)).toEqual([2, 3]);
    expect(pagesToDraw(1, 0)).toEqual([]);
  });

  it('fits pages to the box, zooms in steps to 3× and caps canvas size', () => {
    expect(fitScale(595, 357)).toBeCloseTo(0.6);
    expect(fitScale(100, 900)).toBe(2);
    expect(fitScale(0, 300)).toBe(1);
    expect(nextPdfZoom(1, 1)).toBe(1.5);
    expect(nextPdfZoom(3, 1)).toBe(3);
    expect(nextPdfZoom(1, -1)).toBe(1);
    expect(nextPdfZoom(1.8, 1)).toBe(3);
    expect(renderRatio(3, 1, { width: 400, height: 560 })).toBe(3);
    // A huge page is drawn at fewer pixels instead of blowing the phone's memory (~16 MP cap).
    expect(renderRatio(3, 3, { width: 3000, height: 4000 })).toBeLessThan(1.2);
  });

  it('knows which page is on screen from the scroll position', () => {
    expect(pageAtScroll([0, 500, 1000], 0, 600)).toBe(1);
    expect(pageAtScroll([0, 500, 1000], 400, 600)).toBe(2);
    expect(pageAtScroll([0, 500, 1000], 900, 600)).toBe(3);
  });

  it('opens only real PDFs, with pdf.js scripting, XFA and remote fetches off', () => {
    expect(looksLikePdf(new TextEncoder().encode('%PDF-1.7 x'))).toBe(true);
    expect(looksLikePdf(new TextEncoder().encode('<html>'))).toBe(false);
    const o = safeDocumentOptions(new Uint8Array([1]));
    expect(o.enableXfa).toBe(false);
    expect(o.stopAtErrors).toBe(true);
    expect(o.disableAutoFetch).toBe(true);
    expect(o.useSystemFonts).toBe(false);
    expect(o).not.toHaveProperty('cMapUrl');
    expect(o).not.toHaveProperty('standardFontDataUrl');
    const own = safeDocumentOptions(new Uint8Array([1]), '/vendor/pdfjs-6.5.438/');
    expect(own.standardFontDataUrl).toBe('/vendor/pdfjs-6.5.438/standard_fonts/');
    expect(own.wasmUrl).toBe('/vendor/pdfjs-6.5.438/wasm/');
    expect(PDF_VIEW_MAX_BYTES).toBe(16 * 1024 * 1024);
  });

  it('the sample PDF of the demo is a real, readable 3-page PDF', async () => {
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const bytes = samplePdf('MechDost sample PDF', 3);
    expect(looksLikePdf(bytes)).toBe(true);
    const task = pdfjs.getDocument({ ...safeDocumentOptions(bytes) });
    const doc = await task.promise;
    expect(doc.numPages).toBe(3);
    const text = await (await doc.getPage(2)).getTextContent();
    expect(text.items.map((i) => ('str' in i ? i.str : '')).join(' ')).toContain('Page 2 of 3');
    await task.destroy();
  });

  it('the PDF card opens the viewer (pdf.js loaded only then); bytes come through the API read check', () => {
    const media = read('../src/components/ustaad/feed/post-media.tsx');
    expect(media).toContain("dynamic(() => import('./pdf-viewer')");
    expect(media).not.toMatch(/function DocChip[\s\S]*?window\.open\(r\.data\.url[\s\S]*?\n}\n/);
    const viewer = read('../src/components/ustaad/feed/pdf-viewer.tsx');
    expect(viewer).toContain("await import('pdfjs-dist')");
    expect(viewer).toContain('new Worker(`${base}pdf.worker.min.mjs`');
    expect(viewer).toContain('safeDocumentOptions(r.data, base)');
    // The build copies the worker, fonts and decoders, never the QuickJS scripting files.
    const copy = read('../scripts/copy-map-worker.mjs');
    expect(copy).toContain('pdf.worker.min.mjs');
    expect(copy).not.toContain("'quickjs-eval");
    expect(viewer).toContain('safeDocumentOptions(');
    expect(viewer).toContain('.pdfBytes(mediaId)');
    expect(viewer).toContain('showModal()');
    expect(viewer).toContain("history.pushState({ ustaadPdf: true }, '')");
    expect(viewer).toContain("t('pdfDownload')");
    const api = read('../src/lib/ustaad/social-api.ts');
    expect(api).toContain('`/ustaad/media/${enc(id)}/pdf`');
  });

  it('strings exist in both languages and the open is tracked with the page count only', () => {
    for (const b of [en, hi]) {
      const f = b.ustaad.feed;
      for (const k of [
        'pdfViewer',
        'pdfLoading',
        'pdfFailed',
        'pdfTooBig',
        'pdfDownload',
        'closePdf',
        'pdfPageOf',
        'pdfPageCount',
        'pdfPages',
        'pdfPrev',
        'pdfNext',
        'docView',
      ] as const)
        expect(f[k].length).toBeGreaterThan(0);
    }
    const schema = USTAAD_CLIENT_EVENT_SCHEMAS.ustaad_pdf_opened;
    expect(schema.safeParse({ pages: 4 }).success).toBe(true);
    expect(schema.safeParse({ pages: 4, mediaId: 'x' }).success).toBe(false);
  });
});
