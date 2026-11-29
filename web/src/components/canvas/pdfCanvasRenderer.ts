import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import { clampDimensionsForWebKitCanvas } from '../../lib/pdfEditAndSign';
import { getPdfJs } from '../../lib/pdfWorker';

export interface RenderedPageMetrics {
  pageCount: number;
  pageIndex: number;
  pageWidthPt: number;
  pageHeightPt: number;
  canvasWidth: number;
  canvasHeight: number;
  page: PDFPageProxy;
}

export async function openPdfJsDocument(
  pdfBytes: Uint8Array
): Promise<PDFDocumentProxy> {
  const pdfjs = getPdfJs();
  const safeCopy = pdfBytes.slice();
  const task = pdfjs.getDocument({
    data: safeCopy,
    isEvalSupported: false,
  });
  return task.promise;
}

/**
 * Renders a PDF page onto an HTML `<canvas>` at crisp HiDPI resolution while strictly
 * clamping total pixel area below iOS Mobile Safari's 16,777,216-pixel WebKit ceiling.
 */
export async function renderPdfPageOntoCanvas(
  pdfDoc: PDFDocumentProxy,
  pageIndex: number,
  canvas: HTMLCanvasElement,
  desiredCssWidth = 820
): Promise<RenderedPageMetrics> {
  const safeIdx = Math.max(0, Math.min(pdfDoc.numPages - 1, pageIndex));
  const page = await pdfDoc.getPage(safeIdx + 1);
  const baseViewport = page.getViewport({ scale: 1 });
  const pageWidthPt = Math.max(1, baseViewport.width);
  const pageHeightPt = Math.max(1, baseViewport.height);

  const dpr =
    typeof window !== 'undefined'
      ? Math.min(2.25, Math.max(1.5, window.devicePixelRatio || 1.75))
      : 1.75;

  const targetPixelW = Math.max(760, Math.round(desiredCssWidth * dpr));
  const rawScale = targetPixelW / pageWidthPt;
  const unclampedW = Math.round(pageWidthPt * rawScale);
  const unclampedH = Math.round(pageHeightPt * rawScale);
  const clamped = clampDimensionsForWebKitCanvas(unclampedW, unclampedH);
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
    await renderTask.promise;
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
