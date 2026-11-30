'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { track } from '@/lib/analytics';
import {
  fitScale,
  looksLikePdf,
  nextPdfZoom,
  pageAtScroll,
  pagesToDraw,
  pdfjsAssetBase,
  renderRatio,
  safeDocumentOptions,
} from '@/lib/ustaad/pdf-viewer';
import { isSwipeDownClose, pinchScale } from '@/lib/ustaad/photo-viewer';
import { socialClient } from '@/lib/ustaad/social-client';
import { UstaadIcon } from '../shell/icons';
import type { PDFDocumentProxy } from 'pdfjs-dist';

type PdfDoc = PDFDocumentProxy;
type State =
  | { kind: 'loading' }
  | { kind: 'failed'; tooBig: boolean }
  | { kind: 'ready'; doc: PdfDoc; sizes: { width: number; height: number }[] };

/**
 * The in-app PDF viewer (founder 2026-11-30: "u need to have inbuilt pdf viewer too"; decision "In-app PDF viewer").
 * The bytes come through the API's member read check (never a public link) and are drawn by pdf.js in a worker from
 * this site, with scripting, XFA, remote fonts and eval off (`safeDocumentOptions`). Only the page on screen and its
 * neighbours are drawn. Phone: full screen, pages scroll, pinch or the buttons zoom (1–3×), swipe down at the top
 * closes; computer: a centred lightbox with page buttons, zoom buttons and ← / → / + / − keys. A modal `<dialog>`:
 * focus stays inside and goes back to the PDF card; closes by the X, Escape and the phone's Back button. If the file
 * cannot be drawn, the viewer says so and offers the download.
 */
export function PdfViewer({
  mediaId,
  sizeLabel,
  onClose,
}: {
  mediaId: string;
  sizeLabel: string;
  onClose: () => void;
}) {
  const t = useTranslations('ustaad.feed');
  const locale = useLocale();
  const dialog = useRef<HTMLDialogElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [boxWidth, setBoxWidth] = useState(0);
  const [said, setSaid] = useState('');
  const pushed = useRef(false);
  const closing = useRef(false);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ gap: number; zoom: number } | null>(null);
  const swipe = useRef<{ x: number; y: number } | null>(null);

  const requestClose = () => {
    if (closing.current) return;
    closing.current = true;
    if (pushed.current) {
      pushed.current = false;
      history.back();
    } else onClose();
  };

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (!d.open) d.showModal();
    history.pushState({ ustaadPdf: true }, '');
    pushed.current = true;
    const onPop = () => {
      pushed.current = false;
      onClose();
    };
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
    };
    // Opened once per mount.
  }, []);

  // Load: bytes through the API, then pdf.js (imported only now) in its own worker.
  useEffect(() => {
    const alive = { on: true };
    // A function, not the field: read after each await (the effect may have ended meanwhile).
    const ended = () => !alive.on;
    let loading: { destroy: () => Promise<void> } | null = null;
    let worker: Worker | null = null;
    void (async () => {
      const r = await (await socialClient(locale)).pdfBytes(mediaId);
      if (ended()) return;
      if (!r.ok || !looksLikePdf(r.data)) {
        setState({ kind: 'failed', tooBig: !r.ok && r.code === 'MEDIA_TOO_LARGE' });
        return;
      }
      try {
        const pdfjs = await import('pdfjs-dist');
        // The worker, fonts and decoders are files from this site (/vendor, copied at build; worker-src 'self'); no
        // script ever comes from the PDF.
        const base = pdfjsAssetBase(pdfjs.version);
        worker = new Worker(`${base}pdf.worker.min.mjs`, { type: 'module' });
        pdfjs.GlobalWorkerOptions.workerPort = worker;
        const task = pdfjs.getDocument(safeDocumentOptions(r.data, base));
        loading = task;
        const doc = await task.promise;
        const sizes: { width: number; height: number }[] = [];
        for (let i = 1; i <= doc.numPages; i += 1) {
          const v = (await doc.getPage(i)).getViewport({ scale: 1 });
          sizes.push({ width: v.width, height: v.height });
        }
        if (ended()) return;
        setState({ kind: 'ready', doc, sizes });
        setSaid(t('pdfPageOf', { n: 1, total: doc.numPages }));
        track('ustaad_pdf_opened', { pages: Math.min(doc.numPages, 1000) });
      } catch {
        if (!ended()) setState({ kind: 'failed', tooBig: false });
      }
    })();
    return () => {
      alive.on = false;
      void loading?.destroy();
      worker?.terminate();
    };
  }, [locale, mediaId, t]);

  // The width pages fit into (the scroll box minus its padding), kept in step with the screen.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      setBoxWidth(Math.min(el.clientWidth - 24, 900));
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
    };
  }, []);

  const total = state.kind === 'ready' ? state.doc.numPages : 0;
  const pageTops = () =>
    [...(scroller.current?.querySelectorAll<HTMLElement>('[data-pdf-page]') ?? [])].map((el) => el.offsetTop);
  const goPage = (n: number) => {
    if (total === 0) return;
    const target = Math.max(1, Math.min(total, n));
    const el = scroller.current?.querySelector<HTMLElement>(`[data-pdf-page="${String(target)}"]`);
    el?.scrollIntoView({ block: 'start' });
    setPage(target);
    setSaid(t('pdfPageOf', { n: target, total }));
  };
  const changeZoom = (direction: 1 | -1) => {
    setZoom((z) => nextPdfZoom(z, direction));
  };

  async function download() {
    const r = await (await socialClient(locale)).mediaUrl(mediaId, 'document');
    if (r.ok) window.open(r.data.url, '_blank', 'noopener,noreferrer');
  }
  const canShareFile =
    typeof navigator !== 'undefined' &&
    typeof navigator.canShare === 'function' &&
    typeof navigator.share === 'function';
  async function share() {
    const r = await (await socialClient(locale)).pdfBytes(mediaId);
    if (!r.ok) return;
    const file = new File([r.data.slice()], 'mechdost.pdf', { type: 'application/pdf' });
    if (navigator.canShare({ files: [file] }))
      await navigator.share({ files: [file] }).catch(() => undefined);
  }

  const onPointerDown = (e: ReactPointerEvent) => {
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const [a, b] = [...pointers.current.values()];
    if (a && b) pinch.current = { gap: Math.hypot(a.x - b.x, a.y - b.y), zoom };
    else if ((scroller.current?.scrollTop ?? 0) <= 0) swipe.current = { x: e.clientX, y: e.clientY };
  };
  const onPointerMove = (e: ReactPointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const [a, b] = [...pointers.current.values()];
    if (pinch.current && a && b)
      setZoom(pinchScale(pinch.current.zoom, pinch.current.gap, Math.hypot(a.x - b.x, a.y - b.y)));
  };
  const onPointerEnd = (e: ReactPointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size > 0) return;
    if (pinch.current) {
      pinch.current = null;
      return;
    }
    const s = swipe.current;
    swipe.current = null;
    if (s && zoom === 1 && isSwipeDownClose(e.clientX - s.x, e.clientY - s.y)) requestClose();
  };

  const round =
    'press inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-white/12 text-white aria-disabled:opacity-35 focus-visible:outline-3 focus-visible:outline-white';
  const drawn = state.kind === 'ready' ? new Set(pagesToDraw(page, total)) : new Set<number>();

  return (
    <dialog
      ref={dialog}
      aria-label={t('pdfViewer')}
      onCancel={(e) => {
        e.preventDefault();
        requestClose();
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight' || e.key === 'PageDown') goPage(page + 1);
        else if (e.key === 'ArrowLeft' || e.key === 'PageUp') goPage(page - 1);
        else if (e.key === '+' || e.key === '=') changeZoom(1);
        else if (e.key === '-') changeZoom(-1);
      }}
      className="u-viewer m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden bg-[#0b1626] p-0 text-white backdrop:bg-black/80 min-[1024px]:m-auto min-[1024px]:h-[92dvh] min-[1024px]:w-[min(960px,92vw)] min-[1024px]:rounded-2xl min-[1024px]:shadow-2xl"
    >
      <div className="grid h-full grid-cols-1 grid-rows-[auto_minmax(0,1fr)_auto]">
        <div className="flex min-w-0 items-center gap-3 border-b border-white/10 px-3 pt-[max(env(safe-area-inset-top),10px)] pb-2">
          {/* The page announcement lives in the header row: a fourth grid child took the pages' row (audit 2026-11-30). */}
          <span role="status" className="sr-only">
            {said}
          </span>
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-soft-text">
            <UstaadIcon name="doc" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-heading text-[15px] leading-6 font-extrabold">{t('pdfViewer')}</p>
            <p className="truncate text-xs leading-5 text-white/70">
              {sizeLabel}
              {total > 0 ? ` · ${t('pdfPages', { count: total })}` : ''}
            </p>
          </div>
          <button type="button" autoFocus onClick={requestClose} aria-label={t('closePdf')} className={round}>
            <UstaadIcon name="close" />
          </button>
        </div>
        <div
          ref={scroller}
          tabIndex={0}
          aria-label={t('pdfViewer')}
          onScroll={(e) => {
            if (total === 0) return;
            const p = pageAtScroll(pageTops(), e.currentTarget.scrollTop, e.currentTarget.clientHeight);
            if (p !== page) setPage(p);
          }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
          className="min-h-0 overflow-auto overscroll-contain bg-[#111f33] px-3 py-4 [touch-action:pan-x_pan-y] focus-visible:outline-3 focus-visible:-outline-offset-4 focus-visible:outline-white"
        >
          {state.kind === 'loading' ? (
            <div className="grid h-full place-items-center">
              <p className="flex items-center gap-3 text-sm text-white/80">
                <span
                  aria-hidden="true"
                  className="size-5 animate-spin rounded-full border-2 border-white/30 border-t-white motion-reduce:animate-none"
                />
                {t('pdfLoading')}
              </p>
            </div>
          ) : state.kind === 'failed' ? (
            <div role="alert" className="mx-auto grid max-w-sm gap-4 py-16 text-center">
              <p className="text-[15px]">{state.tooBig ? t('pdfTooBig') : t('pdfFailed')}</p>
              <button
                type="button"
                onClick={() => void download()}
                className="press mx-auto inline-flex min-h-12 items-center gap-2 rounded-full bg-accent px-6 font-bold text-white focus-visible:outline-3 focus-visible:outline-white"
              >
                {t('pdfDownload')}
              </button>
            </div>
          ) : (
            <ol className="mx-auto grid w-fit gap-4">
              {state.sizes.map((s, i) => {
                const n = i + 1;
                const width = Math.round(s.width * fitScale(s.width, boxWidth) * zoom);
                const height = Math.round((width * s.height) / s.width);
                return (
                  <li
                    key={n}
                    data-pdf-page={n}
                    aria-label={t('pdfPageOf', { n, total })}
                    style={{ width, height }}
                  >
                    {drawn.has(n) ? (
                      <PdfPage doc={state.doc} n={n} width={width} height={height} zoom={zoom} />
                    ) : (
                      <div aria-hidden="true" className="h-full w-full rounded-sm bg-white/90" />
                    )}
                  </li>
                );
              })}
            </ol>
          )}
        </div>
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-t border-white/10 px-3 pt-2 pb-[max(env(safe-area-inset-bottom),12px)]">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                goPage(page - 1);
              }}
              aria-disabled={page <= 1 || total === 0}
              aria-label={t('pdfPrev')}
              className={round}
            >
              <UstaadIcon name="chevronLeft" />
            </button>
            <p aria-hidden="true" className="min-w-14 text-center text-sm font-bold tabular-nums">
              {total > 0 ? t('pdfPageCount', { n: page, total }) : '–'}
            </p>
            <button
              type="button"
              onClick={() => {
                goPage(page + 1);
              }}
              aria-disabled={page >= total}
              aria-label={t('pdfNext')}
              className={round}
            >
              <UstaadIcon name="chevronRight" />
            </button>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                changeZoom(-1);
              }}
              aria-disabled={zoom <= 1}
              aria-label={t('zoomOut')}
              className={`${round} text-xl font-bold`}
            >
              −
            </button>
            <button
              type="button"
              onClick={() => {
                changeZoom(1);
              }}
              aria-disabled={zoom >= 3}
              aria-label={t('zoomIn')}
              className={`${round} text-xl font-bold`}
            >
              +
            </button>
            {canShareFile ? (
              <button type="button" onClick={() => void share()} aria-label={t('pdfShare')} className={round}>
                <UstaadIcon name="whatsapp" />
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => void download()}
              className="press inline-flex min-h-11 items-center rounded-full bg-white px-4 text-sm font-bold text-navy focus-visible:outline-3 focus-visible:outline-white"
            >
              {t('pdfDownload')}
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
}

/** One drawn page: a canvas at the screen's pixel ratio (capped), redrawn when its size or the zoom changes. */
function PdfPage({
  doc,
  n,
  width,
  height,
  zoom,
}: {
  doc: PdfDoc;
  n: number;
  width: number;
  height: number;
  zoom: number;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let task: { cancel: () => void; promise: Promise<unknown> } | null = null;
    const alive = { on: true };
    // A function, not the field: read after each await (the effect may have ended meanwhile).
    const ended = () => !alive.on;
    void (async () => {
      const page = await doc.getPage(n);
      const c = canvas.current;
      if (ended() || !c) return;
      const base = page.getViewport({ scale: 1 });
      const ratio = renderRatio(window.devicePixelRatio || 1, 1, { width, height });
      const viewport = page.getViewport({ scale: (width / base.width) * ratio });
      c.width = Math.floor(viewport.width);
      c.height = Math.floor(viewport.height);
      task = page.render({ canvas: c, viewport });
      await task.promise.catch(() => undefined);
    })();
    return () => {
      alive.on = false;
      task?.cancel();
    };
  }, [doc, n, width, height, zoom]);
  return <canvas ref={canvas} aria-hidden="true" className="h-full w-full rounded-sm bg-white shadow-lg" />;
}
