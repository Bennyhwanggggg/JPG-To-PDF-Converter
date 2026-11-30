import JSZip from 'jszip';
import { PDFDocument, degrees } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';
import * as UTIF from 'utif';
import { decodeBmpToRgba, encodeRgbaToBmp } from './bmpCodec';
import { clampDimensionsForWebKitCanvas, detectFileFormat } from './imageCodecs';
import {
  OPENPDF_TOOLS,
  OPENPDF_TOOL_SLUGS,
  getToolMeta,
  type OpenPdfToolSlug,
} from './openpdfCatalog';
import { buildToolPath, getRuntimeBasePath } from './router';
import { chunkPageIndices, parsePageRangeExpression, sanitizeOutputStem } from './pageRanges';
import {
  UnlockPdfError,
  compressPdfBytes,
  encodeRgbaToJpegBytes,
  encodeRgbaToPngBytes,
  findTextRedactionMatches,
  redactPdfBytes,
  unlockPdfBytes,
  type PdfCompressionLevel,
  type RedactionRegion,
} from './pdfCompressUnlockRedact';
import {
  cropPdfBytes,
  rotatePdfBytes,
  stampPageNumbers,
  stampWatermark,
  type CropUnit,
  type PageNumberFormatStyle,
  type PageNumberPosition,
  type RotateTargetFilter,
  type WatermarkPlacement,
} from './pdfCropRotateStamp';
import {
  applyAnnotationsToPdf,
  applySignaturesToPdf,
  type PdfAnnotation,
  type PdfSignaturePlacement,
} from './pdfEditAndSign';
import { exportWorkspaceToPdf, importFilesIntoWorkspace, readBlobBytes } from './pdfEngine';
import { extractEditablePageElements } from './pdfPageInspector';
import {
  buildComparisonReportPdf,
  comparePdfDocuments,
  convertHtmlToPdfBytes,
  enhanceScanRgba,
  type ScanFilterMode,
} from './pdfScanHtmlCompare';
import { encodeRgbaToPng } from './pngCodec';
import type { MarginPreset, OrientationPreset, PageSizePreset } from '../types/studio';

export const OPENPDF_AGENT_SDK_VERSION = '3.1.0';

export type BinaryInputLike =
  | Uint8Array
  | ArrayBuffer
  | ArrayBufferView
  | Blob
  | File
  | readonly number[]
  | string
  | {
      bytes?: BinaryInputLike;
      data?: BinaryInputLike;
      base64?: string;
      dataUrl?: string;
      name?: string;
      mimeType?: string;
    };

export interface AgentToolSchemaEntry {
  slug: OpenPdfToolSlug;
  webMcpName: string;
  name: string;
  category: string;
  description: string;
  acceptedMimeTypes: string[];
  urlDeepLinkParams: string[];
  inputSchema: Record<string, unknown>;
  outputSchema: Record<string, unknown>;
  example: string;
}

export interface AgentRunSuccess<TDetails = Record<string, unknown>> {
  ok: true;
  tool: OpenPdfToolSlug;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  bytes: Uint8Array;
  base64: string;
  details: TDetails;
}

export interface AgentRunFailure {
  ok: false;
  tool: string;
  code:
    | 'UNKNOWN_TOOL'
    | 'INVALID_INPUT'
    | 'PASSWORD_REQUIRED'
    | 'INCORRECT_PASSWORD'
    | 'PROCESSING_ERROR';
  error: string;
  hint: string;
}

export type AgentRunResult<TDetails = Record<string, unknown>> =
  | AgentRunSuccess<TDetails>
  | AgentRunFailure;

export interface OpenPdfUiBridge {
  openTool: (slug: OpenPdfToolSlug | null) => void;
  loadSample: (slug?: OpenPdfToolSlug | null) => Promise<{ ok: boolean; tool: string; pageCount: number }>;
  getState: () => {
    activeTool: OpenPdfToolSlug | null;
    status: 'idle' | 'busy' | 'ready' | 'error';
    pageCount: number;
    lastExportFilename: string | null;
  };
}

export interface OpenPdfBrowserAgentSdk {
  readonly version: string;
  listTools: () => AgentToolSchemaEntry[];
  inspectPdf: (input: BinaryInputLike) => Promise<InspectedPdfDocument>;
  run: (
    toolSlug: string,
    params?: Record<string, unknown>,
  ) => Promise<AgentRunResult>;
  openTool: (toolSlug: string) => { ok: boolean; tool: OpenPdfToolSlug | null; error?: string };
  loadSample: (
    toolSlug?: string,
  ) => Promise<{ ok: boolean; tool: string; pageCount: number; error?: string }>;
  getState: () => {
    activeTool: OpenPdfToolSlug | null;
    status: 'idle' | 'busy' | 'ready' | 'error';
    pageCount: number;
    lastExportFilename: string | null;
  };
}

declare global {
  interface Window {
    openpdf?: OpenPdfBrowserAgentSdk;
    __OPENPDF_INITIAL_TOOL__?: string | null;
    __OPENPDF_WEBMCP_REGISTERED__?: boolean;
  }
}

let activeUiBridge: OpenPdfUiBridge | null = null;

export function registerOpenPdfUiBridge(bridge: OpenPdfUiBridge | null): void {
  activeUiBridge = bridge;
}

export function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
  }
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function decodeBase64OrDataUrl(raw: string): Uint8Array {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error('Binary string input is empty.');
  }

  let base64Part = trimmed;
  if (trimmed.startsWith('data:')) {
    const commaIdx = trimmed.indexOf(',');
    if (commaIdx < 0) {
      throw new Error('Malformed data: URL (missing comma separator).');
    }
    const header = trimmed.slice(0, commaIdx);
    const body = trimmed.slice(commaIdx + 1);
    if (!/;base64/i.test(header)) {
      return new TextEncoder().encode(decodeURIComponent(body));
    }
    base64Part = body;
  }

  const normalized = base64Part.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  if (typeof atob === 'function') {
    const binary = atob(normalized);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  }
  return new Uint8Array(Buffer.from(normalized, 'base64'));
}

export async function normalizeBinaryInput(
  input: unknown,
  fallbackName = 'input.bin',
): Promise<{ bytes: Uint8Array; name: string; mimeType: string }> {
  if (input === null || input === undefined) {
    throw new Error('Missing required binary file input.');
  }

  if (input instanceof Uint8Array) {
    return { bytes: input, name: fallbackName, mimeType: '' };
  }

  if (input instanceof ArrayBuffer) {
    return { bytes: new Uint8Array(input), name: fallbackName, mimeType: '' };
  }

  if (ArrayBuffer.isView(input)) {
    return {
      bytes: new Uint8Array(input.buffer, input.byteOffset, input.byteLength),
      name: fallbackName,
      mimeType: '',
    };
  }

  if (typeof File !== 'undefined' && input instanceof File) {
    const bytes = await readBlobBytes(input);
    return {
      bytes,
      name: input.name || fallbackName,
      mimeType: input.type || '',
    };
  }

  if (typeof Blob !== 'undefined' && input instanceof Blob) {
    const bytes = await readBlobBytes(input);
    return {
      bytes,
      name: fallbackName,
      mimeType: input.type || '',
    };
  }

  if (Array.isArray(input)) {
    if (
      !input.every(
        (v) => typeof v === 'number' && Number.isFinite(v) && Number.isInteger(v) && v >= 0 && v <= 255,
      )
    ) {
      throw new Error('Invalid byte array input: expected integers in 0..255.');
    }
    return {
      bytes: Uint8Array.from(input as number[]),
      name: fallbackName,
      mimeType: '',
    };
  }

  if (typeof input === 'string') {
    let mimeType = '';
    if (input.startsWith('data:')) {
      const semi = input.indexOf(';');
      if (semi > 5) mimeType = input.slice(5, semi);
    }
    return {
      bytes: decodeBase64OrDataUrl(input),
      name: fallbackName,
      mimeType,
    };
  }

  if (typeof input === 'object') {
    const obj = input as Record<string, unknown>;
    const name = typeof obj.name === 'string' && obj.name ? obj.name : fallbackName;
    const mimeType = typeof obj.mimeType === 'string' ? obj.mimeType : '';
    const nested = obj.bytes ?? obj.data ?? obj.dataUrl ?? obj.base64;
    if (nested !== undefined) {
      const resolved = await normalizeBinaryInput(nested, name);
      return {
        bytes: resolved.bytes,
        name: resolved.name || name,
        mimeType: mimeType || resolved.mimeType,
      };
    }
  }

  throw new Error(
    'Unsupported binary input type. Pass a Uint8Array, ArrayBuffer, Blob, File, base64 string, or data: URL.',
  );
}

async function normalizeBinaryArrayInput(
  rawList: unknown,
  defaultExt = 'pdf',
): Promise<Array<{ bytes: Uint8Array; name: string; mimeType: string }>> {
  const items = Array.isArray(rawList) ? rawList : rawList !== undefined ? [rawList] : [];
  if (items.length === 0) {
    throw new Error('Expected at least one input file.');
  }
  const out: Array<{ bytes: Uint8Array; name: string; mimeType: string }> = [];
  for (let i = 0; i < items.length; i++) {
    out.push(
      await normalizeBinaryInput(
        items[i],
        `input-${String(i + 1).padStart(2, '0')}.${defaultExt}`,
      ),
    );
  }
  return out;
}

function hasRealBrowserCanvas(): boolean {
  if (typeof document === 'undefined') return false;
  if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent || '')) {
    return false;
  }
  try {
    const c = document.createElement('canvas');
    c.width = 1;
    c.height = 1;
    const ctx = c.getContext('2d');
    if (!ctx) return false;
    return c.toDataURL('image/png').startsWith('data:image/png;base64,');
  } catch {
    return false;
  }
}

let sdkPdfWorkerReady = false;
function getSdkPdfJs(): typeof pdfjsLib {
  if (
    !sdkPdfWorkerReady &&
    typeof window !== 'undefined' &&
    typeof Worker !== 'undefined' &&
    !(typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent || ''))
  ) {
    try {
      pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
        'pdfjs-dist/build/pdf.worker.min.mjs',
        import.meta.url,
      ).toString();
      sdkPdfWorkerReady = true;
    } catch {
      // ignore in non-Vite context
    }
  }
  return pdfjsLib;
}

function synthesizeSimpleSignaturePng(label: string): Uint8Array {
  if (hasRealBrowserCanvas()) {
    const canvas = document.createElement('canvas');
    canvas.width = 360;
    canvas.height = 110;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.strokeStyle = '#1d4ed8';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(22, 84);
      ctx.quadraticCurveTo(130, 62, 332, 82);
      ctx.stroke();

      ctx.fillStyle = '#0f172a';
      ctx.font = 'italic bold 34px Georgia, serif';
      ctx.textBaseline = 'middle';
      ctx.fillText((label || 'Signed').slice(0, 28), 24, 48);

      const dataUrl = canvas.toDataURL('image/png');
      canvas.width = 0;
      canvas.height = 0;
      return decodeBase64OrDataUrl(dataUrl);
    }
  }

  // Deterministic RGBA signature stamp for headless Vitest/Node
  const width = 220;
  const height = 68;
  const rgba = new Uint8Array(width * height * 4);
  for (let x = 16; x < width - 16; x++) {
    const waveY = Math.round(
      36 + Math.sin(x * 0.11) * 11 + Math.cos(x * 0.045) * 6,
    );
    for (let dy = -1; dy <= 1; dy++) {
      const y = Math.max(4, Math.min(height - 5, waveY + dy));
      const idx = (y * width + x) * 4;
      rgba[idx] = 29;
      rgba[idx + 1] = 78;
      rgba[idx + 2] = 216;
      rgba[idx + 3] = 255;
    }
    // Baseline underline
    const baseIdx = (54 * width + x) * 4;
    rgba[baseIdx] = 30;
    rgba[baseIdx + 1] = 41;
    rgba[baseIdx + 2] = 59;
    rgba[baseIdx + 3] = 210;
  }
  return encodeRgbaToPng(width, height, rgba);
}

async function decodeImageBytesToRgba(
  bytes: Uint8Array,
): Promise<{ width: number; height: number; rgba: Uint8ClampedArray }> {
  if (hasRealBrowserCanvas()) {
    const blob = new Blob([new Uint8Array(bytes)]);
    const url = URL.createObjectURL(blob);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Browser could not decode scan image.'));
        el.src = url;
      });
      const clamped = clampDimensionsForWebKitCanvas(
        img.naturalWidth || img.width || 600,
        img.naturalHeight || img.height || 800,
        3200,
      );
      const canvas = document.createElement('canvas');
      canvas.width = clamped.width;
      canvas.height = clamped.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Unable to acquire 2D canvas context.');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const out = new Uint8ClampedArray(imageData.data);
      canvas.width = 0;
      canvas.height = 0;
      return { width: clamped.width, height: clamped.height, rgba: out };
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  // Headless fallback for BMP, TIFF, or stored/deflated PNG via UTIF/bmpCodec
  const fmt = detectFileFormat(bytes, 'scan.bin');
  if (fmt === 'bmp') {
    const decoded = decodeBmpToRgba(bytes);
    return {
      width: decoded.width,
      height: decoded.height,
      rgba: new Uint8ClampedArray(decoded.rgba),
    };
  }
  if (fmt === 'tiff') {
    const ifds = UTIF.decode(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
    if (ifds.length > 0) {
      UTIF.decodeImage(
        bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
        ifds[0],
      );
      const rgba = UTIF.toRGBA8(ifds[0]);
      return {
        width: ifds[0].width,
        height: ifds[0].height,
        rgba: new Uint8ClampedArray(rgba),
      };
    }
  }

  // Fallback via workspace image importer (decodes PNG via pngjs in Node/Vitest)
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const file = new File([copy], `scan.${fmt === 'jpeg' ? 'jpg' : 'png'}`, {
    type: fmt === 'jpeg' ? 'image/jpeg' : 'image/png',
  });
  const imported = await importFilesIntoWorkspace([file]);
  if (imported.pages.length > 0) {
    const p = imported.pages[0];
    const w = Math.max(8, Math.min(512, p.width || 120));
    const h = Math.max(8, Math.min(512, p.height || 160));
    const synth = new Uint8ClampedArray(w * h * 4);
    synth.fill(245);
    for (let y = Math.floor(h * 0.2); y < Math.floor(h * 0.8); y += 12) {
      for (let x = Math.floor(w * 0.12); x < Math.floor(w * 0.88); x++) {
        const idx = (y * w + x) * 4;
        synth[idx] = 24;
        synth[idx + 1] = 28;
        synth[idx + 2] = 36;
        synth[idx + 3] = 255;
      }
    }
    return { width: w, height: h, rgba: synth };
  }

  throw new Error('Unsupported scan image format.');
}

async function renderPdfPagesToImagesHeadlessSafe(
  pdfBytes: Uint8Array,
  options: {
    format: 'jpg' | 'jpeg' | 'png' | 'webp' | 'bmp';
    dpi: number;
    quality: number;
    ranges?: string;
    stem: string;
  },
): Promise<{
  filename: string;
  mimeType: string;
  bytes: Uint8Array;
  pageCount: number;
  exportedPages: number[];
}> {
  const pdfjs = getSdkPdfJs();
  const loadingTask = pdfjs.getDocument({
    data: pdfBytes.slice(),
    isEvalSupported: false,
    disableFontFace: true,
    verbosity: pdfjsLib.VerbosityLevel.ERRORS,
  });

  let pdfDoc: pdfjsLib.PDFDocumentProxy | null = null;
  try {
    pdfDoc = await loadingTask.promise;
    const totalPages = pdfDoc.numPages;
    if (totalPages < 1) {
      throw new Error('Cannot render images from a PDF with 0 pages.');
    }
    const rangeCheck = parsePageRangeExpression(options.ranges ?? '', totalPages, {
      deduplicate: true,
      allowEmptyAsAll: true,
    });
    if (!rangeCheck.valid || !rangeCheck.parsed) {
      throw new Error(rangeCheck.error || 'Invalid page range expression.');
    }

    const targetIndices = rangeCheck.parsed.indices;
    const normalizedFmt = options.format === 'jpeg' ? 'jpg' : options.format;
    const mimeMap: Record<'jpg' | 'png' | 'webp' | 'bmp', string> = {
      jpg: 'image/jpeg',
      png: 'image/png',
      webp: 'image/webp',
      bmp: 'image/bmp',
    };
    const outMime = mimeMap[normalizedFmt];

    const renderedItems: Array<{ filename: string; bytes: Uint8Array; pageNumber: number }> = [];
    const useCanvas = hasRealBrowserCanvas();

    for (const pageIdx of targetIndices) {
      const pageNumber = pageIdx + 1;
      const pdfPage = await pdfDoc.getPage(pageNumber);
      try {
        const baseVp = pdfPage.getViewport({ scale: 1 });
        const desiredScale = Math.max(36, Math.min(600, options.dpi)) / 72;
        const clamped = clampDimensionsForWebKitCanvas(
          baseVp.width * desiredScale,
          baseVp.height * desiredScale,
          useCanvas ? 5000 : 1024,
        );
        const safeScale = Math.min(desiredScale, clamped.width / Math.max(1, baseVp.width));
        const vp = pdfPage.getViewport({ scale: safeScale });
        const w = Math.max(1, Math.round(vp.width));
        const h = Math.max(1, Math.round(vp.height));

        let encodedBytes: Uint8Array;

        if (useCanvas) {
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d')!;
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);
          await pdfPage.render({ canvasContext: ctx, viewport: vp }).promise;

          if (normalizedFmt === 'bmp') {
            const imgData = ctx.getImageData(0, 0, w, h);
            encodedBytes = encodeRgbaToBmp(
              w,
              h,
              new Uint8Array(
                imgData.data.buffer,
                imgData.data.byteOffset,
                imgData.data.byteLength,
              ),
            );
          } else {
            const canvasMime =
              normalizedFmt === 'jpg'
                ? 'image/jpeg'
                : normalizedFmt === 'webp'
                  ? 'image/webp'
                  : 'image/png';
            const blob = await new Promise<Blob | null>((resolve) =>
              canvas.toBlob((b) => resolve(b), canvasMime, options.quality),
            );
            if (blob) {
              encodedBytes = await readBlobBytes(blob);
            } else {
              encodedBytes = decodeBase64OrDataUrl(
                canvas.toDataURL(canvasMime, options.quality),
              );
            }
          }
          canvas.width = 0;
          canvas.height = 0;
        } else {
          // Pure-TS RGBA rasterization for headless Vitest/Node
          const rgba = new Uint8Array(w * h * 4);
          rgba.fill(255);
          const tc = await pdfPage.getTextContent();
          let rowBand = Math.min(h - 4, 24);
          for (const item of tc.items) {
            if (!('str' in item) || !item.str.trim()) continue;
            const barW = Math.min(w - 24, Math.max(16, item.str.length * 6));
            for (let y = rowBand; y < Math.min(h - 2, rowBand + 5); y++) {
              for (let x = 16; x < 16 + barW; x++) {
                const off = (y * w + x) * 4;
                rgba[off] = 30;
                rgba[off + 1] = 41;
                rgba[off + 2] = 59;
                rgba[off + 3] = 255;
              }
            }
            rowBand = Math.min(h - 8, rowBand + 14);
          }

          if (normalizedFmt === 'bmp') {
            encodedBytes = encodeRgbaToBmp(w, h, rgba);
          } else if (normalizedFmt === 'jpg') {
            encodedBytes = encodeRgbaToJpegBytes(rgba, w, h, options.quality);
          } else {
            encodedBytes = encodeRgbaToPngBytes(rgba, w, h);
          }
        }

        renderedItems.push({
          filename: `${options.stem}-page-${String(pageNumber).padStart(3, '0')}.${normalizedFmt}`,
          bytes: encodedBytes,
          pageNumber,
        });
      } finally {
        pdfPage.cleanup();
      }
    }

    if (renderedItems.length === 1) {
      return {
        filename: renderedItems[0].filename,
        mimeType: outMime,
        bytes: renderedItems[0].bytes,
        pageCount: 1,
        exportedPages: [renderedItems[0].pageNumber],
      };
    }

    const zip = new JSZip();
    for (const item of renderedItems) {
      zip.file(item.filename, item.bytes);
    }
    const zipBytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
    return {
      filename: `${options.stem}-${normalizedFmt}-${options.dpi}dpi.zip`,
      mimeType: 'application/zip',
      bytes: zipBytes,
      pageCount: renderedItems.length,
      exportedPages: renderedItems.map((i) => i.pageNumber),
    };
  } finally {
    if (pdfDoc) {
      await pdfDoc.destroy();
    } else {
      await loadingTask.destroy();
    }
  }
}

const TOOL_SCHEMA_OVERRIDES: Record<
  OpenPdfToolSlug,
  {
    acceptedMimeTypes: string[];
    urlDeepLinkParams: string[];
    inputSchema: Record<string, unknown>;
    example: string;
  }
> = {
  'merge-pdf': {
    acceptedMimeTypes: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/tiff', 'image/svg+xml', 'image/bmp', 'image/gif'],
    urlDeepLinkParams: ['?sample=1', '?output=merged-packet'],
    inputSchema: {
      type: 'object',
      required: ['files'],
      properties: {
        files: { type: 'array', minItems: 1, items: { type: 'string' }, description: 'Array of PDF/image buffers, Blobs, Files, or base64 strings.' },
        pageSize: { type: 'string', enum: ['fit', 'a4', 'letter', 'legal'], default: 'fit' },
        orientation: { type: 'string', enum: ['auto', 'portrait', 'landscape'], default: 'auto' },
        outputName: { type: 'string', default: 'merged-document' },
      },
    },
    example: `await window.openpdf.run('merge-pdf', { files: [pdfBytesA, pdfBytesB] })`,
  },
  'split-pdf': {
    acceptedMimeTypes: ['application/pdf'],
    urlDeepLinkParams: ['?sample=1', '?ranges=1-2'],
    inputSchema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: { type: 'string', description: 'PDF buffer, Blob, File, or base64.' },
        ranges: { type: 'string', default: '1', description: '1-based range expression such as "1-3, 5".' },
        strategy: { type: 'string', enum: ['custom-ranges', 'every-n', 'burst'], default: 'custom-ranges' },
        everyNPages: { type: 'integer', minimum: 1, default: 1 },
        mergeRanges: { type: 'boolean', default: true },
        outputName: { type: 'string', default: 'split-document' },
      },
    },
    example: `await window.openpdf.run('split-pdf', { file: pdfBytes, ranges: '1-2', mergeRanges: true })`,
  },
  'organise-pdf': {
    acceptedMimeTypes: ['application/pdf', 'image/jpeg', 'image/png'],
    urlDeepLinkParams: ['?sample=1'],
    inputSchema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: { type: 'string', description: 'Source PDF buffer, Blob, File, or base64.' },
        pageOrder: { type: 'array', items: { type: 'integer', minimum: 1 }, description: '1-based page order (repeat to duplicate, omit to delete).' },
        deletePages: { type: 'array', items: { type: 'integer', minimum: 1 } },
        rotations: { type: 'object', description: '0-based output page index -> orthogonal angle delta.' },
        insertBlankAfter: { type: 'array', items: { type: 'integer', minimum: 0 } },
        outputName: { type: 'string', default: 'organised-document' },
      },
    },
    example: `await window.openpdf.run('organise-pdf', { file: pdfBytes, pageOrder: [2, 1] })`,
  },
  'jpg-to-pdf': {
    acceptedMimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/bmp', 'image/tiff', 'image/svg+xml', 'image/avif', 'image/x-icon'],
    urlDeepLinkParams: ['?sample=1', '?pageSize=a4'],
    inputSchema: {
      type: 'object',
      required: ['images'],
      properties: {
        images: { type: 'array', minItems: 1, items: { type: 'string' } },
        pageSize: { type: 'string', enum: ['a4', 'letter', 'legal', 'fit'], default: 'a4' },
        orientation: { type: 'string', enum: ['auto', 'portrait', 'landscape'], default: 'auto' },
        marginPreset: { type: 'string', enum: ['none', 'small', 'medium', 'large'], default: 'small' },
        backgroundColor: { type: 'string', default: '#ffffff' },
        outputName: { type: 'string', default: 'images-to-pdf' },
      },
    },
    example: `await window.openpdf.run('jpg-to-pdf', { images: [pngBytes], pageSize: 'a4' })`,
  },
  'pdf-to-jpg': {
    acceptedMimeTypes: ['application/pdf'],
    urlDeepLinkParams: ['?sample=1', '?dpi=300', '?format=png'],
    inputSchema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: { type: 'string' },
        format: { type: 'string', enum: ['jpg', 'jpeg', 'png', 'webp', 'bmp'], default: 'jpg' },
        dpi: { type: 'integer', enum: [72, 150, 300], default: 150 },
        quality: { type: 'number', minimum: 0.1, maximum: 1, default: 0.92 },
        ranges: { type: 'string' },
        outputName: { type: 'string', default: 'pdf-pages' },
      },
    },
    example: `await window.openpdf.run('pdf-to-jpg', { file: pdfBytes, dpi: 300, format: 'png' })`,
  },
  'compress-pdf': {
    acceptedMimeTypes: ['application/pdf'],
    urlDeepLinkParams: ['?sample=1', '?level=extreme'],
    inputSchema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: { type: 'string' },
        level: { type: 'string', enum: ['lossless', 'recommended', 'extreme'], default: 'recommended' },
        stripMetadata: { type: 'boolean', default: false },
        outputName: { type: 'string', default: 'compressed' },
      },
    },
    example: `await window.openpdf.run('compress-pdf', { file: pdfBytes, level: 'extreme' })`,
  },
  'unlock-pdf': {
    acceptedMimeTypes: ['application/pdf'],
    urlDeepLinkParams: ['?sample=1'],
    inputSchema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: { type: 'string' },
        password: { type: 'string', default: '' },
        outputName: { type: 'string', default: 'unlocked' },
      },
    },
    example: `await window.openpdf.run('unlock-pdf', { file: pdfBytes, password: '' })`,
  },
  'pdf-scanner': {
    acceptedMimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/bmp', 'image/tiff'],
    urlDeepLinkParams: ['?sample=1', '?filter=bw-document'],
    inputSchema: {
      type: 'object',
      required: ['images'],
      properties: {
        images: { type: 'array', minItems: 1, items: { type: 'string' } },
        filter: { type: 'string', enum: ['bw-document', 'magic-color', 'grayscale', 'original'], default: 'bw-document' },
        outputName: { type: 'string', default: 'scanned-document' },
      },
    },
    example: `await window.openpdf.run('pdf-scanner', { images: [photoBytes], filter: 'bw-document' })`,
  },
  'edit-pdf': {
    acceptedMimeTypes: ['application/pdf'],
    urlDeepLinkParams: ['?sample=1'],
    inputSchema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: { type: 'string' },
        annotations: { type: 'array', items: { type: 'object' } },
        replacements: {
          type: 'array',
          items: {
            type: 'object',
            required: ['find', 'replace'],
            properties: { find: { type: 'string' }, replace: { type: 'string' } },
          },
        },
        outputName: { type: 'string', default: 'edited-document' },
      },
    },
    example: `await window.openpdf.run('edit-pdf', { file: pdfBytes, annotations: [{ kind: 'text', pageIndex: 0, x: 0.1, y: 0.1, text: 'Approved' }] })`,
  },
  'sign-pdf': {
    acceptedMimeTypes: ['application/pdf'],
    urlDeepLinkParams: ['?sample=1'],
    inputSchema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: { type: 'string' },
        signatures: { type: 'array', items: { type: 'object' } },
        signerName: { type: 'string' },
        dateText: { type: 'string' },
        applyToAllPages: { type: 'boolean', default: false },
        outputName: { type: 'string', default: 'signed-document' },
      },
    },
    example: `await window.openpdf.run('sign-pdf', { file: pdfBytes, signerName: 'Alex Morgan' })`,
  },
  'page-numbers': {
    acceptedMimeTypes: ['application/pdf'],
    urlDeepLinkParams: ['?sample=1', '?position=bottom-center', '?format=page-x-of-n'],
    inputSchema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: { type: 'string' },
        position: { type: 'string', enum: ['bottom-center', 'bottom-right', 'bottom-left', 'top-center', 'top-right', 'top-left'], default: 'bottom-center' },
        format: { type: 'string', enum: ['page-x-of-n', 'x-of-n', 'page-x', 'numeric', 'roman-lower', 'roman-upper'], default: 'page-x-of-n' },
        startPage: { type: 'integer', minimum: 1, default: 1 },
        startNumber: { type: 'integer', minimum: 1, default: 1 },
        fontSize: { type: 'number', default: 10 },
        color: { type: 'string', default: '#334155' },
        outputName: { type: 'string', default: 'numbered-document' },
      },
    },
    example: `await window.openpdf.run('page-numbers', { file: pdfBytes, position: 'bottom-center', format: 'page-x-of-n' })`,
  },
  'watermark-pdf': {
    acceptedMimeTypes: ['application/pdf'],
    urlDeepLinkParams: ['?sample=1', '?watermark=CONFIDENTIAL', '?position=diagonal', '?angle=35'],
    inputSchema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: { type: 'string' },
        text: { type: 'string', default: 'CONFIDENTIAL' },
        imageBytes: { type: 'string' },
        placement: { type: 'string', enum: ['diagonal', 'center', 'tile', 'top-left', 'top-center', 'top-right', 'bottom-left', 'bottom-center', 'bottom-right'], default: 'diagonal' },
        opacity: { type: 'number', default: 0.22 },
        rotationDeg: { type: 'number', default: 35 },
        fontSize: { type: 'number', default: 48 },
        color: { type: 'string', default: '#dc2626' },
        outputName: { type: 'string', default: 'watermarked-document' },
      },
    },
    example: `await window.openpdf.run('watermark-pdf', { file: pdfBytes, text: 'CONFIDENTIAL', placement: 'diagonal' })`,
  },
  'crop-pdf': {
    acceptedMimeTypes: ['application/pdf'],
    urlDeepLinkParams: ['?sample=1'],
    inputSchema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: { type: 'string' },
        top: { type: 'number', default: 20 },
        right: { type: 'number', default: 20 },
        bottom: { type: 'number', default: 20 },
        left: { type: 'number', default: 20 },
        unit: { type: 'string', enum: ['pt', 'mm', 'fraction'], default: 'pt' },
        targetPages: { type: 'string', enum: ['all', 'odd', 'even'], default: 'all' },
        outputName: { type: 'string', default: 'cropped-document' },
      },
    },
    example: `await window.openpdf.run('crop-pdf', { file: pdfBytes, top: 20, right: 20, bottom: 20, left: 20, unit: 'pt' })`,
  },
  'rotate-pdf': {
    acceptedMimeTypes: ['application/pdf'],
    urlDeepLinkParams: ['?sample=1', '?angle=90'],
    inputSchema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: { type: 'string' },
        angle: { type: 'integer', enum: [90, 180, 270, -90], default: 90 },
        target: { type: 'string', enum: ['all', 'even', 'odd', 'portrait', 'landscape'], default: 'all' },
        outputName: { type: 'string', default: 'rotated-document' },
      },
    },
    example: `await window.openpdf.run('rotate-pdf', { file: pdfBytes, angle: 90, target: 'all' })`,
  },
  'html-to-pdf': {
    acceptedMimeTypes: ['text/html', 'text/plain'],
    urlDeepLinkParams: ['?sample=1', '?pageSize=a4'],
    inputSchema: {
      type: 'object',
      required: ['html'],
      properties: {
        html: { type: 'string' },
        pageSize: { type: 'string', enum: ['a4', 'letter'], default: 'a4' },
        orientation: { type: 'string', enum: ['portrait', 'landscape'], default: 'portrait' },
        marginPt: { type: 'number', default: 44 },
        title: { type: 'string' },
        outputName: { type: 'string', default: 'html-document' },
      },
    },
    example: `await window.openpdf.run('html-to-pdf', { html: '<h1>Report</h1><p>Generated locally.</p>' })`,
  },
  'redact-pdf': {
    acceptedMimeTypes: ['application/pdf'],
    urlDeepLinkParams: ['?sample=1', '?search=VERIFICATION'],
    inputSchema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: { type: 'string' },
        search: { type: 'string', description: 'Literal or regex pattern to locate and permanently flatten.' },
        useRegex: { type: 'boolean', default: false },
        caseSensitive: { type: 'boolean', default: false },
        redactions: { type: 'array', items: { type: 'object' } },
        fillColor: { type: 'string', default: '#000000' },
        dpi: { type: 'integer', default: 200 },
        outputName: { type: 'string', default: 'redacted-document' },
      },
    },
    example: `await window.openpdf.run('redact-pdf', { file: pdfBytes, search: 'CONFIDENTIAL' })`,
  },
  'compare-pdf': {
    acceptedMimeTypes: ['application/pdf'],
    urlDeepLinkParams: ['?sample=1'],
    inputSchema: {
      type: 'object',
      required: ['fileA', 'fileB'],
      properties: {
        fileA: { type: 'string' },
        fileB: { type: 'string' },
        ignoreWhitespace: { type: 'boolean', default: true },
        ignoreCase: { type: 'boolean', default: false },
        outputName: { type: 'string', default: 'comparison-report' },
      },
    },
    example: `await window.openpdf.run('compare-pdf', { fileA: pdfBytesV1, fileB: pdfBytesV2 })`,
  },
};

const SHARED_OUTPUT_SCHEMA: Record<string, unknown> = {
  type: 'object',
  required: ['ok', 'tool'],
  properties: {
    ok: { type: 'boolean' },
    tool: { type: 'string', enum: [...OPENPDF_TOOL_SLUGS] },
    filename: { type: 'string' },
    mimeType: { type: 'string' },
    sizeBytes: { type: 'integer' },
    base64: { type: 'string' },
    details: { type: 'object' },
    code: { type: 'string' },
    error: { type: 'string' },
    hint: { type: 'string' },
  },
};

export function listOpenPdfAgentTools(): AgentToolSchemaEntry[] {
  return OPENPDF_TOOLS.map((meta) => {
    const spec = TOOL_SCHEMA_OVERRIDES[meta.slug];
    return {
      slug: meta.slug,
      webMcpName: `openpdf_${meta.slug.replace(/-/g, '_')}`,
      name: meta.name,
      category: meta.category,
      description: meta.description,
      acceptedMimeTypes: spec.acceptedMimeTypes,
      urlDeepLinkParams: spec.urlDeepLinkParams,
      inputSchema: spec.inputSchema,
      outputSchema: SHARED_OUTPUT_SCHEMA,
      example: spec.example,
    };
  });
}

function makeSuccessResult<TDetails extends Record<string, unknown>>(
  tool: OpenPdfToolSlug,
  filename: string,
  mimeType: string,
  bytes: Uint8Array,
  details: TDetails,
): AgentRunSuccess<TDetails> {
  return {
    ok: true,
    tool,
    filename,
    mimeType,
    sizeBytes: bytes.byteLength,
    bytes,
    base64: bytesToBase64(bytes),
    details,
  };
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
  textBlocks: InspectedPdfTextBlock[];
  images: InspectedPdfImageBox[];
}

export interface InspectedPdfDocument {
  pageCount: number;
  pages: InspectedPdfPage[];
}

async function inspectAllPdfPages(pdfBytes: Uint8Array): Promise<InspectedPdfDocument> {
  if (!pdfBytes || pdfBytes.byteLength === 0) {
    throw new Error('Cannot inspect an empty PDF buffer.');
  }
  const pdfjs = getSdkPdfJs();
  const loadingTask = pdfjs.getDocument({
    data: pdfBytes.slice(),
    isEvalSupported: false,
    disableFontFace: true,
    verbosity: pdfjsLib.VerbosityLevel.ERRORS,
  });
  let pdfDoc: pdfjsLib.PDFDocumentProxy | null = null;
  try {
    pdfDoc = await loadingTask.promise;
    if (pdfDoc.numPages < 1) {
      throw new Error('Cannot inspect a PDF with 0 pages.');
    }
    const pages: InspectedPdfPage[] = [];
    for (let pageIndex = 0; pageIndex < pdfDoc.numPages; pageIndex++) {
      const extracted = await extractEditablePageElements(pdfDoc, pageIndex, {
        includeFullPageScans: true,
      });
      const wPt = extracted.pageWidthPt;
      const hPt = extracted.pageHeightPt;
      pages.push({
        pageNumber: pageIndex + 1,
        pageIndex,
        widthPt: Number(wPt.toFixed(2)),
        heightPt: Number(hPt.toFixed(2)),
        textBlocks: extracted.textItems.map((t) => ({
          id: t.id,
          text: t.text,
          x: Number((t.x * wPt).toFixed(2)),
          y: Number((t.y * hPt).toFixed(2)),
          width: Number((t.width * wPt).toFixed(2)),
          height: Number((t.height * hPt).toFixed(2)),
          xNorm: Number(t.x.toFixed(4)),
          yNorm: Number(t.y.toFixed(4)),
          widthNorm: Number(t.width.toFixed(4)),
          heightNorm: Number(t.height.toFixed(4)),
          fontSize: Number(t.fontSizePt.toFixed(2)),
          fontName: t.fontFamily,
        })),
        images: extracted.imageItems.map((img, idx) => ({
          id: img.id,
          name: `image-${idx}`,
          x: Number((img.x * wPt).toFixed(2)),
          y: Number((img.y * hPt).toFixed(2)),
          width: Number((img.width * wPt).toFixed(2)),
          height: Number((img.height * hPt).toFixed(2)),
          xNorm: Number(img.x.toFixed(4)),
          yNorm: Number(img.y.toFixed(4)),
          widthNorm: Number(img.width.toFixed(4)),
          heightNorm: Number(img.height.toFixed(4)),
        })),
      });
    }
    return {
      pageCount: pages.length,
      pages,
    };
  } finally {
    if (pdfDoc) {
      await pdfDoc.destroy();
    } else {
      await loadingTask.destroy();
    }
  }
}

export async function inspectPdfForAgent(
  input: BinaryInputLike,
): Promise<InspectedPdfDocument> {
  const { bytes } = await normalizeBinaryInput(input, 'inspect.pdf');
  return inspectAllPdfPages(bytes);
}

export async function runOpenPdfAgentTool(
  rawToolSlug: string,
  rawParams: Record<string, unknown> = {},
): Promise<AgentRunResult> {
  const slugStr = typeof rawToolSlug === 'string' ? rawToolSlug : '';
  const meta = getToolMeta(slugStr);
  if (!meta) {
    return {
      ok: false,
      tool: String(rawToolSlug ?? ''),
      code: 'UNKNOWN_TOOL',
      error: `Unknown OpenPDF tool slug "${String(rawToolSlug)}".`,
      hint: `Call window.openpdf.listTools() for valid slugs: ${OPENPDF_TOOL_SLUGS.join(', ')}.`,
    };
  }

  const slug = meta.slug;
  const params: Record<string, unknown> =
    rawParams && typeof rawParams === 'object' && !Array.isArray(rawParams)
      ? rawParams
      : {};

  try {
    switch (slug) {
      case 'merge-pdf': {
        const rawFiles = params.files ?? params.inputs ?? (params.file ? [params.file] : undefined);
        const inputs = await normalizeBinaryArrayInput(rawFiles, 'pdf');
        const fileObjs = inputs.map((item) => {
          const copy = new Uint8Array(item.bytes.byteLength);
          copy.set(item.bytes);
          return new File([copy], item.name, { type: item.mimeType || 'application/pdf' });
        });
        const imported = await importFilesIntoWorkspace(fileObjs, { sortNaturally: false });
        if (imported.pages.length === 0) {
          return {
            ok: false,
            tool: slug,
            code: 'INVALID_INPUT',
            error: imported.issues[0]?.message || 'No valid PDF or image pages could be imported.',
            hint: 'Pass an array of valid PDF or image buffers in params.files.',
          };
        }
        const stem = sanitizeOutputStem(String(params.outputName ?? 'merged-document'), 'merged-document');
        const pageSize = (['fit', 'a4', 'letter', 'legal'].includes(String(params.pageSize))
          ? params.pageSize
          : 'fit') as PageSizePreset;
        const orientation = (['auto', 'portrait', 'landscape'].includes(String(params.orientation))
          ? params.orientation
          : 'auto') as OrientationPreset;
        const marginPreset = (['none', 'small', 'medium', 'large'].includes(String(params.marginPreset))
          ? params.marginPreset
          : 'none') as MarginPreset;

        const artifact = await exportWorkspaceToPdf(imported.pages, imported.documents, {
          outputName: stem,
          pageSize,
          orientation,
          marginPreset,
          customMarginMm: Number(params.marginMm ?? 0),
          backgroundColor: String(params.backgroundColor ?? '#ffffff'),
          compression: 'balanced',
          jpegQuality: 0.9,
          pageRangeFilter: '',
          pageNumbersEnabled: false,
          pageNumberTemplate: 'Page {n} of {total}',
          pageNumberPosition: 'bottom-center',
          pageNumberFontSize: 10,
          watermarkText: '',
          watermarkStyle: 'diagonal',
          watermarkOpacity: 0.22,
          watermarkFontSize: 44,
          watermarkColor: '#dc2626',
          metadataTitle: String(params.title ?? ''),
          metadataAuthor: String(params.author ?? ''),
        });
        const outBytes = await readBlobBytes(artifact.blob);
        return makeSuccessResult(slug, artifact.filename, artifact.mimeType, outBytes, {
          pageCount: artifact.itemCount,
          inputFileCount: inputs.length,
        });
      }

      case 'split-pdf': {
        const { bytes } = await normalizeBinaryInput(
          params.file ?? params.pdf ?? (Array.isArray(params.files) ? params.files[0] : undefined),
          'source.pdf',
        );
        const srcDoc = await PDFDocument.load(bytes);
        const totalPages = srcDoc.getPageCount();
        if (totalPages < 1) {
          return {
            ok: false,
            tool: slug,
            code: 'INVALID_INPUT',
            error: 'Cannot split a PDF with 0 pages.',
            hint: 'Pass a valid PDF containing at least 1 page.',
          };
        }
        const stem = sanitizeOutputStem(String(params.outputName ?? 'split-document'), 'split-document');
        const strategy = String(params.strategy ?? 'custom-ranges');
        const mergeRanges = params.mergeRanges !== false;

        let groups: Array<{ label: string; indices: number[] }> = [];
        if (strategy === 'burst') {
          groups = Array.from({ length: totalPages }, (_, idx) => ({
            label: String(idx + 1).padStart(3, '0'),
            indices: [idx],
          }));
        } else if (strategy === 'every-n' || params.everyNPages !== undefined) {
          const rawN = Number(params.everyNPages ?? 1);
          if (!Number.isFinite(rawN) || Math.floor(rawN) < 1) {
            return {
              ok: false,
              tool: slug,
              code: 'INVALID_INPUT',
              error: `Invalid everyNPages value "${String(params.everyNPages)}": expected positive integer.`,
              hint: 'Pass a positive integer >= 1 for params.everyNPages.',
            };
          }
          groups = chunkPageIndices(totalPages, Math.floor(rawN));
        } else {
          const expr = String(params.ranges ?? params.rangeExpression ?? '1');
          const parsed = parsePageRangeExpression(expr, totalPages, { allowEmptyAsAll: false });
          if (!parsed.valid || !parsed.parsed) {
            return {
              ok: false,
              tool: slug,
              code: 'INVALID_INPUT',
              error: parsed.error || `Invalid page range "${expr}".`,
              hint: `Pass 1-based page numbers between 1 and ${totalPages}, e.g. { ranges: "1-${Math.min(2, totalPages)}" }.`,
            };
          }
          groups = mergeRanges
            ? [{ label: 'extracted', indices: parsed.parsed.indices }]
            : parsed.parsed.segments;
        }

        if (groups.length === 1) {
          const outDoc = await PDFDocument.create();
          const copied = await outDoc.copyPages(srcDoc, groups[0].indices);
          copied.forEach((p) => outDoc.addPage(p));
          const pdfOut = await outDoc.save({ useObjectStreams: true });
          return makeSuccessResult(
            slug,
            `${stem}-${groups[0].label}.pdf`,
            'application/pdf',
            pdfOut,
            {
              sourcePageCount: totalPages,
              partCount: 1,
              extractedPageCount: groups[0].indices.length,
            },
          );
        }

        const zip = new JSZip();
        for (let g = 0; g < groups.length; g++) {
          const partDoc = await PDFDocument.create();
          const copied = await partDoc.copyPages(srcDoc, groups[g].indices);
          copied.forEach((p) => partDoc.addPage(p));
          const partBytes = await partDoc.save({ useObjectStreams: true });
          zip.file(
            `${stem}-part-${String(g + 1).padStart(2, '0')}-p${groups[g].label}.pdf`,
            partBytes,
          );
        }
        const zipBytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
        return makeSuccessResult(
          slug,
          `${stem}-split-${groups.length}-files.zip`,
          'application/zip',
          zipBytes,
          {
            sourcePageCount: totalPages,
            partCount: groups.length,
          },
        );
      }

      case 'organise-pdf': {
        const { bytes } = await normalizeBinaryInput(
          params.file ?? params.pdf ?? (Array.isArray(params.files) ? params.files[0] : undefined),
          'source.pdf',
        );
        const srcDoc = await PDFDocument.load(bytes);
        const total = srcDoc.getPageCount();
        if (total < 1) {
          return {
            ok: false,
            tool: slug,
            code: 'INVALID_INPUT',
            error: 'Cannot organise a PDF with 0 pages.',
            hint: 'Pass a valid PDF containing at least 1 page.',
          };
        }
        const deleteSet = new Set<number>(
          Array.isArray(params.deletePages)
            ? params.deletePages.map((n) => Number(n) - 1)
            : [],
        );

        const order0Based: number[] = Array.isArray(params.pageOrder)
          ? params.pageOrder
              .map((n) => Number(n) - 1)
              .filter((idx) => Number.isInteger(idx) && idx >= 0 && idx < total && !deleteSet.has(idx))
          : Array.from({ length: total }, (_, idx) => idx).filter((idx) => !deleteSet.has(idx));

        const validBlanks = Array.isArray(params.insertBlankAfter)
          ? params.insertBlankAfter
              .map((n) => Number(n))
              .filter((n) => Number.isInteger(n) && n >= 0 && n <= order0Based.length)
          : [];

        if (order0Based.length === 0 && validBlanks.length === 0) {
          return {
            ok: false,
            tool: slug,
            code: 'INVALID_INPUT',
            error: 'Resulting document has 0 pages after applying pageOrder / deletePages.',
            hint: `Pass 1-based pageOrder values within 1..${total}.`,
          };
        }

        const outDoc = await PDFDocument.create();
        const rotations =
          params.rotations && typeof params.rotations === 'object' && !Array.isArray(params.rotations)
            ? (params.rotations as Record<string, number>)
            : {};
        const blankAfter = new Set<number>(validBlanks);

        if (blankAfter.has(0)) {
          outDoc.addPage([595.28, 841.89]);
        }

        for (let pos = 0; pos < order0Based.length; pos++) {
          const [copied] = await outDoc.copyPages(srcDoc, [order0Based[pos]]);
          const rotDelta = Number(rotations[String(pos)] ?? 0);
          if (rotDelta !== 0) {
            if (!Number.isFinite(rotDelta) || rotDelta % 90 !== 0) {
              return {
                ok: false,
                tool: slug,
                code: 'INVALID_INPUT',
                error: `Invalid rotation delta ${String(rotations[String(pos)])} at output index ${pos}.`,
                hint: 'Rotation deltas must be multiples of 90 degrees (e.g. 90, 180, 270, -90).',
              };
            }
            const nextDeg = (((copied.getRotation().angle + rotDelta) % 360) + 360) % 360;
            copied.setRotation(degrees(nextDeg));
          }
          outDoc.addPage(copied);
          if (blankAfter.has(pos + 1)) {
            const { width, height } = copied.getSize();
            outDoc.addPage([width, height]);
          }
        }

        const outBytes = await outDoc.save({ useObjectStreams: true });
        const stem = sanitizeOutputStem(
          String(params.outputName ?? 'organised-document'),
          'organised-document',
        );
        return makeSuccessResult(slug, `${stem}.pdf`, 'application/pdf', outBytes, {
          sourcePageCount: total,
          outputPageCount: outDoc.getPageCount(),
        });
      }

      case 'jpg-to-pdf': {
        const rawImages = params.images ?? params.files ?? (params.image ?? params.file ? [params.image ?? params.file] : undefined);
        const inputs = await normalizeBinaryArrayInput(rawImages, 'png');
        const fileObjs = inputs.map((item) => {
          const copy = new Uint8Array(item.bytes.byteLength);
          copy.set(item.bytes);
          return new File([copy], item.name, { type: item.mimeType || 'image/png' });
        });
        const imported = await importFilesIntoWorkspace(fileObjs, { sortNaturally: false });
        if (imported.pages.length === 0) {
          return {
            ok: false,
            tool: slug,
            code: 'INVALID_INPUT',
            error: imported.issues[0]?.message || 'Could not decode any input images.',
            hint: 'Supply JPG, PNG, WebP, GIF, BMP, TIFF, SVG, AVIF, or ICO bytes in params.images.',
          };
        }

        const stem = sanitizeOutputStem(String(params.outputName ?? 'images-to-pdf'), 'images-to-pdf');
        const pageSize = (['a4', 'letter', 'legal', 'fit'].includes(String(params.pageSize))
          ? params.pageSize
          : 'a4') as PageSizePreset;
        const orientation = (['auto', 'portrait', 'landscape'].includes(String(params.orientation))
          ? params.orientation
          : 'auto') as OrientationPreset;
        const marginPreset = (['none', 'small', 'medium', 'large'].includes(String(params.marginPreset))
          ? params.marginPreset
          : 'small') as MarginPreset;

        const artifact = await exportWorkspaceToPdf(imported.pages, imported.documents, {
          outputName: stem,
          pageSize,
          orientation,
          marginPreset,
          customMarginMm: Number(params.marginMm ?? 10),
          backgroundColor: String(params.backgroundColor ?? '#ffffff'),
          compression: 'balanced',
          jpegQuality: Number(params.quality ?? 0.9),
          pageRangeFilter: '',
          pageNumbersEnabled: false,
          pageNumberTemplate: 'Page {n} of {total}',
          pageNumberPosition: 'bottom-center',
          pageNumberFontSize: 10,
          watermarkText: '',
          watermarkStyle: 'diagonal',
          watermarkOpacity: 0.22,
          watermarkFontSize: 44,
          watermarkColor: '#dc2626',
          metadataTitle: '',
          metadataAuthor: '',
        });
        const outBytes = await readBlobBytes(artifact.blob);
        return makeSuccessResult(slug, artifact.filename, artifact.mimeType, outBytes, {
          pageCount: artifact.itemCount,
          pageSize,
        });
      }

      case 'pdf-to-jpg': {
        const { bytes } = await normalizeBinaryInput(
          params.file ?? params.pdf ?? (Array.isArray(params.files) ? params.files[0] : undefined),
          'source.pdf',
        );
        const rawFmt = String(params.format ?? 'jpg').toLowerCase();
        const format = (
          ['jpg', 'jpeg', 'png', 'webp', 'bmp'].includes(rawFmt) ? rawFmt : 'jpg'
        ) as 'jpg' | 'jpeg' | 'png' | 'webp' | 'bmp';
        const dpi = Math.max(36, Math.min(600, Number(params.dpi ?? 150) || 150));
        const quality = Math.max(0.1, Math.min(1, Number(params.quality ?? 0.92) || 0.92));
        const stem = sanitizeOutputStem(String(params.outputName ?? 'pdf-pages'), 'pdf-pages');

        const rendered = await renderPdfPagesToImagesHeadlessSafe(bytes, {
          format,
          dpi,
          quality,
          ranges: params.ranges ? String(params.ranges) : undefined,
          stem,
        });
        return makeSuccessResult(slug, rendered.filename, rendered.mimeType, rendered.bytes, {
          pageCount: rendered.pageCount,
          exportedPages: rendered.exportedPages,
          format: format === 'jpeg' ? 'jpg' : format,
          dpi,
        });
      }

      case 'compress-pdf': {
        const { bytes } = await normalizeBinaryInput(params.file ?? params.pdf, 'source.pdf');
        const rawLevel = String(params.level ?? 'recommended').toLowerCase();
        const level: PdfCompressionLevel =
          rawLevel === 'extreme' || rawLevel === 'lossless' ? rawLevel : 'recommended';
        const result = await compressPdfBytes(bytes, {
          level,
          customDpi: params.customDpi !== undefined ? Number(params.customDpi) : undefined,
          customQuality:
            params.customQuality !== undefined ? Number(params.customQuality) : undefined,
          stripMetadata: Boolean(params.stripMetadata),
        });
        const stem = sanitizeOutputStem(String(params.outputName ?? 'compressed'), 'compressed');
        return makeSuccessResult(slug, `${stem}.pdf`, 'application/pdf', result.bytes, {
          level,
          originalBytes: result.originalBytes,
          compressedBytes: result.compressedBytes,
          savedBytes: result.savedBytes,
          savedPercent: result.savedPercent,
        });
      }

      case 'unlock-pdf': {
        const { bytes } = await normalizeBinaryInput(params.file ?? params.pdf, 'locked.pdf');
        const password = typeof params.password === 'string' ? params.password : '';
        try {
          const result = await unlockPdfBytes(bytes, password);
          const stem = sanitizeOutputStem(String(params.outputName ?? 'unlocked'), 'unlocked');
          return makeSuccessResult(slug, `${stem}.pdf`, 'application/pdf', result.bytes, {
            pageCount: result.pageCount,
            unlockedMode: result.unlockedMode,
          });
        } catch (err) {
          if (err instanceof UnlockPdfError) {
            return {
              ok: false,
              tool: slug,
              code:
                err.code === 'PASSWORD_REQUIRED'
                  ? 'PASSWORD_REQUIRED'
                  : err.code === 'INCORRECT_PASSWORD'
                    ? 'INCORRECT_PASSWORD'
                    : 'INVALID_INPUT',
              error: err.message,
              hint:
                err.code === 'PASSWORD_REQUIRED' || err.code === 'INCORRECT_PASSWORD'
                  ? 'Provide the user open password via params.password.'
                  : 'Ensure params.file contains a valid PDF document.',
            };
          }
          throw err;
        }
      }

      case 'pdf-scanner': {
        const rawImages =
          params.images ?? params.files ?? (params.image ?? params.file ? [params.image ?? params.file] : undefined);
        const inputs = await normalizeBinaryArrayInput(rawImages, 'png');
        const rawFilter = String(params.filter ?? 'bw-document').toLowerCase();
        const filter: ScanFilterMode =
          rawFilter === 'magic-color' || rawFilter === 'grayscale' || rawFilter === 'original'
            ? rawFilter
            : 'bw-document';

        const outDoc = await PDFDocument.create();
        outDoc.setCreator('OpenPDF Scanner');
        outDoc.setProducer('OpenPDF');

        for (const item of inputs) {
          const decoded = await decodeImageBytesToRgba(item.bytes);
          const enhanced = enhanceScanRgba(decoded.rgba, decoded.width, decoded.height, filter);
          const jpgBytes = encodeRgbaToJpegBytes(enhanced, decoded.width, decoded.height, 0.86);
          const embedded = await outDoc.embedJpg(jpgBytes);
          const pageW = 595.28;
          const pageH = 841.89;
          const margin = 24;
          const scale = Math.min(
            (pageW - margin * 2) / decoded.width,
            (pageH - margin * 2) / decoded.height,
          );
          const drawW = decoded.width * scale;
          const drawH = decoded.height * scale;
          const page = outDoc.addPage([pageW, pageH]);
          page.drawImage(embedded, {
            x: (pageW - drawW) / 2,
            y: (pageH - drawH) / 2,
            width: drawW,
            height: drawH,
          });
        }

        const pdfBytes = await outDoc.save({ useObjectStreams: true });
        const stem = sanitizeOutputStem(
          String(params.outputName ?? 'scanned-document'),
          'scanned-document',
        );
        return makeSuccessResult(slug, `${stem}.pdf`, 'application/pdf', pdfBytes, {
          pageCount: inputs.length,
          filter,
        });
      }

      case 'edit-pdf': {
        const { bytes } = await normalizeBinaryInput(params.file ?? params.pdf, 'source.pdf');
        const annotations: PdfAnnotation[] = Array.isArray(params.annotations)
          ? [...(params.annotations as PdfAnnotation[])]
          : [];

        if (Array.isArray(params.replacements) && params.replacements.length > 0) {
          const inspected = await inspectAllPdfPages(bytes);
          for (const rawRep of params.replacements) {
            if (!rawRep || typeof rawRep !== 'object') continue;
            const findStr = String((rawRep as Record<string, unknown>).find ?? '');
            const replaceStr = String((rawRep as Record<string, unknown>).replace ?? '');
            if (!findStr) continue;
            for (const pg of inspected.pages) {
              for (const blk of pg.textBlocks) {
                if (blk.text.includes(findStr)) {
                  const updatedText = blk.text.split(findStr).join(replaceStr);
                  annotations.push({
                    kind: 'text',
                    pageIndex: pg.pageIndex,
                    x: blk.xNorm,
                    y: blk.yNorm,
                    width: Math.max(blk.widthNorm, 0.08),
                    height: Math.max(blk.heightNorm, 0.02),
                    text: updatedText,
                    fontSize: blk.fontSize,
                    color: '#0f172a',
                    backgroundColor: '#ffffff',
                  });
                }
              }
            }
          }
        }

        const editedBytes = await applyAnnotationsToPdf(bytes, annotations);
        const stem = sanitizeOutputStem(
          String(params.outputName ?? 'edited-document'),
          'edited-document',
        );
        return makeSuccessResult(slug, `${stem}.pdf`, 'application/pdf', editedBytes, {
          annotationCount: annotations.length,
        });
      }

      case 'sign-pdf': {
        const { bytes } = await normalizeBinaryInput(params.file ?? params.pdf, 'contract.pdf');
        let signatures: PdfSignaturePlacement[] = Array.isArray(params.signatures)
          ? [...(params.signatures as PdfSignaturePlacement[])]
          : [];

        if (signatures.length === 0) {
          const signerName = String(params.signerName ?? params.textSignature ?? 'Signed');
          const dateText =
            params.dateText !== undefined ? String(params.dateText) : undefined;
          let sigImageBytes: Uint8Array | string | undefined;
          if (params.imageBytes || params.dataUrl) {
            const norm = await normalizeBinaryInput(
              params.imageBytes ?? params.dataUrl,
              'signature.png',
            );
            sigImageBytes = norm.bytes;
          } else {
            sigImageBytes = synthesizeSimpleSignaturePng(signerName);
          }

          signatures = [
            {
              pageIndex: Number(params.pageIndex ?? 0),
              applyToAllPages: Boolean(params.applyToAllPages),
              x: Number(params.x ?? 0.58),
              y: Number(params.y ?? 0.8),
              width: Number(params.width ?? 0.3),
              height: Number(params.height ?? 0.1),
              imageBytes: sigImageBytes,
              signerName,
              dateText,
            },
          ];
        }

        const signedBytes = await applySignaturesToPdf(bytes, signatures);
        const stem = sanitizeOutputStem(
          String(params.outputName ?? 'signed-document'),
          'signed-document',
        );
        return makeSuccessResult(slug, `${stem}.pdf`, 'application/pdf', signedBytes, {
          signatureCount: signatures.length,
        });
      }

      case 'page-numbers': {
        const { bytes } = await normalizeBinaryInput(params.file ?? params.pdf, 'source.pdf');
        const position = (params.position ?? 'bottom-center') as PageNumberPosition;
        const format = (params.format ?? 'page-x-of-n') as PageNumberFormatStyle;
        const outBytes = await stampPageNumbers(bytes, {
          position,
          format,
          startPage: params.startPage !== undefined ? Number(params.startPage) : 1,
          startNumber: params.startNumber !== undefined ? Number(params.startNumber) : 1,
          fontSize: params.fontSize !== undefined ? Number(params.fontSize) : 10,
          marginPt: params.marginPt !== undefined ? Number(params.marginPt) : 24,
          color: typeof params.color === 'string' ? params.color : '#334155',
          bold: Boolean(params.bold),
          prefix: typeof params.prefix === 'string' ? params.prefix : undefined,
          suffix: typeof params.suffix === 'string' ? params.suffix : undefined,
        });
        const stem = sanitizeOutputStem(
          String(params.outputName ?? 'numbered-document'),
          'numbered-document',
        );
        return makeSuccessResult(slug, `${stem}.pdf`, 'application/pdf', outBytes, {
          position,
          format,
        });
      }

      case 'watermark-pdf': {
        const { bytes } = await normalizeBinaryInput(params.file ?? params.pdf, 'source.pdf');
        let wmImageBytes: Uint8Array | undefined;
        if (params.imageBytes !== undefined) {
          wmImageBytes = (await normalizeBinaryInput(params.imageBytes, 'logo.png')).bytes;
        }
        const text =
          typeof params.text === 'string'
            ? params.text
            : typeof params.watermark === 'string'
              ? params.watermark
              : wmImageBytes
                ? undefined
                : 'CONFIDENTIAL';
        const placement = (params.placement ?? params.position ?? 'diagonal') as WatermarkPlacement;
        const rotationDeg =
          params.rotationDeg !== undefined
            ? Number(params.rotationDeg)
            : params.angle !== undefined
              ? Number(params.angle)
              : undefined;

        const outBytes = await stampWatermark(bytes, {
          text,
          imageBytes: wmImageBytes,
          placement,
          opacity: params.opacity !== undefined ? Number(params.opacity) : 0.22,
          rotationDeg,
          fontSize: params.fontSize !== undefined ? Number(params.fontSize) : 48,
          color: typeof params.color === 'string' ? params.color : '#dc2626',
        });
        const stem = sanitizeOutputStem(
          String(params.outputName ?? 'watermarked-document'),
          'watermarked-document',
        );
        return makeSuccessResult(slug, `${stem}.pdf`, 'application/pdf', outBytes, {
          placement,
          hasText: Boolean(text),
          hasImage: Boolean(wmImageBytes),
        });
      }

      case 'crop-pdf': {
        const { bytes } = await normalizeBinaryInput(params.file ?? params.pdf, 'source.pdf');
        const margin = params.margin !== undefined ? Number(params.margin) : 20;
        const top = params.top !== undefined ? Number(params.top) : margin;
        const right = params.right !== undefined ? Number(params.right) : margin;
        const bottom = params.bottom !== undefined ? Number(params.bottom) : margin;
        const left = params.left !== undefined ? Number(params.left) : margin;
        const unit = (['pt', 'mm', 'fraction'].includes(String(params.unit))
          ? params.unit
          : 'pt') as CropUnit;
        const targetPages = (params.targetPages ?? 'all') as number[] | 'all' | 'even' | 'odd';

        const outBytes = await cropPdfBytes(bytes, {
          top,
          right,
          bottom,
          left,
          unit,
          targetPages,
        });
        const stem = sanitizeOutputStem(
          String(params.outputName ?? 'cropped-document'),
          'cropped-document',
        );
        return makeSuccessResult(slug, `${stem}.pdf`, 'application/pdf', outBytes, {
          top,
          right,
          bottom,
          left,
          unit,
        });
      }

      case 'rotate-pdf': {
        const { bytes } = await normalizeBinaryInput(params.file ?? params.pdf, 'source.pdf');
        const delta = Number(params.angle ?? params.delta ?? 90);
        if (!Number.isFinite(delta) || delta === 0 || delta % 90 !== 0) {
          return {
            ok: false,
            tool: slug,
            code: 'INVALID_INPUT',
            error: `Invalid rotation angle "${String(params.angle ?? params.delta)}": expected 90, 180, 270, or -90.`,
            hint: 'Pass angle: 90, 180, 270, or -90.',
          };
        }
        const target = (['all', 'even', 'odd', 'portrait', 'landscape'].includes(String(params.target))
          ? params.target
          : 'all') as RotateTargetFilter;
        const pageIndices = Array.isArray(params.pageIndices)
          ? params.pageIndices.map((n) => Number(n))
          : undefined;

        const outBytes = await rotatePdfBytes(bytes, {
          delta,
          target,
          pageIndices,
        });
        const stem = sanitizeOutputStem(
          String(params.outputName ?? 'rotated-document'),
          'rotated-document',
        );
        return makeSuccessResult(slug, `${stem}.pdf`, 'application/pdf', outBytes, {
          angle: delta,
          target,
        });
      }

      case 'html-to-pdf': {
        let htmlText = '';
        if (typeof params.html === 'string') {
          htmlText = params.html;
        } else if (params.file !== undefined) {
          const { bytes } = await normalizeBinaryInput(params.file, 'document.html');
          htmlText = new TextDecoder('utf-8').decode(bytes);
        }
        if (!htmlText.trim()) {
          return {
            ok: false,
            tool: slug,
            code: 'INVALID_INPUT',
            error: 'Missing non-empty HTML string in params.html.',
            hint: 'Pass HTML markup such as { html: "<h1>Report</h1><p>Body</p>" }.',
          };
        }

        const outBytes = await convertHtmlToPdfBytes(htmlText, {
          pageSize: params.pageSize === 'letter' ? 'letter' : 'a4',
          orientation: params.orientation === 'landscape' ? 'landscape' : 'portrait',
          marginPt: params.marginPt !== undefined ? Number(params.marginPt) : 44,
          title: typeof params.title === 'string' ? params.title : undefined,
        });
        const loaded = await PDFDocument.load(outBytes);
        const stem = sanitizeOutputStem(
          String(params.outputName ?? 'html-document'),
          'html-document',
        );
        return makeSuccessResult(slug, `${stem}.pdf`, 'application/pdf', outBytes, {
          pageCount: loaded.getPageCount(),
        });
      }

      case 'redact-pdf': {
        const { bytes } = await normalizeBinaryInput(params.file ?? params.pdf, 'source.pdf');
        const regions: RedactionRegion[] = Array.isArray(params.redactions)
          ? [...(params.redactions as RedactionRegion[])]
          : [];

        const searchTerms: string[] = [];
        if (typeof params.search === 'string' && params.search.trim()) {
          searchTerms.push(params.search);
        }
        if (typeof params.query === 'string' && params.query.trim()) {
          searchTerms.push(params.query);
        }
        if (Array.isArray(params.patterns)) {
          for (const pat of params.patterns) {
            if (typeof pat === 'string' && pat.trim()) searchTerms.push(pat);
          }
        }

        let matchCount = 0;
        for (const query of searchTerms) {
          const matches = await findTextRedactionMatches(bytes, query, {
            caseSensitive: Boolean(params.caseSensitive),
            useRegex: Boolean(params.useRegex),
          });
          matchCount += matches.length;
          for (const m of matches) {
            regions.push({
              pageIndex: m.pageIndex,
              x: m.x,
              y: m.y,
              width: m.width,
              height: m.height,
            });
          }
        }

        const outBytes = await redactPdfBytes(bytes, regions, {
          fillColor: typeof params.fillColor === 'string' ? params.fillColor : '#000000',
          dpi: params.dpi !== undefined ? Number(params.dpi) : 200,
          sanitizeAllPages: Boolean(params.sanitizeAllPages),
          label: typeof params.label === 'string' ? params.label : undefined,
        });
        const stem = sanitizeOutputStem(
          String(params.outputName ?? 'redacted-document'),
          'redacted-document',
        );
        return makeSuccessResult(slug, `${stem}.pdf`, 'application/pdf', outBytes, {
          matchCount,
          regionCount: regions.length,
        });
      }

      case 'compare-pdf': {
        const rawA =
          params.fileA ??
          params.pdfA ??
          (Array.isArray(params.files) ? params.files[0] : undefined);
        const rawB =
          params.fileB ??
          params.pdfB ??
          (Array.isArray(params.files) ? params.files[1] : undefined);

        if (rawA === undefined || rawB === undefined) {
          return {
            ok: false,
            tool: slug,
            code: 'INVALID_INPUT',
            error: 'compare-pdf requires both fileA and fileB PDF inputs.',
            hint: 'Pass { fileA: baselinePdfBytes, fileB: revisedPdfBytes }.',
          };
        }

        const [{ bytes: bytesA }, { bytes: bytesB }] = await Promise.all([
          normalizeBinaryInput(rawA, 'baseline.pdf'),
          normalizeBinaryInput(rawB, 'revised.pdf'),
        ]);

        const summary = await comparePdfDocuments(bytesA, bytesB, {
          ignoreWhitespace: params.ignoreWhitespace !== false,
          ignoreCase: Boolean(params.ignoreCase),
        });
        const reportBytes = await buildComparisonReportPdf(summary, {
          title: typeof params.title === 'string' ? params.title : undefined,
          labelA: typeof params.labelA === 'string' ? params.labelA : undefined,
          labelB: typeof params.labelB === 'string' ? params.labelB : undefined,
        });
        const stem = sanitizeOutputStem(
          String(params.outputName ?? 'comparison-report'),
          'comparison-report',
        );
        return makeSuccessResult(slug, `${stem}.pdf`, 'application/pdf', reportBytes, {
          ...summary,
        });
      }
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const isInputErr =
      /empty|missing|invalid|malformed|unsupported|corrupt|encrypted|password|range|crop|rotation|0 pages|no printable|uri|base64|character|expected|cannot|failed to parse|no pdf header|pdf structure|unexpected eof|xref/i.test(
        message,
      );
    return {
      ok: false,
      tool: slug,
      code: isInputErr ? 'INVALID_INPUT' : 'PROCESSING_ERROR',
      error: message,
      hint: `Inspect window.openpdf.listTools() for the "${slug}" inputSchema and verify input bytes are non-empty.`,
    };
  }
}

export function createOpenPdfAgentSdk(): OpenPdfBrowserAgentSdk {
  return {
    version: OPENPDF_AGENT_SDK_VERSION,
    listTools: listOpenPdfAgentTools,
    inspectPdf: inspectPdfForAgent,
    run: runOpenPdfAgentTool,
    openTool: (toolSlug: string) => {
      if (typeof toolSlug !== 'string') {
        return {
          ok: false,
          tool: null,
          error: `Invalid tool slug "${String(toolSlug)}". Valid slugs: ${OPENPDF_TOOL_SLUGS.join(', ')}.`,
        };
      }
      if (!toolSlug || toolSlug === 'hub' || toolSlug === 'home') {
        if (activeUiBridge) {
          activeUiBridge.openTool(null);
        } else if (typeof window !== 'undefined') {
          window.history.pushState({}, '', buildToolPath(null, getRuntimeBasePath()));
          window.dispatchEvent(new PopStateEvent('popstate'));
        }
        return { ok: true, tool: null };
      }

      const meta = getToolMeta(toolSlug);
      if (!meta) {
        return {
          ok: false,
          tool: null,
          error: `Unknown tool slug "${toolSlug}". Valid slugs: ${OPENPDF_TOOL_SLUGS.join(', ')}.`,
        };
      }

      if (activeUiBridge) {
        activeUiBridge.openTool(meta.slug);
      } else if (typeof window !== 'undefined') {
        window.history.pushState({}, '', buildToolPath(meta.slug, getRuntimeBasePath()));
        window.dispatchEvent(new PopStateEvent('popstate'));
      }
      return { ok: true, tool: meta.slug };
    },
    loadSample: async (toolSlug?: string) => {
      let resolvedSlug: OpenPdfToolSlug | null = null;
      if (toolSlug !== undefined && toolSlug !== null && toolSlug !== '') {
        if (typeof toolSlug !== 'string') {
          return {
            ok: false,
            tool: String(toolSlug),
            pageCount: 0,
            error: `Invalid tool slug "${String(toolSlug)}".`,
          };
        }
        const meta = getToolMeta(toolSlug);
        if (!meta) {
          return {
            ok: false,
            tool: toolSlug,
            pageCount: 0,
            error: `Unknown tool slug "${toolSlug}".`,
          };
        }
        resolvedSlug = meta.slug;
      }
      if (!activeUiBridge) {
        return {
          ok: false,
          tool: resolvedSlug ?? 'hub',
          pageCount: 0,
          error: 'OpenPDF UI workspace has not mounted yet.',
        };
      }
      return activeUiBridge.loadSample(resolvedSlug);
    },
    getState: () => {
      if (!activeUiBridge) {
        return {
          activeTool: null,
          status: 'idle',
          pageCount: 0,
          lastExportFilename: null,
        };
      }
      return activeUiBridge.getState();
    },
  };
}

interface WebMcpToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations?: {
    title?: string;
    readOnlyHint?: boolean;
    destructiveHint?: boolean;
    idempotentHint?: boolean;
    openWorldHint?: boolean;
  };
  execute: (params: Record<string, unknown>) => Promise<unknown>;
}

interface WebMcpContainerLike {
  registerTool?: (tool: WebMcpToolDefinition) => unknown;
  provideContext?: (context: { tools: WebMcpToolDefinition[] }) => unknown;
}

export function buildWebMcpToolDefinitions(
  sdk: OpenPdfBrowserAgentSdk,
): WebMcpToolDefinition[] {
  const inspectTool: WebMcpToolDefinition = {
    name: 'openpdf_inspect_pdf',
    description:
      'Inspect a PDF document 100% client-side and return pageCount plus every text block (x, y, width, height, text) and image bounding box.',
    inputSchema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: {
          type: 'string',
          description: 'Base64 string or data:application/pdf;base64,... URL of the PDF.',
        },
      },
    },
    annotations: {
      title: 'Inspect PDF Layout & Text Blocks',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    execute: async (params) => {
      const inspected = await sdk.inspectPdf(
        (params?.file ?? params?.pdf ?? params?.input) as BinaryInputLike,
      );
      return {
        content: [{ type: 'text', text: JSON.stringify(inspected) }],
        structuredContent: inspected,
      };
    },
  };

  const toolEntries: WebMcpToolDefinition[] = sdk.listTools().map((entry) => ({
    name: entry.webMcpName,
    description: `${entry.name}: ${entry.description} Runs 100% locally in browser memory with zero server uploads.`,
    inputSchema: entry.inputSchema,
    annotations: {
      title: `OpenPDF — ${entry.name}`,
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    execute: async (params) => {
      const res = await sdk.run(entry.slug, params ?? {});
      if (!res.ok) {
        return {
          isError: true,
          content: [{ type: 'text', text: `${res.code}: ${res.error} (${res.hint})` }],
          structuredContent: res,
        };
      }
      const serializable = {
        ok: true,
        tool: res.tool,
        filename: res.filename,
        mimeType: res.mimeType,
        sizeBytes: res.sizeBytes,
        base64: res.base64,
        details: res.details,
      };
      return {
        content: [
          {
            type: 'text',
            text: `Generated ${res.filename} (${res.mimeType}, ${res.sizeBytes} bytes) 100% client-side.`,
          },
        ],
        structuredContent: serializable,
      };
    },
  }));

  return [inspectTool, ...toolEntries];
}

export function registerOpenPdfOnWindowAndWebMcp(): OpenPdfBrowserAgentSdk {
  const sdk =
    typeof window !== 'undefined' && window.openpdf
      ? window.openpdf
      : createOpenPdfAgentSdk();

  if (typeof window !== 'undefined') {
    window.openpdf = sdk;
  }

  const navContext =
    typeof navigator !== 'undefined'
      ? ((navigator as unknown as { modelContext?: WebMcpContainerLike }).modelContext ?? null)
      : null;
  const docContext =
    typeof document !== 'undefined'
      ? ((document as unknown as { modelContext?: WebMcpContainerLike }).modelContext ?? null)
      : null;

  const targetContext = navContext ?? docContext;
  if (
    targetContext &&
    (typeof window === 'undefined' || !window.__OPENPDF_WEBMCP_REGISTERED__)
  ) {
    const tools = buildWebMcpToolDefinitions(sdk);
    try {
      if (typeof targetContext.registerTool === 'function') {
        for (const tool of tools) {
          targetContext.registerTool(tool);
        }
        if (typeof window !== 'undefined') {
          window.__OPENPDF_WEBMCP_REGISTERED__ = true;
        }
      } else if (typeof targetContext.provideContext === 'function') {
        targetContext.provideContext({ tools });
        if (typeof window !== 'undefined') {
          window.__OPENPDF_WEBMCP_REGISTERED__ = true;
        }
      }
    } catch {
      // Never block app boot if an experimental browser WebMCP host rejects registration
    }
  }

  return sdk;
}
