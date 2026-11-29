import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import { getPdfJs } from './pdfWorker';
import {
  encodeBytesToBase64,
  encodeRgbaToPng,
  type PdfFontFamily,
} from './pdfEditAndSign';

export interface InspectableRasterSource {
  width: number;
  height: number;
  rgba: Uint8Array;
}

export interface NormalizedBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ExtractedPdfTextItem {
  id: string;
  kind: 'existing-text';
  pageIndex: number;
  origX: number;
  origY: number;
  origW: number;
  origH: number;
  originMaskBox: NormalizedBox;
  initialX: number;
  initialY: number;
  initialWidth: number;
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
  maskColor: string;
  backgroundColor?: string;
  transparentBackground?: boolean;
  isParagraph?: boolean;
  lineCount?: number;
  styleModified?: boolean;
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
  replaced?: boolean;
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
 * Samples outer-perimeter pixels around a normalized `(nx, ny, nw, nh)` box
 * (`3..5px` outside the glyph bounds) to determine the clean background paper/banner color.
 * Uses upper-quartile luminance selection on light paper so nearby dark glyph fringes
 * never tint paper masks gray, while preserving exact median RGB on colored/dark banners.
 */
export function sampleSurroundingBackgroundHex(
  raster: InspectableRasterSource | null | undefined,
  nx: number,
  ny: number,
  nw: number,
  nh: number
): string {
  if (!raster || raster.width < 2 || raster.height < 2) {
    return '#ffffff';
  }

  const marginPx = Math.max(2, Math.min(5, Math.round(raster.width * 0.004)));
  const x0 = Math.max(0, Math.floor(nx * raster.width) - marginPx);
  const y0 = Math.max(0, Math.floor(ny * raster.height) - marginPx);
  const x1 = Math.min(
    raster.width - 1,
    Math.ceil((nx + nw) * raster.width) + marginPx
  );
  const y1 = Math.min(
    raster.height - 1,
    Math.ceil((ny + nh) * raster.height) + marginPx
  );

  const samples: Array<{ r: number; g: number; b: number; luma: number }> = [];

  const pushPixel = (px: number, py: number) => {
    const idx = (py * raster.width + px) * 4;
    if (raster.rgba[idx + 3] < 16) return;
    const r = raster.rgba[idx];
    const g = raster.rgba[idx + 1];
    const b = raster.rgba[idx + 2];
    const luma = 0.299 * r + 0.587 * g + 0.114 * b;
    samples.push({ r, g, b, luma });
  };

  const stepX = Math.max(1, Math.floor((x1 - x0 + 1) / 28));
  const stepY = Math.max(1, Math.floor((y1 - y0 + 1) / 18));

  for (let x = x0; x <= x1; x += stepX) {
    pushPixel(x, y0);
    pushPixel(x, y1);
  }
  for (let y = y0; y <= y1; y += stepY) {
    pushPixel(x0, y);
    pushPixel(x1, y);
  }

  if (samples.length === 0) return '#ffffff';

  const byLuma = [...samples].sort((a, b) => a.luma - b.luma);
  const medianLuma = byLuma[Math.floor(byLuma.length / 2)].luma;

  // On light paper backgrounds (median luma >= 180), pick the 75th-percentile brightest
  // outer-border pixel so stray anti-aliased glyph pixels never tint white paper gray.
  if (medianLuma >= 180) {
    const brightPick = byLuma[Math.min(byLuma.length - 1, Math.floor(byLuma.length * 0.75))];
    return rgbToHex(brightPick.r, brightPick.g, brightPick.b);
  }

  const rs = samples.map((s) => s.r).sort((a, b) => a - b);
  const gs = samples.map((s) => s.g).sort((a, b) => a - b);
  const bs = samples.map((s) => s.b).sort((a, b) => a - b);
  const mid = Math.floor(samples.length / 2);
  return rgbToHex(rs[mid], gs[mid], bs[mid]);
}

export const samplePerimeterMaskColor = sampleSurroundingBackgroundHex;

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

  if (
    source.canvas &&
    source.canvas.width > 0 &&
    source.canvas.height > 0 &&
    typeof document !== 'undefined'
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
  boldChars: number;
  totalChars: number;
  minStreamOrder: number;
  maxStreamOrder: number;
}

interface GroupedLine {
  str: string;
  leftPt: number;
  rightPt: number;
  baselineYPt: number;
  topPt: number;
  bottomPt: number;
  fontSizePt: number;
  fontFamily: PdfFontFamily;
  bold: boolean;
}

interface GroupedParagraphOrField {
  str: string;
  firstLeftPt: number;
  minLeftPt: number;
  maxRightPt: number;
  firstBaselineYPt: number;
  lastBaselineYPt: number;
  lastLineStr: string;
  lastLineLeftPt: number;
  lastLineRightPt: number;
  minTopPt: number;
  maxBottomPt: number;
  fontSizePt: number;
  fontFamily: PdfFontFamily;
  bold: boolean;
  lineCount: number;
}

/**
 * Distinguishes standalone `Label: Value` form rows, headings, bullet items, and
 * pipe-delimited metadata strips from flowing multi-line prose sentences.
 */
function isStandaloneFormOrHeadingLine(
  str: string,
  lineWidthPt: number,
  pageW: number
): boolean {
  const trimmed = str.trim();
  if (!trimmed) return true;

  // Pipe-delimited footer/meta rows (e.g. "Contact: a@b.com  |  SSN: ...")
  if (trimmed.includes(' | ')) return true;

  // Bullet or numbered list prefixes start their own item
  if (/^(?:[\u2022\u25CF\u25AA\-\*]|\d{1,2}[.)])\s+/.test(trimmed)) {
    return true;
  }

  // All-caps headers/titles
  if (
    trimmed.length >= 4 &&
    trimmed === trimmed.toUpperCase() &&
    /[A-Z]{3}/.test(trimmed) &&
    lineWidthPt < pageW * 0.82
  ) {
    return true;
  }

  // Standalone `Label: Value` form field rows (e.g. `Name: Christopher Alexander`, `Date of Birth: 14/03/1990`)
  if (
    lineWidthPt < pageW * 0.72 &&
    /^[A-Z][A-Za-z0-9 /()&#._-]{1,32}:\s*\S/.test(trimmed)
  ) {
    return true;
  }

  return false;
}

/**
 * Extracts editable existing text blocks (smart horizontal form-field rows AND merged
 * multi-line reflowable paragraph blocks) plus embedded PDF images from a `PDFPageProxy`.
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

  // 1. Walk operator list first so we know embedded image locations when sizing single-line boxes
  const opList = await page.getOperatorList();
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

  // 2. Extract and group horizontal line spans (`dx <= fontSize * 1.5`)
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
    if (!str || !str.trim()) continue;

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

    // Cover full cap/ascenders + descenders (`g`, `y`, `p`, `q`, `j`)
    const topPt = baselineYPt - fontSizePt * 0.90;
    const bottomPt = baselineYPt + fontSizePt * 0.28;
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
      // ignore unavailable font descriptor
    }
    const { fontFamily, bold } = detectFontStyleHints(
      `${rawItem.fontName || ''} ${resolvedPsFontName}`,
      styleMeta?.fontFamily
    );
    const nonSpaceCount = str.trim().length;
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
      boldChars: bold ? nonSpaceCount : 0,
      totalChars: Math.max(1, nonSpaceCount),
      minStreamOrder: streamSeq,
      maxStreamOrder: streamSeq,
    });
  }

  // Group horizontally within contiguous stream runs first, then sort & deduplicate painter's-order overlaps
  rawSpans.sort((a, b) => {
    const lineDiff = a.baselineYPt - b.baselineYPt;
    const tol = Math.max(a.fontSizePt, b.fontSizePt) * 0.35;
    if (Math.abs(lineDiff) > tol) return lineDiff;
    if (Math.abs(a.minStreamOrder - b.minStreamOrder) > 3) {
      return a.minStreamOrder - b.minStreamOrder;
    }
    return a.leftPt - b.leftPt;
  });

  const mergedSpanGroups: RawTextSpan[] = [];
  for (const span of rawSpans) {
    const prev = mergedSpanGroups[mergedSpanGroups.length - 1];
    if (prev) {
      const refSize = Math.max(prev.fontSizePt, span.fontSizePt);
      const sameBaseline = Math.abs(prev.baselineYPt - span.baselineYPt) <= refSize * 0.35;
      const sameSize = Math.abs(prev.fontSizePt - span.fontSizePt) <= Math.max(2.0, refSize * 0.18);
      const contiguousStream = Math.abs(span.minStreamOrder - prev.maxStreamOrder) <= 3;
      const dx = span.leftPt - prev.rightPt;
      const maxHorizontalGap = refSize * 1.5;

      if (
        sameBaseline &&
        sameSize &&
        contiguousStream &&
        dx >= -refSize * 0.5 &&
        dx <= maxHorizontalGap
      ) {
        const needsSpace =
          dx > refSize * 0.16 &&
          !prev.str.endsWith(' ') &&
          !span.str.startsWith(' ');
        prev.str = `${prev.str}${needsSpace ? ' ' : ''}${span.str}`;
        prev.rightPt = Math.max(prev.rightPt, span.rightPt);
        prev.topPt = Math.min(prev.topPt, span.topPt);
        prev.bottomPt = Math.max(prev.bottomPt, span.bottomPt);
        prev.boldChars += span.boldChars;
        prev.totalChars += span.totalChars;
        prev.minStreamOrder = Math.min(prev.minStreamOrder, span.minStreamOrder);
        prev.maxStreamOrder = Math.max(prev.maxStreamOrder, span.maxStreamOrder);
        continue;
      }
    }
    mergedSpanGroups.push({ ...span });
  }

  // Deduplicate painter's-order overlapped spans so masked old text underneath replacement lines is dropped
  const visibleSpanGroups = mergedSpanGroups.filter((grp, idx) => {
    for (let otherIdx = 0; otherIdx < mergedSpanGroups.length; otherIdx++) {
      if (otherIdx === idx) continue;
      const other = mergedSpanGroups[otherIdx];
      if (other.minStreamOrder <= grp.maxStreamOrder) continue;
      const vertClose =
        Math.abs(grp.baselineYPt - other.baselineYPt) <=
        Math.max(grp.fontSizePt, other.fontSizePt) * 0.72;
      if (!vertClose) continue;
      const overlapW =
        Math.min(grp.rightPt, other.rightPt) - Math.max(grp.leftPt, other.leftPt);
      const minSpanW = Math.max(
        1,
        Math.min(grp.rightPt - grp.leftPt, other.rightPt - grp.leftPt)
      );
      if (overlapW / minSpanW > 0.3) {
        return false;
      }
    }
    return true;
  });

  visibleSpanGroups.sort((a, b) => {
    const lineDiff = a.baselineYPt - b.baselineYPt;
    const tol = Math.max(a.fontSizePt, b.fontSizePt) * 0.35;
    if (Math.abs(lineDiff) > tol) return lineDiff;
    return a.leftPt - b.leftPt;
  });

  const lines: GroupedLine[] = visibleSpanGroups.map((g) => ({
    str: g.str.replace(/\s+/g, ' ').trim(),
    leftPt: g.leftPt,
    rightPt: g.rightPt,
    baselineYPt: g.baselineYPt,
    topPt: g.topPt,
    bottomPt: g.bottomPt,
    fontSizePt: g.fontSizePt,
    fontFamily: g.fontFamily,
    bold: g.boldChars > g.totalChars * 0.5,
  }));

  // Compute max prose line width on the page for relative paragraph width heuristics
  let maxProseWidthPt = 0;
  for (const ln of lines) {
    const w = ln.rightPt - ln.leftPt;
    if (!isStandaloneFormOrHeadingLine(ln.str, w, pageW) && w > maxProseWidthPt) {
      maxProseWidthPt = w;
    }
  }

  // 3. Multi-Line Paragraph Grouping: merge consecutive flowing prose lines while keeping
  //    stacked `Label: Value` form fields (`Name: ...`, `Date of Birth: ...`) separate!
  const blocks: GroupedParagraphOrField[] = [];
  for (const ln of lines) {
    const prevBlock = blocks[blocks.length - 1];
    if (prevBlock) {
      const refSize = Math.max(prevBlock.fontSizePt, ln.fontSizePt);
      const sizeMatch = Math.abs(prevBlock.fontSizePt - ln.fontSizePt) <= 1.5;
      const styleMatch =
        prevBlock.fontFamily === ln.fontFamily && prevBlock.bold === ln.bold;
      const dy = ln.baselineYPt - prevBlock.lastBaselineYPt;
      const normalLeading = dy >= refSize * 0.85 && dy <= refSize * 1.85;
      const leftAligned =
        Math.abs(prevBlock.firstLeftPt - ln.leftPt) <= refSize * 1.8 &&
        Math.abs(prevBlock.lastLineLeftPt - ln.leftPt) <= refSize * 1.8;

      const prevLineWidthPt = prevBlock.lastLineRightPt - prevBlock.lastLineLeftPt;
      const currLineWidthPt = ln.rightPt - ln.leftPt;

      const prevLooksStandalone = isStandaloneFormOrHeadingLine(
        prevBlock.lastLineStr,
        prevLineWidthPt,
        pageW
      );
      const currLooksStandalone = isStandaloneFormOrHeadingLine(
        ln.str,
        currLineWidthPt,
        pageW
      );

      const upperIsFlowingProse =
        !prevLooksStandalone &&
        (prevLineWidthPt >= pageW * 0.45 ||
          (maxProseWidthPt > 0 &&
            prevLineWidthPt >= maxProseWidthPt * 0.75 &&
            prevLineWidthPt >= refSize * 14));

      if (
        sizeMatch &&
        styleMatch &&
        normalLeading &&
        leftAligned &&
        upperIsFlowingProse &&
        !currLooksStandalone
      ) {
        prevBlock.str = `${prevBlock.str} ${ln.str}`;
        prevBlock.minLeftPt = Math.min(prevBlock.minLeftPt, ln.leftPt);
        prevBlock.maxRightPt = Math.max(prevBlock.maxRightPt, ln.rightPt);
        prevBlock.lastBaselineYPt = ln.baselineYPt;
        prevBlock.lastLineStr = ln.str;
        prevBlock.lastLineLeftPt = ln.leftPt;
        prevBlock.lastLineRightPt = ln.rightPt;
        prevBlock.minTopPt = Math.min(prevBlock.minTopPt, ln.topPt);
        prevBlock.maxBottomPt = Math.max(prevBlock.maxBottomPt, ln.bottomPt);
        prevBlock.lineCount += 1;
        continue;
      }
    }

    blocks.push({
      str: ln.str,
      firstLeftPt: ln.leftPt,
      minLeftPt: ln.leftPt,
      maxRightPt: ln.rightPt,
      firstBaselineYPt: ln.baselineYPt,
      lastBaselineYPt: ln.baselineYPt,
      lastLineStr: ln.str,
      lastLineLeftPt: ln.leftPt,
      lastLineRightPt: ln.rightPt,
      minTopPt: ln.topPt,
      maxBottomPt: ln.bottomPt,
      fontSizePt: ln.fontSizePt,
      fontFamily: ln.fontFamily,
      bold: ln.bold,
      lineCount: 1,
    });
  }

  // 4. Build ExtractedPdfTextItem[] with generous neighbor-safe `originMaskBox` + aligned `currentBox`
  const textItems: ExtractedPdfTextItem[] = [];
  blocks.forEach((blk, idx) => {
    const padXPt = Math.max(pageW * 0.004, blk.fontSizePt * 0.22);
    const padYPt = Math.max(pageH * 0.004, blk.fontSizePt * 0.22);

    let maskTopPt = blk.minTopPt - padYPt;
    let maskBottomPt = blk.maxBottomPt + padYPt;

    // Clamp vertical padding halfway to any horizontally overlapping neighbor so tightly stacked
    // form rows never clip neighboring ascenders/descenders while fully masking their own glyphs.
    for (let j = 0; j < blocks.length; j++) {
      if (j === idx) continue;
      const other = blocks[j];
      const horizOverlap =
        Math.min(blk.maxRightPt, other.maxRightPt) -
          Math.max(blk.minLeftPt, other.minLeftPt) >
        -blk.fontSizePt;
      if (!horizOverlap) continue;

      if (other.maxBottomPt <= blk.minTopPt && blk.minTopPt - other.maxBottomPt < padYPt * 2) {
        maskTopPt = Math.max(maskTopPt, (other.maxBottomPt + blk.minTopPt) / 2);
      }
      if (other.minTopPt >= blk.maxBottomPt && other.minTopPt - blk.maxBottomPt < padYPt * 2) {
        maskBottomPt = Math.min(maskBottomPt, (blk.maxBottomPt + other.minTopPt) / 2);
      }
    }

    const origX = clamp01((blk.minLeftPt - padXPt) / pageW);
    const origY = clamp01(maskTopPt / pageH);
    const origW = Math.max(
      0.015,
      Math.min(1 - origX, (blk.maxRightPt - blk.minLeftPt + padXPt * 2) / pageW)
    );
    const origH = Math.max(
      0.014,
      Math.min(1 - origY, (maskBottomPt - maskTopPt) / pageH)
    );

    const maskColor = sampleSurroundingBackgroundHex(
      raster,
      origX,
      origY,
      origW,
      origH
    );

    // Skip ghost text operators that were 100% covered by a solid opaque mask on the rendered page
    if (raster && raster.width >= 8 && raster.height >= 8) {
      const bgR = parseInt(maskColor.slice(1, 3), 16) || 255;
      const bgG = parseInt(maskColor.slice(3, 5), 16) || 255;
      const bgB = parseInt(maskColor.slice(5, 7), 16) || 255;
      const x0 = Math.max(0, Math.floor(origX * raster.width));
      const y0 = Math.max(0, Math.floor(origY * raster.height));
      const x1 = Math.min(raster.width - 1, Math.ceil((origX + origW) * raster.width));
      const y1 = Math.min(raster.height - 1, Math.ceil((origY + origH) * raster.height));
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

    const fgColor = sampleForegroundTextColor(
      raster,
      origX,
      origY,
      origW,
      origH,
      maskColor
    );

    // Align `currentBox.y` with `0.90 * fontSizePt` baseline offset so Line 1 exports at exact PDF baseline!
    const currentX = clamp01(blk.minLeftPt / pageW);
    const currentY = clamp01((blk.firstBaselineYPt - blk.fontSizePt * 0.90) / pageH);

    // Determine right-hand limit before any other column or embedded image on the same vertical band
    let rightLimitNorm = 0.96;
    for (let j = 0; j < blocks.length; j++) {
      if (j === idx) continue;
      const other = blocks[j];
      const otherX = other.minLeftPt / pageW;
      if (otherX <= currentX + 0.02) continue;
      const vertOverlap =
        Math.min(blk.maxBottomPt, other.maxBottomPt) -
          Math.max(blk.minTopPt, other.minTopPt) >
        -blk.fontSizePt * 0.4;
      if (vertOverlap) {
        rightLimitNorm = Math.min(rightLimitNorm, otherX - 0.012);
      }
    }
    for (const imgBox of candidateBoxes) {
      if (imgBox.x <= currentX + 0.02) continue;
      const imgTopPt = imgBox.y * pageH;
      const imgBottomPt = (imgBox.y + imgBox.height) * pageH;
      const vertOverlap =
        Math.min(blk.maxBottomPt, imgBottomPt) -
          Math.max(blk.minTopPt, imgTopPt) >
        -blk.fontSizePt * 0.25;
      if (vertOverlap) {
        rightLimitNorm = Math.min(rightLimitNorm, imgBox.x - 0.014);
      }
    }

    const tightTextWidthNorm =
      (blk.maxRightPt - blk.minLeftPt + blk.fontSizePt * 0.5) / pageW;
    const isParagraph = blk.lineCount > 1;
    const maxAvailWidth = Math.max(0.08, rightLimitNorm - currentX);

    const currentWidth = isParagraph
      ? Math.min(
          1 - currentX,
          Math.max(tightTextWidthNorm, Math.min(maxAvailWidth, tightTextWidthNorm + 0.01))
        )
      : Math.min(
          maxAvailWidth,
          Math.max(tightTextWidthNorm + 0.03, Math.min(0.46, maxAvailWidth))
        );

    const lineHeightNorm = (blk.fontSizePt * 1.28) / pageH;
    const currentHeight = Math.max(
      origH * 0.92,
      Math.min(1 - currentY, blk.lineCount * lineHeightNorm)
    );

    textItems.push({
      id: `pdf-text-p${pageIndex}-${textItems.length}`,
      kind: 'existing-text',
      pageIndex,
      origX,
      origY,
      origW,
      origH,
      originMaskBox: {
        x: origX,
        y: origY,
        width: origW,
        height: origH,
      },
      initialX: currentX,
      initialY: currentY,
      initialWidth: currentWidth,
      x: currentX,
      y: currentY,
      width: currentWidth,
      height: currentHeight,
      originalText: blk.str,
      text: blk.str,
      fontSizePt: blk.fontSizePt,
      fontFamily: blk.fontFamily,
      bold: blk.bold,
      textColor: fgColor,
      backgroundMaskColor: maskColor,
      maskColor,
      transparentBackground: false,
      isParagraph,
      lineCount: blk.lineCount,
      deleted: false,
    });
  });

  const imageItems: ExtractedPdfImageItem[] = candidateBoxes.map((box, idx) => {
    const maskColor = sampleSurroundingBackgroundHex(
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
  const maskColor = sampleSurroundingBackgroundHex(raster, nx, ny, nw, nh);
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
