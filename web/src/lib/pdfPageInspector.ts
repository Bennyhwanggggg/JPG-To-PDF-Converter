import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import { getPdfJs } from './pdfWorker';
import { encodeBytesToBase64, type PdfFontFamily } from './pdfEditAndSign';
import { encodeRgbaToPng } from './pngCodec';

export interface InspectableRasterSource {
  width: number;
  height: number;
  rgba: Uint8Array;
}

export interface ExtractedPdfTextItem {
  id: string;
  kind: 'existing-text';
  pageIndex: number;
  origX: number;
  origY: number;
  origW: number;
  origH: number;
  x: number;
  y: number;
  width: number;
  height: number;
  originalText: string;
  text: string;
  fontSizePt: number;
  fontFamily: PdfFontFamily;
  bold: boolean;
  textColor: string;
  backgroundMaskColor: string;
  deleted: boolean;
}

export interface ExtractedPdfImageItem {
  id: string;
  kind: 'existing-image';
  pageIndex: number;
  origX: number;
  origY: number;
  origW: number;
  origH: number;
  x: number;
  y: number;
  width: number;
  height: number;
  imageDataUrl: string;
  maskColor: string;
  deleted: boolean;
  isLiftedRegion?: boolean;
}

export interface ExtractedPageElements {
  pageIndex: number;
  pageWidthPt: number;
  pageHeightPt: number;
  textItems: ExtractedPdfTextItem[];
  imageItems: ExtractedPdfImageItem[];
}

type Mat2D = [number, number, number, number, number, number];

function multiplyMat2D(m1: Mat2D, m2: Mat2D): Mat2D {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ];
}

function applyMat2D(m: Mat2D, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

function clamp01(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(1, val));
}

function rgbToHex(r: number, g: number, b: number): string {
  const clampByte = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, '0');
  return `#${clampByte(r)}${clampByte(g)}${clampByte(b)}`;
}

export function extractRasterFromCanvas(
  canvas: HTMLCanvasElement | null | undefined
): InspectableRasterSource | null {
  if (!canvas || canvas.width <= 0 || canvas.height <= 0) return null;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  try {
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    return {
      width: canvas.width,
      height: canvas.height,
      rgba: new Uint8Array(
        img.data.buffer,
        img.data.byteOffset,
        img.data.byteLength
      ),
    };
  } catch {
    return null;
  }
}

/**
 * Samples surrounding perimeter pixels around a normalized `(x, y, width, height)` box
 * to estimate the clean background mask color (e.g. `#ffffff` body or `#2563eb` header banner).
 */
export function samplePerimeterMaskColor(
  raster: InspectableRasterSource | null | undefined,
  nx: number,
  ny: number,
  nw: number,
  nh: number
): string {
  if (!raster || raster.width < 2 || raster.height < 2) {
    return '#ffffff';
  }

  const x0 = Math.max(0, Math.floor(nx * raster.width) - 2);
  const y0 = Math.max(0, Math.floor(ny * raster.height) - 2);
  const x1 = Math.min(raster.width - 1, Math.ceil((nx + nw) * raster.width) + 2);
  const y1 = Math.min(raster.height - 1, Math.ceil((ny + nh) * raster.height) + 2);

  const rs: number[] = [];
  const gs: number[] = [];
  const bs: number[] = [];

  const pushPixel = (px: number, py: number) => {
    const idx = (py * raster.width + px) * 4;
    if (raster.rgba[idx + 3] < 16) return;
    rs.push(raster.rgba[idx]);
    gs.push(raster.rgba[idx + 1]);
    bs.push(raster.rgba[idx + 2]);
  };

  const stepX = Math.max(1, Math.floor((x1 - x0 + 1) / 24));
  const stepY = Math.max(1, Math.floor((y1 - y0 + 1) / 16));

  for (let x = x0; x <= x1; x += stepX) {
    pushPixel(x, y0);
    pushPixel(x, y1);
  }
  for (let y = y0; y <= y1; y += stepY) {
    pushPixel(x0, y);
    pushPixel(x1, y);
  }

  if (rs.length === 0) return '#ffffff';

  rs.sort((a, b) => a - b);
  gs.sort((a, b) => a - b);
  bs.sort((a, b) => a - b);
  const mid = Math.floor(rs.length / 2);
  return rgbToHex(rs[mid], gs[mid], bs[mid]);
}

/**
 * Samples the highest-contrast foreground ink color inside a text box relative to its background.
 */
function sampleForegroundTextColor(
  raster: InspectableRasterSource | null | undefined,
  nx: number,
  ny: number,
  nw: number,
  nh: number,
  bgHex: string
): string {
  const bgR = parseInt(bgHex.slice(1, 3), 16) || 255;
  const bgG = parseInt(bgHex.slice(3, 5), 16) || 255;
  const bgB = parseInt(bgHex.slice(5, 7), 16) || 255;
  const bgLuma = 0.299 * bgR + 0.587 * bgG + 0.114 * bgB;
  const defaultFg = bgLuma < 140 ? '#ffffff' : '#0f172a';

  if (!raster || raster.width < 2 || raster.height < 2) {
    return defaultFg;
  }

  const x0 = Math.max(0, Math.floor(nx * raster.width));
  const y0 = Math.max(0, Math.floor(ny * raster.height));
  const x1 = Math.min(raster.width - 1, Math.ceil((nx + nw) * raster.width));
  const y1 = Math.min(raster.height - 1, Math.ceil((ny + nh) * raster.height));

  const candidates: Array<{ dist: number; r: number; g: number; b: number }> = [];
  const stepX = Math.max(1, Math.floor((x1 - x0 + 1) / 36));
  const stepY = Math.max(1, Math.floor((y1 - y0 + 1) / 14));

  for (let y = y0; y <= y1; y += stepY) {
    for (let x = x0; x <= x1; x += stepX) {
      const idx = (y * raster.width + x) * 4;
      if (raster.rgba[idx + 3] < 32) continue;
      const r = raster.rgba[idx];
      const g = raster.rgba[idx + 1];
      const b = raster.rgba[idx + 2];
      const dist = Math.hypot(r - bgR, g - bgG, b - bgB);
      if (dist > 45) {
        candidates.push({ dist, r, g, b });
      }
    }
  }

  if (candidates.length === 0) {
    return defaultFg;
  }

  candidates.sort((a, b) => b.dist - a.dist);
  const topSlice = candidates.slice(0, Math.max(1, Math.ceil(candidates.length * 0.25)));
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  for (const c of topSlice) {
    sumR += c.r;
    sumG += c.g;
    sumB += c.b;
  }
  return rgbToHex(
    sumR / topSlice.length,
    sumG / topSlice.length,
    sumB / topSlice.length
  );
}

/**
 * Crops a normalized `(nx, ny, nw, nh)` rectangle from a rendered `<canvas>` or raw RGBA raster
 * into a lossless PNG `dataUrl`.
 */
export function cropNormalizedRegionToDataUrl(
  source: {
    canvas?: HTMLCanvasElement | null;
    raster?: InspectableRasterSource | null;
  },
  nx: number,
  ny: number,
  nw: number,
  nh: number
): string {
  const cx = clamp01(nx);
  const cy = clamp01(ny);
  const cw = Math.max(0.005, Math.min(1 - cx, nw));
  const ch = Math.max(0.005, Math.min(1 - cy, nh));

  const isJsdom =
    typeof navigator !== 'undefined' &&
    /jsdom/i.test(navigator.userAgent || '');

  if (
    source.canvas &&
    source.canvas.width > 0 &&
    source.canvas.height > 0 &&
    typeof document !== 'undefined' &&
    !isJsdom
  ) {
    const sx = Math.max(0, Math.floor(cx * source.canvas.width));
    const sy = Math.max(0, Math.floor(cy * source.canvas.height));
    const sw = Math.max(
      1,
      Math.min(source.canvas.width - sx, Math.round(cw * source.canvas.width))
    );
    const sh = Math.max(
      1,
      Math.min(source.canvas.height - sy, Math.round(ch * source.canvas.height))
    );

    const cropCanvas = document.createElement('canvas');
    cropCanvas.width = sw;
    cropCanvas.height = sh;
    const ctx = cropCanvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(source.canvas, sx, sy, sw, sh, 0, 0, sw, sh);
      const url = cropCanvas.toDataURL('image/png');
      cropCanvas.width = 0;
      cropCanvas.height = 0;
      if (url && url.startsWith('data:image/png;base64,') && url.length > 32) {
        return url;
      }
    }
    cropCanvas.width = 0;
    cropCanvas.height = 0;
  }

  if (source.raster && source.raster.width > 0 && source.raster.height > 0) {
    const sx = Math.max(0, Math.floor(cx * source.raster.width));
    const sy = Math.max(0, Math.floor(cy * source.raster.height));
    const sw = Math.max(
      1,
      Math.min(source.raster.width - sx, Math.round(cw * source.raster.width))
    );
    const sh = Math.max(
      1,
      Math.min(source.raster.height - sy, Math.round(ch * source.raster.height))
    );
    const subRgba = new Uint8Array(sw * sh * 4);
    for (let row = 0; row < sh; row++) {
      const srcOff = ((sy + row) * source.raster.width + sx) * 4;
      subRgba.set(source.raster.rgba.subarray(srcOff, srcOff + sw * 4), row * sw * 4);
    }
    const pngBytes = encodeRgbaToPng(sw, sh, subRgba);
    return `data:image/png;base64,${encodeBytesToBase64(pngBytes)}`;
  }

  // Pure headless fallback (e.g. Node unit tests when no raster/canvas was provided)
  const fallbackW = 16;
  const fallbackH = 16;
  const rgba = new Uint8Array(fallbackW * fallbackH * 4);
  for (let i = 0; i < rgba.length; i += 4) {
    rgba[i] = 37;
    rgba[i + 1] = 99;
    rgba[i + 2] = 235;
    rgba[i + 3] = 255;
  }
  return `data:image/png;base64,${encodeBytesToBase64(encodeRgbaToPng(fallbackW, fallbackH, rgba))}`;
}

function detectFontStyleHints(
  fontName: string,
  fontFamilyMeta?: string
): { fontFamily: PdfFontFamily; bold: boolean } {
  const combined = `${fontName} ${fontFamilyMeta || ''}`.toLowerCase();
  const bold = /bold|black|heavy|demi|semibold|-bd|700|800|900/.test(combined);
  if (/mono|courier|consolas|menlo|inconsolata|code/.test(combined)) {
    return { fontFamily: 'mono', bold };
  }
  if (
    /times|georgia|garamond|cambria|palatino|baskerville|minion/.test(combined) ||
    (/serif/.test(combined) && !/sans/.test(combined))
  ) {
    return { fontFamily: 'serif', bold };
  }
  return { fontFamily: 'sans', bold };
}

interface RawTextSpan {
  str: string;
  leftPt: number;
  rightPt: number;
  baselineYPt: number;
  topPt: number;
  bottomPt: number;
  fontSizePt: number;
  fontFamily: PdfFontFamily;
  bold: boolean;
  hasEOL: boolean;
  streamOrder: number;
}

/**
 * Extracts editable existing text blocks AND existing embedded PDF images from a `PDFPageProxy`
 * (or raw PDF `Uint8Array` + `pageIndex`).
 */
export async function extractEditablePageElementsFromPage(
  page: PDFPageProxy,
  pageIndex: number,
  options: {
    renderedCanvas?: HTMLCanvasElement | null;
    raster?: InspectableRasterSource | null;
    includeFullPageScans?: boolean;
  } = {}
): Promise<ExtractedPageElements> {
  const pdfjs = getPdfJs();
  const viewport = page.getViewport({ scale: 1 });
  const pageW = Math.max(1, viewport.width);
  const pageH = Math.max(1, viewport.height);
  const vpMat = viewport.transform as Mat2D;

  const raster =
    options.raster ?? extractRasterFromCanvas(options.renderedCanvas);

  // Fetch operatorList first so pdfjs populates page.commonObjs with real PostScript font descriptors!
  const opList = await page.getOperatorList();

  // 1. Extract and group same-line existing PDF text blocks
  const textContent = await page.getTextContent();
  const styles = (textContent.styles ?? {}) as Record<
    string,
    { fontFamily?: string }
  >;

  const rawSpans: RawTextSpan[] = [];
  let streamSeq = 0;
  for (const rawItem of textContent.items) {
    if (!('str' in rawItem)) continue;
    const str = rawItem.str;
    if (!str || (!str.trim() && !rawItem.hasEOL)) continue;
    if (!str.trim()) continue;

    const itemMat = rawItem.transform as Mat2D;
    const m = multiplyMat2D(vpMat, itemMat);
    const fontHeight =
      Math.hypot(m[2], m[3]) ||
      Math.hypot(m[0], m[1]) ||
      Math.abs(rawItem.height) ||
      12;
    const fontSizePt = Math.max(6, Math.min(96, Math.round(fontHeight * 10) / 10));

    const leftPt = m[4];
    const baselineYPt = m[5];
    const widthPt =
      rawItem.width > 0
        ? rawItem.width * viewport.scale
        : Math.max(fontSizePt * 0.5, str.length * fontSizePt * 0.52);

    const topPt = baselineYPt - fontSizePt * 0.85;
    const bottomPt = baselineYPt + fontSizePt * 0.25;
    const styleMeta = styles[rawItem.fontName];
    let resolvedPsFontName = '';
    try {
      if (rawItem.fontName && page.commonObjs.has(rawItem.fontName)) {
        const fontObj = page.commonObjs.get(rawItem.fontName) as {
          name?: string;
        } | null;
        resolvedPsFontName = fontObj?.name ?? '';
      }
    } catch {
      // ignore unavailable font obj
    }
    const { fontFamily, bold } = detectFontStyleHints(
      `${rawItem.fontName || ''} ${resolvedPsFontName}`,
      styleMeta?.fontFamily
    );

    streamSeq += 1;
    rawSpans.push({
      str,
      leftPt,
      rightPt: leftPt + widthPt,
      baselineYPt,
      topPt,
      bottomPt,
      fontSizePt,
      fontFamily,
      bold,
      hasEOL: Boolean(rawItem.hasEOL),
      streamOrder: streamSeq,
    });
  }

  // Sort top-to-bottom by approximate baseline bucket, then left-to-right
  rawSpans.sort((a, b) => {
    const lineDiff = a.baselineYPt - b.baselineYPt;
    const tol = Math.max(a.fontSizePt, b.fontSizePt) * 0.35;
    if (Math.abs(lineDiff) > tol) return lineDiff;
    return a.leftPt - b.leftPt;
  });

  const mergedGroups: RawTextSpan[] = [];
  for (const span of rawSpans) {
    const prev = mergedGroups[mergedGroups.length - 1];
    if (prev && !prev.hasEOL) {
      const sameBaseline =
        Math.abs(prev.baselineYPt - span.baselineYPt) <=
        Math.max(prev.fontSizePt, span.fontSizePt) * 0.35;
      const sameSize =
        Math.abs(prev.fontSizePt - span.fontSizePt) <=
        Math.max(2.5, prev.fontSizePt * 0.22);
      const gap = span.leftPt - prev.rightPt;
      const maxMergeGap = Math.max(prev.fontSizePt, span.fontSizePt) * 1.65;

      if (sameBaseline && sameSize && gap >= -prev.fontSizePt * 0.5 && gap <= maxMergeGap) {
        const needsSpace =
          gap > prev.fontSizePt * 0.16 &&
          !prev.str.endsWith(' ') &&
          !span.str.startsWith(' ');
        prev.str = `${prev.str}${needsSpace ? ' ' : ''}${span.str}`;
        prev.rightPt = Math.max(prev.rightPt, span.rightPt);
        prev.topPt = Math.min(prev.topPt, span.topPt);
        prev.bottomPt = Math.max(prev.bottomPt, span.bottomPt);
        prev.bold = prev.bold || span.bold;
        prev.hasEOL = span.hasEOL;
        prev.streamOrder = Math.max(prev.streamOrder, span.streamOrder);
        continue;
      }
    }
    mergedGroups.push({ ...span });
  }

  // Deduplicate painter's-order overlapped spans (keep later top-most stream text when a replacement was drawn over a mask)
  const visibleGroups = mergedGroups.filter((grp, idx) => {
    for (let otherIdx = 0; otherIdx < mergedGroups.length; otherIdx++) {
      if (otherIdx === idx) continue;
      const other = mergedGroups[otherIdx];
      if (other.streamOrder <= grp.streamOrder) continue;
      const sameLine =
        Math.abs(grp.baselineYPt - other.baselineYPt) <=
        Math.max(grp.fontSizePt, other.fontSizePt) * 0.6;
      if (!sameLine) continue;
      const overlapW =
        Math.min(grp.rightPt, other.rightPt) - Math.max(grp.leftPt, other.leftPt);
      const minSpanW = Math.max(
        1,
        Math.min(grp.rightPt - grp.leftPt, other.rightPt - other.leftPt)
      );
      if (overlapW / minSpanW > 0.3) {
        return false;
      }
    }
    return true;
  });

  const textItems: ExtractedPdfTextItem[] = [];
  visibleGroups.forEach((grp, idx) => {
    const padX = Math.max(1.5, grp.fontSizePt * 0.08);
    const padY = Math.max(1, grp.fontSizePt * 0.06);
    const nx = clamp01((grp.leftPt - padX) / pageW);
    const ny = clamp01((grp.topPt - padY) / pageH);
    const nw = Math.max(
      0.015,
      Math.min(1 - nx, (grp.rightPt - grp.leftPt + padX * 2) / pageW)
    );
    const nh = Math.max(
      0.012,
      Math.min(1 - ny, (grp.bottomPt - grp.topPt + padY * 2) / pageH)
    );

    const bgColor = samplePerimeterMaskColor(raster, nx, ny, nw, nh);

    // Skip ghost text operators that were completely covered by a solid opaque mask on the rendered page
    if (raster && raster.width >= 8 && raster.height >= 8) {
      const bgR = parseInt(bgColor.slice(1, 3), 16) || 255;
      const bgG = parseInt(bgColor.slice(3, 5), 16) || 255;
      const bgB = parseInt(bgColor.slice(5, 7), 16) || 255;
      const x0 = Math.max(0, Math.floor(nx * raster.width));
      const y0 = Math.max(0, Math.floor(ny * raster.height));
      const x1 = Math.min(raster.width - 1, Math.ceil((nx + nw) * raster.width));
      const y1 = Math.min(raster.height - 1, Math.ceil((ny + nh) * raster.height));
      let maxContrast = 0;
      for (let py = y0; py <= y1; py += 2) {
        for (let px = x0; px <= x1; px += 2) {
          const pIdx = (py * raster.width + px) * 4;
          const d = Math.hypot(
            raster.rgba[pIdx] - bgR,
            raster.rgba[pIdx + 1] - bgG,
            raster.rgba[pIdx + 2] - bgB
          );
          if (d > maxContrast) maxContrast = d;
        }
      }
      if (maxContrast < 12) {
        return;
      }
    }

    const fgColor = sampleForegroundTextColor(raster, nx, ny, nw, nh, bgColor);

    textItems.push({
      id: `pdf-text-p${pageIndex}-${idx}`,
      kind: 'existing-text',
      pageIndex,
      origX: nx,
      origY: ny,
      origW: nw,
      origH: nh,
      x: clamp01(grp.leftPt / pageW),
      y: clamp01((grp.baselineYPt - grp.fontSizePt * 0.84) / pageH),
      width: nw,
      height: nh,
      originalText: grp.str,
      text: grp.str,
      fontSizePt: grp.fontSizePt,
      fontFamily: grp.fontFamily,
      bold: grp.bold,
      textColor: fgColor,
      backgroundMaskColor: bgColor,
      deleted: false,
    });
  });

  // 2. Walk page.getOperatorList() CTM stack to locate embedded PDF images
  const OPS = pdfjs.OPS;
  const ctmStack: Mat2D[] = [];
  let ctm: Mat2D = [1, 0, 0, 1, 0, 0];

  const candidateBoxes: Array<{
    x: number;
    y: number;
    width: number;
    height: number;
  }> = [];

  const recordUnitImageBox = (localMat: Mat2D) => {
    const fullMat = multiplyMat2D(vpMat, localMat);
    const corners: Array<[number, number]> = [
      applyMat2D(fullMat, 0, 0),
      applyMat2D(fullMat, 1, 0),
      applyMat2D(fullMat, 0, 1),
      applyMat2D(fullMat, 1, 1),
    ];
    const xs = corners.map((c) => c[0]);
    const ys = corners.map((c) => c[1]);
    const minX = Math.max(0, Math.min(...xs));
    const maxX = Math.min(pageW, Math.max(...xs));
    const minY = Math.max(0, Math.min(...ys));
    const maxY = Math.min(pageH, Math.max(...ys));

    const wPt = maxX - minX;
    const hPt = maxY - minY;
    if (wPt < 6 || hPt < 6) return;

    const nx = clamp01(minX / pageW);
    const ny = clamp01(minY / pageH);
    const nw = Math.min(1 - nx, wPt / pageW);
    const nh = Math.min(1 - ny, hPt / pageH);

    if (!options.includeFullPageScans && nw > 0.96 && nh > 0.96) {
      return;
    }

    // Deduplicate identical / virtually identical overlapping image paint ops
    const isDuplicate = candidateBoxes.some(
      (existing) =>
        Math.abs(existing.x - nx) < 0.008 &&
        Math.abs(existing.y - ny) < 0.008 &&
        Math.abs(existing.width - nw) < 0.008 &&
        Math.abs(existing.height - nh) < 0.008
    );
    if (!isDuplicate) {
      candidateBoxes.push({ x: nx, y: ny, width: nw, height: nh });
    }
  };

  for (let i = 0; i < opList.fnArray.length; i++) {
    const fn = opList.fnArray[i];
    const args = opList.argsArray[i];

    if (fn === OPS.save) {
      ctmStack.push([...ctm]);
    } else if (fn === OPS.restore) {
      ctm = ctmStack.pop() ?? [1, 0, 0, 1, 0, 0];
    } else if (fn === OPS.transform && Array.isArray(args) && args.length >= 6) {
      ctm = multiplyMat2D(ctm, [
        Number(args[0]) || 0,
        Number(args[1]) || 0,
        Number(args[2]) || 0,
        Number(args[3]) || 0,
        Number(args[4]) || 0,
        Number(args[5]) || 0,
      ]);
    } else if (fn === OPS.paintFormXObjectBegin) {
      ctmStack.push([...ctm]);
      const formMat = args?.[0];
      if (Array.isArray(formMat) && formMat.length >= 6) {
        ctm = multiplyMat2D(ctm, [
          Number(formMat[0]) || 0,
          Number(formMat[1]) || 0,
          Number(formMat[2]) || 0,
          Number(formMat[3]) || 0,
          Number(formMat[4]) || 0,
          Number(formMat[5]) || 0,
        ]);
      }
    } else if (fn === OPS.paintFormXObjectEnd) {
      ctm = ctmStack.pop() ?? [1, 0, 0, 1, 0, 0];
    } else if (
      fn === OPS.paintImageXObject ||
      fn === OPS.paintInlineImageXObject
    ) {
      recordUnitImageBox(ctm);
    } else if (fn === OPS.paintImageXObjectRepeat && Array.isArray(args)) {
      const scaleX = Number(args[1]) || 1;
      const scaleY = Number(args[2]) || 1;
      const positions = args[3];
      if (Array.isArray(positions) && positions.length >= 2) {
        for (let p = 0; p + 1 < positions.length; p += 2) {
          const repMat = multiplyMat2D(ctm, [
            scaleX,
            0,
            0,
            scaleY,
            Number(positions[p]) || 0,
            Number(positions[p + 1]) || 0,
          ]);
          recordUnitImageBox(repMat);
        }
      } else {
        recordUnitImageBox(ctm);
      }
    }
  }

  const imageItems: ExtractedPdfImageItem[] = candidateBoxes.map((box, idx) => {
    const maskColor = samplePerimeterMaskColor(
      raster,
      box.x,
      box.y,
      box.width,
      box.height
    );
    const imageDataUrl = cropNormalizedRegionToDataUrl(
      { canvas: options.renderedCanvas, raster },
      box.x,
      box.y,
      box.width,
      box.height
    );
    return {
      id: `pdf-img-p${pageIndex}-${idx}`,
      kind: 'existing-image',
      pageIndex,
      origX: box.x,
      origY: box.y,
      origW: box.width,
      origH: box.height,
      x: box.x,
      y: box.y,
      width: box.width,
      height: box.height,
      imageDataUrl,
      maskColor,
      deleted: false,
    };
  });

  return {
    pageIndex,
    pageWidthPt: pageW,
    pageHeightPt: pageH,
    textItems,
    imageItems,
  };
}

/**
 * Convenience wrapper accepting either an already-opened `PDFDocumentProxy` or raw `Uint8Array` PDF bytes.
 * Always clones `Uint8Array` before passing to `pdfjs.getDocument` so the caller's buffer is never detached.
 */
export async function extractEditablePageElements(
  pdfSource: PDFDocumentProxy | Uint8Array,
  pageIndex: number,
  options: {
    renderedCanvas?: HTMLCanvasElement | null;
    raster?: InspectableRasterSource | null;
    includeFullPageScans?: boolean;
  } = {}
): Promise<ExtractedPageElements> {
  if (pdfSource instanceof Uint8Array) {
    const pdfjs = getPdfJs();
    const copy = pdfSource.slice();
    const loadingTask = pdfjs.getDocument({
      data: copy,
      isEvalSupported: false,
    });
    const doc = await loadingTask.promise;
    try {
      const safeIndex = Math.max(0, Math.min(doc.numPages - 1, pageIndex));
      const page = await doc.getPage(safeIndex + 1);
      return await extractEditablePageElementsFromPage(page, safeIndex, options);
    } finally {
      await doc.destroy();
    }
  }

  const safeIndex = Math.max(0, Math.min(pdfSource.numPages - 1, pageIndex));
  const page = await pdfSource.getPage(safeIndex + 1);
  return extractEditablePageElementsFromPage(page, safeIndex, options);
}

/**
 * Creates a movable, resizable, deletable lifted patch from ANY arbitrary marquee box
 * dragged over the rendered PDF page (`Lift Area` mode), automatically sampling the
 * surrounding background color to mask the original region underneath.
 */
export function liftPageRegionToEditableImage(
  pageIndex: number,
  box: { x: number; y: number; width: number; height: number },
  source: {
    canvas?: HTMLCanvasElement | null;
    raster?: InspectableRasterSource | null;
  },
  idSuffix = `${Date.now().toString(36)}`
): ExtractedPdfImageItem {
  const nx = clamp01(box.x);
  const ny = clamp01(box.y);
  const nw = Math.max(0.015, Math.min(1 - nx, box.width));
  const nh = Math.max(0.015, Math.min(1 - ny, box.height));
  const raster = source.raster ?? extractRasterFromCanvas(source.canvas);
  const maskColor = samplePerimeterMaskColor(raster, nx, ny, nw, nh);
  const imageDataUrl = cropNormalizedRegionToDataUrl(
    { canvas: source.canvas, raster },
    nx,
    ny,
    nw,
    nh
  );

  return {
    id: `lifted-region-p${pageIndex}-${idSuffix}`,
    kind: 'existing-image',
    pageIndex,
    origX: nx,
    origY: ny,
    origW: nw,
    origH: nh,
    x: nx,
    y: ny,
    width: nw,
    height: nh,
    imageDataUrl,
    maskColor,
    deleted: false,
    isLiftedRegion: true,
  };
}
