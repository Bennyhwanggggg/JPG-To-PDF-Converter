import type { PDFDocumentProxy, PDFPageProxy, RenderTask } from 'pdfjs-dist';
import { getPdfJs } from '../../lib/pdfWorker';

const MAX_WEBKIT_CANVAS_PIXELS = 16_000_000;
const activeCanvasRenders = new WeakMap<HTMLCanvasElement, RenderTask>();
const canvasRenderEpoch = new WeakMap<HTMLCanvasElement, number>();

export function clampDimensionsForWebKit(
  width: number,
  height: number
): { width: number; height: number } {
  const safeW = Math.max(1, Math.round(Number.isFinite(width) ? width : 1));
  const safeH = Math.max(1, Math.round(Number.isFinite(height) ? height : 1));
  const area = safeW * safeH;
  if (area <= MAX_WEBKIT_CANVAS_PIXELS) {
    return { width: safeW, height: safeH };
  }
  const ratio = Math.sqrt(MAX_WEBKIT_CANVAS_PIXELS / area);
  return {
    width: Math.max(1, Math.floor(safeW * ratio)),
    height: Math.max(1, Math.floor(safeH * ratio)),
  };
}

export interface RenderedPageMetrics {
  pageCount: number;
  pageIndex: number;
  pageWidthPt: number;
  pageHeightPt: number;
  canvasWidth: number;
  canvasHeight: number;
  page: PDFPageProxy;
}

export async function openPdfJsDocument(pdfBytes: Uint8Array): Promise<PDFDocumentProxy> {
  const pdfjs = getPdfJs();
  const safeCopy = pdfBytes.slice();
  const task = pdfjs.getDocument({
    data: safeCopy,
    isEvalSupported: false,
    verbosity: pdfjs.VerbosityLevel?.ERRORS ?? 0,
  });
  return task.promise;
}

export function cancelCanvasPdfRender(canvas: HTMLCanvasElement | null | undefined): void {
  if (!canvas) return;
  const active = activeCanvasRenders.get(canvas);
  if (active) {
    try {
      active.cancel();
    } catch {
      // ignore cancellation race
    }
    activeCanvasRenders.delete(canvas);
  }
}

/**
 * Renders a PDF page onto an HTML `<canvas>` at crisp HiDPI resolution while strictly
 * clamping total pixel area below iOS Mobile Safari's 16,777,216-pixel WebKit ceiling
 * and serializing/cancelling overlapping `pdfjs-dist` `RenderTask`s on the same `<canvas>`.
 */
export async function renderPdfPageOntoCanvas(
  pdfDoc: PDFDocumentProxy,
  pageIndex: number,
  canvas: HTMLCanvasElement,
  desiredCssWidth = 820,
  signal?: AbortSignal
): Promise<RenderedPageMetrics> {
  const epoch = (canvasRenderEpoch.get(canvas) ?? 0) + 1;
  canvasRenderEpoch.set(canvas, epoch);

  const prevTask = activeCanvasRenders.get(canvas);
  if (prevTask) {
    try {
      prevTask.cancel();
    } catch {
      // ignore
    }
    await prevTask.promise.catch(() => {});
  }

  if (signal?.aborted || canvasRenderEpoch.get(canvas) !== epoch) {
    throw new DOMException('PDF canvas render aborted', 'AbortError');
  }

  const safeIdx = Math.max(0, Math.min(pdfDoc.numPages - 1, pageIndex));
  const page = await pdfDoc.getPage(safeIdx + 1);

  if (signal?.aborted || canvasRenderEpoch.get(canvas) !== epoch) {
    page.cleanup();
    throw new DOMException('PDF canvas render aborted', 'AbortError');
  }

  const baseViewport = page.getViewport({ scale: 1 });
  const pageWidthPt = Math.max(1, baseViewport.width);
  const pageHeightPt = Math.max(1, baseViewport.height);

  const dpr =
    typeof window !== 'undefined'
      ? Math.min(2.25, Math.max(1.5, window.devicePixelRatio || 1.75))
      : 1.75;

  const safeDesiredW = Number.isFinite(desiredCssWidth) && desiredCssWidth > 0 ? desiredCssWidth : 820;
  const targetPixelW = Math.max(760, Math.round(safeDesiredW * dpr));
  const rawScale = targetPixelW / pageWidthPt;
  const unclampedW = Math.round(pageWidthPt * rawScale);
  const unclampedH = Math.round(pageHeightPt * rawScale);
  const clamped = clampDimensionsForWebKit(unclampedW, unclampedH);
  const effectiveScale = clamped.width / pageWidthPt;

  const renderViewport = page.getViewport({ scale: effectiveScale });
  canvas.width = Math.max(1, Math.round(renderViewport.width));
  canvas.height = Math.max(1, Math.round(renderViewport.height));

  const ctx = canvas.getContext('2d', { alpha: false });
  if (ctx) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const renderTask = page.render({
      canvasContext: ctx,
      viewport: renderViewport,
    });
    activeCanvasRenders.set(canvas, renderTask);
    const onAbort = () => {
      try {
        renderTask.cancel();
      } catch {
        // ignore
      }
    };
    signal?.addEventListener('abort', onAbort, { once: true });
    try {
      await renderTask.promise;
    } finally {
      signal?.removeEventListener('abort', onAbort);
      if (activeCanvasRenders.get(canvas) === renderTask) {
        activeCanvasRenders.delete(canvas);
      }
    }
  }

  return {
    pageCount: pdfDoc.numPages,
    pageIndex: safeIdx,
    pageWidthPt,
    pageHeightPt,
    canvasWidth: canvas.width,
    canvasHeight: canvas.height,
    page,
  };
}
