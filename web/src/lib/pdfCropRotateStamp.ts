import {
  PDFDocument,
  PDFImage,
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
import { toWinAnsiSafe } from './openpdfCatalog';

const PT_PER_MM = 72 / 25.4;

function parseHexToRgb01(
  hex: string | undefined,
  fallback: [number, number, number] = [0.2, 0.25, 0.33],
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

function clampFinite(
  value: number | undefined,
  min: number,
  max: number,
  fallback: number,
): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

function normalizeOrthogonalDegrees(angle: number): number {
  if (typeof angle !== 'number' || !Number.isFinite(angle) || Math.abs(angle - Math.round(angle)) > 1e-6) {
    throw new Error(`PDF page rotation must be an integer multiple of 90 degrees (received ${angle}).`);
  }
  const mod = ((Math.round(angle) % 360) + 360) % 360;
  if (mod % 90 !== 0) {
    throw new Error(`PDF page rotation must be a multiple of 90 degrees (received ${angle}).`);
  }
  return mod;
}

function decodeImageBytesInput(input: Uint8Array | string): Uint8Array {
  if (input instanceof Uint8Array) {
    return input;
  }
  const commaIdx = input.indexOf(',');
  const base64 = commaIdx >= 0 ? input.slice(commaIdx + 1) : input;
  if (typeof atob === 'function') {
    const bin = atob(base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
  }
  return new Uint8Array(Buffer.from(base64, 'base64'));
}

async function embedPngOrJpg(doc: PDFDocument, raw: Uint8Array | string): Promise<PDFImage> {
  const bytes = decodeImageBytesInput(raw);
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
  // Fallback try PNG then JPG
  try {
    return await doc.embedPng(bytes);
  } catch {
    return doc.embedJpg(bytes);
  }
}

// ============================================================================
// 1. Rotate PDF Engine
// ============================================================================

export type RotateTargetFilter = 'all' | 'even' | 'odd' | 'portrait' | 'landscape';
export type OrthogonalDelta = 90 | 180 | 270 | -90;

export interface RotatePdfRuleObject {
  delta: OrthogonalDelta | number;
  target?: RotateTargetFilter;
  pageIndices?: number[];
}

export type RotatePdfRules = RotatePdfRuleObject | Record<number, number>;

function isRuleObject(rules: RotatePdfRules): rules is RotatePdfRuleObject {
  return typeof (rules as RotatePdfRuleObject).delta === 'number';
}

export async function rotatePdfBytes(
  pdfBytes: Uint8Array,
  rules: RotatePdfRules,
): Promise<Uint8Array> {
  if (!pdfBytes || pdfBytes.byteLength === 0) {
    throw new Error('Cannot rotate an empty PDF buffer.');
  }

  const doc = await PDFDocument.load(pdfBytes);
  const pages = doc.getPages();
  if (pages.length === 0) {
    throw new Error('Cannot rotate a PDF with 0 pages.');
  }

  if (isRuleObject(rules)) {
    normalizeOrthogonalDegrees(rules.delta);
    const target: RotateTargetFilter = rules.target ?? 'all';
    const explicitSet = rules.pageIndices ? new Set(rules.pageIndices) : null;

    for (let i = 0; i < pages.length; i++) {
      if (explicitSet && !explicitSet.has(i)) continue;

      const page = pages[i];
      const currentDeg = normalizeOrthogonalDegrees(page.getRotation().angle);
      const box = page.getCropBox();
      const visualW = currentDeg === 90 || currentDeg === 270 ? box.height : box.width;
      const visualH = currentDeg === 90 || currentDeg === 270 ? box.width : box.height;

      const pageNum1Based = i + 1;
      let matches = true;
      if (target === 'odd') matches = pageNum1Based % 2 === 1;
      else if (target === 'even') matches = pageNum1Based % 2 === 0;
      else if (target === 'portrait') matches = visualH >= visualW;
      else if (target === 'landscape') matches = visualW > visualH;

      if (!matches) continue;

      const nextDeg = normalizeOrthogonalDegrees(currentDeg + rules.delta);
      page.setRotation(degrees(nextDeg));
    }
  } else {
    for (const [key, deltaVal] of Object.entries(rules)) {
      const idx = Number(key);
      if (!Number.isInteger(idx) || idx < 0 || idx >= pages.length) continue;
      if (typeof deltaVal !== 'number' || deltaVal === 0) continue;
      const page = pages[idx];
      const currentDeg = normalizeOrthogonalDegrees(page.getRotation().angle);
      const nextDeg = normalizeOrthogonalDegrees(currentDeg + deltaVal);
      page.setRotation(degrees(nextDeg));
    }
  }

  return doc.save({ useObjectStreams: true });
}

// ============================================================================
// 2. Crop PDF Engine
// ============================================================================

export type CropUnit = 'fraction' | 'pt' | 'mm';

export interface CropPdfOptions {
  top: number;
  right: number;
  bottom: number;
  left: number;
  unit: CropUnit;
  targetPages?: number[] | 'all' | 'even' | 'odd';
}

export async function cropPdfBytes(
  pdfBytes: Uint8Array,
  crop: CropPdfOptions,
): Promise<Uint8Array> {
  if (!pdfBytes || pdfBytes.byteLength === 0) {
    throw new Error('Cannot crop an empty PDF buffer.');
  }

  const { top, right, bottom, left, unit } = crop;
  if (
    !Number.isFinite(top) ||
    !Number.isFinite(right) ||
    !Number.isFinite(bottom) ||
    !Number.isFinite(left) ||
    top < 0 ||
    right < 0 ||
    bottom < 0 ||
    left < 0
  ) {
    throw new Error('Crop margins must be finite non-negative numbers.');
  }

  const doc = await PDFDocument.load(pdfBytes);
  const pages = doc.getPages();
  if (pages.length === 0) {
    throw new Error('Cannot crop a PDF with 0 pages.');
  }
  const target = crop.targetPages ?? 'all';
  const explicitSet = Array.isArray(target) ? new Set(target) : null;

  for (let i = 0; i < pages.length; i++) {
    const pageNum1Based = i + 1;
    if (explicitSet) {
      if (!explicitSet.has(i)) continue;
    } else if (target === 'odd' && pageNum1Based % 2 !== 1) {
      continue;
    } else if (target === 'even' && pageNum1Based % 2 !== 0) {
      continue;
    }

    const page = pages[i];
    const box = page.getCropBox();

    let topPt = 0;
    let rightPt = 0;
    let bottomPt = 0;
    let leftPt = 0;

    if (unit === 'pt') {
      topPt = top;
      rightPt = right;
      bottomPt = bottom;
      leftPt = left;
    } else if (unit === 'mm') {
      topPt = top * PT_PER_MM;
      rightPt = right * PT_PER_MM;
      bottomPt = bottom * PT_PER_MM;
      leftPt = left * PT_PER_MM;
    } else if (unit === 'fraction') {
      topPt = top * box.height;
      bottomPt = bottom * box.height;
      leftPt = left * box.width;
      rightPt = right * box.width;
    } else {
      throw new Error(`Unsupported crop unit: ${String(unit)}`);
    }

    const newX = box.x + leftPt;
    const newY = box.y + bottomPt;
    const newW = box.width - leftPt - rightPt;
    const newH = box.height - topPt - bottomPt;

    if (!(newW > 10 && newH > 10)) {
      throw new Error(
        `Invalid crop on page ${pageNum1Based}: resulting size ${newW.toFixed(1)}x${newH.toFixed(1)}pt must exceed 10x10pt.`,
      );
    }

    page.setCropBox(newX, newY, newW, newH);
    page.setMediaBox(newX, newY, newW, newH);
  }

  return doc.save({ useObjectStreams: true });
}

// ============================================================================
// 3. Stamp Page Numbers Engine (CropBox-Aligned + WinAnsi-Safe)
// ============================================================================

export type PageNumberPosition =
  | 'bottom-center'
  | 'bottom-right'
  | 'bottom-left'
  | 'top-center'
  | 'top-right'
  | 'top-left';

export type PageNumberFormatStyle =
  | 'numeric'
  | 'page-x'
  | 'x-of-n'
  | 'page-x-of-n'
  | 'roman-lower'
  | 'roman-upper';

export interface StampPageNumbersOptions {
  position?: PageNumberPosition;
  format?: PageNumberFormatStyle;
  startPage?: number; // 1-based page index where numbering starts (default 1)
  startNumber?: number; // Number assigned to startPage (default 1)
  fontSize?: number;
  marginPt?: number;
  color?: string;
  bold?: boolean;
  prefix?: string;
  suffix?: string;
}

export function toRomanNumeral(value: number, uppercase: boolean = true): string {
  const safeInput = Number.isFinite(value) ? value : 1;
  const n = Math.max(1, Math.min(3999, Math.floor(safeInput)));
  const pairs: Array<[number, string]> = [
    [1000, 'M'],
    [900, 'CM'],
    [500, 'D'],
    [400, 'CD'],
    [100, 'C'],
    [90, 'XC'],
    [50, 'L'],
    [40, 'XL'],
    [10, 'X'],
    [9, 'IX'],
    [5, 'V'],
    [4, 'IV'],
    [1, 'I'],
  ];
  let rem = n;
  let res = '';
  for (const [num, sym] of pairs) {
    while (rem >= num) {
      res += sym;
      rem -= num;
    }
  }
  return uppercase ? res : res.toLowerCase();
}

function formatPageNumberText(
  num: number,
  totalNumber: number,
  format: PageNumberFormatStyle,
): string {
  switch (format) {
    case 'numeric':
      return `${num}`;
    case 'page-x':
      return `Page ${num}`;
    case 'x-of-n':
      return `${num} / ${totalNumber}`;
    case 'roman-lower':
      return toRomanNumeral(num, false);
    case 'roman-upper':
      return toRomanNumeral(num, true);
    case 'page-x-of-n':
    default:
      return `Page ${num} of ${totalNumber}`;
  }
}

export async function stampPageNumbers(
  pdfBytes: Uint8Array,
  options: StampPageNumbersOptions = {},
): Promise<Uint8Array> {
  if (!pdfBytes || pdfBytes.byteLength === 0) {
    throw new Error('Cannot stamp page numbers onto an empty PDF buffer.');
  }

  const doc = await PDFDocument.load(pdfBytes);
  const pages = doc.getPages();
  if (pages.length === 0) {
    throw new Error('Cannot stamp page numbers onto a PDF with 0 pages.');
  }
  const font = await doc.embedFont(
    options.bold ? StandardFonts.HelveticaBold : StandardFonts.Helvetica,
  );

  const validPositions: ReadonlySet<PageNumberPosition> = new Set([
    'bottom-center',
    'bottom-right',
    'bottom-left',
    'top-center',
    'top-right',
    'top-left',
  ]);
  const position: PageNumberPosition = validPositions.has(options.position as PageNumberPosition)
    ? (options.position as PageNumberPosition)
    : 'bottom-center';
  const format: PageNumberFormatStyle = options.format ?? 'page-x-of-n';
  const startPage = Math.max(
    1,
    Math.floor(clampFinite(options.startPage, 1, 100_000, 1)),
  );
  const startNumber = Math.max(
    1,
    Math.floor(clampFinite(options.startNumber, 1, 1_000_000, 1)),
  );
  const fontSize = clampFinite(options.fontSize, 6, 72, 10);
  const marginPt = clampFinite(options.marginPt, 4, 144, 24);
  const [r, g, b] = parseHexToRgb01(options.color, [0.2, 0.25, 0.33]);
  const textColor = rgb(r, g, b);

  const totalNumber = Math.max(startNumber, startNumber + (pages.length - startPage));

  for (let i = 0; i < pages.length; i++) {
    const page1Based = i + 1;
    if (page1Based < startPage) continue;

    const currentNumber = startNumber + (page1Based - startPage);
    const coreText = formatPageNumberText(currentNumber, totalNumber, format);
    const rawLabel = `${options.prefix ?? ''}${coreText}${options.suffix ?? ''}`;
    const safeLabel = toWinAnsiSafe(rawLabel, font);
    if (!safeLabel) continue;

    const page = pages[i];
    const box = page.getCropBox();
    const textWidth = font.widthOfTextAtSize(safeLabel, fontSize);

    let x = box.x + (box.width - textWidth) / 2;
    if (position.endsWith('-left')) {
      x = box.x + marginPt;
    } else if (position.endsWith('-right')) {
      x = box.x + Math.max(marginPt, box.width - marginPt - textWidth);
    }

    let y = box.y + marginPt;
    if (position.startsWith('top-')) {
      y = box.y + Math.max(marginPt, box.height - marginPt - fontSize);
    }

    page.drawText(safeLabel, {
      x,
      y,
      size: fontSize,
      font,
      color: textColor,
    });
  }

  return doc.save({ useObjectStreams: true });
}

// ============================================================================
// 4. Stamp Watermark Engine (Text + Image, 9 Placements incl. Tile, CropBox-Aligned)
// ============================================================================

export type WatermarkPlacement =
  | 'diagonal'
  | 'center'
  | 'top-left'
  | 'top-center'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-center'
  | 'bottom-right'
  | 'tile';

export interface StampWatermarkOptions {
  text?: string;
  imageBytes?: Uint8Array | string;
  placement?: WatermarkPlacement;
  opacity?: number;
  rotationDeg?: number;
  fontSize?: number;
  imageScale?: number;
  color?: string;
  bold?: boolean;
  marginPt?: number;
  pageIndices?: number[];
}

function rotatedAnchorForCenter(
  cx: number,
  cy: number,
  w: number,
  h: number,
  angleDeg: number,
): { x: number; y: number } {
  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    x: cx - (w / 2) * cos + (h / 2) * sin,
    y: cy - (w / 2) * sin - (h / 2) * cos,
  };
}

function resolvePlacementCenter(
  box: { x: number; y: number; width: number; height: number },
  itemW: number,
  itemH: number,
  placement: Exclude<WatermarkPlacement, 'tile'>,
  marginPt: number,
): { cx: number; cy: number } {
  const leftCx = box.x + marginPt + itemW / 2;
  const centerCx = box.x + box.width / 2;
  const rightCx = box.x + Math.max(marginPt + itemW / 2, box.width - marginPt - itemW / 2);

  const bottomCy = box.y + marginPt + itemH / 2;
  const middleCy = box.y + box.height / 2;
  const topCy = box.y + Math.max(marginPt + itemH / 2, box.height - marginPt - itemH / 2);

  switch (placement) {
    case 'top-left':
      return { cx: leftCx, cy: topCy };
    case 'top-center':
      return { cx: centerCx, cy: topCy };
    case 'top-right':
      return { cx: rightCx, cy: topCy };
    case 'bottom-left':
      return { cx: leftCx, cy: bottomCy };
    case 'bottom-center':
      return { cx: centerCx, cy: bottomCy };
    case 'bottom-right':
      return { cx: rightCx, cy: bottomCy };
    case 'diagonal':
    case 'center':
    default:
      return { cx: centerCx, cy: middleCy };
  }
}

export async function stampWatermark(
  pdfBytes: Uint8Array,
  options: StampWatermarkOptions,
): Promise<Uint8Array> {
  if (!pdfBytes || pdfBytes.byteLength === 0) {
    throw new Error('Cannot stamp a watermark onto an empty PDF buffer.');
  }

  const hasImage = Boolean(
    options.imageBytes &&
      (typeof options.imageBytes === 'string'
        ? options.imageBytes.length > 0
        : options.imageBytes.byteLength > 0),
  );
  const hasText = Boolean(options.text && options.text.trim().length > 0);

  if (!hasImage && !hasText) {
    throw new Error('Watermark requires either non-empty `text` or `imageBytes`.');
  }

  const doc = await PDFDocument.load(pdfBytes);
  const pages = doc.getPages();
  if (pages.length === 0) {
    throw new Error('Cannot stamp a watermark onto a PDF with 0 pages.');
  }

  const validPlacements: ReadonlySet<WatermarkPlacement> = new Set([
    'diagonal',
    'center',
    'top-left',
    'top-center',
    'top-right',
    'bottom-left',
    'bottom-center',
    'bottom-right',
    'tile',
  ]);
  const placement: WatermarkPlacement = validPlacements.has(options.placement as WatermarkPlacement)
    ? (options.placement as WatermarkPlacement)
    : 'diagonal';
  const opacity = clampFinite(options.opacity, 0.05, 1, 0.22);
  const defaultRot = placement === 'diagonal' || placement === 'tile' ? 35 : 0;
  const rotationDeg = clampFinite(options.rotationDeg, -360, 360, defaultRot);
  const marginPt = clampFinite(options.marginPt, 8, 144, 28);
  const targetSet = options.pageIndices ? new Set(options.pageIndices) : null;

  const embeddedImage = hasImage
    ? await embedPngOrJpg(doc, options.imageBytes as Uint8Array | string)
    : null;

  const font = hasText
    ? await doc.embedFont(
        options.bold !== false ? StandardFonts.HelveticaBold : StandardFonts.Helvetica,
      )
    : null;
  const rawSafeText =
    hasText && font ? toWinAnsiSafe((options.text ?? '').slice(0, 500), font).trim() : '';
  if (!embeddedImage && !rawSafeText) {
    throw new Error('Watermark text contains no printable characters.');
  }
  const safeText = rawSafeText;
  const fontSize = clampFinite(options.fontSize, 8, 200, 48);
  const [r, g, b] = parseHexToRgb01(options.color, [0.75, 0.12, 0.15]);
  const textColor = rgb(r, g, b);

  for (let i = 0; i < pages.length; i++) {
    if (targetSet && !targetSet.has(i)) continue;

    const page = pages[i];
    const box = page.getCropBox();

    // Clip to visible CropBox so rotated or tiled watermarks never bleed into cropped margins
    page.pushOperators(
      pushGraphicsState(),
      moveTo(box.x, box.y),
      lineTo(box.x + box.width, box.y),
      lineTo(box.x + box.width, box.y + box.height),
      lineTo(box.x, box.y + box.height),
      closePath(),
      clip(),
      endPath(),
    );

    try {
      if (embeddedImage) {
        const scale = clampFinite(options.imageScale, 0.05, 4, 0.35);
        let imgW = embeddedImage.width * scale;
        let imgH = embeddedImage.height * scale;
        const maxSide = Math.min(box.width, box.height) * (placement === 'tile' ? 0.35 : 0.85);
        if (Math.max(imgW, imgH) > maxSide && maxSide > 0) {
          const fitRatio = maxSide / Math.max(imgW, imgH);
          imgW *= fitRatio;
          imgH *= fitRatio;
        }

        if (placement === 'tile') {
          const stepX = Math.max(imgW * 1.75, 130);
          const stepY = Math.max(imgH * 1.9, 120);
          let row = 0;
          for (let cy = box.y + stepY * 0.4; cy <= box.y + box.height + stepY * 0.5; cy += stepY) {
            const stagger = (row % 2) * (stepX * 0.5);
            for (
              let cx = box.x + stagger + stepX * 0.3;
              cx <= box.x + box.width + stepX * 0.5;
              cx += stepX
            ) {
              const anchor = rotatedAnchorForCenter(cx, cy, imgW, imgH, rotationDeg);
              page.drawImage(embeddedImage, {
                x: anchor.x,
                y: anchor.y,
                width: imgW,
                height: imgH,
                opacity,
                rotate: degrees(rotationDeg),
              });
            }
            row++;
          }
        } else {
          const { cx, cy } = resolvePlacementCenter(box, imgW, imgH, placement, marginPt);
          const anchor = rotatedAnchorForCenter(cx, cy, imgW, imgH, rotationDeg);
          page.drawImage(embeddedImage, {
            x: anchor.x,
            y: anchor.y,
            width: imgW,
            height: imgH,
            opacity,
            rotate: degrees(rotationDeg),
          });
        }
      }

      if (font && safeText) {
        const effectiveSize =
          placement === 'tile' ? Math.min(fontSize, Math.max(14, fontSize * 0.55)) : fontSize;
        const textW = font.widthOfTextAtSize(safeText, effectiveSize);
        const textH = effectiveSize;

        if (placement === 'tile') {
          const stepX = Math.max(textW * 1.45, 150);
          const stepY = Math.max(textH * 3.0, 110);
          let row = 0;
          for (let cy = box.y + stepY * 0.35; cy <= box.y + box.height + stepY * 0.5; cy += stepY) {
            const stagger = (row % 2) * (stepX * 0.5);
            for (
              let cx = box.x + stagger + stepX * 0.25;
              cx <= box.x + box.width + stepX * 0.5;
              cx += stepX
            ) {
              const anchor = rotatedAnchorForCenter(cx, cy, textW, textH, rotationDeg);
              page.drawText(safeText, {
                x: anchor.x,
                y: anchor.y,
                size: effectiveSize,
                font,
                color: textColor,
                opacity,
                rotate: degrees(rotationDeg),
              });
            }
            row++;
          }
        } else {
          const { cx, cy } = resolvePlacementCenter(box, textW, textH, placement, marginPt);
          const anchor = rotatedAnchorForCenter(cx, cy, textW, textH, rotationDeg);
          page.drawText(safeText, {
            x: anchor.x,
            y: anchor.y,
            size: effectiveSize,
            font,
            color: textColor,
            opacity,
            rotate: degrees(rotationDeg),
          });
        }
      }
    } finally {
      page.pushOperators(popGraphicsState());
    }
  }

  return doc.save({ useObjectStreams: true });
}
