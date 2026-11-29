import JSZip from 'jszip';
import {
  PDFDocument,
  type PDFFont,
  StandardFonts,
  clip,
  closePath,
  degrees,
  endPath,
  lineTo,
  moveTo,
  popGraphicsState,
  pushGraphicsState,
  rgb,
} from 'pdf-lib';
import type {
  DpiPreset,
  ImageExportFormat,
  ImageFitMode,
  MarginPreset,
  PageNumberFormat,
  PageOrientation,
  PageSizePreset,
  PdfExportSettings,
  RenderedImageOutput,
  RotationAngle,
  SplitOutputFile,
  SplitSettings,
  StudioDocument,
  StudioPageItem,
} from '../types/studio';
import { encodeRgbaToBmp } from './bmpCodec';
import { StudioFileError, translatePdfError } from './errors';
import {
  bytesToDataUrl,
  canvasToEncodedBytes,
  parseHexColor,
  prepareImageForPdfEmbed,
  releaseCanvasMemory,
} from './imageCodecs';
import {
  buildBurstGroups,
  buildEveryNGroups,
  parseSplitRangeGroups,
} from './pageRanges';
import { getPdfJs } from './pdfWorker';
import { encodeRgbaToPngFallback } from './pngFallback';

export const PAGE_SIZE_POINTS: Record<Exclude<PageSizePreset, 'fit'>, [number, number]> = {
  a4: [595.28, 841.89],
  letter: [612, 792],
  legal: [612, 1008],
};

export const MARGIN_POINTS: Record<MarginPreset, number> = {
  none: 0,
  small: 20,
  medium: 36,
  large: 56,
};

export const MAX_CANVAS_PIXELS = 16_777_216; // 4096 * 4096 browser-safe pixel budget
export const MAX_CANVAS_SIDE = 8192;

export interface PagePlacementBox {
  pageWidth: number;
  pageHeight: number;
  drawX: number;
  drawY: number;
  drawWidth: number;
  drawHeight: number;
  clipX: number;
  clipY: number;
  clipWidth: number;
  clipHeight: number;
  needsClip: boolean;
}

export function dpiToScale(dpi: DpiPreset): number {
  return dpi / 72;
}

/**
 * Clamps a requested `pdfjs` render scale so the resulting canvas never exceeds
 * `MAX_CANVAS_PIXELS` (16,777,216 px) or `MAX_CANVAS_SIDE` (8,192 px) on oversized CAD/poster PDFs.
 */
export function clampCanvasViewportScale(
  baseWidth: number,
  baseHeight: number,
  requestedScale: number,
  maxPixels: number = MAX_CANVAS_PIXELS,
  maxSide: number = MAX_CANVAS_SIDE,
): number {
  const safeW = Math.max(1, baseWidth);
  const safeH = Math.max(1, baseHeight);
  let scale = Math.max(0.05, requestedScale);

  const sideLimitScale = Math.min(maxSide / safeW, maxSide / safeH);
  if (scale > sideLimitScale) {
    scale = sideLimitScale;
  }

  const totalPixels = safeW * scale * (safeH * scale);
  if (totalPixels > maxPixels) {
    const areaScale = Math.sqrt(maxPixels / (safeW * safeH));
    scale = Math.min(scale, areaScale);
  }

  return scale;
}

export function getExportExtension(format: ImageExportFormat): string {
  switch (format) {
    case 'jpeg':
      return 'jpg';
    case 'png':
      return 'png';
    case 'webp':
      return 'webp';
    case 'bmp':
      return 'bmp';
  }
}

export function getExportMimeType(format: ImageExportFormat): string {
  switch (format) {
    case 'jpeg':
      return 'image/jpeg';
    case 'png':
      return 'image/png';
    case 'webp':
      return 'image/webp';
    case 'bmp':
      return 'image/bmp';
  }
}

export function sanitizeFilenameStem(name: string, fallback = 'document'): string {
  const withoutExt = name.replace(/\.[a-zA-Z0-9]{1,6}$/, '');
  const cleaned = withoutExt
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || fallback;
}

export function formatPageNumberLabel(
  pageNumber: number,
  totalPages: number,
  format: PageNumberFormat,
): string {
  switch (format) {
    case 'n':
      return `${pageNumber}`;
    case 'page-n':
      return `Page ${pageNumber}`;
    case 'n-of-total':
      return `${pageNumber} / ${totalPages}`;
  }
}

const SYMBOL_TRANSLITERATIONS: Record<string, string> = {
  '✓': 'OK',
  '✔': 'OK',
  '✗': 'X',
  '✘': 'X',
  '→': '->',
  '←': '<-',
  '↔': '<->',
  '⇒': '=>',
  '−': '-',
  '–': '-',
  '—': '--',
  '\u00a0': ' ',
};

/**
 * Filters and transliterates arbitrary Unicode text so it encodes safely in a `pdf-lib`
 * standard `WinAnsi` font without throwing `WinAnsi cannot encode "..."` on emojis, symbols, or CJK text.
 */
export function sanitizeTextForPdfFont(text: string, font: PDFFont): string {
  const supported = new Set<number>(font.getCharacterSet());
  let out = '';

  for (const ch of text) {
    const cp = ch.codePointAt(0);
    if (cp !== undefined && supported.has(cp)) {
      out += ch;
      continue;
    }

    const mapped = SYMBOL_TRANSLITERATIONS[ch];
    if (mapped) {
      for (const mCh of mapped) {
        const mCp = mCh.codePointAt(0);
        if (mCp !== undefined && supported.has(mCp)) {
          out += mCh;
        }
      }
      continue;
    }

    // Attempt NFKD base-character decomposition (e.g. accented Latin characters)
    const decomposed = ch.normalize('NFKD');
    let keptAny = false;
    for (const dCh of decomposed) {
      const dCp = dCh.codePointAt(0);
      if (dCp !== undefined && supported.has(dCp)) {
        out += dCh;
        keptAny = true;
      }
    }
    if (!keptAny && supported.has(0x3f)) {
      out += '?';
    }
  }

  return out.replace(/\s+/g, ' ').trim();
}

/**
 * Computes exact PDF page dimensions and image draw/clip coordinates in PDF points.
 */
export function computePageAndImageBox(params: {
  imageWidth: number;
  imageHeight: number;
  pageSize: PageSizePreset;
  orientation: PageOrientation;
  margin: MarginPreset;
  imageFit: ImageFitMode;
}): PagePlacementBox {
  const imgW = Math.max(1, params.imageWidth);
  const imgH = Math.max(1, params.imageHeight);
  const marginPt = MARGIN_POINTS[params.margin];

  if (params.pageSize === 'fit') {
    const pageWidth = imgW + marginPt * 2;
    const pageHeight = imgH + marginPt * 2;
    return {
      pageWidth,
      pageHeight,
      drawX: marginPt,
      drawY: marginPt,
      drawWidth: imgW,
      drawHeight: imgH,
      clipX: marginPt,
      clipY: marginPt,
      clipWidth: imgW,
      clipHeight: imgH,
      needsClip: false,
    };
  }

  const [baseShort, baseLong] = PAGE_SIZE_POINTS[params.pageSize];
  const resolvedOrientation =
    params.orientation === 'auto'
      ? imgW > imgH
        ? 'landscape'
        : 'portrait'
      : params.orientation;

  const pageWidth = resolvedOrientation === 'landscape' ? baseLong : baseShort;
  const pageHeight = resolvedOrientation === 'landscape' ? baseShort : baseLong;

  const maxMargin = Math.min(pageWidth, pageHeight) * 0.35;
  const safeMargin = Math.min(marginPt, maxMargin);
  const contentWidth = Math.max(10, pageWidth - safeMargin * 2);
  const contentHeight = Math.max(10, pageHeight - safeMargin * 2);

  if (params.imageFit === 'stretch') {
    return {
      pageWidth,
      pageHeight,
      drawX: safeMargin,
      drawY: safeMargin,
      drawWidth: contentWidth,
      drawHeight: contentHeight,
      clipX: safeMargin,
      clipY: safeMargin,
      clipWidth: contentWidth,
      clipHeight: contentHeight,
      needsClip: false,
    };
  }

  const scaleX = contentWidth / imgW;
  const scaleY = contentHeight / imgH;
  const scale =
    params.imageFit === 'cover' ? Math.max(scaleX, scaleY) : Math.min(scaleX, scaleY);

  const drawWidth = imgW * scale;
  const drawHeight = imgH * scale;
  const drawX = safeMargin + (contentWidth - drawWidth) / 2;
  const drawY = safeMargin + (contentHeight - drawHeight) / 2;

  return {
    pageWidth,
    pageHeight,
    drawX,
    drawY,
    drawWidth,
    drawHeight,
    clipX: safeMargin,
    clipY: safeMargin,
    clipWidth: contentWidth,
    clipHeight: contentHeight,
    needsClip: params.imageFit === 'cover',
  };
}

function hasUsableBrowserCanvas(): boolean {
  if (typeof document === 'undefined') return false;
  if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent)) return false;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;
    const url = canvas.toDataURL('image/png');
    return url.startsWith('data:image/png;base64,') && url.length > 30;
  } catch {
    return false;
  }
}

function makeSvgPagePlaceholder(pageNum: number, width: number, height: number): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(width)}" height="${Math.round(height)}" viewBox="0 0 200 280"><rect width="200" height="280" fill="#f8fafc" stroke="#cbd5e1" stroke-width="4"/><text x="100" y="135" text-anchor="middle" font-family="sans-serif" font-size="22" fill="#334155">PDF Page ${pageNum}</text><text x="100" y="168" text-anchor="middle" font-family="sans-serif" font-size="12" fill="#64748b">${Math.round(width)} × ${Math.round(height)} pt</text></svg>`;
  return bytesToDataUrl(new TextEncoder().encode(svg), 'image/svg+xml');
}

export interface InspectedPdfPage {
  pageIndex: number;
  width: number;
  height: number;
  thumbnailUrl: string;
}

/**
 * Inspects a PDF file, validates encryption/corruption with friendly errors,
 * and renders page thumbnails via the local `pdfjs-dist` worker with guaranteed cleanup.
 */
export async function inspectPdfDocument(
  bytes: Uint8Array,
  filename = 'document.pdf',
  onProgress?: (done: number, total: number) => void,
): Promise<InspectedPdfPage[]> {
  let pdfLibDoc: PDFDocument;
  try {
    pdfLibDoc = await PDFDocument.load(bytes);
    if (pdfLibDoc.isEncrypted) {
      throw new StudioFileError(
        'encrypted-pdf',
        filename,
        `${filename} is password-protected. Please unlock or decrypt it before uploading.`,
      );
    }
  } catch (err) {
    throw translatePdfError(err, filename);
  }

  const pageCount = pdfLibDoc.getPageCount();
  if (pageCount === 0) {
    throw translatePdfError(new Error('PDF contains 0 pages.'), filename);
  }

  const canRenderCanvas = hasUsableBrowserCanvas();
  if (!canRenderCanvas) {
    return Array.from({ length: pageCount }, (_, i) => {
      const page = pdfLibDoc.getPage(i);
      const { width, height } = page.getSize();
      const rot = ((page.getRotation().angle % 360) + 360) % 360;
      const w = rot === 90 || rot === 270 ? height : width;
      const h = rot === 90 || rot === 270 ? width : height;
      onProgress?.(i + 1, pageCount);
      return {
        pageIndex: i,
        width: w,
        height: h,
        thumbnailUrl: makeSvgPagePlaceholder(i + 1, w, h),
      };
    });
  }

  const pdfjs = getPdfJs();
  const loadingTask = pdfjs.getDocument({ data: bytes.slice() });
  let pdfJsDoc: Awaited<typeof loadingTask.promise> | null = null;

  try {
    pdfJsDoc = await loadingTask.promise;
    const pages: InspectedPdfPage[] = [];

    for (let i = 0; i < pageCount; i++) {
      const pdfPage = await pdfJsDoc.getPage(i + 1);
      const baseViewport = pdfPage.getViewport({ scale: 1 });
      const maxDim = Math.max(baseViewport.width, baseViewport.height, 1);
      const desiredScale = Math.min(1.5, Math.max(0.45, 360 / maxDim));
      const safeScale = clampCanvasViewportScale(
        baseViewport.width,
        baseViewport.height,
        desiredScale,
      );
      const viewport = pdfPage.getViewport({ scale: safeScale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      try {
        const ctx = canvas.getContext('2d')!;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        await pdfPage.render({
          canvasContext: ctx,
          viewport,
        }).promise;

        pages.push({
          pageIndex: i,
          width: Math.round(baseViewport.width * 100) / 100,
          height: Math.round(baseViewport.height * 100) / 100,
          thumbnailUrl: canvas.toDataURL('image/webp', 0.85),
        });
      } finally {
        releaseCanvasMemory(canvas);
        pdfPage.cleanup();
      }
      onProgress?.(i + 1, pageCount);
    }

    return pages;
  } catch (err) {
    throw translatePdfError(err, filename);
  } finally {
    if (pdfJsDoc) {
      await pdfJsDoc.destroy();
    }
    await loadingTask.destroy();
  }
}

/**
 * Renders a high-resolution preview data URL for the Lightbox Inspector modal,
 * enforcing canvas pixel limits and guaranteed `PDFDocumentProxy` cleanup.
 */
export async function renderHighResPdfPreview(
  rawBytes: Uint8Array,
  pageIndex: number,
  extraRotation: RotationAngle = 0,
  filename = 'document.pdf',
): Promise<string> {
  if (!hasUsableBrowserCanvas()) {
    return makeSvgPagePlaceholder(pageIndex + 1, 595, 842);
  }
  const pdfjs = getPdfJs();
  const loadingTask = pdfjs.getDocument({ data: rawBytes.slice() });
  let pdfJsDoc: Awaited<typeof loadingTask.promise> | null = null;

  try {
    pdfJsDoc = await loadingTask.promise;
    const page = await pdfJsDoc.getPage(pageIndex + 1);
    const totalRot = (page.rotate + extraRotation) % 360;
    const baseVp = page.getViewport({ scale: 1, rotation: totalRot });
    const desiredScale = Math.min(
      2.6,
      Math.max(1.2, 1400 / Math.max(baseVp.width, baseVp.height, 1)),
    );
    const safeScale = clampCanvasViewportScale(baseVp.width, baseVp.height, desiredScale);
    const viewport = page.getViewport({
      scale: safeScale,
      rotation: totalRot,
    });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));
    try {
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport }).promise;
      return canvas.toDataURL('image/png');
    } finally {
      releaseCanvasMemory(canvas);
      page.cleanup();
    }
  } catch (err) {
    throw translatePdfError(err, filename);
  } finally {
    if (pdfJsDoc) {
      await pdfJsDoc.destroy();
    }
    await loadingTask.destroy();
  }
}

/**
 * Builds a single PDF from any sequence of PDF pages, images, and blank pages,
 * applying layout settings, rotations, background colors, watermarks, page numbers, and metadata.
 */
export async function buildPdfFromPages(params: {
  pages: StudioPageItem[];
  documentsById: Map<string, StudioDocument>;
  settings: PdfExportSettings;
  onProgress?: (done: number, total: number) => void;
}): Promise<Uint8Array> {
  const { pages, documentsById, settings, onProgress } = params;
  if (pages.length === 0) {
    throw new Error('Add at least one page or image before exporting a PDF.');
  }

  const outPdf = await PDFDocument.create();
  const loadedSourcePdfs = new Map<string, PDFDocument>();
  const [bgR, bgG, bgB] = parseHexColor(settings.backgroundColor);
  const bgPdfColor = rgb(bgR / 255, bgG / 255, bgB / 255);

  for (let i = 0; i < pages.length; i++) {
    const item = pages[i];

    if (item.kind === 'pdf-page') {
      const doc = documentsById.get(item.docId);
      if (!doc) {
        throw new Error(`Missing source PDF document for "${item.docName}".`);
      }
      let srcPdf = loadedSourcePdfs.get(doc.id);
      if (!srcPdf) {
        try {
          srcPdf = await PDFDocument.load(doc.rawBytes);
        } catch (err) {
          throw translatePdfError(err, doc.name);
        }
        loadedSourcePdfs.set(doc.id, srcPdf);
      }
      const [copiedPage] = await outPdf.copyPages(srcPdf, [item.sourcePageIndex]);
      if (item.rotation !== 0) {
        const currentAngle = copiedPage.getRotation().angle;
        copiedPage.setRotation(degrees((currentAngle + item.rotation) % 360));
      }
      outPdf.addPage(copiedPage);
    } else if (item.kind === 'blank') {
      const presetKey = settings.pageSize === 'fit' ? 'a4' : settings.pageSize;
      const [baseShort, baseLong] = PAGE_SIZE_POINTS[presetKey];
      const isLandscape =
        settings.orientation === 'landscape' || item.rotation === 90 || item.rotation === 270;
      const w = isLandscape ? baseLong : baseShort;
      const h = isLandscape ? baseShort : baseLong;
      const blankPage = outPdf.addPage([w, h]);
      blankPage.drawRectangle({
        x: 0,
        y: 0,
        width: w,
        height: h,
        color: bgPdfColor,
      });
    } else if (item.kind === 'image') {
      const doc = documentsById.get(item.docId);
      if (!doc) {
        throw new Error(`Missing source image document for "${item.docName}".`);
      }

      let rgbaForEmbed = item.rgba;
      if (!rgbaForEmbed && hasUsableBrowserCanvas() && item.previewUrl) {
        try {
          const resp = await fetch(item.previewUrl);
          const blob = await resp.blob();
          const bmp = await createImageBitmap(blob);
          const c = document.createElement('canvas');
          c.width = bmp.width;
          c.height = bmp.height;
          try {
            const ctx = c.getContext('2d')!;
            ctx.drawImage(bmp, 0, 0);
            rgbaForEmbed = new Uint8Array(ctx.getImageData(0, 0, c.width, c.height).data);
          } finally {
            releaseCanvasMemory(c);
            bmp.close();
          }
        } catch {
          rgbaForEmbed = undefined;
        }
      }

      const prepared = await prepareImageForPdfEmbed({
        rawBytes: doc.rawBytes,
        normalizedPngBytes: item.normalizedImageBytes,
        rgba: rgbaForEmbed,
        width: item.width,
        height: item.height,
        rotation: item.rotation,
        backgroundColor: settings.backgroundColor,
        jpegQuality: settings.jpegQuality,
        compressImages: settings.compressImages,
        hasAlpha: item.hasAlpha,
        exifOrientation: item.exifOrientation,
      });

      const embeddedImg =
        prepared.embedKind === 'jpg'
          ? await outPdf.embedJpg(prepared.bytes)
          : await outPdf.embedPng(prepared.bytes);

      const rotationHandledInPixels = Boolean(rgbaForEmbed);
      const effectiveImgWidth =
        !rotationHandledInPixels && (item.rotation === 90 || item.rotation === 270)
          ? embeddedImg.height
          : embeddedImg.width;
      const effectiveImgHeight =
        !rotationHandledInPixels && (item.rotation === 90 || item.rotation === 270)
          ? embeddedImg.width
          : embeddedImg.height;

      const box = computePageAndImageBox({
        imageWidth: effectiveImgWidth,
        imageHeight: effectiveImgHeight,
        pageSize: settings.pageSize,
        orientation: settings.orientation,
        margin: settings.margin,
        imageFit: settings.imageFit,
      });

      const pdfPage = outPdf.addPage([box.pageWidth, box.pageHeight]);
      pdfPage.drawRectangle({
        x: 0,
        y: 0,
        width: box.pageWidth,
        height: box.pageHeight,
        color: bgPdfColor,
      });

      if (box.needsClip) {
        pdfPage.pushOperators(
          pushGraphicsState(),
          moveTo(box.clipX, box.clipY),
          lineTo(box.clipX + box.clipWidth, box.clipY),
          lineTo(box.clipX + box.clipWidth, box.clipY + box.clipHeight),
          lineTo(box.clipX, box.clipY + box.clipHeight),
          closePath(),
          clip(),
          endPath(),
        );
      }

      pdfPage.drawImage(embeddedImg, {
        x: box.drawX,
        y: box.drawY,
        width: box.drawWidth,
        height: box.drawHeight,
      });

      if (!rotationHandledInPixels && item.rotation !== 0) {
        pdfPage.setRotation(degrees(item.rotation));
      }

      if (box.needsClip) {
        pdfPage.pushOperators(popGraphicsState());
      }
    }

    onProgress?.(i + 1, pages.length);
  }

  const totalOutPages = outPdf.getPageCount();
  const hasPageNumbers = settings.pageNumberPosition !== 'none';
  const watermarkText = settings.watermarkText.trim();
  const hasWatermark = watermarkText.length > 0;

  if (hasPageNumbers || hasWatermark) {
    const regularFont = hasPageNumbers
      ? await outPdf.embedFont(StandardFonts.Helvetica)
      : null;
    const boldFont = hasWatermark
      ? await outPdf.embedFont(StandardFonts.HelveticaBold)
      : null;

    const luminance = (0.299 * bgR + 0.587 * bgG + 0.114 * bgB) / 255;
    const textInk = luminance < 0.45 ? rgb(0.92, 0.94, 0.97) : rgb(0.2, 0.24, 0.3);

    for (let idx = 0; idx < totalOutPages; idx++) {
      const page = outPdf.getPage(idx);
      const { width, height } = page.getSize();

      if (hasWatermark && boldFont) {
        const safeWatermark = sanitizeTextForPdfFont(watermarkText, boldFont);
        if (safeWatermark.length > 0) {
          const minSide = Math.min(width, height);
          const wmSize = Math.max(18, Math.min(68, minSide * 0.085));
          const textWidth = boldFont.widthOfTextAtSize(safeWatermark, wmSize);
          const angleRad = (35 * Math.PI) / 180;
          const x = width / 2 - (textWidth * Math.cos(angleRad)) / 2;
          const y = height / 2 - (textWidth * Math.sin(angleRad)) / 2;
          page.drawText(safeWatermark, {
            x,
            y,
            size: wmSize,
            font: boldFont,
            color: rgb(0.35, 0.38, 0.46),
            opacity: Math.max(0.04, Math.min(0.75, settings.watermarkOpacity)),
            rotate: degrees(35),
          });
        }
      }

      if (hasPageNumbers && regularFont) {
        const rawLabel = formatPageNumberLabel(idx + 1, totalOutPages, settings.pageNumberFormat);
        const label = sanitizeTextForPdfFont(rawLabel, regularFont);
        const fontSize = 10;
        const labelWidth = regularFont.widthOfTextAtSize(label, fontSize);
        const pad = 22;
        let x = (width - labelWidth) / 2;
        let y = 18;
        if (settings.pageNumberPosition === 'bottom-right') {
          x = Math.max(12, width - labelWidth - pad);
          y = 18;
        } else if (settings.pageNumberPosition === 'top-right') {
          x = Math.max(12, width - labelWidth - pad);
          y = Math.max(12, height - fontSize - 18);
        }
        page.drawText(label, {
          x,
          y,
          size: fontSize,
          font: regularFont,
          color: textInk,
        });
      }
    }
  }

  if (settings.title.trim()) {
    outPdf.setTitle(settings.title.trim());
  }
  if (settings.author.trim()) {
    outPdf.setAuthor(settings.author.trim());
  }
  outPdf.setCreator('JPG-To-PDF Interactive Web Studio');
  outPdf.setProducer('JPG-To-PDF Web Studio (100% Client-Side)');
  const now = new Date();
  outPdf.setCreationDate(now);
  outPdf.setModificationDate(now);

  return outPdf.save();
}

/**
 * Renders selected workspace pages into raster images (PNG, JPG, WebP, BMP) at 72 / 150 / 300 DPI,
 * clamping oversized poster/CAD dimensions to safe browser canvas limits and cleaning up worker handles.
 */
export async function exportPagesToImages(params: {
  pages: StudioPageItem[];
  documentsById: Map<string, StudioDocument>;
  format: ImageExportFormat;
  dpi: DpiPreset;
  quality: number;
  onProgress?: (done: number, total: number) => void;
}): Promise<RenderedImageOutput[]> {
  const { pages, documentsById, format, dpi, quality, onProgress } = params;
  if (pages.length === 0) {
    throw new Error('Select at least one page to export as an image.');
  }

  const requestedScale = dpiToScale(dpi);
  const ext = getExportExtension(format);
  const mimeType = getExportMimeType(format);
  const canRenderCanvas = hasUsableBrowserCanvas();
  const outputs: RenderedImageOutput[] = [];

  const pdfjs = getPdfJs();
  const openedPdfTasks = new Map<
    string,
    {
      task: ReturnType<typeof pdfjs.getDocument>;
      doc: Awaited<ReturnType<typeof pdfjs.getDocument>['promise']>;
    }
  >();

  try {
    for (let i = 0; i < pages.length; i++) {
      const item = pages[i];
      const stem = sanitizeFilenameStem(item.docName, 'page');
      const padPage = String(i + 1).padStart(Math.max(2, String(pages.length).length), '0');
      const filename = `${stem}_page-${padPage}_${dpi}dpi.${ext}`;

      if (!canRenderCanvas) {
        const safeScale = clampCanvasViewportScale(item.width, item.height, requestedScale);
        const outW = Math.max(1, Math.round(item.width * safeScale));
        const outH = Math.max(1, Math.round(item.height * safeScale));
        const cappedW = Math.min(outW, 32);
        const cappedH = Math.min(outH, 32);
        const rgba = new Uint8Array(cappedW * cappedH * 4).fill(255);
        const bytes =
          format === 'bmp'
            ? encodeRgbaToBmp(rgba, cappedW, cappedH)
            : encodeRgbaToPngFallback(rgba, cappedW, cappedH);
        outputs.push({
          id: `${item.id}_${format}_${dpi}`,
          filename,
          format,
          mimeType,
          width: outW,
          height: outH,
          dpi,
          sizeBytes: bytes.byteLength,
          bytes,
          previewUrl: bytesToDataUrl(bytes, mimeType),
          pageNumber: i + 1,
          sourceDocName: item.docName,
        });
        onProgress?.(i + 1, pages.length);
        continue;
      }

      const canvas = document.createElement('canvas');
      if (item.kind === 'pdf-page') {
        const doc = documentsById.get(item.docId);
        if (!doc) {
          throw new Error(`Missing source PDF for "${item.docName}".`);
        }
        let handle = openedPdfTasks.get(doc.id);
        if (!handle) {
          const task = pdfjs.getDocument({ data: doc.rawBytes.slice() });
          try {
            const loaded = await task.promise;
            handle = { task, doc: loaded };
            openedPdfTasks.set(doc.id, handle);
          } catch (err) {
            await task.destroy();
            throw translatePdfError(err, doc.name);
          }
        }
        const pdfPage = await handle.doc.getPage(item.sourcePageIndex + 1);
        const totalRot = (pdfPage.rotate + item.rotation) % 360;
        const baseVp = pdfPage.getViewport({ scale: 1, rotation: totalRot });
        const safeScale = clampCanvasViewportScale(baseVp.width, baseVp.height, requestedScale);
        const viewport = pdfPage.getViewport({
          scale: safeScale,
          rotation: totalRot,
        });
        canvas.width = Math.max(1, Math.round(viewport.width));
        canvas.height = Math.max(1, Math.round(viewport.height));
        const ctx = canvas.getContext('2d')!;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await pdfPage.render({ canvasContext: ctx, viewport }).promise;
        pdfPage.cleanup();
      } else if (item.kind === 'image') {
        const resp = await fetch(item.previewUrl || item.thumbnailUrl);
        const blob = await resp.blob();
        const bmp = await createImageBitmap(blob);
        const rotSwap = item.rotation === 90 || item.rotation === 270;
        const baseW = rotSwap ? bmp.height : bmp.width;
        const baseH = rotSwap ? bmp.width : bmp.height;
        const safeScale = clampCanvasViewportScale(baseW, baseH, dpi / 150);
        canvas.width = Math.max(1, Math.round(baseW * safeScale));
        canvas.height = Math.max(1, Math.round(baseH * safeScale));
        const ctx = canvas.getContext('2d')!;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.save();
        ctx.translate(canvas.width / 2, canvas.height / 2);
        ctx.rotate((item.rotation * Math.PI) / 180);
        const drawW = rotSwap ? canvas.height : canvas.width;
        const drawH = rotSwap ? canvas.width : canvas.height;
        ctx.drawImage(bmp, -drawW / 2, -drawH / 2, drawW, drawH);
        ctx.restore();
        bmp.close();
      } else {
        const safeScale = clampCanvasViewportScale(595.28, 841.89, requestedScale);
        canvas.width = Math.round(595.28 * safeScale);
        canvas.height = Math.round(841.89 * safeScale);
        const ctx = canvas.getContext('2d')!;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }

      const outWidth = canvas.width;
      const outHeight = canvas.height;
      let encodedBytes: Uint8Array;
      let previewUrl: string;
      try {
        encodedBytes = await canvasToEncodedBytes(canvas, format, quality, '#ffffff');
        previewUrl =
          format === 'bmp'
            ? canvas.toDataURL('image/png')
            : bytesToDataUrl(encodedBytes, mimeType);
      } finally {
        releaseCanvasMemory(canvas);
      }

      outputs.push({
        id: `${item.id}_${format}_${dpi}_${i}`,
        filename,
        format,
        mimeType,
        width: outWidth,
        height: outHeight,
        dpi,
        sizeBytes: encodedBytes.byteLength,
        bytes: encodedBytes,
        previewUrl,
        pageNumber: i + 1,
        sourceDocName: item.docName,
      });

      onProgress?.(i + 1, pages.length);
    }
  } finally {
    for (const handle of openedPdfTasks.values()) {
      await handle.doc.destroy();
      await handle.task.destroy();
    }
  }

  return outputs;
}

/**
 * Packages multiple rendered images or split PDFs into a single `.zip` archive via `jszip`.
 */
export async function bundleFilesAsZip(
  files: Array<{ filename: string; bytes: Uint8Array }>,
): Promise<Uint8Array> {
  const zip = new JSZip();
  const usedNames = new Set<string>();

  for (const file of files) {
    let uniqueName = file.filename;
    let suffix = 2;
    while (usedNames.has(uniqueName)) {
      const dotIdx = file.filename.lastIndexOf('.');
      uniqueName =
        dotIdx > 0
          ? `${file.filename.slice(0, dotIdx)}_${suffix}${file.filename.slice(dotIdx)}`
          : `${file.filename}_${suffix}`;
      suffix++;
    }
    usedNames.add(uniqueName);
    zip.file(uniqueName, file.bytes);
  }

  return zip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
}

/**
 * Splits or extracts pages from the workspace according to `SplitSettings`.
 */
export async function splitWorkspacePages(params: {
  pages: StudioPageItem[];
  documentsById: Map<string, StudioDocument>;
  splitSettings: SplitSettings;
  defaultPdfSettings: PdfExportSettings;
  onProgress?: (done: number, total: number) => void;
}): Promise<{ outputs: SplitOutputFile[]; zipBytes?: Uint8Array }> {
  const { pages, documentsById, splitSettings, defaultPdfSettings, onProgress } = params;
  if (pages.length === 0) {
    throw new Error('Load a PDF first before splitting or extracting pages.');
  }

  const prefix = sanitizeFilenameStem(
    splitSettings.outputPrefix || pages[0]?.docName || 'split',
    'split',
  );

  let groups: Array<{ label: string; indices: number[] }> = [];

  if (splitSettings.mode === 'extract-selected') {
    const selectedIndices = pages
      .map((p, idx) => (p.selected ? idx : -1))
      .filter((idx) => idx >= 0);
    if (selectedIndices.length === 0) {
      throw new Error('Select at least one page thumbnail to extract.');
    }
    groups = [{ label: `extracted-${selectedIndices.length}p`, indices: selectedIndices }];
  } else if (splitSettings.mode === 'custom-ranges') {
    const parsed = parseSplitRangeGroups(splitSettings.rangeInput, pages.length);
    if (parsed.error) {
      throw new Error(parsed.error);
    }
    groups = parsed.groups;
  } else if (splitSettings.mode === 'every-n') {
    groups = buildEveryNGroups(pages.length, splitSettings.everyN);
  } else if (splitSettings.mode === 'burst') {
    groups = buildBurstGroups(pages.length);
  }

  const outputs: SplitOutputFile[] = [];
  const plainExportSettings: PdfExportSettings = {
    ...defaultPdfSettings,
    pageNumberPosition: 'none',
    watermarkText: '',
  };

  for (let i = 0; i < groups.length; i++) {
    const group = groups[i];
    const groupPages = group.indices.map((idx) => pages[idx]).filter(Boolean);
    const pdfBytes = await buildPdfFromPages({
      pages: groupPages,
      documentsById,
      settings: plainExportSettings,
    });
    outputs.push({
      filename: `${prefix}_${group.label}.pdf`,
      pageCount: groupPages.length,
      label: group.label,
      bytes: pdfBytes,
    });
    onProgress?.(i + 1, groups.length);
  }

  const zipBytes =
    outputs.length > 1
      ? await bundleFilesAsZip(outputs.map((o) => ({ filename: o.filename, bytes: o.bytes })))
      : undefined;

  return { outputs, zipBytes };
}
