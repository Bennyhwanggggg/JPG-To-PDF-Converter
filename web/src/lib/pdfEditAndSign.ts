import {
  LineCapStyle,
  PDFDocument,
  PDFImage,
  StandardFonts,
  rgb,
} from 'pdf-lib';
import { toWinAnsiSafe } from './openpdfCatalog';

function parseHexColor01(
  hex: string | undefined,
  fallback: [number, number, number] = [0.07, 0.09, 0.15],
): [number, number, number] {
  const clean = (hex ?? '').trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    return [
      parseInt(clean[0] + clean[0], 16) / 255,
      parseInt(clean[1] + clean[1], 16) / 255,
      parseInt(clean[2] + clean[2], 16) / 255,
    ];
  }
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return [
      parseInt(clean.slice(0, 2), 16) / 255,
      parseInt(clean.slice(2, 4), 16) / 255,
      parseInt(clean.slice(4, 6), 16) / 255,
    ];
  }
  return fallback;
}

function decodeImageInput(raw: Uint8Array | string): Uint8Array {
  if (raw instanceof Uint8Array) {
    return raw;
  }
  const commaIdx = raw.indexOf(',');
  const base64 = commaIdx >= 0 ? raw.slice(commaIdx + 1) : raw;
  if (typeof atob === 'function') {
    const bin = atob(base64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      out[i] = bin.charCodeAt(i);
    }
    return out;
  }
  return new Uint8Array(Buffer.from(base64, 'base64'));
}

async function embedImageAuto(doc: PDFDocument, raw: Uint8Array | string): Promise<PDFImage> {
  const bytes = decodeImageInput(raw);
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return doc.embedPng(bytes);
  }
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    return doc.embedJpg(bytes);
  }
  try {
    return await doc.embedPng(bytes);
  } catch {
    return doc.embedJpg(bytes);
  }
}

function clamp01(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(1, val));
}

// ============================================================================
// 1. Interactive Edit PDF Annotations Engine
// ============================================================================

export interface TextPdfAnnotation {
  kind: 'text';
  pageIndex: number;
  x: number;
  y: number;
  width?: number;
  height?: number;
  text: string;
  fontSize?: number;
  color?: string;
  bold?: boolean;
  backgroundColor?: string;
  opacity?: number;
}

export interface RectOrHighlightPdfAnnotation {
  kind: 'rect' | 'highlight';
  pageIndex: number;
  x: number;
  y: number;
  width: number;
  height: number;
  strokeColor?: string;
  fillColor?: string;
  opacity?: number;
  strokeWidth?: number;
}

export interface EllipsePdfAnnotation {
  kind: 'ellipse';
  pageIndex: number;
  x: number;
  y: number;
  width: number;
  height: number;
  strokeColor?: string;
  fillColor?: string;
  opacity?: number;
  strokeWidth?: number;
}

export interface LinePdfAnnotation {
  kind: 'line';
  pageIndex: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  strokeColor?: string;
  strokeWidth?: number;
  opacity?: number;
}

export interface InkPdfAnnotation {
  kind: 'ink';
  pageIndex: number;
  points: Array<{ x: number; y: number }>;
  strokeColor?: string;
  color?: string;
  thickness?: number;
  strokeWidth?: number;
  opacity?: number;
}

export interface ImagePdfAnnotation {
  kind: 'image';
  pageIndex: number;
  x: number;
  y: number;
  width: number;
  height: number;
  imageBytes?: Uint8Array | string;
  dataUrl?: string;
  opacity?: number;
}

export type PdfAnnotation =
  | TextPdfAnnotation
  | RectOrHighlightPdfAnnotation
  | EllipsePdfAnnotation
  | LinePdfAnnotation
  | InkPdfAnnotation
  | ImagePdfAnnotation;

export async function applyAnnotationsToPdf(
  pdfBytes: Uint8Array,
  annotations: readonly PdfAnnotation[],
): Promise<Uint8Array> {
  if (!pdfBytes || pdfBytes.byteLength === 0) {
    throw new Error('Cannot apply annotations to an empty PDF buffer.');
  }

  const doc = await PDFDocument.load(pdfBytes);
  if (!annotations || annotations.length === 0) {
    return doc.save({ useObjectStreams: true });
  }

  const pages = doc.getPages();
  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);

  for (const ann of annotations) {
    if (ann.pageIndex < 0 || ann.pageIndex >= pages.length) continue;
    const page = pages[ann.pageIndex];
    const box = page.getCropBox();

    switch (ann.kind) {
      case 'text': {
        const font = ann.bold ? fontBold : fontRegular;
        const fontSize = Math.max(6, Math.min(144, ann.fontSize ?? 14));
        const lineHeight = fontSize * 1.25;
        const opacity = Math.max(0.05, Math.min(1, ann.opacity ?? 1));
        const [r, g, b] = parseHexColor01(ann.color, [0.07, 0.09, 0.15]);

        const rawLines = (ann.text ?? '').split(/\r?\n/);
        const safeLines = rawLines.map((line) => toWinAnsiSafe(line, font));

        const nx = clamp01(ann.x);
        const ny = clamp01(ann.y);
        const padPt = ann.backgroundColor ? 4 : 0;

        const maxTextW = safeLines.reduce(
          (acc, line) => Math.max(acc, font.widthOfTextAtSize(line, fontSize)),
          0,
        );
        const boxW =
          ann.width !== undefined && ann.width > 0
            ? ann.width * box.width
            : maxTextW + padPt * 2;
        const boxH =
          ann.height !== undefined && ann.height > 0
            ? ann.height * box.height
            : safeLines.length * lineHeight + padPt * 2;

        const pdfLeft = box.x + nx * box.width;
        const pdfTop = box.y + box.height - ny * box.height;

        if (ann.backgroundColor) {
          const [br, bg, bb] = parseHexColor01(ann.backgroundColor, [1, 1, 1]);
          page.drawRectangle({
            x: pdfLeft,
            y: pdfTop - boxH,
            width: Math.max(4, boxW),
            height: Math.max(fontSize, boxH),
            color: rgb(br, bg, bb),
            opacity,
          });
        }

        for (let lineIdx = 0; lineIdx < safeLines.length; lineIdx++) {
          const line = safeLines[lineIdx];
          if (!line) continue;
          const baselineY = pdfTop - padPt - fontSize * 0.88 - lineIdx * lineHeight;
          page.drawText(line, {
            x: pdfLeft + padPt,
            y: baselineY,
            size: fontSize,
            font,
            color: rgb(r, g, b),
            opacity,
          });
        }
        break;
      }

      case 'rect':
      case 'highlight': {
        const nx = clamp01(ann.x);
        const ny = clamp01(ann.y);
        const nw = Math.max(0, Math.min(1 - nx, ann.width));
        const nh = Math.max(0, Math.min(1 - ny, ann.height));
        if (nw <= 0 || nh <= 0) break;

        const pdfW = nw * box.width;
        const pdfH = nh * box.height;
        const pdfX = box.x + nx * box.width;
        const pdfY = box.y + box.height - (ny + nh) * box.height;

        const isHighlight = ann.kind === 'highlight';
        const defaultOpacity = isHighlight ? 0.38 : 1;
        const opacity = Math.max(0.05, Math.min(1, ann.opacity ?? defaultOpacity));

        const fillHex = ann.fillColor ?? (isHighlight ? '#facc15' : undefined);
        const strokeHex =
          ann.strokeColor ?? (!isHighlight && !fillHex ? '#dc2626' : undefined);
        const strokeWidth = Math.max(0, ann.strokeWidth ?? (strokeHex ? 2 : 0));

        const fillRgb = fillHex ? parseHexColor01(fillHex, [0.98, 0.8, 0.08]) : null;
        const strokeRgb = strokeHex ? parseHexColor01(strokeHex, [0.86, 0.15, 0.15]) : null;

        page.drawRectangle({
          x: pdfX,
          y: pdfY,
          width: pdfW,
          height: pdfH,
          color: fillRgb ? rgb(fillRgb[0], fillRgb[1], fillRgb[2]) : undefined,
          opacity: fillRgb ? opacity : undefined,
          borderColor: strokeRgb ? rgb(strokeRgb[0], strokeRgb[1], strokeRgb[2]) : undefined,
          borderWidth: strokeRgb ? strokeWidth : 0,
          borderOpacity: strokeRgb ? opacity : undefined,
        });
        break;
      }

      case 'ellipse': {
        const nx = clamp01(ann.x);
        const ny = clamp01(ann.y);
        const nw = Math.max(0, Math.min(1 - nx, ann.width));
        const nh = Math.max(0, Math.min(1 - ny, ann.height));
        if (nw <= 0 || nh <= 0) break;

        const pdfW = nw * box.width;
        const pdfH = nh * box.height;
        const cx = box.x + nx * box.width + pdfW / 2;
        const cy = box.y + box.height - (ny + nh) * box.height + pdfH / 2;

        const opacity = Math.max(0.05, Math.min(1, ann.opacity ?? 1));
        const fillRgb = ann.fillColor ? parseHexColor01(ann.fillColor) : null;
        const strokeHex = ann.strokeColor ?? (!ann.fillColor ? '#2563eb' : undefined);
        const strokeRgb = strokeHex ? parseHexColor01(strokeHex, [0.15, 0.39, 0.92]) : null;
        const strokeWidth = Math.max(0, ann.strokeWidth ?? (strokeRgb ? 2 : 0));

        page.drawEllipse({
          x: cx,
          y: cy,
          xScale: pdfW / 2,
          yScale: pdfH / 2,
          color: fillRgb ? rgb(fillRgb[0], fillRgb[1], fillRgb[2]) : undefined,
          opacity: fillRgb ? opacity : undefined,
          borderColor: strokeRgb ? rgb(strokeRgb[0], strokeRgb[1], strokeRgb[2]) : undefined,
          borderWidth: strokeRgb ? strokeWidth : 0,
          borderOpacity: strokeRgb ? opacity : undefined,
        });
        break;
      }

      case 'line': {
        const x1 = box.x + clamp01(ann.x1) * box.width;
        const y1 = box.y + box.height - clamp01(ann.y1) * box.height;
        const x2 = box.x + clamp01(ann.x2) * box.width;
        const y2 = box.y + box.height - clamp01(ann.y2) * box.height;
        const [sr, sg, sb] = parseHexColor01(ann.strokeColor, [0.86, 0.15, 0.15]);
        const thickness = Math.max(0.5, Math.min(48, ann.strokeWidth ?? 2));
        const opacity = Math.max(0.05, Math.min(1, ann.opacity ?? 1));

        page.drawLine({
          start: { x: x1, y: y1 },
          end: { x: x2, y: y2 },
          thickness,
          color: rgb(sr, sg, sb),
          opacity,
          lineCap: LineCapStyle.Round,
        });
        break;
      }

      case 'ink': {
        if (!ann.points || ann.points.length === 0) break;
        const [ir, ig, ib] = parseHexColor01(
          ann.strokeColor ?? ann.color,
          [0.07, 0.09, 0.15],
        );
        const thickness = Math.max(
          0.5,
          Math.min(48, ann.thickness ?? ann.strokeWidth ?? 2.5),
        );
        const opacity = Math.max(0.05, Math.min(1, ann.opacity ?? 1));
        const strokeColor = rgb(ir, ig, ib);

        if (ann.points.length === 1) {
          const p0 = ann.points[0];
          page.drawCircle({
            x: box.x + clamp01(p0.x) * box.width,
            y: box.y + box.height - clamp01(p0.y) * box.height,
            size: thickness / 2,
            color: strokeColor,
            opacity,
          });
          break;
        }

        for (let i = 0; i < ann.points.length - 1; i++) {
          const pA = ann.points[i];
          const pB = ann.points[i + 1];
          page.drawLine({
            start: {
              x: box.x + clamp01(pA.x) * box.width,
              y: box.y + box.height - clamp01(pA.y) * box.height,
            },
            end: {
              x: box.x + clamp01(pB.x) * box.width,
              y: box.y + box.height - clamp01(pB.y) * box.height,
            },
            thickness,
            color: strokeColor,
            opacity,
            lineCap: LineCapStyle.Round,
          });
        }
        break;
      }

      case 'image': {
        const rawSource = ann.imageBytes ?? ann.dataUrl;
        if (!rawSource) break;
        const nx = clamp01(ann.x);
        const ny = clamp01(ann.y);
        const nw = Math.max(0, Math.min(1 - nx, ann.width));
        const nh = Math.max(0, Math.min(1 - ny, ann.height));
        if (nw <= 0 || nh <= 0) break;

        const embedded = await embedImageAuto(doc, rawSource);
        const pdfW = nw * box.width;
        const pdfH = nh * box.height;
        const pdfX = box.x + nx * box.width;
        const pdfY = box.y + box.height - (ny + nh) * box.height;
        const opacity = Math.max(0.05, Math.min(1, ann.opacity ?? 1));

        page.drawImage(embedded, {
          x: pdfX,
          y: pdfY,
          width: pdfW,
          height: pdfH,
          opacity,
        });
        break;
      }
    }
  }

  return doc.save({ useObjectStreams: true });
}

// ============================================================================
// 2. Sign PDF Engine (Signature/Initials Image + Signer Name & Date Captions)
// ============================================================================

export interface PdfSignaturePlacement {
  pageIndex?: number;
  applyToAllPages?: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
  dataUrl?: string;
  imageBytes?: Uint8Array | string;
  signerName?: string;
  dateText?: string;
  captionColor?: string;
  opacity?: number;
}

export async function applySignaturesToPdf(
  pdfBytes: Uint8Array,
  signatures: readonly PdfSignaturePlacement[],
): Promise<Uint8Array> {
  if (!pdfBytes || pdfBytes.byteLength === 0) {
    throw new Error('Cannot sign an empty PDF buffer.');
  }

  const doc = await PDFDocument.load(pdfBytes);
  if (!signatures || signatures.length === 0) {
    return doc.save({ useObjectStreams: true });
  }

  const pages = doc.getPages();
  const captionFont = await doc.embedFont(StandardFonts.Helvetica);

  for (const sig of signatures) {
    const rawImg = sig.imageBytes ?? sig.dataUrl;
    if (!rawImg) {
      throw new Error('Signature placement requires `dataUrl` or `imageBytes`.');
    }

    const embeddedSig = await embedImageAuto(doc, rawImg);
    const opacity = Math.max(0.05, Math.min(1, sig.opacity ?? 1));
    const [cr, cg, cb] = parseHexColor01(sig.captionColor, [0.12, 0.16, 0.23]);

    const captionParts: string[] = [];
    if (sig.signerName && sig.signerName.trim()) {
      captionParts.push(`Signed by: ${sig.signerName.trim()}`);
    }
    if (sig.dateText && sig.dateText.trim()) {
      captionParts.push(`Date: ${sig.dateText.trim()}`);
    }
    const rawCaption = captionParts.join('  |  ');
    const safeCaption = rawCaption ? toWinAnsiSafe(rawCaption, captionFont) : '';

    const targetIndices: number[] = sig.applyToAllPages
      ? pages.map((_, idx) => idx)
      : [sig.pageIndex ?? 0].filter((idx) => idx >= 0 && idx < pages.length);

    for (const pageIdx of targetIndices) {
      const page = pages[pageIdx];
      const box = page.getCropBox();

      const nx = clamp01(sig.x);
      const ny = clamp01(sig.y);
      const nw = Math.max(0.01, Math.min(1 - nx, sig.width));
      const nh = Math.max(0.01, Math.min(1 - ny, sig.height));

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

      // Fit signature image cleanly inside (pdfX, imgAreaY, totalW, imgAreaH) preserving aspect ratio
      const scale = Math.min(totalW / embeddedSig.width, imgAreaH / embeddedSig.height);
      const drawW = embeddedSig.width * scale;
      const drawH = embeddedSig.height * scale;
      const drawX = pdfX + (totalW - drawW) / 2;
      const drawY = imgAreaY + (imgAreaH - drawH) / 2;

      page.drawImage(embeddedSig, {
        x: drawX,
        y: drawY,
        width: drawW,
        height: drawH,
        opacity,
      });

      if (safeCaption) {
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
          color: rgb(cr, cg, cb),
          opacity,
        });
      }
    }
  }

  return doc.save({ useObjectStreams: true });
}
