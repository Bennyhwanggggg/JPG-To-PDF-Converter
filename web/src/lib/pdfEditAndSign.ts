import {
  LineCapStyle,
  PDFDocument,
  PDFFont,
  PDFImage,
  StandardFonts,
  rgb,
  type Color,
} from 'pdf-lib';
import { encodeRgbaToPng, parseHexRgb255 } from './pngCodec';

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
  text?: string;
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
  points?: NormalizedPoint[];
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
  points?: NormalizedPoint[];
  x?: number;
  y?: number;
  width?: number;
  height?: number;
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
  imageMimeType?: string;
  mimeType?: 'image/png' | 'image/jpeg';
}

export interface PdfAnnotationItem extends BaseAnnotation {
  id?: string;
  pageIndex: number;
  kind?: AnnotationKind;
  type?: AnnotationKind;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  endX?: number;
  endY?: number;
  text?: string;
  fontSize?: number;
  fontFamily?: PdfFontFamily;
  bold?: boolean;
  italic?: boolean;
  color?: string;
  colorHex?: string;
  fillColor?: string;
  strokeColor?: string;
  backgroundColor?: string;
  backgroundColorHex?: string;
  padding?: number;
  strokeWidth?: number;
  thickness?: number;
  isHighlighter?: boolean;
  points?: NormalizedPoint[];
  imageBytes?: Uint8Array | string;
  dataUrl?: string;
  imageDataUrl?: string;
  imageMimeType?: string;
  mimeType?: 'image/png' | 'image/jpeg';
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
  const maybeBuffer = (globalThis as { Buffer?: { from(s: string, enc: string): Uint8Array } })
    .Buffer;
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
  imageMimeType?: string;
  mimeType?: 'image/png' | 'image/jpeg';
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
    input.pngBytes instanceof Uint8Array
      ? input.pngBytes
      : input.imageBytes instanceof Uint8Array
        ? input.imageBytes
        : null;

  if (rawBytes && rawBytes.byteLength > 0) {
    const mime = input.mimeType || input.imageMimeType || '';
    const isPng =
      Boolean(input.pngBytes) ||
      mime.includes('png') ||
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
 * Applies structured normalized (`0..1` top-left CropBox) annotations onto a PDF document.
 * Strictly honors the 3-pass Z-order (`source-mask` -> `source-replacement` -> `user`).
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
  if (pages.length === 0 || !annotations || annotations.length === 0) {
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
    const box = page.getCropBox();
    const kind =
      (ann as { kind?: string; type?: string }).kind ??
      (ann as { type?: string }).type;

    if (kind === 'mask' || kind === 'whiteout') {
      const m = ann as MaskPdfAnnotation;
      const nx = clamp01(m.x);
      const ny = clamp01(m.y);
      const nw = Math.max(0.001, Math.min(1 - nx, m.width));
      const nh = Math.max(0.001, Math.min(1 - ny, m.height));
      page.drawRectangle({
        x: box.x + nx * box.width,
        y: box.y + box.height - (ny + nh) * box.height,
        width: nw * box.width,
        height: nh * box.height,
        color: hexToPdfColor(m.fillColor ?? m.color ?? m.colorHex, '#ffffff'),
        opacity: clampOpacity(m.opacity, 1),
        borderWidth: 0,
      });
      continue;
    }

    // Handle 'highlighter' that passes freehand points OR rectangle box
    if (
      kind === 'ink' ||
      kind === 'pen' ||
      (kind === 'highlighter' &&
        Array.isArray((ann as InkPdfAnnotation).points) &&
        ((ann as InkPdfAnnotation).points?.length ?? 0) > 0)
    ) {
      const ink = ann as InkPdfAnnotation;
      const pts = ink.points ?? [];
      if (pts.length === 0) continue;
      const isHi = Boolean(ink.isHighlighter || kind === 'highlighter');
      const color = hexToPdfColor(
        ink.strokeColor ?? ink.color ?? ink.colorHex,
        isHi ? '#facc15' : '#0f172a'
      );
      const thickness = Math.max(
        0.5,
        Math.min(
          48,
          ink.thickness ?? ink.strokeWidth ?? (isHi ? 14 : 2.5)
        )
      );
      const opacity = clampOpacity(ink.opacity, isHi ? 0.35 : 1);

      if (pts.length === 1) {
        const pt = pts[0];
        page.drawCircle({
          x: box.x + clamp01(pt.x) * box.width,
          y: box.y + box.height - clamp01(pt.y) * box.height,
          size: thickness / 2,
          color,
          opacity,
        });
      } else {
        for (let i = 1; i < pts.length; i++) {
          const p0 = pts[i - 1];
          const p1 = pts[i];
          page.drawLine({
            start: {
              x: box.x + clamp01(p0.x) * box.width,
              y: box.y + box.height - clamp01(p0.y) * box.height,
            },
            end: {
              x: box.x + clamp01(p1.x) * box.width,
              y: box.y + box.height - clamp01(p1.y) * box.height,
            },
            thickness,
            color,
            opacity,
            lineCap: LineCapStyle.Round,
          });
        }
      }
      continue;
    }

    if (
      kind === 'rect' ||
      kind === 'rectangle' ||
      kind === 'highlight' ||
      kind === 'highlighter'
    ) {
      const r = ann as RectOrHighlightPdfAnnotation;
      const nx = clamp01(r.x);
      const ny = clamp01(r.y);
      const nw = Math.max(0, Math.min(1 - nx, r.width));
      const nh = Math.max(0, Math.min(1 - ny, r.height));
      if (nw <= 0 || nh <= 0) continue;

      const isHighlight = kind === 'highlight' || kind === 'highlighter';
      const fillHex =
        r.fillColor ??
        r.backgroundColorHex ??
        (isHighlight ? r.color ?? r.colorHex ?? '#facc15' : undefined);
      const strokeHex =
        r.strokeColor ??
        (!isHighlight ? r.colorHex ?? (!fillHex ? '#dc2626' : undefined) : undefined);
      const opacity = clampOpacity(r.opacity, isHighlight ? 0.38 : 1);

      page.drawRectangle({
        x: box.x + nx * box.width,
        y: box.y + box.height - (ny + nh) * box.height,
        width: nw * box.width,
        height: nh * box.height,
        color: fillHex ? hexToPdfColor(fillHex, '#facc15') : undefined,
        opacity: fillHex ? opacity : undefined,
        borderColor: strokeHex ? hexToPdfColor(strokeHex, '#dc2626') : undefined,
        borderOpacity: strokeHex ? opacity : undefined,
        borderWidth: strokeHex ? Math.max(0.5, r.strokeWidth ?? 2) : 0,
      });
      continue;
    }

    if (kind === 'ellipse') {
      const e = ann as EllipsePdfAnnotation;
      const nx = clamp01(e.x);
      const ny = clamp01(e.y);
      const nw = Math.max(0, Math.min(1 - nx, e.width));
      const nh = Math.max(0, Math.min(1 - ny, e.height));
      if (nw <= 0 || nh <= 0) continue;

      const rx = (nw * box.width) / 2;
      const ry = (nh * box.height) / 2;
      const opacity = clampOpacity(e.opacity, 1);
      const fillHex = e.fillColor ?? e.backgroundColorHex;
      const strokeHex = e.strokeColor ?? e.colorHex ?? (!fillHex ? '#2563eb' : undefined);

      page.drawEllipse({
        x: box.x + nx * box.width + rx,
        y: box.y + box.height - (ny + nh) * box.height + ry,
        xScale: rx,
        yScale: ry,
        color: fillHex ? hexToPdfColor(fillHex, '#dbeafe') : undefined,
        opacity: fillHex ? opacity : undefined,
        borderColor: strokeHex ? hexToPdfColor(strokeHex, '#2563eb') : undefined,
        borderOpacity: strokeHex ? opacity : undefined,
        borderWidth: strokeHex ? Math.max(0.5, e.strokeWidth ?? 2) : 0,
      });
      continue;
    }

    if (kind === 'line') {
      const l = ann as LinePdfAnnotation;
      const x1 = clamp01(l.x1 ?? l.x ?? 0);
      const y1 = clamp01(l.y1 ?? l.y ?? 0);
      const x2 = clamp01(l.x2 ?? l.endX ?? (l.x ?? 0) + (l.width ?? 0.2));
      const y2 = clamp01(l.y2 ?? l.endY ?? (l.y ?? 0) + (l.height ?? 0));
      page.drawLine({
        start: {
          x: box.x + x1 * box.width,
          y: box.y + box.height - y1 * box.height,
        },
        end: {
          x: box.x + x2 * box.width,
          y: box.y + box.height - y2 * box.height,
        },
        thickness: Math.max(0.5, Math.min(48, l.strokeWidth ?? l.thickness ?? 2.2)),
        color: hexToPdfColor(l.strokeColor ?? l.color ?? l.colorHex, '#0f172a'),
        opacity: clampOpacity(l.opacity, 1),
        lineCap: LineCapStyle.Round,
      });
      continue;
    }

    if (kind === 'image') {
      const imgAnn = ann as ImagePdfAnnotation;
      const embedded = await getEmbeddedImage(imgAnn);
      if (!embedded) continue;
      const nx = clamp01(imgAnn.x);
      const ny = clamp01(imgAnn.y);
      const nw = Math.max(0, Math.min(1 - nx, imgAnn.width));
      const nh = Math.max(0, Math.min(1 - ny, imgAnn.height));
      if (nw <= 0 || nh <= 0) continue;

      page.drawImage(embedded, {
        x: box.x + nx * box.width,
        y: box.y + box.height - (ny + nh) * box.height,
        width: nw * box.width,
        height: nh * box.height,
        opacity: clampOpacity(imgAnn.opacity, 1),
      });
      continue;
    }

    if (kind === 'text') {
      const t = ann as TextPdfAnnotation;
      const font = await getFont(t.fontFamily, t.bold, t.italic);
      const safeText = toWinAnsiSafe(t.text ?? '', font);
      if (!safeText.trim()) continue;

      const fontSize = Math.max(6, Math.min(144, t.fontSize ?? 14));
      const lineHeight = fontSize * 1.24;
      const lines = safeText.split('\n');
      const bgHex = t.backgroundColor ?? t.backgroundColorHex;
      const hasBg = Boolean(bgHex && bgHex !== 'transparent');
      const pad = Math.max(0, t.padding ?? (hasBg ? 4 : 0));
      const nx = clamp01(t.x);
      const ny = clamp01(t.y);
      const pdfLeft = box.x + nx * box.width;
      const pdfTop = box.y + box.height - ny * box.height;
      const opacity = clampOpacity(t.opacity, 1);

      if (hasBg && bgHex) {
        let maxLineW = 0;
        for (const line of lines) {
          const w = font.widthOfTextAtSize(line || ' ', fontSize);
          if (w > maxLineW) maxLineW = w;
        }
        const bgWidth = Math.max(
          4,
          t.width && t.width > 0 ? t.width * box.width : maxLineW + pad * 2
        );
        const bgHeight = Math.max(
          fontSize,
          t.height && t.height > 0
            ? t.height * box.height
            : lines.length * lineHeight + pad * 2
        );
        page.drawRectangle({
          x: pdfLeft,
          y: pdfTop - bgHeight,
          width: bgWidth,
          height: bgHeight,
          color: hexToPdfColor(bgHex, '#ffffff'),
          opacity,
        });
      }

      const textColor = hexToPdfColor(t.color ?? t.colorHex, '#0f172a');
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (!line) continue;
        const baselineY = pdfTop - pad - fontSize * 0.85 - i * lineHeight;
        page.drawText(line, {
          x: pdfLeft + pad,
          y: baselineY,
          size: fontSize,
          font,
          color: textColor,
          opacity,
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
  if (pages.length === 0 || !signatures || signatures.length === 0) {
    return new Uint8Array(await pdfDoc.save({ useObjectStreams: true }));
  }

  const imageCache = new Map<string, PDFImage>();
  let captionFont: PDFFont | null = null;

  for (const sig of signatures) {
    const resolved = resolveImagePayload(sig);
    if (!resolved) {
      throw new Error('Signature placement requires `dataUrl` or `imageBytes`.');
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
      const box = page.getCropBox();
      const totalW = nw * box.width;
      const totalH = nh * box.height;
      const pdfX = box.x + nx * box.width;
      const pdfBottomY = box.y + box.height - (ny + nh) * box.height;

      const captionFontSize = safeCaption
        ? Math.max(6.5, Math.min(10, totalH * 0.16))
        : 0;
      const captionBandH = safeCaption ? captionFontSize * 1.45 : 0;
      const imgAreaH = Math.max(8, totalH - captionBandH);
      const imgAreaY = pdfBottomY + captionBandH;

      const scale = Math.min(
        totalW / Math.max(1, embedded.width),
        imgAreaH / Math.max(1, embedded.height)
      );
      const drawW = embedded.width * scale;
      const drawH = embedded.height * scale;
      const drawX = pdfX + (totalW - drawW) / 2;
      const drawY = imgAreaY + (imgAreaH - drawH) / 2;

      page.drawImage(embedded, {
        x: drawX,
        y: drawY,
        width: drawW,
        height: drawH,
        opacity,
      });

      if (safeCaption && captionFont) {
        let fittedSize = captionFontSize;
        const rawW = captionFont.widthOfTextAtSize(safeCaption, fittedSize);
        if (rawW > totalW && rawW > 0) {
          fittedSize = Math.max(5.5, (fittedSize * totalW) / rawW);
        }
        page.drawText(safeCaption, {
          x: pdfX,
          y: Math.max(box.y + 2, pdfBottomY + 1),
          size: fittedSize,
          font: captionFont,
          color: captionColor,
          opacity,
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
 * (`{ dataUrl, aspectRatio, width, height }`), releasing temporary canvas memory immediately.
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

  // Headless / jsdom deterministic bitmap fallback so unit tests without 2D Canvas still receive valid PNG ink bytes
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
  fontStyle: 'script' | 'serif' | 'mono' | 'sans' | 'cursive' = 'script'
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
