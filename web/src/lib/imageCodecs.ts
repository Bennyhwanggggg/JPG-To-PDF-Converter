import * as UTIF from 'utif';
import type { ImageExportFormat, RotationAngle, SupportedImageFormat } from '../types/studio';
import { decodeBmpToRgba, encodeRgbaToBmp } from './bmpCodec';
import {
  StudioFileError,
  createHeicUnsupportedError,
  translateImageError,
} from './errors';
import {
  applyExifCanvasTransform,
  getExifOrientedDimensions,
  readJpegExifOrientation,
} from './exif';
import { encodeRgbaToPngFallback } from './pngFallback';

export interface DecodedFrame {
  width: number;
  height: number;
  format: SupportedImageFormat;
  formatLabel: string;
  hasAlpha: boolean;
  exifOrientation: number;
  thumbnailUrl: string;
  previewUrl: string;
  normalizedPngBytes?: Uint8Array;
  rgba?: Uint8Array;
}

const FORMAT_LABELS: Record<SupportedImageFormat, string> = {
  jpeg: 'JPG',
  png: 'PNG',
  webp: 'WebP',
  gif: 'GIF',
  bmp: 'BMP',
  svg: 'SVG',
  avif: 'AVIF',
  tiff: 'TIFF',
  ico: 'ICO',
};

export function parseHexColor(hex: string): [number, number, number] {
  const clean = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    return [
      Number.parseInt(clean[0] + clean[0], 16),
      Number.parseInt(clean[1] + clean[1], 16),
      Number.parseInt(clean[2] + clean[2], 16),
    ];
  }
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return [
      Number.parseInt(clean.slice(0, 2), 16),
      Number.parseInt(clean.slice(2, 4), 16),
      Number.parseInt(clean.slice(4, 6), 16),
    ];
  }
  return [255, 255, 255];
}

/**
 * Composites RGBA8 pixels against a solid RGB background color, returning opaque RGBA8.
 */
export function flattenRgbaWithBackground(
  rgba: Uint8Array | Uint8ClampedArray,
  bgHex: string,
): Uint8Array {
  const [bgR, bgG, bgB] = parseHexColor(bgHex);
  const out = new Uint8Array(rgba.length);
  for (let i = 0; i < rgba.length; i += 4) {
    const a = rgba[i + 3] / 255;
    out[i] = Math.round(rgba[i] * a + bgR * (1 - a));
    out[i + 1] = Math.round(rgba[i + 1] * a + bgG * (1 - a));
    out[i + 2] = Math.round(rgba[i + 2] * a + bgB * (1 - a));
    out[i + 3] = 255;
  }
  return out;
}

/**
 * Rotates an RGBA8 pixel buffer clockwise by 0, 90, 180, or 270 degrees.
 */
export function rotateRgbaBuffer(
  rgba: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
  rotation: RotationAngle,
): { rgba: Uint8Array; width: number; height: number } {
  if (rotation === 0) {
    return { rgba: new Uint8Array(rgba), width, height };
  }
  const dstWidth = rotation === 90 || rotation === 270 ? height : width;
  const dstHeight = rotation === 90 || rotation === 270 ? width : height;
  const out = new Uint8Array(dstWidth * dstHeight * 4);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let dstX = x;
      let dstY = y;
      if (rotation === 90) {
        dstX = height - 1 - y;
        dstY = x;
      } else if (rotation === 180) {
        dstX = width - 1 - x;
        dstY = height - 1 - y;
      } else if (rotation === 270) {
        dstX = y;
        dstY = width - 1 - x;
      }
      const srcIdx = (y * width + x) * 4;
      const dstIdx = (dstY * dstWidth + dstX) * 4;
      out[dstIdx] = rgba[srcIdx];
      out[dstIdx + 1] = rgba[srcIdx + 1];
      out[dstIdx + 2] = rgba[srcIdx + 2];
      out[dstIdx + 3] = rgba[srcIdx + 3];
    }
  }

  return { rgba: out, width: dstWidth, height: dstHeight };
}

export function isPdfBytes(bytes: Uint8Array, filename = ''): boolean {
  if (
    bytes.length >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  ) {
    return true;
  }
  return filename.toLowerCase().endsWith('.pdf');
}

export function isHeicBytesOrName(bytes: Uint8Array, filename = '', mimeType = ''): boolean {
  if (
    bytes.length >= 12 &&
    bytes[4] === 0x66 &&
    bytes[5] === 0x74 &&
    bytes[6] === 0x79 &&
    bytes[7] === 0x70
  ) {
    const brand = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]).toLowerCase();
    if (brand === 'heic' || brand === 'heix' || brand === 'hevc' || brand === 'heim') {
      return true;
    }
    if ((brand === 'mif1' || brand === 'msf1') && /\.(heic|heif)$/i.test(filename)) {
      return true;
    }
  }
  const lower = filename.toLowerCase();
  const mime = mimeType.toLowerCase();
  return (
    lower.endsWith('.heic') ||
    lower.endsWith('.heif') ||
    mime === 'image/heic' ||
    mime === 'image/heif'
  );
}

/**
 * Detects supported image format from magic bytes first, falling back to MIME / extension.
 */
export function detectImageFormat(
  bytes: Uint8Array,
  filename = '',
  mimeType = '',
): SupportedImageFormat | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'jpeg';
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'png';
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'webp';
  }
  if (
    bytes.length >= 6 &&
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38
  ) {
    return 'gif';
  }
  if (bytes.length >= 2 && bytes[0] === 0x42 && bytes[1] === 0x4d) {
    return 'bmp';
  }
  if (
    bytes.length >= 4 &&
    ((bytes[0] === 0x49 && bytes[1] === 0x49 && bytes[2] === 0x2a && bytes[3] === 0x00) ||
      (bytes[0] === 0x4d && bytes[1] === 0x4d && bytes[2] === 0x00 && bytes[3] === 0x2a))
  ) {
    return 'tiff';
  }
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x00 &&
    bytes[1] === 0x00 &&
    bytes[2] === 0x01 &&
    bytes[3] === 0x00
  ) {
    return 'ico';
  }
  if (
    bytes.length >= 12 &&
    bytes[4] === 0x66 &&
    bytes[5] === 0x74 &&
    bytes[6] === 0x79 &&
    bytes[7] === 0x70
  ) {
    const brand = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
    if (brand === 'avif' || brand === 'avis' || brand === 'mif1') {
      return 'avif';
    }
  }

  if (bytes.length >= 5) {
    const head = new TextDecoder('utf-8', { fatal: false })
      .decode(bytes.subarray(0, Math.min(bytes.length, 1024)))
      .trimStart();
    if (head.startsWith('<svg') || (head.startsWith('<?xml') && head.includes('<svg'))) {
      return 'svg';
    }
  }

  const ext = filename.split('.').pop()?.toLowerCase() ?? '';
  const mime = mimeType.toLowerCase();
  if (ext === 'jpg' || ext === 'jpeg' || mime === 'image/jpeg') return 'jpeg';
  if (ext === 'png' || mime === 'image/png') return 'png';
  if (ext === 'webp' || mime === 'image/webp') return 'webp';
  if (ext === 'gif' || mime === 'image/gif') return 'gif';
  if (ext === 'bmp' || mime === 'image/bmp') return 'bmp';
  if (ext === 'svg' || mime === 'image/svg+xml') return 'svg';
  if (ext === 'avif' || mime === 'image/avif') return 'avif';
  if (ext === 'tif' || ext === 'tiff' || mime === 'image/tiff') return 'tiff';
  if (ext === 'ico' || mime === 'image/x-icon' || mime === 'image/vnd.microsoft.icon') return 'ico';

  return null;
}

function validateFormatSignature(bytes: Uint8Array, format: SupportedImageFormat): boolean {
  if (bytes.length < 4) return false;
  switch (format) {
    case 'jpeg':
      return bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    case 'png':
      return (
        bytes.length >= 24 &&
        bytes[0] === 0x89 &&
        bytes[1] === 0x50 &&
        bytes[2] === 0x4e &&
        bytes[3] === 0x47
      );
    case 'webp':
      return (
        bytes.length >= 16 &&
        bytes[0] === 0x52 &&
        bytes[1] === 0x49 &&
        bytes[2] === 0x46 &&
        bytes[3] === 0x46 &&
        bytes[8] === 0x57 &&
        bytes[9] === 0x45 &&
        bytes[10] === 0x42 &&
        bytes[11] === 0x50
      );
    case 'gif':
      return (
        bytes.length >= 10 &&
        bytes[0] === 0x47 &&
        bytes[1] === 0x49 &&
        bytes[2] === 0x46 &&
        bytes[3] === 0x38
      );
    case 'bmp':
      return bytes.length >= 54 && bytes[0] === 0x42 && bytes[1] === 0x4d;
    case 'tiff':
      return (
        bytes.length >= 8 &&
        ((bytes[0] === 0x49 && bytes[1] === 0x49 && bytes[2] === 0x2a && bytes[3] === 0x00) ||
          (bytes[0] === 0x4d && bytes[1] === 0x4d && bytes[2] === 0x00 && bytes[3] === 0x2a))
      );
    case 'ico':
      return (
        bytes.length >= 22 &&
        bytes[0] === 0x00 &&
        bytes[1] === 0x00 &&
        bytes[2] === 0x01 &&
        bytes[3] === 0x00
      );
    case 'avif':
      return (
        bytes.length >= 12 &&
        bytes[4] === 0x66 &&
        bytes[5] === 0x74 &&
        bytes[6] === 0x79 &&
        bytes[7] === 0x70
      );
    case 'svg': {
      const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes).trim();
      return text.includes('<svg') && text.includes('</svg>');
    }
  }
}

export function bytesToDataUrl(bytes: Uint8Array, mimeType: string): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return `data:${mimeType};base64,${btoa(binary)}`;
}

export function releaseCanvasMemory(canvas: HTMLCanvasElement): void {
  canvas.width = 0;
  canvas.height = 0;
}

/**
 * Revokes any `blob:` object URLs held by removed pages that are no longer referenced
 * by any remaining page (preserving shared URLs across duplicated page cards).
 */
export function revokeUnusedPageBlobUrls(
  previousPages: ReadonlyArray<{ thumbnailUrl?: string; previewUrl?: string }>,
  remainingPages: ReadonlyArray<{ thumbnailUrl?: string; previewUrl?: string }>,
): void {
  if (typeof URL === 'undefined' || typeof URL.revokeObjectURL !== 'function') {
    return;
  }
  const activeUrls = new Set<string>();
  for (const p of remainingPages) {
    if (p.thumbnailUrl?.startsWith('blob:')) activeUrls.add(p.thumbnailUrl);
    if (p.previewUrl?.startsWith('blob:')) activeUrls.add(p.previewUrl);
  }

  const revoked = new Set<string>();
  for (const p of previousPages) {
    for (const candidate of [p.thumbnailUrl, p.previewUrl]) {
      if (
        candidate &&
        candidate.startsWith('blob:') &&
        !activeUrls.has(candidate) &&
        !revoked.has(candidate)
      ) {
        revoked.add(candidate);
        URL.revokeObjectURL(candidate);
      }
    }
  }
}

function hasUsableCanvas2D(): boolean {
  if (typeof document === 'undefined') return false;
  if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent)) return false;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;
    const dataUrl = canvas.toDataURL('image/png');
    return dataUrl.startsWith('data:image/png;base64,') && dataUrl.length > 30;
  } catch {
    return false;
  }
}

function detectAlphaInRgba(rgba: Uint8Array | Uint8ClampedArray): boolean {
  for (let i = 3; i < rgba.length; i += 4) {
    if (rgba[i] < 255) return true;
  }
  return false;
}

/**
 * Extracts the largest icon entry from a Windows .ICO binary container.
 */
export function extractLargestIcoEntry(bytes: Uint8Array): {
  kind: 'png' | 'rgba';
  pngBytes?: Uint8Array;
  rgba?: Uint8Array;
  width: number;
  height: number;
} {
  if (bytes.length < 22 || bytes[0] !== 0x00 || bytes[1] !== 0x00 || bytes[2] !== 0x01) {
    throw new Error('Invalid ICO file header.');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = view.getUint16(4, true);
  if (count === 0) {
    throw new Error('ICO file contains zero icon entries.');
  }

  let bestIdx = 0;
  let bestArea = -1;
  let bestBitCount = -1;

  for (let i = 0; i < count; i++) {
    const entryOffset = 6 + i * 16;
    if (entryOffset + 16 > bytes.length) break;
    const w = bytes[entryOffset] === 0 ? 256 : bytes[entryOffset];
    const h = bytes[entryOffset + 1] === 0 ? 256 : bytes[entryOffset + 1];
    const bitCount = view.getUint16(entryOffset + 6, true);
    const area = w * h;
    if (area > bestArea || (area === bestArea && bitCount > bestBitCount)) {
      bestArea = area;
      bestBitCount = bitCount;
      bestIdx = i;
    }
  }

  const chosenOffset = 6 + bestIdx * 16;
  const entryW = bytes[chosenOffset] === 0 ? 256 : bytes[chosenOffset];
  const entryH = bytes[chosenOffset + 1] === 0 ? 256 : bytes[chosenOffset + 1];
  const bytesInRes = view.getUint32(chosenOffset + 8, true);
  const imageOffset = view.getUint32(chosenOffset + 12, true);

  if (bytesInRes === 0 || imageOffset + bytesInRes > bytes.length) {
    throw new Error('ICO entry offset exceeds file size.');
  }

  const payload = bytes.subarray(imageOffset, imageOffset + bytesInRes);

  if (
    payload.length >= 24 &&
    payload[0] === 0x89 &&
    payload[1] === 0x50 &&
    payload[2] === 0x4e &&
    payload[3] === 0x47
  ) {
    const pngView = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
    const width = pngView.getUint32(16, false);
    const height = pngView.getUint32(20, false);
    return { kind: 'png', pngBytes: new Uint8Array(payload), width, height };
  }

  if (payload.length >= 40) {
    const dibView = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
    const headerSize = dibView.getUint32(0, true);
    const width = Math.abs(dibView.getInt32(4, true)) || entryW;
    const rawHeight = Math.abs(dibView.getInt32(8, true));
    const height = rawHeight ? Math.floor(rawHeight / 2) : entryH;
    const bitCount = dibView.getUint16(14, true);

    if (bitCount === 32 || bitCount === 24) {
      const bytesPerPixel = bitCount / 8;
      const xorStride = Math.ceil((width * bytesPerPixel) / 4) * 4;
      const andStride = Math.ceil(width / 32) * 4;
      const xorOffset = headerSize;
      const andOffset = xorOffset + xorStride * height;
      const rgba = new Uint8Array(width * height * 4);

      for (let y = 0; y < height; y++) {
        const srcRow = height - 1 - y;
        for (let x = 0; x < width; x++) {
          const srcIdx = xorOffset + srcRow * xorStride + x * bytesPerPixel;
          const dstIdx = (y * width + x) * 4;
          if (srcIdx + bytesPerPixel <= payload.length) {
            rgba[dstIdx] = payload[srcIdx + 2];
            rgba[dstIdx + 1] = payload[srcIdx + 1];
            rgba[dstIdx + 2] = payload[srcIdx];
            if (bitCount === 32) {
              rgba[dstIdx + 3] = payload[srcIdx + 3];
            } else {
              const maskByteIdx = andOffset + srcRow * andStride + (x >> 3);
              const maskBit =
                maskByteIdx < payload.length ? (payload[maskByteIdx] >> (7 - (x & 7))) & 1 : 0;
              rgba[dstIdx + 3] = maskBit ? 0 : 255;
            }
          }
        }
      }
      return { kind: 'rgba', rgba, width, height };
    }
  }

  throw new Error('Unsupported ICO entry encoding.');
}

/**
 * Ensures an SVG document has an explicit `xmlns` and extracts intrinsic pixel dimensions
 * from `width`/`height` attributes or `viewBox` (upscaling small vector viewBoxes crisply).
 */
export function normalizeSvgBytes(bytes: Uint8Array): {
  svgBytes: Uint8Array;
  width: number;
  height: number;
} {
  let svgText = new TextDecoder('utf-8').decode(bytes);
  if (!svgText.includes('xmlns=')) {
    svgText = svgText.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
  }

  let width = 800;
  let height = 600;
  const svgOpenTagMatch = /<svg\b[^>]*>/i.exec(svgText);
  const svgTag = svgOpenTagMatch ? svgOpenTagMatch[0] : svgText;

  const viewBoxMatch = /viewBox=["']\s*([-\d.]+)[,\s]+([-\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)\s*["']/i.exec(
    svgTag,
  );
  if (viewBoxMatch) {
    const vbW = Number.parseFloat(viewBoxMatch[3]);
    const vbH = Number.parseFloat(viewBoxMatch[4]);
    if (vbW > 0 && vbH > 0) {
      const scale = vbW < 400 ? 800 / vbW : 1;
      width = Math.round(vbW * scale);
      height = Math.round(vbH * scale);
    }
  }

  const widthMatch = /\bwidth=["']\s*([\d.]+)(px)?\s*["']/i.exec(svgTag);
  const heightMatch = /\bheight=["']\s*([\d.]+)(px)?\s*["']/i.exec(svgTag);
  if (widthMatch && heightMatch) {
    const parsedW = Number.parseFloat(widthMatch[1]);
    const parsedH = Number.parseFloat(heightMatch[1]);
    if (parsedW > 0 && parsedH > 0) {
      width = Math.round(parsedW);
      height = Math.round(parsedH);
    }
  }

  return {
    svgBytes: new TextEncoder().encode(svgText),
    width,
    height,
  };
}

async function rgbaToCanvasUrlsAndPng(
  rgba: Uint8Array,
  width: number,
  height: number,
): Promise<{
  thumbnailUrl: string;
  previewUrl: string;
  pngBytes: Uint8Array;
}> {
  if (!hasUsableCanvas2D()) {
    const pngBytes = encodeRgbaToPngFallback(rgba, width, height);
    const dataUrl = bytesToDataUrl(pngBytes, 'image/png');
    return { thumbnailUrl: dataUrl, previewUrl: dataUrl, pngBytes };
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  try {
    const ctx = canvas.getContext('2d')!;
    const imgData = ctx.createImageData(width, height);
    imgData.data.set(rgba);
    ctx.putImageData(imgData, 0, 0);

    const pngBytes = await canvasToEncodedBytes(canvas, 'png', 1);
    const previewUrl = URL.createObjectURL(
      new Blob([pngBytes.slice()], { type: 'image/png' }),
    );

    const maxThumb = 360;
    let thumbnailUrl = previewUrl;
    if (width > maxThumb || height > maxThumb) {
      const scale = Math.min(maxThumb / width, maxThumb / height);
      const thumbCanvas = document.createElement('canvas');
      thumbCanvas.width = Math.max(1, Math.round(width * scale));
      thumbCanvas.height = Math.max(1, Math.round(height * scale));
      try {
        const tCtx = thumbCanvas.getContext('2d')!;
        tCtx.drawImage(canvas, 0, 0, thumbCanvas.width, thumbCanvas.height);
        thumbnailUrl = thumbCanvas.toDataURL('image/webp', 0.82);
      } finally {
        releaseCanvasMemory(thumbCanvas);
      }
    }

    return { thumbnailUrl, previewUrl, pngBytes };
  } finally {
    releaseCanvasMemory(canvas);
  }
}

async function loadBrowserImageElement(blobUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Browser could not decode image.'));
    img.src = blobUrl;
  });
}

function readHeaderDimensionsStrict(
  bytes: Uint8Array,
  format: SupportedImageFormat,
): { width: number; height: number } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (format === 'png' && bytes.length >= 24) {
    const width = view.getUint32(16, false);
    const height = view.getUint32(20, false);
    if (width <= 0 || height <= 0) {
      throw new Error('Invalid PNG dimensions.');
    }
    return { width, height };
  }
  if (format === 'jpeg') {
    let offset = 2;
    while (offset + 9 < bytes.length) {
      if (bytes[offset] !== 0xff) {
        offset++;
        continue;
      }
      const marker = bytes[offset + 1];
      if (
        marker >= 0xc0 &&
        marker <= 0xcf &&
        marker !== 0xc4 &&
        marker !== 0xc8 &&
        marker !== 0xcc
      ) {
        const height = view.getUint16(offset + 5, false);
        const width = view.getUint16(offset + 7, false);
        if (width <= 0 || height <= 0) {
          throw new Error('Invalid JPEG dimensions.');
        }
        return { width, height };
      }
      if (offset + 4 >= bytes.length) break;
      const segLen = view.getUint16(offset + 2, false);
      if (segLen < 2) break;
      offset += 2 + segLen;
    }
    throw new Error('Truncated or corrupt JPEG stream (missing SOF frame).');
  }
  if (format === 'gif' && bytes.length >= 10) {
    const width = view.getUint16(6, true);
    const height = view.getUint16(8, true);
    if (width <= 0 || height <= 0) throw new Error('Invalid GIF dimensions.');
    return { width, height };
  }
  if (format === 'svg') {
    const norm = normalizeSvgBytes(bytes);
    return { width: norm.width, height: norm.height };
  }
  return { width: 800, height: 600 };
}

/**
 * Decodes any supported image file into one or more normalized frames.
 * - Multi-page TIFF files extract ALL IFDs (`ifds[0..N-1]`), returning one `DecodedFrame` per page.
 * - JPEG EXIF orientations (1..8) are normalized automatically.
 * - HEIC/HEIF attempts native browser decode first (Safari/macOS/iOS) and surfaces an actionable CLI fallback message otherwise.
 * - Corrupt or truncated images surface a friendly `StudioFileError('corrupt-image', ...)`.
 */
export async function decodeImageFile(
  bytes: Uint8Array,
  filename: string,
  mimeType = '',
): Promise<DecodedFrame[]> {
  if (isHeicBytesOrName(bytes, filename, mimeType)) {
    if (!hasUsableCanvas2D() || bytes.length < 16) {
      throw createHeicUnsupportedError(filename);
    }
    try {
      const blob = new Blob([bytes.slice()], { type: mimeType || 'image/heic' });
      const bitmap = await createImageBitmap(blob);
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      try {
        const w = canvas.width;
        const h = canvas.height;
        const ctx = canvas.getContext('2d')!;
        ctx.drawImage(bitmap, 0, 0);
        bitmap.close();
        const hasAlpha = detectAlphaInRgba(ctx.getImageData(0, 0, w, h).data);
        const pngBytes = await canvasToEncodedBytes(canvas, 'png', 1);
        const previewUrl = URL.createObjectURL(
          new Blob([pngBytes.slice()], { type: 'image/png' }),
        );
        return [
          {
            width: w,
            height: h,
            format: 'avif',
            formatLabel: 'HEIC',
            hasAlpha,
            exifOrientation: 1,
            thumbnailUrl: previewUrl,
            previewUrl,
            normalizedPngBytes: pngBytes,
          },
        ];
      } finally {
        releaseCanvasMemory(canvas);
      }
    } catch {
      throw createHeicUnsupportedError(filename);
    }
  }

  const format = detectImageFormat(bytes, filename, mimeType);
  if (!format) {
    throw new StudioFileError(
      'unsupported-format',
      filename,
      `${filename} is not a supported PDF or image format. Supported: PDF, JPG, PNG, WebP, GIF, BMP, SVG, AVIF, TIFF, ICO.`,
    );
  }

  if (!validateFormatSignature(bytes, format)) {
    throw translateImageError(new Error(`Invalid ${format} magic header`), filename);
  }

  const formatLabel = FORMAT_LABELS[format];

  try {
    // 1. Multi-page TIFF decoding via UTIF — extracts ALL IFDs (ifds[0..N-1])
    if (format === 'tiff') {
      const bufferCopy = bytes.slice().buffer;
      const ifds = UTIF.decode(bufferCopy);
      if (!ifds || ifds.length === 0) {
        throw new Error(`Could not decode TIFF image "${filename}".`);
      }
      const keepHeadlessRgba = !hasUsableCanvas2D();
      const frames: DecodedFrame[] = [];
      for (const ifd of ifds) {
        UTIF.decodeImage(bufferCopy, ifd);
        if (!ifd.width || !ifd.height) continue;
        const rgba = new Uint8Array(UTIF.toRGBA8(ifd));
        const hasAlpha = detectAlphaInRgba(rgba);
        const { thumbnailUrl, previewUrl, pngBytes } = await rgbaToCanvasUrlsAndPng(
          rgba,
          ifd.width,
          ifd.height,
        );
        frames.push({
          width: ifd.width,
          height: ifd.height,
          format,
          formatLabel,
          hasAlpha,
          exifOrientation: 1,
          thumbnailUrl,
          previewUrl,
          normalizedPngBytes: pngBytes,
          rgba: keepHeadlessRgba ? rgba : undefined,
        });
      }
      if (frames.length === 0) {
        throw new Error(`TIFF file "${filename}" contained no valid image frames.`);
      }
      return frames;
    }

    // 2. ICO decoding via binary directory parser
    if (format === 'ico') {
      const parsed = extractLargestIcoEntry(bytes);
      if (parsed.kind === 'rgba' && parsed.rgba) {
        const hasAlpha = detectAlphaInRgba(parsed.rgba);
        const keepHeadlessRgba = !hasUsableCanvas2D();
        const { thumbnailUrl, previewUrl, pngBytes } = await rgbaToCanvasUrlsAndPng(
          parsed.rgba,
          parsed.width,
          parsed.height,
        );
        return [
          {
            width: parsed.width,
            height: parsed.height,
            format,
            formatLabel,
            hasAlpha,
            exifOrientation: 1,
            thumbnailUrl,
            previewUrl,
            normalizedPngBytes: pngBytes,
            rgba: keepHeadlessRgba ? parsed.rgba : undefined,
          },
        ];
      }
      if (parsed.kind === 'png' && parsed.pngBytes) {
        const innerFrames = await decodeImageFile(parsed.pngBytes, `${filename}.png`, 'image/png');
        return innerFrames.map((f) => ({
          ...f,
          format: 'ico',
          formatLabel: 'ICO',
          normalizedPngBytes: f.normalizedPngBytes ?? parsed.pngBytes,
        }));
      }
    }

    // 3. BMP decoding in headless unit tests
    if (format === 'bmp' && !hasUsableCanvas2D()) {
      const { width, height, rgba } = decodeBmpToRgba(bytes);
      const hasAlpha = detectAlphaInRgba(rgba);
      const { thumbnailUrl, previewUrl, pngBytes } = await rgbaToCanvasUrlsAndPng(
        rgba,
        width,
        height,
      );
      return [
        {
          width,
          height,
          format,
          formatLabel,
          hasAlpha,
          exifOrientation: 1,
          thumbnailUrl,
          previewUrl,
          normalizedPngBytes: pngBytes,
          rgba,
        },
      ];
    }

    const exifOrientation = format === 'jpeg' ? readJpegExifOrientation(bytes) : 1;

    // Fallback for Node/jsdom unit tests when Canvas 2D is unavailable
    if (!hasUsableCanvas2D()) {
      const rawDims = readHeaderDimensionsStrict(bytes, format);
      const orientedDims = getExifOrientedDimensions(
        rawDims.width,
        rawDims.height,
        exifOrientation,
      );
      if (format === 'svg') {
        const { width, height } = normalizeSvgBytes(bytes);
        const placeholderRgba = new Uint8Array(Math.min(width, 64) * Math.min(height, 64) * 4).fill(255);
        const pngBytes = encodeRgbaToPngFallback(
          placeholderRgba,
          Math.min(width, 64),
          Math.min(height, 64),
        );
        const svgUrl = bytesToDataUrl(bytes, 'image/svg+xml');
        return [
          {
            width,
            height,
            format,
            formatLabel,
            hasAlpha: true,
            exifOrientation: 1,
            thumbnailUrl: svgUrl,
            previewUrl: svgUrl,
            normalizedPngBytes: pngBytes,
          },
        ];
      }
      const mime = format === 'jpeg' ? 'image/jpeg' : 'image/png';
      const url = bytesToDataUrl(bytes, mime);
      return [
        {
          width: orientedDims.width,
          height: orientedDims.height,
          format,
          formatLabel,
          hasAlpha: format !== 'jpeg',
          exifOrientation,
          thumbnailUrl: url,
          previewUrl: url,
          normalizedPngBytes: format === 'png' ? bytes : undefined,
        },
      ];
    }

    // 4. Full browser decode via Canvas 2D (JPG, PNG, WebP, GIF, BMP, SVG, AVIF)
    let sourceBytes = bytes;
    let blobMime = mimeType || `image/${format}`;
    let fallbackWidth = 800;
    let fallbackHeight = 600;

    if (format === 'svg') {
      const normalized = normalizeSvgBytes(bytes);
      sourceBytes = normalized.svgBytes;
      blobMime = 'image/svg+xml;charset=utf-8';
      fallbackWidth = normalized.width;
      fallbackHeight = normalized.height;
    }

    const blob = new Blob([sourceBytes.slice()], { type: blobMime });

    let canvas: HTMLCanvasElement;
    if (typeof createImageBitmap === 'function' && format !== 'svg') {
      let bitmap: ImageBitmap;
      try {
        bitmap = await createImageBitmap(blob, { imageOrientation: 'none' });
      } catch {
        bitmap = await createImageBitmap(blob);
      }
      const rawW = bitmap.width;
      const rawH = bitmap.height;
      if (rawW <= 0 || rawH <= 0) {
        bitmap.close();
        throw new Error('Zero-dimension bitmap.');
      }
      const oriented = getExifOrientedDimensions(rawW, rawH, exifOrientation);
      canvas = document.createElement('canvas');
      canvas.width = oriented.width;
      canvas.height = oriented.height;
      const ctx = canvas.getContext('2d')!;
      ctx.save();
      applyExifCanvasTransform(ctx, rawW, rawH, exifOrientation);
      ctx.drawImage(bitmap, 0, 0);
      ctx.restore();
      bitmap.close();
    } else {
      const blobUrl = URL.createObjectURL(blob);
      try {
        const img = await loadBrowserImageElement(blobUrl);
        const drawW =
          format === 'svg' ? fallbackWidth : img.naturalWidth || fallbackWidth;
        const drawH =
          format === 'svg' ? fallbackHeight : img.naturalHeight || fallbackHeight;
        canvas = document.createElement('canvas');
        canvas.width = drawW;
        canvas.height = drawH;
        const ctx = canvas.getContext('2d')!;
        ctx.drawImage(img, 0, 0, drawW, drawH);
      } finally {
        URL.revokeObjectURL(blobUrl);
      }
    }

    const finalWidth = canvas.width;
    const finalHeight = canvas.height;
    try {
      const maxThumb = 360;
      const thumbScale =
        finalWidth > maxThumb || finalHeight > maxThumb
          ? Math.min(maxThumb / finalWidth, maxThumb / finalHeight)
          : 1;

      const thumbCanvas = document.createElement('canvas');
      thumbCanvas.width = Math.max(1, Math.round(finalWidth * thumbScale));
      thumbCanvas.height = Math.max(1, Math.round(heightScale(finalHeight, thumbScale)));

      let hasAlpha = false;
      let thumbnailUrl: string;
      try {
        const tCtx = thumbCanvas.getContext('2d')!;
        tCtx.drawImage(canvas, 0, 0, thumbCanvas.width, thumbCanvas.height);
        if (format !== 'jpeg') {
          const sampleData = tCtx.getImageData(0, 0, thumbCanvas.width, thumbCanvas.height).data;
          hasAlpha = detectAlphaInRgba(sampleData);
        }
        thumbnailUrl = thumbCanvas.toDataURL('image/webp', 0.82);
      } finally {
        releaseCanvasMemory(thumbCanvas);
      }

      const normalizedPngBytes =
        format !== 'jpeg' && format !== 'png'
          ? await canvasToEncodedBytes(canvas, 'png', 1)
          : undefined;

      // Use browser-managed Blob Object URL for full-res preview (revoked on delete/clear)
      // rather than retaining an uncompressed 48 MB RGBA heap buffer per photo.
      let previewUrl: string;
      if (format === 'jpeg' && exifOrientation === 1) {
        previewUrl = URL.createObjectURL(new Blob([bytes.slice()], { type: 'image/jpeg' }));
      } else if (format === 'png') {
        previewUrl = URL.createObjectURL(new Blob([bytes.slice()], { type: 'image/png' }));
      } else if (normalizedPngBytes) {
        previewUrl = URL.createObjectURL(
          new Blob([normalizedPngBytes.slice()], { type: 'image/png' }),
        );
      } else {
        const encodedPreview = await canvasToEncodedBytes(
          canvas,
          hasAlpha ? 'png' : 'jpeg',
          0.92,
        );
        previewUrl = URL.createObjectURL(
          new Blob([encodedPreview.slice()], {
            type: hasAlpha ? 'image/png' : 'image/jpeg',
          }),
        );
      }

      return [
        {
          width: finalWidth,
          height: finalHeight,
          format,
          formatLabel,
          hasAlpha,
          exifOrientation,
          thumbnailUrl,
          previewUrl,
          normalizedPngBytes,
        },
      ];
    } finally {
      releaseCanvasMemory(canvas);
    }
  } catch (err) {
    throw translateImageError(err, filename);
  }
}

function heightScale(h: number, s: number): number {
  return h * s;
}

/**
 * Encodes a Canvas (or RGBA buffer) to PNG, JPEG, WebP, or BMP bytes.
 */
export async function canvasToEncodedBytes(
  canvas: HTMLCanvasElement,
  format: ImageExportFormat,
  quality = 0.92,
  backgroundHex = '#ffffff',
): Promise<Uint8Array> {
  const ctx = canvas.getContext('2d');
  if (format === 'bmp') {
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable for BMP encoding.');
    }
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    return encodeRgbaToBmp(
      imgData.data,
      canvas.width,
      canvas.height,
      parseHexColor(backgroundHex),
    );
  }

  let targetCanvas = canvas;
  let tempFlatCanvas: HTMLCanvasElement | null = null;
  if (format === 'jpeg' && ctx) {
    tempFlatCanvas = document.createElement('canvas');
    tempFlatCanvas.width = canvas.width;
    tempFlatCanvas.height = canvas.height;
    const fCtx = tempFlatCanvas.getContext('2d')!;
    fCtx.fillStyle = backgroundHex;
    fCtx.fillRect(0, 0, tempFlatCanvas.width, tempFlatCanvas.height);
    fCtx.drawImage(canvas, 0, 0);
    targetCanvas = tempFlatCanvas;
  }

  const mime =
    format === 'png' ? 'image/png' : format === 'jpeg' ? 'image/jpeg' : 'image/webp';

  try {
    if (typeof targetCanvas.toBlob === 'function' && hasUsableCanvas2D()) {
      const blob = await new Promise<Blob | null>((resolve) =>
        targetCanvas.toBlob(resolve, mime, quality),
      );
      if (blob) {
        return new Uint8Array(await blob.arrayBuffer());
      }
    }

    if (ctx) {
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const data =
        format === 'jpeg'
          ? flattenRgbaWithBackground(imgData.data, backgroundHex)
          : new Uint8Array(imgData.data);
      return encodeRgbaToPngFallback(data, canvas.width, canvas.height);
    }
  } finally {
    if (tempFlatCanvas) {
      releaseCanvasMemory(tempFlatCanvas);
    }
  }

  throw new Error(`Unable to encode canvas to ${format}.`);
}

/**
 * Prepares an image page item's final raster bytes (with rotation + alpha background flattening + JPEG compression)
 * ready for `pdf-lib` embedding (`embedPng` or `embedJpg`).
 */
export async function prepareImageForPdfEmbed(params: {
  rawBytes: Uint8Array;
  normalizedPngBytes?: Uint8Array;
  rgba?: Uint8Array;
  width: number;
  height: number;
  rotation: RotationAngle;
  backgroundColor: string;
  jpegQuality: number;
  compressImages: boolean;
  hasAlpha?: boolean;
  exifOrientation?: number;
}): Promise<{ bytes: Uint8Array; embedKind: 'png' | 'jpg'; width: number; height: number }> {
  const {
    rawBytes,
    normalizedPngBytes,
    rgba,
    width,
    height,
    rotation,
    backgroundColor,
    jpegQuality,
    compressImages,
    hasAlpha = false,
    exifOrientation = 1,
  } = params;

  const isRawJpeg =
    rawBytes.length >= 3 && rawBytes[0] === 0xff && rawBytes[1] === 0xd8 && rawBytes[2] === 0xff;
  const isRawPng =
    rawBytes.length >= 8 &&
    rawBytes[0] === 0x89 &&
    rawBytes[1] === 0x50 &&
    rawBytes[2] === 0x4e &&
    rawBytes[3] === 0x47;

  // Prefer per-frame normalizedPngBytes before rawBytes (crucial for multi-page TIFFs & ICOs)
  if (rotation === 0 && exifOrientation === 1 && !compressImages && !hasAlpha) {
    if (normalizedPngBytes) {
      return { bytes: normalizedPngBytes, embedKind: 'png', width, height };
    }
    if (isRawJpeg) {
      return { bytes: rawBytes, embedKind: 'jpg', width, height };
    }
    if (isRawPng) {
      return { bytes: rawBytes, embedKind: 'png', width, height };
    }
  }

  if (rgba && rgba.length === width * height * 4) {
    const rotated = rotateRgbaBuffer(rgba, width, height, rotation);
    const flattened = hasAlpha
      ? flattenRgbaWithBackground(rotated.rgba, backgroundColor)
      : rotated.rgba;

    if (hasUsableCanvas2D()) {
      const canvas = document.createElement('canvas');
      canvas.width = rotated.width;
      canvas.height = rotated.height;
      try {
        const ctx = canvas.getContext('2d')!;
        const imgData = ctx.createImageData(rotated.width, rotated.height);
        imgData.data.set(flattened);
        ctx.putImageData(imgData, 0, 0);

        if (compressImages || isRawJpeg || jpegQuality < 0.99) {
          const jpgBytes = await canvasToEncodedBytes(canvas, 'jpeg', jpegQuality, backgroundColor);
          if (jpgBytes[0] === 0xff && jpgBytes[1] === 0xd8) {
            return {
              bytes: jpgBytes,
              embedKind: 'jpg',
              width: rotated.width,
              height: rotated.height,
            };
          }
        }
        const pngBytes = await canvasToEncodedBytes(canvas, 'png', 1, backgroundColor);
        return {
          bytes: pngBytes,
          embedKind: 'png',
          width: rotated.width,
          height: rotated.height,
        };
      } finally {
        releaseCanvasMemory(canvas);
      }
    }

    const pngBytes = encodeRgbaToPngFallback(flattened, rotated.width, rotated.height);
    return {
      bytes: pngBytes,
      embedKind: 'png',
      width: rotated.width,
      height: rotated.height,
    };
  }

  if (normalizedPngBytes) {
    return { bytes: normalizedPngBytes, embedKind: 'png', width, height };
  }
  if (isRawJpeg) {
    return { bytes: rawBytes, embedKind: 'jpg', width, height };
  }
  return { bytes: rawBytes, embedKind: 'png', width, height };
}
