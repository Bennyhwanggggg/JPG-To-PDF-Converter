import {
  LineCapStyle,
  PDFDocument,
  type PDFFont,
  type PDFImage,
  type PDFPage,
  StandardFonts,
  degrees,
  rgb,
  type Color,
} from 'pdf-lib';

export type AnnotationLayer = 'source-mask' | 'source-replacement' | 'user';
export type PdfFontFamily = 'sans' | 'serif' | 'mono';

export type AnnotationKind =
  | 'text'
  | 'pen'
  | 'ink'
  | 'highlighter'
  | 'highlight'
  | 'rectangle'
  | 'rect'
  | 'ellipse'
  | 'line'
  | 'image'
  | 'mask'
  | 'whiteout';

export interface NormalizedPoint {
  x: number;
  y: number;
}

export type InkPoint = NormalizedPoint;

export interface BaseAnnotation {
  id?: string;
  pageIndex: number;
  layer?: AnnotationLayer;
  opacity?: number;
}

export interface TextPdfAnnotation extends BaseAnnotation {
  kind?: 'text';
  type?: 'text';
  x: number;
  y: number;
  width?: number;
  height?: number;
  text: string;
  fontSize?: number;
  fontFamily?: PdfFontFamily;
  bold?: boolean;
  italic?: boolean;
  color?: string;
  colorHex?: string;
  backgroundColor?: string;
  backgroundColorHex?: string;
  padding?: number;
}

export interface MaskPdfAnnotation extends BaseAnnotation {
  kind?: 'mask' | 'whiteout';
  type?: 'mask' | 'whiteout';
  x: number;
  y: number;
  width: number;
  height: number;
  fillColor?: string;
  color?: string;
  colorHex?: string;
}

export interface RectOrHighlightPdfAnnotation extends BaseAnnotation {
  kind?: 'rect' | 'rectangle' | 'highlight' | 'highlighter';
  type?: 'rect' | 'rectangle' | 'highlight' | 'highlighter';
  x: number;
  y: number;
  width: number;
  height: number;
  strokeColor?: string;
  fillColor?: string;
  color?: string;
  colorHex?: string;
  backgroundColorHex?: string;
  strokeWidth?: number;
}

export interface EllipsePdfAnnotation extends BaseAnnotation {
  kind?: 'ellipse';
  type?: 'ellipse';
  x: number;
  y: number;
  width: number;
  height: number;
  strokeColor?: string;
  fillColor?: string;
  color?: string;
  colorHex?: string;
  backgroundColorHex?: string;
  strokeWidth?: number;
}

export interface LinePdfAnnotation extends BaseAnnotation {
  kind?: 'line';
  type?: 'line';
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  x?: number;
  y?: number;
  endX?: number;
  endY?: number;
  width?: number;
  height?: number;
  strokeColor?: string;
  color?: string;
  colorHex?: string;
  strokeWidth?: number;
  thickness?: number;
}

export interface InkPdfAnnotation extends BaseAnnotation {
  kind?: 'ink' | 'pen' | 'highlighter';
  type?: 'ink' | 'pen' | 'highlighter';
  points: InkPoint[];
  strokeColor?: string;
  color?: string;
  colorHex?: string;
  thickness?: number;
  strokeWidth?: number;
  isHighlighter?: boolean;
}

export interface ImagePdfAnnotation extends BaseAnnotation {
  kind?: 'image';
  type?: 'image';
  x: number;
  y: number;
  width: number;
  height: number;
  imageBytes?: Uint8Array | string;
  dataUrl?: string;
  imageDataUrl?: string;
  mimeType?: 'image/png' | 'image/jpeg' | string;
  imageMimeType?: string;
}

export interface PdfAnnotationItem {
  id: string;
  pageIndex: number;
  kind: AnnotationKind;
  layer?: AnnotationLayer;
  x: number;
  y: number;
  width: number;
  height: number;
  text?: string;
  fontSize?: number;
  fontFamily?: PdfFontFamily;
  bold?: boolean;
  italic?: boolean;
  colorHex?: string;
  color?: string;
  backgroundColorHex?: string;
  backgroundColor?: string;
  fillColor?: string;
  strokeColor?: string;
  strokeWidth?: number;
  thickness?: number;
  opacity?: number;
  padding?: number;
  points?: NormalizedPoint[];
  endX?: number;
  endY?: number;
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  isHighlighter?: boolean;
  imageBytes?: Uint8Array | string;
  imageMimeType?: string;
  mimeType?: string;
  imageDataUrl?: string;
  dataUrl?: string;
}

export type TextAnnotation = TextPdfAnnotation;
export type MaskAnnotation = MaskPdfAnnotation;
export type RectAnnotation = RectOrHighlightPdfAnnotation;
export type HighlightAnnotation = RectOrHighlightPdfAnnotation;
export type EllipseAnnotation = EllipsePdfAnnotation;
export type LineAnnotation = LinePdfAnnotation;
export type InkAnnotation = InkPdfAnnotation;
export type ImageAnnotation = ImagePdfAnnotation;

export type PdfAnnotation =
  | TextPdfAnnotation
  | MaskPdfAnnotation
  | RectOrHighlightPdfAnnotation
  | EllipsePdfAnnotation
  | LinePdfAnnotation
  | InkPdfAnnotation
  | ImagePdfAnnotation
  | PdfAnnotationItem;

export interface PdfSignaturePlacement {
  id?: string;
  pageIndex?: number;
  applyToAllPages?: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
  dataUrl?: string;
  imageDataUrl?: string;
  imageBytes?: Uint8Array | string;
  pngBytes?: Uint8Array;
  mimeType?: 'image/png' | 'image/jpeg';
  signerName?: string;
  dateText?: string;
  captionColor?: string;
  includeCaption?: boolean;
  opacity?: number;
}

export type SignaturePlacement = PdfSignaturePlacement;

const PNG_CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32Bytes(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = PNG_CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function adler32Bytes(bytes: Uint8Array): number {
  let a = 1;
  let b = 0;
  const mod = 65521;
  for (let i = 0; i < bytes.length; i++) {
    a = (a + bytes[i]) % mod;
    b = (b + a) % mod;
  }
  return ((b << 16) | a) >>> 0;
}

function createPngChunk(typeAscii: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(12 + data.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length, false);
  for (let i = 0; i < 4; i++) {
    chunk[4 + i] = typeAscii.charCodeAt(i);
  }
  chunk.set(data, 8);
  const crc = crc32Bytes(chunk.subarray(4, 8 + data.length));
  view.setUint32(8 + data.length, crc, false);
  return chunk;
}

/**
 * Self-contained RFC-2083 RGBA8 PNG encoder (stored DEFLATE blocks) so signature & lifted-region
 * cropping works identically in both browser and headless Node/Vitest environments.
 */
export function encodeRgbaToPng(
  width: number,
  height: number,
  rgba: Uint8Array | Uint8ClampedArray
): Uint8Array {
  const w = Math.max(1, Math.floor(width));
  const h = Math.max(1, Math.floor(height));
  const rowBytes = w * 4 + 1;
  const rawScanlines = new Uint8Array(rowBytes * h);

  for (let y = 0; y < h; y++) {
    const rowStart = y * rowBytes;
    rawScanlines[rowStart] = 0;
    const srcStart = y * w * 4;
    const copyLen = Math.min(w * 4, Math.max(0, rgba.length - srcStart));
    if (copyLen > 0) {
      rawScanlines.set(rgba.subarray(srcStart, srcStart + copyLen), rowStart + 1);
    }
  }

  const maxBlock = 65535;
  const numBlocks = Math.max(1, Math.ceil(rawScanlines.length / maxBlock));
  const zlibData = new Uint8Array(2 + numBlocks * 5 + rawScanlines.length + 4);
  zlibData[0] = 0x78;
  zlibData[1] = 0x01;

  let offset = 2;
  for (let b = 0; b < numBlocks; b++) {
    const start = b * maxBlock;
    const end = Math.min(rawScanlines.length, start + maxBlock);
    const len = end - start;
    zlibData[offset++] = b === numBlocks - 1 ? 1 : 0;
    zlibData[offset++] = len & 0xff;
    zlibData[offset++] = (len >>> 8) & 0xff;
    const nlen = ~len & 0xffff;
    zlibData[offset++] = nlen & 0xff;
    zlibData[offset++] = (nlen >>> 8) & 0xff;
    zlibData.set(rawScanlines.subarray(start, end), offset);
    offset += len;
  }

  const adler = adler32Bytes(rawScanlines);
  new DataView(zlibData.buffer, offset, 4).setUint32(0, adler, false);

  const ihdr = new Uint8Array(13);
  const ihdrView = new DataView(ihdr.buffer);
  ihdrView.setUint32(0, w, false);
  ihdrView.setUint32(4, h, false);
  ihdr[8] = 8;
  ihdr[9] = 6;

  const signature = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdrChunk = createPngChunk('IHDR', ihdr);
  const idatChunk = createPngChunk('IDAT', zlibData);
  const iendChunk = createPngChunk('IEND', new Uint8Array(0));

  const out = new Uint8Array(
    signature.length + ihdrChunk.length + idatChunk.length + iendChunk.length
  );
  let pos = 0;
  for (const part of [signature, ihdrChunk, idatChunk, iendChunk]) {
    out.set(part, pos);
    pos += part.length;
  }
  return out;
}

export function parseHexRgb255(hex: string): { r: number; g: number; b: number } {
  const cleaned = (hex || '').trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    return {
      r: parseInt(cleaned[0] + cleaned[0], 16),
      g: parseInt(cleaned[1] + cleaned[1], 16),
      b: parseInt(cleaned[2] + cleaned[2], 16),
    };
  }
  if (/^[0-9a-fA-F]{6,8}$/.test(cleaned)) {
    return {
      r: parseInt(cleaned.slice(0, 2), 16),
      g: parseInt(cleaned.slice(2, 4), 16),
      b: parseInt(cleaned.slice(4, 6), 16),
    };
  }
  return { r: 15, g: 23, b: 42 };
}

/**
 * Clamps canvas backing dimensions strictly below iOS Mobile Safari's 16,777,216-pixel ceiling.
 */
export function clampDimensionsForWebKitCanvas(
  width: number,
  height: number
): { width: number; height: number } {
  const maxPixels = 16_777_216;
  const maxSide = 4096;
  let w = Math.max(1, Math.round(width));
  let h = Math.max(1, Math.round(height));

  if (w > maxSide || h > maxSide) {
    const sideScale = maxSide / Math.max(w, h);
    w = Math.max(1, Math.floor(w * sideScale));
    h = Math.max(1, Math.floor(h * sideScale));
  }
  if (w * h > maxPixels) {
    const areaScale = Math.sqrt(maxPixels / (w * h));
    w = Math.max(1, Math.floor(w * areaScale));
    h = Math.max(1, Math.floor(h * areaScale));
  }
  return { width: w, height: h };
}

const UNICODE_WINANSI_REPLACEMENTS: Array<[RegExp, string]> = [
  [/\u2192|\u2794|\u279C|\u27A1/g, '->'],
  [/\u2190/g, '<-'],
  [/\u2194/g, '<->'],
  [/\u21D2/g, '=>'],
  [/\u2713|\u2714|\u2705|\u2611/g, '[OK]'],
  [/\u2717|\u2718|\u274C|\u2612/g, '[X]'],
  [/\u2022|\u25CF|\u25AA|\u25B8/g, '*'],
  [/\u2014|\u2013|\u2212/g, '-'],
  [/\u201C|\u201D|\u201E/g, '"'],
  [/\u2018|\u2019|\u201A/g, "'"],
  [/\u2026/g, '...'],
  [/\u00A0|\u202F|\u2009/g, ' '],
  [/\u200B|\u200C|\u200D|\uFEFF|\uFE0F/g, ''],
];

/**
 * Sanitizes arbitrary Unicode input so standard WinAnsi PDF fonts never throw
 * encoding exceptions while preserving readable ASCII substitutions and newlines.
 */
export function toWinAnsiSafe(text: string, font?: PDFFont): string {
  if (!text) return '';
  let normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  for (const [pattern, replacement] of UNICODE_WINANSI_REPLACEMENTS) {
    normalized = normalized.replace(pattern, replacement);
  }

  let out = '';
  for (const ch of normalized) {
    if (ch === '\n') {
      out += '\n';
      continue;
    }
    if (ch === '\t') {
      out += '  ';
      continue;
    }
    const code = ch.codePointAt(0) ?? 0;
    if (code < 0x20) {
      continue;
    }
    if (font) {
      try {
        font.encodeText(ch);
        out += ch;
      } catch {
        out += code > 0xff ? '?' : '';
      }
    } else if (
      (code >= 0x20 && code <= 0x7e) ||
      (code >= 0xa1 && code <= 0xff)
    ) {
      out += ch;
    } else {
      out += '?';
    }
  }
  return out;
}

const LAYER_ORDER: Record<AnnotationLayer, number> = {
  'source-mask': 0,
  'source-replacement': 1,
  user: 2,
};

/**
 * Enforces strict 3-pass Z-ordering:
 *   Pass 1 ('source-mask'): Background masks covering moved/edited/deleted original PDF items
 *   Pass 2 ('source-replacement'): Replacement text & images for modified/moved PDF items
 *   Pass 3 ('user'): User-added annotations (text, images, pen, highlighter, shapes, whiteout)
 *                    preserving exact creation order.
 */
export function sortAnnotationsForExport<T extends { layer?: AnnotationLayer }>(
  annotations: readonly T[]
): T[] {
  return annotations
    .map((item, idx) => ({
      item,
      idx,
      rank: LAYER_ORDER[item.layer ?? 'user'] ?? 2,
    }))
    .sort((a, b) => (a.rank !== b.rank ? a.rank - b.rank : a.idx - b.idx))
    .map((entry) => entry.item);
}

/**
 * Width-aware multi-line word wrapper for WYSIWYG PDF text export.
 * Respects explicit `\n` newlines, performs soft word wrapping against `maxWidthPt`
 * using `font.widthOfTextAtSize`, and falls back to character-level breaking for
 * ultra-long unbroken tokens (e.g. URLs or IDs) so text never runs off the right margin.
 */
export function wrapTextLines(
  safeText: string,
  font: PDFFont,
  fontSizePt: number,
  maxWidthPt?: number
): string[] {
  const rawParagraphs = safeText.split('\n');
  if (
    maxWidthPt === undefined ||
    !Number.isFinite(maxWidthPt) ||
    maxWidthPt <= 0
  ) {
    return rawParagraphs;
  }

  // Allow tiny +1.5pt tolerance for browser vs PDF Helvetica kerning parity
  const limitPt = Math.max(fontSizePt * 0.8, maxWidthPt + 1.5);
  const outLines: string[] = [];

  const splitOverlongToken = (token: string): string[] => {
    const pieces: string[] = [];
    let current = '';
    for (const ch of token) {
      const next = current + ch;
      if (current.length > 0 && font.widthOfTextAtSize(next, fontSizePt) > limitPt) {
        pieces.push(current);
        current = ch;
      } else {
        current = next;
      }
    }
    if (current.length > 0) {
      pieces.push(current);
    }
    return pieces.length > 0 ? pieces : [''];
  };

  for (const para of rawParagraphs) {
    if (para.length === 0) {
      outLines.push('');
      continue;
    }

    const leadingMatch = para.match(/^\s+/);
    const leadingSpaces = leadingMatch ? leadingMatch[0] : '';
    const trimmedRest = para.slice(leadingSpaces.length);
    if (trimmedRest.length === 0) {
      outLines.push('');
      continue;
    }

    const words = trimmedRest.split(/\s+/).filter((w) => w.length > 0);
    let currentLine = '';

    for (let wIdx = 0; wIdx < words.length; wIdx++) {
      const word = words[wIdx];
      const prefix = wIdx === 0 ? leadingSpaces : '';

      if (currentLine.length === 0) {
        const initialCandidate = `${prefix}${word}`;
        if (font.widthOfTextAtSize(initialCandidate, fontSizePt) <= limitPt) {
          currentLine = initialCandidate;
        } else {
          const broken = splitOverlongToken(initialCandidate);
          for (let b = 0; b < broken.length - 1; b++) {
            outLines.push(broken[b]);
          }
          currentLine = broken[broken.length - 1];
        }
        continue;
      }

      const candidate = `${currentLine} ${word}`;
      if (font.widthOfTextAtSize(candidate, fontSizePt) <= limitPt) {
        currentLine = candidate;
      } else {
        outLines.push(currentLine);
        if (font.widthOfTextAtSize(word, fontSizePt) <= limitPt) {
          currentLine = word;
        } else {
          const broken = splitOverlongToken(word);
          for (let b = 0; b < broken.length - 1; b++) {
            outLines.push(broken[b]);
          }
          currentLine = broken[broken.length - 1];
        }
      }
    }

    if (currentLine.length > 0) {
      outLines.push(currentLine);
    }
  }

  return outLines.length > 0 ? outLines : [''];
}

function hexToPdfColor(hex: string | undefined, fallbackHex = '#0f172a'): Color {
  const { r, g, b } = parseHexRgb255(hex || fallbackHex);
  return rgb(r / 255, g / 255, b / 255);
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function clampOpacity(value: number | undefined, fallback = 1): number {
  if (value === undefined || !Number.isFinite(value)) return fallback;
  return Math.max(0.02, Math.min(1, value));
}

interface PageVisualTransform {
  boxX: number;
  boxY: number;
  boxW: number;
  boxH: number;
  rot: 0 | 90 | 180 | 270;
  visW: number;
  visH: number;
  toPdf: (nx: number, ny: number) => { x: number; y: number };
}

function createPageVisualTransform(page: PDFPage): PageVisualTransform {
  const crop = page.getCropBox();
  const rawRot = ((page.getRotation().angle % 360) + 360) % 360;
  const rot: 0 | 90 | 180 | 270 =
    rawRot === 90 || rawRot === 180 || rawRot === 270 ? rawRot : 0;
  const visW = rot === 90 || rot === 270 ? crop.height : crop.width;
  const visH = rot === 90 || rot === 270 ? crop.width : crop.height;

  const toPdf = (nx: number, ny: number): { x: number; y: number } => {
    const vx = nx * visW;
    const vy = (1 - ny) * visH;
    switch (rot) {
      case 0:
        return { x: crop.x + vx, y: crop.y + vy };
      case 90:
        return { x: crop.x + vy, y: crop.y + (crop.height - vx) };
      case 180:
        return { x: crop.x + (crop.width - vx), y: crop.y + (crop.height - vy) };
      case 270:
        return { x: crop.x + (crop.width - vy), y: crop.y + vx };
    }
  };

  return {
    boxX: crop.x,
    boxY: crop.y,
    boxW: crop.width,
    boxH: crop.height,
    rot,
    visW,
    visH,
    toPdf,
  };
}

export function decodeBase64ToBytes(base64: string): Uint8Array {
  const cleaned = base64.replace(/\s+/g, '');
  if (typeof atob === 'function') {
    const bin = atob(cleaned);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      out[i] = bin.charCodeAt(i);
    }
    return out;
  }
  const maybeBuffer = (
    globalThis as { Buffer?: { from(s: string, enc: string): Uint8Array } }
  ).Buffer;
  if (maybeBuffer) {
    return new Uint8Array(maybeBuffer.from(cleaned, 'base64'));
  }
  throw new Error('Base64 decoder unavailable in this runtime');
}

export function encodeBytesToBase64(bytes: Uint8Array): string {
  if (typeof btoa === 'function') {
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      const slice = bytes.subarray(i, i + chunkSize);
      binary += String.fromCharCode(...slice);
    }
    return btoa(binary);
  }
  const maybeBuffer = (
    globalThis as {
      Buffer?: { from(b: Uint8Array): { toString(enc: string): string } };
    }
  ).Buffer;
  if (maybeBuffer) {
    return maybeBuffer.from(bytes).toString('base64');
  }
  throw new Error('Base64 encoder unavailable in this runtime');
}

function resolveImagePayload(input: {
  dataUrl?: string;
  imageDataUrl?: string;
  imageBytes?: Uint8Array | string;
  pngBytes?: Uint8Array;
  mimeType?: string;
  imageMimeType?: string;
}): { bytes: Uint8Array; isPng: boolean; cacheKey: string } | null {
  const stringInput =
    typeof input.imageBytes === 'string'
      ? input.imageBytes
      : input.dataUrl || input.imageDataUrl;

  if (stringInput) {
    const commaIdx = stringInput.indexOf(',');
    const header = commaIdx >= 0 ? stringInput.slice(0, commaIdx).toLowerCase() : '';
    const base64Body = commaIdx >= 0 ? stringInput.slice(commaIdx + 1) : stringInput;
    const bytes = decodeBase64ToBytes(base64Body);
    if (bytes.byteLength === 0) return null;
    const isPng =
      header.includes('image/png') ||
      (bytes.length >= 4 &&
        bytes[0] === 0x89 &&
        bytes[1] === 0x50 &&
        bytes[2] === 0x4e &&
        bytes[3] === 0x47);
    return { bytes, isPng, cacheKey: stringInput };
  }

  const rawBytes =
    input.pngBytes instanceof Uint8Array && input.pngBytes.byteLength > 0
      ? input.pngBytes
      : input.imageBytes instanceof Uint8Array && input.imageBytes.byteLength > 0
        ? input.imageBytes
        : null;

  if (rawBytes) {
    const declaredMime = (input.mimeType || input.imageMimeType || '').toLowerCase();
    const isPng =
      Boolean(input.pngBytes) ||
      declaredMime.includes('png') ||
      (rawBytes.length >= 4 &&
        rawBytes[0] === 0x89 &&
        rawBytes[1] === 0x50 &&
        rawBytes[2] === 0x4e &&
        rawBytes[3] === 0x47);
    const cacheKey = `bytes:${rawBytes.byteLength}:${rawBytes[0] ?? 0}:${rawBytes[rawBytes.length - 1] ?? 0}:${rawBytes[Math.floor(rawBytes.length / 2)] ?? 0}`;
    return { bytes: rawBytes, isPng, cacheKey };
  }

  return null;
}

async function embedResolvedImage(
  pdfDoc: PDFDocument,
  resolved: { bytes: Uint8Array; isPng: boolean }
): Promise<PDFImage> {
  if (resolved.isPng) {
    try {
      return await pdfDoc.embedPng(resolved.bytes);
    } catch {
      return pdfDoc.embedJpg(resolved.bytes);
    }
  }
  try {
    return await pdfDoc.embedJpg(resolved.bytes);
  } catch {
    return pdfDoc.embedPng(resolved.bytes);
  }
}

function resolveStandardFontEnum(
  family: PdfFontFamily | undefined,
  bold: boolean | undefined,
  italic?: boolean
): StandardFonts {
  if (family === 'serif') {
    if (bold && italic) return StandardFonts.TimesRomanBoldItalic;
    if (bold) return StandardFonts.TimesRomanBold;
    if (italic) return StandardFonts.TimesRomanItalic;
    return StandardFonts.TimesRoman;
  }
  if (family === 'mono') {
    if (bold && italic) return StandardFonts.CourierBoldOblique;
    if (bold) return StandardFonts.CourierBold;
    if (italic) return StandardFonts.CourierOblique;
    return StandardFonts.Courier;
  }
  if (bold && italic) return StandardFonts.HelveticaBoldOblique;
  if (bold) return StandardFonts.HelveticaBold;
  if (italic) return StandardFonts.HelveticaOblique;
  return StandardFonts.Helvetica;
}

/**
 * Applies structured normalized (`0..1` top-left visual CropBox) annotations onto a PDF document.
 * Strictly honors the 3-pass Z-order (`source-mask` -> `source-replacement` -> `user`)
 * and performs exact width-aware multi-line word wrapping for `text` annotations.
 */
export async function applyAnnotationsToPdf(
  pdfBytes: Uint8Array,
  annotations: readonly PdfAnnotation[]
): Promise<Uint8Array> {
  if (!pdfBytes || pdfBytes.byteLength === 0) {
    throw new Error('Cannot apply annotations to an empty PDF buffer.');
  }

  const pdfDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
  const pages = pdfDoc.getPages();
  if (pages.length === 0) {
    throw new Error('Cannot annotate a PDF with zero pages.');
  }
  if (!annotations || annotations.length === 0) {
    return new Uint8Array(await pdfDoc.save({ useObjectStreams: true }));
  }

  const fontCache = new Map<StandardFonts, PDFFont>();
  const getFont = async (
    family?: PdfFontFamily,
    bold?: boolean,
    italic?: boolean
  ): Promise<PDFFont> => {
    const key = resolveStandardFontEnum(family, bold, italic);
    const cached = fontCache.get(key);
    if (cached) return cached;
    const embedded = await pdfDoc.embedFont(key);
    fontCache.set(key, embedded);
    return embedded;
  };

  const imageCache = new Map<string, PDFImage>();
  const getEmbeddedImage = async (
    ann: ImagePdfAnnotation
  ): Promise<PDFImage | null> => {
    const resolved = resolveImagePayload(ann);
    if (!resolved) return null;
    const existing = imageCache.get(resolved.cacheKey);
    if (existing) return existing;
    const embedded = await embedResolvedImage(pdfDoc, resolved);
    imageCache.set(resolved.cacheKey, embedded);
    return embedded;
  };

  const ordered = sortAnnotationsForExport(annotations);

  for (const ann of ordered) {
    if (ann.pageIndex < 0 || ann.pageIndex >= pages.length) continue;
    const page = pages[ann.pageIndex];
    const tf = createPageVisualTransform(page);
    const rawKind =
      (ann as { kind?: string; type?: string }).kind ??
      (ann as { type?: string }).type;

    if (rawKind === 'mask' || rawKind === 'whiteout') {
      const m = ann as MaskPdfAnnotation;
      const nx = clamp01(m.x);
      const ny = clamp01(m.y);
      const nw = Math.max(0.001, Math.min(1 - nx, m.width));
      const nh = Math.max(0.001, Math.min(1 - ny, m.height));
      const bl = tf.toPdf(nx, ny + nh);
      page.drawRectangle({
        x: bl.x,
        y: bl.y,
        width: nw * tf.visW,
        height: nh * tf.visH,
        color: hexToPdfColor(m.fillColor ?? m.color ?? m.colorHex, '#ffffff'),
        opacity: clampOpacity(m.opacity, 1),
        borderWidth: 0,
        rotate: tf.rot === 0 ? undefined : degrees(tf.rot),
      });
      continue;
    }

    if (
      rawKind === 'rect' ||
      rawKind === 'rectangle' ||
      rawKind === 'highlight' ||
      rawKind === 'highlighter'
    ) {
      // Note: freehand highlighter with `points` is handled in the ink branch below
      const maybePoints = (ann as { points?: InkPoint[] }).points;
      if (rawKind === 'highlighter' && Array.isArray(maybePoints) && maybePoints.length > 0) {
        // Fall through to ink branch
      } else {
        const r = ann as RectOrHighlightPdfAnnotation;
        const nx = clamp01(r.x);
        const ny = clamp01(r.y);
        const nw = Math.max(0, Math.min(1 - nx, r.width));
        const nh = Math.max(0, Math.min(1 - ny, r.height));
        if (nw <= 0 || nh <= 0) continue;

        const isHighlight = rawKind === 'highlight' || rawKind === 'highlighter';
        const fillHex =
          r.fillColor ??
          r.backgroundColorHex ??
          (isHighlight ? r.color ?? r.colorHex ?? '#facc15' : undefined);
        const strokeHex =
          r.strokeColor ??
          (!isHighlight ? r.colorHex ?? (!fillHex ? r.color ?? '#dc2626' : undefined) : undefined);
        const opacity = clampOpacity(r.opacity, isHighlight ? 0.38 : 1);
        const bl = tf.toPdf(nx, ny + nh);

        page.drawRectangle({
          x: bl.x,
          y: bl.y,
          width: nw * tf.visW,
          height: nh * tf.visH,
          color: fillHex ? hexToPdfColor(fillHex, '#facc15') : undefined,
          opacity: fillHex ? opacity : undefined,
          borderColor: strokeHex ? hexToPdfColor(strokeHex, '#dc2626') : undefined,
          borderOpacity: strokeHex ? opacity : undefined,
          borderWidth: strokeHex ? Math.max(0.5, r.strokeWidth ?? 2) : 0,
          rotate: tf.rot === 0 ? undefined : degrees(tf.rot),
        });
        continue;
      }
    }

    if (rawKind === 'ellipse') {
      const e = ann as EllipsePdfAnnotation;
      const nx = clamp01(e.x);
      const ny = clamp01(e.y);
      const nw = Math.max(0, Math.min(1 - nx, e.width));
      const nh = Math.max(0, Math.min(1 - ny, e.height));
      if (nw <= 0 || nh <= 0) continue;

      const rx = (nw * tf.visW) / 2;
      const ry = (nh * tf.visH) / 2;
      const opacity = clampOpacity(e.opacity, 1);
      const fillHex = e.fillColor ?? e.backgroundColorHex;
      const strokeHex =
        e.strokeColor ?? e.colorHex ?? (!fillHex ? e.color ?? '#2563eb' : undefined);
      const center = tf.toPdf(nx + nw / 2, ny + nh / 2);

      page.drawEllipse({
        x: center.x,
        y: center.y,
        xScale: rx,
        yScale: ry,
        color: fillHex ? hexToPdfColor(fillHex, '#dbeafe') : undefined,
        opacity: fillHex ? opacity : undefined,
        borderColor: strokeHex ? hexToPdfColor(strokeHex, '#2563eb') : undefined,
        borderOpacity: strokeHex ? opacity : undefined,
        borderWidth: strokeHex ? Math.max(0.5, e.strokeWidth ?? 2) : 0,
        rotate: tf.rot === 0 ? undefined : degrees(tf.rot),
      });
      continue;
    }

    if (rawKind === 'line') {
      const l = ann as LinePdfAnnotation;
      const x1 = clamp01(l.x1 ?? l.x ?? 0);
      const y1 = clamp01(l.y1 ?? l.y ?? 0);
      const x2 = clamp01(l.x2 ?? l.endX ?? (l.x ?? 0) + (l.width ?? 0.2));
      const y2 = clamp01(l.y2 ?? l.endY ?? (l.y ?? 0) + (l.height ?? 0));
      page.drawLine({
        start: tf.toPdf(x1, y1),
        end: tf.toPdf(x2, y2),
        thickness: Math.max(0.5, Math.min(48, l.strokeWidth ?? l.thickness ?? 2.2)),
        color: hexToPdfColor(l.strokeColor ?? l.color ?? l.colorHex, '#0f172a'),
        opacity: clampOpacity(l.opacity, 1),
        lineCap: LineCapStyle.Round,
      });
      continue;
    }

    if (rawKind === 'ink' || rawKind === 'pen' || rawKind === 'highlighter') {
      const ink = ann as InkPdfAnnotation;
      if (!ink.points || ink.points.length === 0) continue;
      const isHighlighter = Boolean(ink.isHighlighter || rawKind === 'highlighter');
      const color = hexToPdfColor(
        ink.strokeColor ?? ink.color ?? ink.colorHex,
        isHighlighter ? '#facc15' : '#0f172a'
      );
      const thickness = Math.max(
        0.5,
        Math.min(
          48,
          ink.thickness ?? ink.strokeWidth ?? (isHighlighter ? 14 : 2.5)
        )
      );
      const opacity = clampOpacity(ink.opacity, isHighlighter ? 0.35 : 1);

      if (ink.points.length === 1) {
        const pt = tf.toPdf(clamp01(ink.points[0].x), clamp01(ink.points[0].y));
        page.drawCircle({
          x: pt.x,
          y: pt.y,
          size: thickness / 2,
          color,
          opacity,
        });
      } else {
        for (let i = 1; i < ink.points.length; i++) {
          const p0 = ink.points[i - 1];
          const p1 = ink.points[i];
          page.drawLine({
            start: tf.toPdf(clamp01(p0.x), clamp01(p0.y)),
            end: tf.toPdf(clamp01(p1.x), clamp01(p1.y)),
            thickness,
            color,
            opacity,
            lineCap: LineCapStyle.Round,
          });
        }
      }
      continue;
    }

    if (rawKind === 'image') {
      const imgAnn = ann as ImagePdfAnnotation;
      const embedded = await getEmbeddedImage(imgAnn);
      if (!embedded) continue;
      const nx = clamp01(imgAnn.x);
      const ny = clamp01(imgAnn.y);
      const nw = Math.max(0, Math.min(1 - nx, imgAnn.width));
      const nh = Math.max(0, Math.min(1 - ny, imgAnn.height));
      if (nw <= 0 || nh <= 0) continue;

      const bl = tf.toPdf(nx, ny + nh);
      page.drawImage(embedded, {
        x: bl.x,
        y: bl.y,
        width: nw * tf.visW,
        height: nh * tf.visH,
        opacity: clampOpacity(imgAnn.opacity, 1),
        rotate: tf.rot === 0 ? undefined : degrees(tf.rot),
      });
      continue;
    }

    if (rawKind === 'text') {
      const t = ann as TextPdfAnnotation;
      const font = await getFont(t.fontFamily, t.bold, t.italic);
      const safeText = toWinAnsiSafe(t.text ?? '', font);
      if (!safeText.trim()) continue;

      const fontSize = Math.max(6, Math.min(144, t.fontSize ?? 14));
      const lineHeight = fontSize * 1.28;
      const bgHex = t.backgroundColor ?? t.backgroundColorHex;
      const hasBg = Boolean(bgHex && bgHex !== 'transparent');
      const pad = Math.max(0, t.padding ?? 0);
      const nx = clamp01(t.x);
      const ny = clamp01(t.y);
      const opacity = clampOpacity(t.opacity, 1);

      const availableWidthPt =
        t.width !== undefined && Number.isFinite(t.width) && t.width > 0
          ? Math.max(fontSize, t.width * tf.visW - pad * 2)
          : undefined;

      const lines = wrapTextLines(safeText, font, fontSize, availableWidthPt);

      if (hasBg && bgHex) {
        let maxLineW = 0;
        for (const line of lines) {
          const w = font.widthOfTextAtSize(line || ' ', fontSize);
          if (w > maxLineW) maxLineW = w;
        }
        const bgWidth = Math.max(
          4,
          t.width && t.width > 0 ? t.width * tf.visW : maxLineW + Math.max(6, pad * 2)
        );
        const tightLinesHeight =
          (Math.max(1, lines.length) - 1) * lineHeight + fontSize * 1.18 + pad * 2;
        const bgHeight =
          t.layer === 'source-replacement'
            ? Math.max(fontSize, tightLinesHeight)
            : Math.max(
                fontSize,
                tightLinesHeight,
                t.height && t.height > 0 ? t.height * tf.visH : 0
              );
        const bl = tf.toPdf(nx, ny + bgHeight / tf.visH);
        page.drawRectangle({
          x: bl.x,
          y: bl.y,
          width: bgWidth,
          height: bgHeight,
          color: hexToPdfColor(bgHex, '#ffffff'),
          opacity,
          borderWidth: 0,
          rotate: tf.rot === 0 ? undefined : degrees(tf.rot),
        });
      }

      const textColor = hexToPdfColor(t.color ?? t.colorHex, '#0f172a');
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (!line) continue;
        // CSS line-height 1.28 places Line 1 baseline at ~0.90 * fontSize from top of box
        // (half-leading 0.14 + cap/ascender ~0.76), keeping edited fields dead-level with adjacent labels.
        const baselineOffsetPt = pad + fontSize * 0.90 + i * lineHeight;
        const pt = tf.toPdf(
          nx + pad / Math.max(1, tf.visW),
          ny + baselineOffsetPt / Math.max(1, tf.visH)
        );
        page.drawText(line, {
          x: pt.x,
          y: pt.y,
          size: fontSize,
          font,
          color: textColor,
          opacity,
          rotate: tf.rot === 0 ? undefined : degrees(tf.rot),
        });
      }
    }
  }

  return new Uint8Array(await pdfDoc.save({ useObjectStreams: true }));
}

/**
 * Stamps drawn, typed, or uploaded signatures (PNG/JPG) onto specific pages or all pages,
 * with optional WinAnsi-safe Signer Name & Date caption underneath.
 */
export async function applySignaturesToPdf(
  pdfBytes: Uint8Array,
  signatures: readonly PdfSignaturePlacement[]
): Promise<Uint8Array> {
  if (!pdfBytes || pdfBytes.byteLength === 0) {
    throw new Error('Cannot sign an empty PDF buffer.');
  }

  const pdfDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
  const pages = pdfDoc.getPages();
  if (pages.length === 0) {
    throw new Error('Cannot sign a PDF with zero pages.');
  }
  if (!signatures || signatures.length === 0) {
    return new Uint8Array(await pdfDoc.save({ useObjectStreams: true }));
  }

  const imageCache = new Map<string, PDFImage>();
  let captionFont: PDFFont | null = null;

  for (const sig of signatures) {
    const resolved = resolveImagePayload(sig);
    if (!resolved) {
      throw new Error('Signature placement requires `dataUrl`, `pngBytes`, or `imageBytes`.');
    }

    let embedded = imageCache.get(resolved.cacheKey);
    if (!embedded) {
      embedded = await embedResolvedImage(pdfDoc, resolved);
      imageCache.set(resolved.cacheKey, embedded);
    }

    const targetIndices = sig.applyToAllPages
      ? pages.map((_, idx) => idx)
      : [sig.pageIndex ?? 0].filter((idx) => idx >= 0 && idx < pages.length);

    const nx = clamp01(sig.x);
    const ny = clamp01(sig.y);
    const nw = Math.max(0.01, Math.min(1 - nx, sig.width));
    const nh = Math.max(0.01, Math.min(1 - ny, sig.height));
    const opacity = clampOpacity(sig.opacity, 1);

    const rawParts: string[] = [];
    if (sig.signerName?.trim()) rawParts.push(`Signed by: ${sig.signerName.trim()}`);
    if (sig.dateText?.trim()) rawParts.push(`Date: ${sig.dateText.trim()}`);
    const wantsCaption = sig.includeCaption !== false && rawParts.length > 0;

    if (wantsCaption && !captionFont) {
      captionFont = await pdfDoc.embedFont(StandardFonts.Helvetica);
    }
    const safeCaption =
      wantsCaption && captionFont
        ? toWinAnsiSafe(rawParts.join('  |  '), captionFont)
        : '';

    const captionColor = hexToPdfColor(sig.captionColor, '#1e293b');

    for (const pIdx of targetIndices) {
      const page = pages[pIdx];
      const tf = createPageVisualTransform(page);
      const totalW = nw * tf.visW;
      const totalH = nh * tf.visH;

      const captionFontSize = safeCaption
        ? Math.max(6.5, Math.min(10, totalH * 0.16))
        : 0;
      const captionBandH = safeCaption ? captionFontSize * 1.45 : 0;
      const imgAreaH = Math.max(8, totalH - captionBandH);

      const scale = Math.min(
        totalW / Math.max(1, embedded.width),
        imgAreaH / Math.max(1, embedded.height)
      );
      const drawW = embedded.width * scale;
      const drawH = embedded.height * scale;

      const offsetVisualX = (totalW - drawW) / 2;
      const offsetVisualBottomY = captionBandH + (imgAreaH - drawH) / 2;
      const imgBottomLeft = tf.toPdf(
        nx + offsetVisualX / Math.max(1, tf.visW),
        ny + nh - offsetVisualBottomY / Math.max(1, tf.visH)
      );

      page.drawImage(embedded, {
        x: imgBottomLeft.x,
        y: imgBottomLeft.y,
        width: drawW,
        height: drawH,
        opacity,
        rotate: tf.rot === 0 ? undefined : degrees(tf.rot),
      });

      if (safeCaption && captionFont) {
        let fittedSize = captionFontSize;
        const rawW = captionFont.widthOfTextAtSize(safeCaption, fittedSize);
        if (rawW > totalW && rawW > 0) {
          fittedSize = Math.max(5.5, (fittedSize * totalW) / rawW);
        }
        const capPt = tf.toPdf(nx, Math.min(0.995, ny + nh - 1 / Math.max(1, tf.visH)));
        page.drawText(safeCaption, {
          x: capPt.x,
          y: capPt.y,
          size: fittedSize,
          font: captionFont,
          color: captionColor,
          opacity,
          rotate: tf.rot === 0 ? undefined : degrees(tf.rot),
        });
      }
    }
  }

  return new Uint8Array(await pdfDoc.save({ useObjectStreams: true }));
}

/**
 * Pure RGBA pixel-bounds auto-cropper for drawn signatures.
 * Finds the tight bounding box of non-transparent ink pixels (`alpha > 8`),
 * adds a clean transparent padding border, and returns the cropped RGBA buffer + dimensions.
 */
export function cropRgbaInkBounds(
  rgba: Uint8Array,
  width: number,
  height: number,
  paddingPx = 10
): {
  croppedRgba: Uint8Array;
  width: number;
  height: number;
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
} | null {
  if (width <= 0 || height <= 0 || rgba.length < width * height * 4) {
    return null;
  }

  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    const rowOffset = y * width * 4;
    for (let x = 0; x < width; x++) {
      const alpha = rgba[rowOffset + x * 4 + 3];
      if (alpha > 8) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    return null;
  }

  const x0 = Math.max(0, minX - paddingPx);
  const y0 = Math.max(0, minY - paddingPx);
  const x1 = Math.min(width - 1, maxX + paddingPx);
  const y1 = Math.min(height - 1, maxY + paddingPx);

  const outW = x1 - x0 + 1;
  const outH = y1 - y0 + 1;
  const croppedRgba = new Uint8Array(outW * outH * 4);

  for (let row = 0; row < outH; row++) {
    const srcStart = ((y0 + row) * width + x0) * 4;
    const dstStart = row * outW * 4;
    croppedRgba.set(rgba.subarray(srcStart, srcStart + outW * 4), dstStart);
  }

  return {
    croppedRgba,
    width: outW,
    height: outH,
    bounds: { minX: x0, minY: y0, maxX: x1, maxY: y1 },
  };
}

/**
 * Exports a drawn or typed HTML `<canvas>` into a tightly auto-cropped transparent PNG `dataUrl`
 * (`{ dataUrl, pngBytes, aspectRatio, width, height }`), releasing temporary canvas memory immediately.
 */
export function exportCroppedSignatureCanvasDataUrl(
  canvas: HTMLCanvasElement,
  paddingPx = 10
): {
  dataUrl: string;
  pngBytes: Uint8Array;
  aspectRatio: number;
  width: number;
  height: number;
} | null {
  if (!canvas || canvas.width <= 0 || canvas.height <= 0) return null;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  let imgData: ImageData;
  try {
    imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  } catch {
    return null;
  }

  const rgba = new Uint8Array(
    imgData.data.buffer,
    imgData.data.byteOffset,
    imgData.data.byteLength
  );
  const cropped = cropRgbaInkBounds(rgba, canvas.width, canvas.height, paddingPx);
  if (!cropped) return null;

  const aspectRatio = cropped.width / Math.max(1, cropped.height);
  const pngBytes = encodeRgbaToPng(
    cropped.width,
    cropped.height,
    cropped.croppedRgba
  );

  if (typeof document !== 'undefined') {
    const temp = document.createElement('canvas');
    temp.width = cropped.width;
    temp.height = cropped.height;
    const tempCtx = temp.getContext('2d');
    if (tempCtx && typeof ImageData !== 'undefined') {
      const clamped = new Uint8ClampedArray(cropped.croppedRgba.length);
      clamped.set(cropped.croppedRgba);
      tempCtx.putImageData(
        new ImageData(clamped, cropped.width, cropped.height),
        0,
        0
      );
      const url = temp.toDataURL('image/png');
      temp.width = 0;
      temp.height = 0;
      if (url && url.startsWith('data:image/png;base64,') && url.length > 32) {
        return {
          dataUrl: url,
          pngBytes: decodeBase64ToBytes(url.slice(url.indexOf(',') + 1)),
          aspectRatio,
          width: cropped.width,
          height: cropped.height,
        };
      }
    }
    temp.width = 0;
    temp.height = 0;
  }

  return {
    dataUrl: `data:image/png;base64,${encodeBytesToBase64(pngBytes)}`,
    pngBytes,
    aspectRatio,
    width: cropped.width,
    height: cropped.height,
  };
}

export type TypedSignatureStyle = 'cursive' | 'script' | 'serif' | 'sans' | 'mono';

/**
 * Renders typed signature/initials text onto a crisp high-DPI transparent PNG `dataUrl`
 * and tightly auto-crops surrounding whitespace.
 */
export function renderTypedSignatureDataUrl(
  text: string,
  style: TypedSignatureStyle = 'cursive',
  colorHex = '#0f172a'
): {
  dataUrl: string;
  pngBytes: Uint8Array;
  aspectRatio: number;
  width: number;
  height: number;
} | null {
  const trimmed = text.trim();
  if (!trimmed) return null;

  const isJsdom =
    typeof navigator !== 'undefined' &&
    /jsdom/i.test(navigator.userAgent || '');

  if (typeof document !== 'undefined' && !isJsdom) {
    const canvas = document.createElement('canvas');
    canvas.width = 960;
    canvas.height = 260;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const fontStack =
        style === 'cursive' || style === 'script'
          ? 'italic 600 84px "Snell Roundhand", "Apple Chancery", "Brush Script MT", "Segoe Script", Georgia, cursive'
          : style === 'serif'
            ? 'italic 700 74px Georgia, "Times New Roman", Times, serif'
            : style === 'mono'
              ? '600 62px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'
              : '600 72px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';

      ctx.font = fontStack;
      ctx.fillStyle = colorHex;
      ctx.textBaseline = 'middle';

      let measured = ctx.measureText(trimmed).width;
      if (measured > canvas.width - 64) {
        const ratio = (canvas.width - 64) / measured;
        const scaledPx = Math.max(28, Math.floor(72 * ratio));
        ctx.font = fontStack.replace(/\d+px/, `${scaledPx}px`);
        measured = ctx.measureText(trimmed).width;
      }

      ctx.fillText(
        trimmed,
        Math.max(24, (canvas.width - measured) / 2),
        canvas.height / 2
      );

      const result = exportCroppedSignatureCanvasDataUrl(canvas, 12);
      canvas.width = 0;
      canvas.height = 0;
      if (result) return result;
    }
    canvas.width = 0;
    canvas.height = 0;
  }

  const { r, g, b } = parseHexRgb255(colorHex);
  const w = Math.max(80, Math.min(480, trimmed.length * 18 + 24));
  const h = 48;
  const rgba = new Uint8Array(w * h * 4);
  for (let y = 14; y < 34; y++) {
    for (let x = 10; x < w - 10; x++) {
      if ((x + y) % 5 < 3) {
        const idx = (y * w + x) * 4;
        rgba[idx] = r;
        rgba[idx + 1] = g;
        rgba[idx + 2] = b;
        rgba[idx + 3] = 255;
      }
    }
  }
  const pngBytes = encodeRgbaToPng(w, h, rgba);
  return {
    pngBytes,
    dataUrl: `data:image/png;base64,${encodeBytesToBase64(pngBytes)}`,
    aspectRatio: w / h,
    width: w,
    height: h,
  };
}

/**
 * Compatibility helper returning `{ pngBytes, dataUrl }` for typed signature generation.
 */
export function renderTypedSignaturePng(
  text: string,
  colorHex = '#0f172a',
  fontStyle: TypedSignatureStyle = 'script'
): { pngBytes: Uint8Array; dataUrl: string } {
  const res = renderTypedSignatureDataUrl(text || 'Signature', fontStyle, colorHex);
  if (res) {
    return { pngBytes: res.pngBytes, dataUrl: res.dataUrl };
  }
  const emptyPng = encodeRgbaToPng(4, 4, new Uint8Array(4 * 4 * 4));
  return {
    pngBytes: emptyPng,
    dataUrl: `data:image/png;base64,${encodeBytesToBase64(emptyPng)}`,
  };
}
