import * as pdfjsLib from 'pdfjs-dist';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import { encodeBytesToBase64, type PdfFontFamily } from './pdfEditAndSign';
import { encodeRgbaToPng } from './pngCodec';

let inspectorWorkerReady = false;
function getPdfJs(): typeof pdfjsLib {
  if (
    !inspectorWorkerReady &&
    typeof window !== 'undefined' &&
    typeof Worker !== 'undefined' &&
    !(typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent || ''))
  ) {
    if (!pdfjsLib.GlobalWorkerOptions.workerSrc) {
      try {
        pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
          'pdfjs-dist/build/pdf.worker.min.mjs',
          import.meta.url
        ).toString();
      } catch {
        // Fallback when bundled workerSrc is already configured
      }
    }
    inspectorWorkerReady = true;
  }
  return pdfjsLib;
}

export interface NormalizedBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface InspectedPdfTextBlock {
  id: string;
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  xNorm: number;
  yNorm: number;
  widthNorm: number;
  heightNorm: number;
  fontSize: number;
  fontName: string;
}

export interface InspectedPdfImageBox {
  id: string;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  xNorm: number;
  yNorm: number;
  widthNorm: number;
  heightNorm: number;
}

export interface InspectedPdfPage {
  pageNumber: number;
  pageIndex: number;
  widthPt: number;
  heightPt: number;
  rotation: number;
  textBlocks: InspectedPdfTextBlock[];
  images: InspectedPdfImageBox[];
}

export interface InspectedPdfDocument {
  pageCount: number;
  pages: InspectedPdfPage[];
}

export interface InspectableRasterSource {
  width: number;
  height: number;
  rgba: Uint8Array;
}

export interface ResolvedPdfFontStyle {
  rawFontName: string;
  cleanFontName: string;
  fontFamily: PdfFontFamily;
  bold: boolean;
  fontWeight: 400 | 600 | 700;
  italic: boolean;
  ascentRatio: number;
}

export interface ExtractedPdfTextItem {
  id: string;
  kind: 'existing-text';
  pageIndex: number;
  origX: number;
  origY: number;
  origW: number;
  origH: number;
  originMaskBox?: NormalizedBox;
  x: number;
  y: number;
  width: number;
  height: number;
  originalText: string;
  text: string;
  fontSizePt: number;
  fontFamily: PdfFontFamily;
  bold: boolean;
  fontWeight: 400 | 600 | 700;
  italic: boolean;
  ascentRatio: number;
  lineHeight: number;
  lineCount?: number;
  isParagraph?: boolean;
  textColor: string;
  backgroundMaskColor: string;
  maskColor?: string;
  deleted: boolean;
  styleModified?: boolean;
  transparentBg?: boolean;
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
  if (typeof val !== 'number' || !Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(1, val));
}

function clampFinite(val: number | undefined, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, val));
}

function isValidRasterSource(raster: InspectableRasterSource | null | undefined): raster is InspectableRasterSource {
  if (!raster || !raster.rgba) return false;
  if (!Number.isFinite(raster.width) || !Number.isFinite(raster.height)) return false;
  const w = Math.floor(raster.width);
  const h = Math.floor(raster.height);
  return w >= 1 && h >= 1 && raster.rgba.length >= w * h * 4;
}

function rgbToHex(r: number, g: number, b: number): string {
  const clampByte = (n: number) =>
    Math.max(0, Math.min(255, Math.round(Number.isFinite(n) ? n : 0)))
      .toString(16)
      .padStart(2, '0');
  return `#${clampByte(r)}${clampByte(g)}${clampByte(b)}`;
}

function hexToRgbTuple(hex: string | undefined, fallback: [number, number, number] = [0, 0, 0]): [number, number, number] {
  if (!hex || !hex.startsWith('#') || hex.length < 7) return fallback;
  const r = Number.parseInt(hex.slice(1, 3), 16);
  const g = Number.parseInt(hex.slice(3, 5), 16);
  const b = Number.parseInt(hex.slice(5, 7), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return fallback;
  return [r, g, b];
}

function colorDistanceHex(a: string, b: string): number {
  const [r1, g1, b1] = hexToRgbTuple(a);
  const [r2, g2, b2] = hexToRgbTuple(b);
  return Math.hypot(r1 - r2, g1 - g2, b1 - b2);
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
 * to estimate the clean paper/banner mask color.
 */
export function samplePerimeterMaskColor(
  raster: InspectableRasterSource | null | undefined,
  nx: number,
  ny: number,
  nw: number,
  nh: number
): string {
  if (!isValidRasterSource(raster) || raster.width < 2 || raster.height < 2) {
    return '#ffffff';
  }

  const w = Math.floor(raster.width);
  const h = Math.floor(raster.height);
  const cx = clamp01(nx);
  const cy = clamp01(ny);
  const cw = clampFinite(nw, 0, 1 - cx, 0);
  const ch = clampFinite(nh, 0, 1 - cy, 0);

  const marginPx = Math.max(2, Math.min(5, Math.round(w * 0.004)));
  const x0 = Math.max(0, Math.min(w - 1, Math.floor(cx * w) - marginPx));
  const y0 = Math.max(0, Math.min(h - 1, Math.floor(cy * h) - marginPx));
  const x1 = Math.max(x0, Math.min(w - 1, Math.ceil((cx + cw) * w) + marginPx));
  const y1 = Math.max(y0, Math.min(h - 1, Math.ceil((cy + ch) * h) + marginPx));

  const samples: Array<{ r: number; g: number; b: number; luma: number }> = [];

  const pushPixel = (px: number, py: number) => {
    const idx = (py * w + px) * 4;
    if (idx + 3 >= raster.rgba.length || raster.rgba[idx + 3] < 16) return;
    const r = raster.rgba[idx];
    const g = raster.rgba[idx + 1];
    const b = raster.rgba[idx + 2];
    samples.push({ r, g, b, luma: 0.299 * r + 0.587 * g + 0.114 * b });
  };

  const stepX = Math.max(1, Math.floor((x1 - x0 + 1) / 32));
  const stepY = Math.max(1, Math.floor((y1 - y0 + 1) / 20));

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

export const sampleSurroundingBackgroundHex = samplePerimeterMaskColor;

/**
 * Extracts core-stroke ink color inside a glyph bounding box while avoiding washed-out
 * anti-aliased fringe pixels:
 *   1. Computes Euclidean RGB distance from `bgHex` (`dist = hypot(r - bgR, g - bgG, b - bgB)`).
 *   2. Rejects background and anti-aliased fringe pixels (`dist < 35`).
 *   3. Takes the median `(R, G, B)` among the top 15% highest-contrast core stroke pixels.
 *   4. Snaps near-achromatic true black (`max(R,G,B) < 28 && max - min < 12`) to `#000000`
 *      while preserving charcoal `#1f2937` and colored inks (`#1e3a8a`, `#0f766e`, `#dc2626`, `#475569`).
 */
export function sampleCoreStrokeInkColor(
  raster: InspectableRasterSource | null | undefined,
  nx: number,
  ny: number,
  nw: number,
  nh: number,
  bgHex: string,
  fallbackHex?: string
): string {
  const [bgR, bgG, bgB] = hexToRgbTuple(bgHex, [255, 255, 255]);
  const bgLuma = 0.299 * bgR + 0.587 * bgG + 0.114 * bgB;
  const defaultFg = fallbackHex ?? (bgLuma < 140 ? '#ffffff' : '#000000');

  if (!isValidRasterSource(raster) || raster.width < 2 || raster.height < 2) {
    return defaultFg;
  }

  const w = Math.floor(raster.width);
  const h = Math.floor(raster.height);
  const cx = clamp01(nx);
  const cy = clamp01(ny);
  const cw = clampFinite(nw, 0, 1 - cx, 0);
  const ch = clampFinite(nh, 0, 1 - cy, 0);

  const x0 = Math.max(0, Math.min(w - 1, Math.floor(cx * w)));
  const y0 = Math.max(0, Math.min(h - 1, Math.floor(cy * h)));
  const x1 = Math.max(x0, Math.min(w - 1, Math.ceil((cx + cw) * w)));
  const y1 = Math.max(y0, Math.min(h - 1, Math.ceil((cy + ch) * h)));

  const boxW = Math.max(1, x1 - x0 + 1);
  const boxH = Math.max(1, y1 - y0 + 1);
  const area = boxW * boxH;
  const step = area <= 48_000 ? 1 : Math.max(1, Math.floor(Math.sqrt(area / 48_000)));

  const candidates: Array<{ dist: number; r: number; g: number; b: number }> = [];

  for (let y = y0; y <= y1; y += step) {
    for (let x = x0; x <= x1; x += step) {
      const idx = (y * w + x) * 4;
      if (idx + 3 >= raster.rgba.length || raster.rgba[idx + 3] < 32) continue;
      const r = raster.rgba[idx];
      const g = raster.rgba[idx + 1];
      const b = raster.rgba[idx + 2];
      const dist = Math.hypot(r - bgR, g - bgG, b - bgB);
      if (dist >= 35) {
        candidates.push({ dist, r, g, b });
      }
    }
  }

  if (candidates.length === 0) {
    return defaultFg;
  }

  candidates.sort((a, b) => b.dist - a.dist);
  const topCount = Math.max(1, Math.ceil(candidates.length * 0.15));
  const topSlice = candidates.slice(0, topCount);

  const rs = topSlice.map((c) => c.r).sort((a, b) => a - b);
  const gs = topSlice.map((c) => c.g).sort((a, b) => a - b);
  const bs = topSlice.map((c) => c.b).sort((a, b) => a - b);
  const mid = Math.floor(topSlice.length / 2);

  const medR = rs[mid];
  const medG = gs[mid];
  const medB = bs[mid];
  const maxC = Math.max(medR, medG, medB);
  const minC = Math.min(medR, medG, medB);

  if (maxC < 28 && maxC - minC < 12) {
    return '#000000';
  }

  return rgbToHex(medR, medG, medB);
}

export interface PdfFontObjectLike {
  name?: string;
  fallbackName?: string;
  bold?: boolean;
  italic?: boolean;
  black?: boolean;
  serif?: boolean;
  isSerifFont?: boolean;
  monospace?: boolean;
  isMonospace?: boolean;
  ascent?: number;
}

export interface PdfTextContentStyleLike {
  fontFamily?: string;
  ascent?: number;
  descent?: number;
  vertical?: boolean;
}

/**
 * Resolves the true original PDF font family (`serif` | `sans` | `mono`), weight (`400` | `600` | `700`),
 * italic style, and clamped ascentRatio (`0.70..1.05`) by inspecting `page.commonObjs.get(item.fontName)`
 * alongside `textContent.styles[item.fontName]` instead of relying on opaque `"g_d0_f1"` aliases.
 */
export function resolvePdfFontStyle(
  item: { fontName?: string },
  styles?: Record<string, PdfTextContentStyleLike> | null,
  page?: Pick<PDFPageProxy, 'commonObjs'> | null
): ResolvedPdfFontStyle {
  const alias = item.fontName ?? '';
  const styleMeta = alias && styles ? styles[alias] : undefined;

  let fontObj: PdfFontObjectLike | null = null;
  try {
    if (alias && page?.commonObjs?.has(alias)) {
      fontObj = page.commonObjs.get(alias) as PdfFontObjectLike | null;
    }
  } catch {
    fontObj = null;
  }

  const rawFontName = fontObj?.name || alias;
  const cleanObjName = (fontObj?.name ?? '').replace(/^[A-Z]{6}\+/, '');
  const cleanAlias = alias.replace(/^[A-Z]{6}\+/, '');
  const cleanFontName = cleanObjName || cleanAlias;

  // Strip internal pdfjs alias tokens like g_d0_f1 from keyword matching so "f1" never triggers false matches
  const nonOpaqueAlias = /^g_d\d+_f\d+$/i.test(cleanAlias) ? '' : cleanAlias;
  const combined = `${cleanObjName} ${nonOpaqueAlias} ${styleMeta?.fontFamily ?? ''} ${fontObj?.fallbackName ?? ''}`.trim();
  const withoutSansSerif = combined.replace(/sans[-_\s]*serif/gi, ' ');

  let fontFamily: PdfFontFamily = 'sans';
  if (
    fontObj?.monospace ||
    fontObj?.isMonospace ||
    /courier|consolas|menlo|monaco|inconsolata|fira\s*code|jetbrains|source\s*code|mono|fixed/i.test(
      combined
    )
  ) {
    fontFamily = 'mono';
  } else if (
    fontObj?.serif ||
    fontObj?.isSerifFont ||
    /times|georgia|garamond|cambria|palatino|minion|baskerville|bookman|century|charter|merriweather|lora|playfair/i.test(
      combined
    ) ||
    /\bserif\b/i.test(withoutSansSerif)
  ) {
    fontFamily = 'serif';
  }

  const nameForStyle = `${cleanObjName} ${nonOpaqueAlias}`.trim();
  const isSemiBold =
    /demi|semibold|medium[-_]?bold|\b600\b/i.test(nameForStyle) &&
    !/extrabold|ultrabold|black|heavy|\b[789]00\b/i.test(nameForStyle) &&
    !fontObj?.black;

  const bold =
    Boolean(fontObj?.bold || fontObj?.black) ||
    /bold|black|heavy|demi|semibold|extrabold|ultrabold|[-_]b(?:d|i)?$|\b[6789]00\b/i.test(
      nameForStyle
    );

  const fontWeight: 400 | 600 | 700 = !bold ? 400 : isSemiBold ? 600 : 700;

  const italic =
    Boolean(fontObj?.italic) ||
    /italic|oblique|slanted|[-_]i$|[-_]bi$|bolditalic|boldoblique/i.test(
      nameForStyle
    );

  const rawAscent =
    (typeof fontObj?.ascent === 'number' && Number.isFinite(fontObj.ascent) && fontObj.ascent > 0
      ? fontObj.ascent
      : undefined) ??
    (typeof styleMeta?.ascent === 'number' && Number.isFinite(styleMeta.ascent) && styleMeta.ascent > 0
      ? styleMeta.ascent
      : undefined) ??
    0.88;

  const ascentRatio = Math.max(
    0.7,
    Math.min(1.05, Math.round(rawAscent * 1000) / 1000)
  );

  return {
    rawFontName,
    cleanFontName,
    fontFamily,
    bold,
    fontWeight,
    italic,
    ascentRatio,
  };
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
  const cx = Math.min(0.995, clamp01(nx));
  const cy = Math.min(0.995, clamp01(ny));
  const cw = clampFinite(nw, 0.005, 1 - cx, 0.005);
  const ch = clampFinite(nh, 0.005, 1 - cy, 0.005);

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
    const sx = Math.max(0, Math.min(source.canvas.width - 1, Math.floor(cx * source.canvas.width)));
    const sy = Math.max(0, Math.min(source.canvas.height - 1, Math.floor(cy * source.canvas.height)));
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

  if (isValidRasterSource(source.raster)) {
    const rw = Math.floor(source.raster.width);
    const rh = Math.floor(source.raster.height);
    const sx = Math.max(0, Math.min(rw - 1, Math.floor(cx * rw)));
    const sy = Math.max(0, Math.min(rh - 1, Math.floor(cy * rh)));
    const sw = Math.max(
      1,
      Math.min(rw - sx, Math.round(cw * rw))
    );
    const sh = Math.max(
      1,
      Math.min(rh - sy, Math.round(ch * rh))
    );
    const subRgba = new Uint8Array(sw * sh * 4);
    for (let row = 0; row < sh; row++) {
      const srcOff = ((sy + row) * rw + sx) * 4;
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
  fontWeight: 400 | 600 | 700;
  italic: boolean;
  ascentRatio: number;
  inkColor: string;
  bgColor: string;
  hasEOL: boolean;
}

interface MergedParagraphBlock {
  lines: RawTextSpan[];
  leftPt: number;
  rightPt: number;
  topPt: number;
  bottomPt: number;
  firstBaselineYPt: number;
  fontSizePt: number;
  fontFamily: PdfFontFamily;
  bold: boolean;
  fontWeight: 400 | 600 | 700;
  italic: boolean;
  ascentRatio: number;
  lineHeight: number;
  inkColor: string;
  bgColor: string;
  prevSameRowRightPt?: number;
  nextSameRowLeftPt?: number;
}

function parseOpRgbFillArgs(args: unknown): string | null {
  if (!Array.isArray(args) && !ArrayBuffer.isView(args)) return null;
  const arr = args as ArrayLike<unknown>;
  if (arr.length >= 1 && typeof arr[0] === 'string' && /^#[0-9a-f]{6}$/i.test(arr[0])) {
    return arr[0].toLowerCase();
  }
  if (arr.length >= 3) {
    const r0 = Number(arr[0]);
    const g0 = Number(arr[1]);
    const b0 = Number(arr[2]);
    if (!Number.isFinite(r0) || !Number.isFinite(g0) || !Number.isFinite(b0)) {
      return null;
    }
    const isTypedByte =
      args instanceof Uint8ClampedArray || args instanceof Uint8Array;
    const isUnitFloat =
      !isTypedByte &&
      r0 >= 0 &&
      r0 <= 1 &&
      g0 >= 0 &&
      g0 <= 1 &&
      b0 >= 0 &&
      b0 <= 1 &&
      (!Number.isInteger(r0) || !Number.isInteger(g0) || !Number.isInteger(b0));
    const r = isUnitFloat ? r0 * 255 : r0;
    const g = isUnitFloat ? g0 * 255 : g0;
    const b = isUnitFloat ? b0 * 255 : b0;
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    if (maxC < 28 && maxC - minC < 12 && maxC === 0) {
      return '#000000';
    }
    return rgbToHex(r, g, b);
  }
  return null;
}

/**
 * Extracts editable existing text blocks AND existing embedded PDF images from a `PDFPageProxy`.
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

  // Fetch operatorList first so pdfjs populates page.commonObjs with real embedded font descriptors
  // and so we can track exact vector fill colors alongside embedded Image XObjects!
  const opList = await page.getOperatorList();
  const OPS = pdfjs.OPS;

  // Walk operatorList once to record (a) exact vector text fill colors, (b) opaque mask rectangles, and (c) Image XObject boxes
  const gStateStack: Array<{ ctm: Mat2D; fillHex: string; fillAlpha: number }> = [];
  let ctm: Mat2D = [1, 0, 0, 1, 0, 0];
  let currentFillHex = '#000000';
  let currentFillAlpha = 1;
  let tm: Mat2D = [1, 0, 0, 1, 0, 0];
  let tlm: Mat2D = [1, 0, 0, 1, 0, 0];
  let textLeading = 0;
  let pendingRectMinMax: [number, number, number, number] | null = null;
  let opSeq = 0;

  const textShowColorOps: Array<{
    seq: number;
    x: number;
    y: number;
    fillHex: string;
    used?: boolean;
  }> = [];
  const opaqueMaskRects: Array<{
    seq: number;
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
  }> = [];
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
      gStateStack.push({
        ctm: [...ctm],
        fillHex: currentFillHex,
        fillAlpha: currentFillAlpha,
      });
    } else if (fn === OPS.restore) {
      const popped = gStateStack.pop();
      ctm = popped ? popped.ctm : [1, 0, 0, 1, 0, 0];
      currentFillHex = popped ? popped.fillHex : '#000000';
      currentFillAlpha = popped ? popped.fillAlpha : 1;
      pendingRectMinMax = null;
    } else if (fn === OPS.setGState && Array.isArray(args) && Array.isArray(args[0])) {
      for (const pair of args[0] as Array<[string, unknown]>) {
        if (Array.isArray(pair) && pair[0] === 'ca' && typeof pair[1] === 'number') {
          currentFillAlpha = pair[1];
        }
      }
    } else if (fn === OPS.transform && Array.isArray(args) && args.length >= 6) {
      ctm = multiplyMat2D(ctm, [
        Number(args[0]) || 0,
        Number(args[1]) || 0,
        Number(args[2]) || 0,
        Number(args[3]) || 0,
        Number(args[4]) || 0,
        Number(args[5]) || 0,
      ]);
    } else if (fn === OPS.constructPath && Array.isArray(args)) {
      const pathOps = args[0];
      const minMax = args[2];
      const isFilledBoxPath =
        Array.isArray(pathOps) &&
        ((pathOps.length === 1 && pathOps[0] === OPS.rectangle) ||
          (pathOps.length >= 4 &&
            pathOps.every(
              (op: number) =>
                op === OPS.moveTo ||
                op === OPS.lineTo ||
                op === OPS.closePath ||
                op === OPS.rectangle
            )));
      if (
        isFilledBoxPath &&
        (Array.isArray(minMax) || ArrayBuffer.isView(minMax)) &&
        (minMax as ArrayLike<number>).length >= 4
      ) {
        const mm = minMax as ArrayLike<number>;
        if (
          Number.isFinite(Number(mm[0])) &&
          Number.isFinite(Number(mm[1])) &&
          Number.isFinite(Number(mm[2])) &&
          Number.isFinite(Number(mm[3]))
        ) {
          pendingRectMinMax = [
            Number(mm[0]),
            Number(mm[1]),
            Number(mm[2]),
            Number(mm[3]),
          ];
        } else {
          pendingRectMinMax = null;
        }
      } else {
        pendingRectMinMax = null;
      }
    } else if (
      (fn === OPS.fill || fn === OPS.eoFill || fn === OPS.fillStroke) &&
      pendingRectMinMax
    ) {
      if (currentFillAlpha >= 0.95) {
        const fullMat = multiplyMat2D(vpMat, ctm);
        const [rx0, ry0, rx1, ry1] = pendingRectMinMax;
        const corners = [
          applyMat2D(fullMat, rx0, ry0),
          applyMat2D(fullMat, rx1, ry0),
          applyMat2D(fullMat, rx0, ry1),
          applyMat2D(fullMat, rx1, ry1),
        ];
        const minX = Math.min(...corners.map((c) => c[0]));
        const maxX = Math.max(...corners.map((c) => c[0]));
        const minY = Math.min(...corners.map((c) => c[1]));
        const maxY = Math.max(...corners.map((c) => c[1]));
        const wPt = maxX - minX;
        const hPt = maxY - minY;
        // Record localized mask/erasure boxes (ignore full-page background paper fills)
        if (wPt >= 4 && hPt >= 4 && !(wPt > pageW * 0.92 && hPt > pageH * 0.92)) {
          opSeq += 1;
          opaqueMaskRects.push({ seq: opSeq, minX, minY, maxX, maxY });
        }
      }
      pendingRectMinMax = null;
    } else if (fn === OPS.setFillRGBColor) {
      const parsed = parseOpRgbFillArgs(args);
      if (parsed) currentFillHex = parsed;
    } else if (fn === OPS.setFillGray && Array.isArray(args) && args.length >= 1) {
      const gVal = Math.max(0, Math.min(255, Math.round(Number(args[0]) * 255)));
      currentFillHex = rgbToHex(gVal, gVal, gVal);
    } else if (fn === OPS.beginText) {
      tm = [1, 0, 0, 1, 0, 0];
      tlm = [1, 0, 0, 1, 0, 0];
    } else if (fn === OPS.setLeading && Array.isArray(args) && args.length >= 1) {
      textLeading = Number(args[0]) || 0;
    } else if (fn === OPS.setTextMatrix && Array.isArray(args) && args.length >= 6) {
      tlm = [
        Number(args[0]) || 0,
        Number(args[1]) || 0,
        Number(args[2]) || 0,
        Number(args[3]) || 0,
        Number(args[4]) || 0,
        Number(args[5]) || 0,
      ];
      tm = [...tlm];
    } else if (fn === OPS.moveText && Array.isArray(args) && args.length >= 2) {
      tlm = multiplyMat2D(tlm, [1, 0, 0, 1, Number(args[0]) || 0, Number(args[1]) || 0]);
      tm = [...tlm];
    } else if (fn === OPS.setLeadingMoveText && Array.isArray(args) && args.length >= 2) {
      const tx = Number(args[0]) || 0;
      const ty = Number(args[1]) || 0;
      textLeading = -ty;
      tlm = multiplyMat2D(tlm, [1, 0, 0, 1, tx, ty]);
      tm = [...tlm];
    } else if (fn === OPS.nextLine) {
      tlm = multiplyMat2D(tlm, [1, 0, 0, 1, 0, -textLeading]);
      tm = [...tlm];
    } else if (
      fn === OPS.showText ||
      fn === OPS.showSpacedText ||
      fn === OPS.nextLineShowText ||
      fn === OPS.nextLineSetSpacingShowText
    ) {
      if (fn === OPS.nextLineShowText || fn === OPS.nextLineSetSpacingShowText) {
        tlm = multiplyMat2D(tlm, [1, 0, 0, 1, 0, -textLeading]);
        tm = [...tlm];
      }
      const fullTextMat = multiplyMat2D(vpMat, multiplyMat2D(ctm, tm));
      opSeq += 1;
      textShowColorOps.push({
        seq: opSeq,
        x: fullTextMat[4],
        y: fullTextMat[5],
        fillHex: currentFillHex,
      });
    } else if (fn === OPS.paintFormXObjectBegin) {
      gStateStack.push({
        ctm: [...ctm],
        fillHex: currentFillHex,
        fillAlpha: currentFillAlpha,
      });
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
      const popped = gStateStack.pop();
      ctm = popped ? popped.ctm : [1, 0, 0, 1, 0, 0];
      currentFillHex = popped ? popped.fillHex : '#000000';
      currentFillAlpha = popped ? popped.fillAlpha : 1;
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

  // Extract text items with full resolved font descriptors & ink colors
  const textContent = await page.getTextContent();
  const styles = (textContent.styles ?? {}) as Record<string, PdfTextContentStyleLike>;

  const rawSpans: RawTextSpan[] = [];
  for (const rawItem of textContent.items) {
    if (!('str' in rawItem)) continue;
    const str = rawItem.str;
    if (!str || !str.trim()) continue;

    const itemMat = rawItem.transform as Mat2D;
    const m = multiplyMat2D(vpMat, itemMat);
    const rawFontHeight =
      Math.hypot(m[2], m[3]) ||
      Math.hypot(m[0], m[1]) ||
      Math.abs(rawItem.height) ||
      12;
    // Preserve exact 0.1pt precision (e.g. 10.5pt, 11.5pt)
    const fontSizePt = Math.max(6, Math.min(96, Math.round(rawFontHeight * 10) / 10));

    const resolvedFont = resolvePdfFontStyle(rawItem, styles, page);
    const leftPt = m[4];
    const baselineYPt = m[5];
    const widthPt =
      rawItem.width > 0
        ? rawItem.width * viewport.scale
        : Math.max(fontSizePt * 0.5, str.length * fontSizePt * 0.52);

    const topPt = baselineYPt - fontSizePt * resolvedFont.ascentRatio;
    const bottomPt = baselineYPt + fontSizePt * 0.26;

    // Match earliest unused showText vector fill color operator at this baseline/position
    let opFillHex: string | undefined;
    let matchedSeq = -1;
    let bestOpDist = Infinity;
    let bestOpIdx = -1;
    for (let opIdx = 0; opIdx < textShowColorOps.length; opIdx++) {
      const op = textShowColorOps[opIdx];
      if (op.used) continue;
      const dy = Math.abs(op.y - baselineYPt);
      const dx = Math.abs(op.x - leftPt);
      if (dy <= Math.max(3, fontSizePt * 0.55) && dx <= Math.max(18, widthPt + fontSizePt * 1.5)) {
        const score = dy * 4 + dx + opIdx * 0.05;
        if (score < bestOpDist) {
          bestOpDist = score;
          bestOpIdx = opIdx;
        }
      }
    }
    if (bestOpIdx >= 0) {
      opFillHex = textShowColorOps[bestOpIdx].fillHex;
      matchedSeq = textShowColorOps[bestOpIdx].seq;
      textShowColorOps[bestOpIdx].used = true;
    }

    // Skip ghost text runs that were subsequently covered by an opaque Pass 1 mask rectangle!
    if (matchedSeq >= 0 && opaqueMaskRects.length > 0) {
      const midY = baselineYPt - fontSizePt * 0.35;
      const occludedByLaterMask = opaqueMaskRects.some((mask) => {
        if (mask.seq <= matchedSeq) return false;
        if (midY < mask.minY - 2 || midY > mask.maxY + 2) return false;
        const overlapLeft = Math.max(leftPt, mask.minX);
        const overlapRight = Math.min(leftPt + widthPt, mask.maxX);
        const overlapW = Math.max(0, overlapRight - overlapLeft);
        return overlapW >= Math.max(1, widthPt) * 0.7;
      });
      if (occludedByLaterMask) {
        continue;
      }
    }

    const spanNx = clamp01(leftPt / pageW);
    const spanNy = clamp01(topPt / pageH);
    const spanNw = Math.max(0.008, Math.min(1 - spanNx, widthPt / pageW));
    const spanNh = Math.max(0.008, Math.min(1 - spanNy, (bottomPt - topPt) / pageH));

    const bgColor = samplePerimeterMaskColor(raster, spanNx, spanNy, spanNw, spanNh);
    const sampledInk = sampleCoreStrokeInkColor(
      raster,
      spanNx,
      spanNy,
      spanNw,
      spanNh,
      bgColor,
      opFillHex ?? '#000000'
    );

    // If vector fill color is present and agrees with canvas core-stroke sample within AA tolerance,
    // keep exact vector hex so thin 10pt italic/monospace strokes never drift by a few RGB units.
    const inkColor =
      !raster && opFillHex
        ? opFillHex
        : opFillHex && colorDistanceHex(sampledInk, opFillHex) < 38
          ? opFillHex
          : sampledInk;

    rawSpans.push({
      str,
      leftPt,
      rightPt: leftPt + widthPt,
      baselineYPt,
      topPt,
      bottomPt,
      fontSizePt,
      fontFamily: resolvedFont.fontFamily,
      bold: resolvedFont.bold,
      fontWeight: resolvedFont.fontWeight,
      italic: resolvedFont.italic,
      ascentRatio: resolvedFont.ascentRatio,
      inkColor,
      bgColor,
      hasEOL: Boolean(rawItem.hasEOL),
    });
  }

  // Sort top-to-bottom by baseline bucket, then left-to-right
  rawSpans.sort((a, b) => {
    const lineDiff = a.baselineYPt - b.baselineYPt;
    const tol = Math.max(a.fontSizePt, b.fontSizePt) * 0.35;
    if (Math.abs(lineDiff) > tol) return lineDiff;
    return a.leftPt - b.leftPt;
  });

  // Pass A: Same-line horizontal merging while preserving `Bold Label:` + `Regular Value` splits!
  const lineRuns: RawTextSpan[] = [];
  for (const span of rawSpans) {
    const prev = lineRuns[lineRuns.length - 1];
    if (prev && !prev.hasEOL) {
      const maxFs = Math.max(prev.fontSizePt, span.fontSizePt);
      const sameBaseline = Math.abs(prev.baselineYPt - span.baselineYPt) <= maxFs * 0.35;
      const sameSize = Math.abs(prev.fontSizePt - span.fontSizePt) <= Math.max(1.8, prev.fontSizePt * 0.2);
      const dx = span.leftPt - prev.rightPt;
      const withinHorizontalGap = dx >= -prev.fontSizePt * 0.5 && dx <= maxFs * 1.5;

      const fontOrWeightChanged =
        prev.bold !== span.bold ||
        prev.italic !== span.italic ||
        prev.fontFamily !== span.fontFamily;
      const colorChanged = colorDistanceHex(prev.inkColor, span.inkColor) > 28;
      const styleChanged = fontOrWeightChanged || colorChanged;
      const leftEndsWithColon = /:\s*$/.test(prev.str);

      // Do NOT merge across `Bold Label:` + `Regular Value` transitions or separated style changes!
      const splitForStyleTransition =
        (styleChanged && leftEndsWithColon) ||
        (fontOrWeightChanged && dx > maxFs * 0.35) ||
        (colorChanged && dx > maxFs * 0.25);

      if (sameBaseline && sameSize && withinHorizontalGap && !splitForStyleTransition) {
        const needsSpace =
          dx > prev.fontSizePt * 0.16 &&
          !prev.str.endsWith(' ') &&
          !span.str.startsWith(' ');
        prev.str = `${prev.str}${needsSpace ? ' ' : ''}${span.str}`;
        prev.rightPt = Math.max(prev.rightPt, span.rightPt);
        prev.topPt = Math.min(prev.topPt, span.topPt);
        prev.bottomPt = Math.max(prev.bottomPt, span.bottomPt);
        prev.hasEOL = span.hasEOL;
        continue;
      }
    }
    lineRuns.push({ ...span });
  }

  // Identify same-baseline neighbors so multi-column / Label+Value rows stay independent
  // and so originMaskBox horizontal padding never clips an adjacent `Label:` colon!
  const rowCounts = new Array<number>(lineRuns.length).fill(1);
  const prevSameRowRightPt = new Array<number | undefined>(lineRuns.length).fill(undefined);
  const nextSameRowLeftPt = new Array<number | undefined>(lineRuns.length).fill(undefined);

  let rowStart = 0;
  while (rowStart < lineRuns.length) {
    let rowEnd = rowStart;
    while (
      rowEnd + 1 < lineRuns.length &&
      Math.abs(lineRuns[rowEnd + 1].baselineYPt - lineRuns[rowStart].baselineYPt) <=
        Math.max(lineRuns[rowEnd + 1].fontSizePt, lineRuns[rowStart].fontSizePt) * 0.35
    ) {
      rowEnd += 1;
    }
    const count = rowEnd - rowStart + 1;
    for (let k = rowStart; k <= rowEnd; k++) {
      rowCounts[k] = count;
      if (k > rowStart) {
        prevSameRowRightPt[k] = lineRuns[k - 1].rightPt;
      }
      if (k < rowEnd) {
        nextSameRowLeftPt[k] = lineRuns[k + 1].leftPt;
      }
    }
    rowStart = rowEnd + 1;
  }

  // Pass B: Group consecutive uniform-style prose lines into multi-line Paragraph Blocks
  // and measure exact baseline-to-baseline `lineHeight` ratio (`median(dy_i) / fontSizePt`).
  const blocks: MergedParagraphBlock[] = [];
  for (let i = 0; i < lineRuns.length; i++) {
    const run = lineRuns[i];
    const prevBlock = blocks[blocks.length - 1];

    let canMergeIntoParagraph = false;
    if (prevBlock && rowCounts[i] === 1 && prevBlock.prevSameRowRightPt === undefined && prevBlock.nextSameRowLeftPt === undefined) {
      const lastLine = prevBlock.lines[prevBlock.lines.length - 1];
      const sameStyle =
        lastLine.fontFamily === run.fontFamily &&
        lastLine.bold === run.bold &&
        lastLine.italic === run.italic &&
        Math.abs(lastLine.fontSizePt - run.fontSizePt) <= 1.0 &&
        colorDistanceHex(lastLine.inkColor, run.inkColor) <= 28;

      const dy = run.baselineYPt - lastLine.baselineYPt;
      const validLeading =
        dy >= lastLine.fontSizePt * 0.95 && dy <= lastLine.fontSizePt * 1.85;

      const consistentLeading =
        prevBlock.lines.length < 2 ||
        Math.abs(
          dy -
            (prevBlock.lines[prevBlock.lines.length - 1].baselineYPt -
              prevBlock.lines[prevBlock.lines.length - 2].baselineYPt)
        ) <= lastLine.fontSizePt * 0.28;

      const alignedLeftMargin =
        Math.abs(run.leftPt - prevBlock.leftPt) <= lastLine.fontSizePt * 1.8;

      const upperWidthNorm = (lastLine.rightPt - lastLine.leftPt) / pageW;
      const looksLikeShortFormField =
        upperWidthNorm < 0.58 && /^[A-Za-z][A-Za-z0-9\s/()-]{1,24}:\s+\S/.test(lastLine.str);
      const isFlowingProseUpper = upperWidthNorm >= 0.42 && !looksLikeShortFormField;

      canMergeIntoParagraph =
        sameStyle &&
        validLeading &&
        consistentLeading &&
        alignedLeftMargin &&
        isFlowingProseUpper;
    }

    if (canMergeIntoParagraph && prevBlock) {
      prevBlock.lines.push(run);
      prevBlock.leftPt = Math.min(prevBlock.leftPt, run.leftPt);
      prevBlock.rightPt = Math.max(prevBlock.rightPt, run.rightPt);
      prevBlock.topPt = Math.min(prevBlock.topPt, run.topPt);
      prevBlock.bottomPt = Math.max(prevBlock.bottomPt, run.bottomPt);

      const dys: number[] = [];
      for (let k = 1; k < prevBlock.lines.length; k++) {
        dys.push(prevBlock.lines[k].baselineYPt - prevBlock.lines[k - 1].baselineYPt);
      }
      dys.sort((a, b) => a - b);
      const medianDy = dys[Math.floor(dys.length / 2)];
      const measuredRatio = medianDy / prevBlock.fontSizePt;
      prevBlock.lineHeight = Math.max(
        1.05,
        Math.min(1.85, Math.round(measuredRatio * 100) / 100)
      );
      continue;
    }

    blocks.push({
      lines: [run],
      leftPt: run.leftPt,
      rightPt: run.rightPt,
      topPt: run.topPt,
      bottomPt: run.bottomPt,
      firstBaselineYPt: run.baselineYPt,
      fontSizePt: run.fontSizePt,
      fontFamily: run.fontFamily,
      bold: run.bold,
      fontWeight: run.fontWeight,
      italic: run.italic,
      ascentRatio: run.ascentRatio,
      lineHeight: 1.24,
      inkColor: run.inkColor,
      bgColor: run.bgColor,
      prevSameRowRightPt: prevSameRowRightPt[i],
      nextSameRowLeftPt: nextSameRowLeftPt[i],
    });
  }

  const textItems: ExtractedPdfTextItem[] = blocks.map((blk, idx) => {
    const rawPadLeft = Math.max(1.6, blk.fontSizePt * 0.12);
    const rawPadRight = Math.max(2.0, blk.fontSizePt * (blk.italic ? 0.22 : 0.15));
    const leftNeighborGap =
      blk.prevSameRowRightPt !== undefined
        ? Math.max(0, blk.leftPt - blk.prevSameRowRightPt)
        : Infinity;
    const rightNeighborGap =
      blk.nextSameRowLeftPt !== undefined
        ? Math.max(0, blk.nextSameRowLeftPt - blk.rightPt)
        : Infinity;

    const padLeft = Math.min(rawPadLeft, leftNeighborGap * 0.46);
    const padRight = Math.min(rawPadRight, rightNeighborGap * 0.46);
    const padTop = Math.max(1.5, blk.fontSizePt * 0.12);
    const padBottom = Math.max(1.8, blk.fontSizePt * 0.14);

    const origX = clamp01((blk.leftPt - padLeft) / pageW);
    const origY = clamp01((blk.topPt - padTop) / pageH);
    const origW = Math.max(
      0.012,
      Math.min(1 - origX, (blk.rightPt - blk.leftPt + padLeft + padRight) / pageW)
    );
    const origH = Math.max(
      0.012,
      Math.min(1 - origY, (blk.bottomPt - blk.topPt + padTop + padBottom) / pageH)
    );

    const x = clamp01(blk.leftPt / pageW);
    const y = clamp01((blk.firstBaselineYPt - blk.fontSizePt * blk.ascentRatio) / pageH);
    // Give comfortable right margin when no right-hand neighbor sits on the same baseline
    const rightBreathingPt =
      rightNeighborGap < blk.fontSizePt * 3
        ? Math.min(padRight, rightNeighborGap * 0.8)
        : Math.max(blk.fontSizePt * 0.6, 8);
    const width = Math.max(
      origW,
      Math.min(1 - x, (blk.rightPt - blk.leftPt + rightBreathingPt) / pageW)
    );
    const height = Math.max(
      0.012,
      Math.min(1 - y, (blk.bottomPt - (blk.firstBaselineYPt - blk.fontSizePt * blk.ascentRatio) + padBottom) / pageH)
    );

    const bgMaskColor = raster
      ? samplePerimeterMaskColor(raster, origX, origY, origW, origH)
      : blk.bgColor;

    // Join soft-wrapped prose paragraph lines with spaces so editing words in the middle
    // of a paragraph reflows naturally across lines without leaving jagged orphan lines!
    const joinedText =
      blk.lines.length > 1
        ? blk.lines.map((l) => l.str.trim()).join(' ')
        : blk.lines[0].str.trimEnd();

    return {
      id: `pdf-text-p${pageIndex}-${idx}`,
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
      x,
      y,
      width,
      height,
      originalText: joinedText,
      text: joinedText,
      fontSizePt: blk.fontSizePt,
      fontFamily: blk.fontFamily,
      bold: blk.bold,
      fontWeight: blk.fontWeight,
      italic: blk.italic,
      ascentRatio: blk.ascentRatio,
      lineHeight: blk.lineHeight,
      lineCount: blk.lines.length,
      isParagraph: blk.lines.length > 1,
      textColor: blk.inkColor,
      backgroundMaskColor: bgMaskColor,
      maskColor: bgMaskColor,
      deleted: false,
    };
  });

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
export async function inspectPdfDocument(
  pdfBytes: Uint8Array
): Promise<InspectedPdfDocument> {
  if (!pdfBytes || pdfBytes.byteLength === 0) {
    throw new Error('Cannot inspect an empty PDF buffer.');
  }

  const pdfjs = getPdfJs();
  const loadingTask = pdfjs.getDocument({
    data: pdfBytes.slice(),
    isEvalSupported: false,
    disableFontFace: true,
    verbosity: pdfjs.VerbosityLevel?.ERRORS ?? 0,
  });

  let pdfDoc: PDFDocumentProxy | null = null;
  const pages: InspectedPdfPage[] = [];
  const round2 = (v: number) => Number(v.toFixed(2));
  const round4 = (v: number) => Number(v.toFixed(4));

  try {
    pdfDoc = await loadingTask.promise;
    if (pdfDoc.numPages < 1) {
      throw new Error('Cannot inspect a PDF with 0 pages.');
    }
    for (let pageNumber = 1; pageNumber <= pdfDoc.numPages; pageNumber++) {
      const pageIndex = pageNumber - 1;
      const pdfPage = await pdfDoc.getPage(pageNumber);
      try {
        const viewport = pdfPage.getViewport({ scale: 1 });
        const extracted = await extractEditablePageElementsFromPage(pdfPage, pageIndex);
        const vpW = Math.max(1, extracted.pageWidthPt);
        const vpH = Math.max(1, extracted.pageHeightPt);

        const textBlocks: InspectedPdfTextBlock[] = extracted.textItems.map((t, idx) => ({
          id: `p${pageNumber}-text-${idx}`,
          text: t.text,
          x: round2(t.origX * vpW),
          y: round2(t.origY * vpH),
          width: round2(t.origW * vpW),
          height: round2(t.origH * vpH),
          xNorm: round4(t.origX),
          yNorm: round4(t.origY),
          widthNorm: round4(t.origW),
          heightNorm: round4(t.origH),
          fontSize: round2(t.fontSizePt),
          fontName:
            t.fontFamily === 'serif'
              ? t.bold
                ? 'Times-Bold'
                : t.italic
                  ? 'Times-Italic'
                  : 'Times-Roman'
              : t.fontFamily === 'mono'
                ? t.bold
                  ? 'Courier-Bold'
                  : 'Courier'
                : t.bold
                  ? 'Helvetica-Bold'
                  : 'Helvetica',
        }));

        const images: InspectedPdfImageBox[] = extracted.imageItems.map((im, idx) => ({
          id: `p${pageNumber}-img-${idx}`,
          name: `image-${idx}`,
          x: round2(im.origX * vpW),
          y: round2(im.origY * vpH),
          width: round2(im.origW * vpW),
          height: round2(im.origH * vpH),
          xNorm: round4(im.origX),
          yNorm: round4(im.origY),
          widthNorm: round4(im.origW),
          heightNorm: round4(im.origH),
        }));

        pages.push({
          pageNumber,
          pageIndex,
          widthPt: round2(vpW),
          heightPt: round2(vpH),
          rotation: viewport.rotation,
          textBlocks,
          images,
        });
      } finally {
        pdfPage.cleanup();
      }
    }
  } finally {
    if (pdfDoc) {
      await pdfDoc.destroy();
    } else {
      await loadingTask.destroy();
    }
  }

  return {
    pageCount: pages.length,
    pages,
  };
}

export async function extractEditablePageElements(
  pdfBytes: Uint8Array
): Promise<InspectedPdfDocument>;
export async function extractEditablePageElements(
  pdfSource: PDFDocumentProxy | Uint8Array,
  pageIndex: number,
  options?: {
    renderedCanvas?: HTMLCanvasElement | null;
    raster?: InspectableRasterSource | null;
    includeFullPageScans?: boolean;
  }
): Promise<ExtractedPageElements>;
export async function extractEditablePageElements(
  pdfSource: PDFDocumentProxy | Uint8Array,
  pageIndex?: number,
  options: {
    renderedCanvas?: HTMLCanvasElement | null;
    raster?: InspectableRasterSource | null;
    includeFullPageScans?: boolean;
  } = {}
): Promise<ExtractedPageElements | InspectedPdfDocument> {
  if (pageIndex === undefined) {
    if (!(pdfSource instanceof Uint8Array)) {
      throw new Error('extractEditablePageElements(pdfBytes) requires a Uint8Array when pageIndex is omitted.');
    }
    return inspectPdfDocument(pdfSource);
  }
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
      try {
        return await extractEditablePageElementsFromPage(page, safeIndex, options);
      } finally {
        page.cleanup();
      }
    } finally {
      await doc.destroy();
      await loadingTask.destroy();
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
  const nx = Math.min(0.985, clamp01(box.x));
  const ny = Math.min(0.985, clamp01(box.y));
  const nw = clampFinite(box.width, 0.015, 1 - nx, 0.015);
  const nh = clampFinite(box.height, 0.015, 1 - ny, 0.015);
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
