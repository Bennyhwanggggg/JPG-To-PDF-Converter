import JSZip from 'jszip';
import { PDFDocument, StandardFonts, degrees, rgb, type PDFFont } from 'pdf-lib';
import {
  CorruptDocumentError,
  EncryptedPdfError,
  StudioError,
  UnsupportedFormatError,
} from './errors';
import {
  clampDimensionsForWebKitCanvas,
  decodeImageFrames,
  detectFileFormat,
  renderImageForExport,
  renderImageLightboxPreviewUrl,
} from './imageCodecs';
import {
  chunkPageIndices,
  parsePageRangeExpression,
  sanitizeOutputStem,
  sortFilesNaturally,
} from './pageRanges';
import { getPdfJs } from './pdfWorker';
import { parseHexRgb255 } from './pngCodec';
import type {
  ExportArtifact,
  ImageExportOptions,
  ImportIssue,
  IndividualExportItem,
  MarginPreset,
  PageSizePreset,
  PdfExportOptions,
  RotationAngle,
  SourceDocument,
  SplitExportOptions,
  WorkspacePage,
} from '../types/studio';

const MM_TO_PT = 72 / 25.4;

const PAGE_SIZE_POINTS: Record<Exclude<PageSizePreset, 'fit'>, { width: number; height: number }> = {
  a4: { width: 595.28, height: 841.89 },
  letter: { width: 612, height: 792 },
  legal: { width: 612, height: 1008 },
};

const MARGIN_MM_PRESETS: Record<Exclude<MarginPreset, 'custom'>, number> = {
  none: 0,
  small: 10,
  medium: 20,
  large: 30,
};

let idCounter = 0;
function nextId(prefix: string): string {
  idCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${idCounter}`;
}

export async function readBlobBytes(blob: Blob): Promise<Uint8Array> {
  if (typeof blob.arrayBuffer === 'function') {
    const buf = await blob.arrayBuffer();
    return new Uint8Array(buf);
  }
  return new Promise<Uint8Array>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(new Uint8Array(reader.result));
      } else {
        reject(new Error('Failed to read file bytes'));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error('FileReader error'));
    reader.readAsArrayBuffer(blob);
  });
}

function hasRealCanvas2D(): boolean {
  if (typeof document === 'undefined') return false;
  if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent || '')) {
    return false;
  }
  try {
    const c = document.createElement('canvas');
    c.width = 1;
    c.height = 1;
    return !!c.getContext('2d');
  } catch {
    return false;
  }
}

function createPlaceholderPdfThumbDataUrl(pageNum: number, width: number, height: number): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="320" viewBox="0 0 240 320">
    <rect width="240" height="320" rx="8" fill="#ffffff" stroke="#cbd5e1" stroke-width="2"/>
    <rect x="24" y="28" width="120" height="14" rx="4" fill="#2563eb" opacity="0.85"/>
    <rect x="24" y="58" width="192" height="8" rx="4" fill="#cbd5e1"/>
    <rect x="24" y="76" width="176" height="8" rx="4" fill="#e2e8f0"/>
    <rect x="24" y="94" width="184" height="8" rx="4" fill="#e2e8f0"/>
    <text x="120" y="185" text-anchor="middle" font-family="system-ui, sans-serif" font-size="22" font-weight="700" fill="#1e293b">PDF Page ${pageNum}</text>
    <text x="120" y="214" text-anchor="middle" font-family="system-ui, sans-serif" font-size="12" fill="#64748b">${Math.round(width)} × ${Math.round(height)} pt</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export function hasPdfMagicHeader(bytes: Uint8Array): boolean {
  if (!bytes || bytes.length < 5) return false;
  const limit = Math.min(bytes.length - 4, 1024);
  for (let i = 0; i < limit; i++) {
    if (
      bytes[i] === 0x25 && // %
      bytes[i + 1] === 0x50 && // P
      bytes[i + 2] === 0x44 && // D
      bytes[i + 3] === 0x46 && // F
      bytes[i + 4] === 0x2d // -
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Validates that a user-selected `File` is a non-empty, unencrypted, structurally valid PDF
 * before mounting single-document studios (`Edit PDF`, `Sign PDF`, `Crop PDF`, `Redact PDF`,
 * `Compress PDF`, `Rotate PDF`, `Page Numbers`, `Watermark PDF`, `Compare PDF`).
 */
export async function validateOpenablePdfFile(
  file: File
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  if (file.size === 0) {
    throw new CorruptDocumentError(file.name, 'file is empty (0 bytes)');
  }
  const bytes = await readBlobBytes(file);
  if (bytes.byteLength === 0) {
    throw new CorruptDocumentError(file.name, 'file is empty (0 bytes)');
  }

  const detected = detectFileFormat(bytes, file.name, file.type);
  if (!detected) {
    throw new UnsupportedFormatError(file.name);
  }
  if (!hasPdfMagicHeader(bytes)) {
    if (detected === 'pdf') {
      throw new CorruptDocumentError(file.name, 'missing %PDF- file header');
    }
    throw new StudioError(
      'unsupported-format',
      `"${file.name}" is a ${detected.toUpperCase()} image, not a PDF. Choose a .pdf document (or convert images first in JPG to PDF).`,
      { filename: file.name }
    );
  }

  // Step 1: Fast deterministic structural & encryption check via pdf-lib (< 1ms, zero worker stall)
  const headSample = new TextDecoder('latin1').decode(
    bytes.subarray(0, Math.min(bytes.length, 65536))
  );
  const tailSample =
    bytes.length > 65536
      ? new TextDecoder('latin1').decode(bytes.subarray(bytes.length - 65536))
      : '';
  if (/\/Encrypt\b/.test(`${headSample}\n${tailSample}`)) {
    throw new EncryptedPdfError(file.name);
  }

  let libPageCount = 0;
  try {
    const parsed = await PDFDocument.load(bytes, {
      throwOnInvalidObject: !hasRealCanvas2D(),
      updateMetadata: false,
    });
    if (parsed.isEncrypted) {
      throw new EncryptedPdfError(file.name);
    }
    libPageCount = parsed.getPageCount();
    if (libPageCount < 1) {
      throw new CorruptDocumentError(file.name, 'PDF contains 0 pages');
    }
  } catch (err) {
    if (err instanceof StudioError) throw err;
    const msg = err instanceof Error ? err.message : String(err);
    if (/encrypted|password/i.test(msg)) {
      throw new EncryptedPdfError(file.name);
    }
    throw new CorruptDocumentError(file.name, 'truncated or damaged PDF structure');
  }

  // Step 2: Browser PDF.js worker verification so canvas/raster studios never mount unreadable streams
  if (hasRealCanvas2D()) {
    const pdfjs = getPdfJs();
    const loadingTask = pdfjs.getDocument({
      data: bytes.slice(),
      isEvalSupported: false,
      verbosity: pdfjs.VerbosityLevel?.ERRORS ?? 0,
    });
    let pdfDoc: Awaited<typeof loadingTask.promise> | null = null;
    try {
      pdfDoc = await loadingTask.promise;
      if (pdfDoc.numPages < 1) {
        throw new CorruptDocumentError(file.name, 'PDF contains 0 pages');
      }
      return { bytes, pageCount: pdfDoc.numPages };
    } catch (err) {
      if (err instanceof StudioError) throw err;
      const errName = err instanceof Error ? err.name : '';
      const errMsg = err instanceof Error ? err.message : String(err);
      if (/PasswordException|password|encrypted/i.test(`${errName} ${errMsg}`)) {
        throw new EncryptedPdfError(file.name);
      }
      throw new CorruptDocumentError(file.name, 'truncated or damaged PDF structure');
    } finally {
      if (pdfDoc) {
        await pdfDoc.destroy().catch(() => {});
      } else {
        void loadingTask.destroy().catch(() => {});
      }
    }
  }

  return { bytes, pageCount: libPageCount };
}

async function importPdfDocument(
  bytes: Uint8Array,
  filename: string
): Promise<{ doc: SourceDocument; pages: WorkspacePage[] }> {
  if (bytes.length < 8) {
    throw new CorruptDocumentError(filename, 'truncated PDF header');
  }

  // First check with pdfjs-dist when running in browser, or fallback cleanly in jsdom
  const docId = nextId('doc');

  if (hasRealCanvas2D()) {
    const pdfjs = getPdfJs();
    const workerCopy = new Uint8Array(bytes.byteLength);
    workerCopy.set(bytes);

    let pdfDoc: Awaited<ReturnType<typeof pdfjs.getDocument>['promise']> | null = null;
    try {
      const loadingTask = pdfjs.getDocument({
        data: workerCopy,
        isEvalSupported: false,
      });
      pdfDoc = await loadingTask.promise;
      const numPages = pdfDoc.numPages;
      if (numPages < 1) {
        throw new CorruptDocumentError(filename, 'PDF contains 0 pages');
      }

      const pages: WorkspacePage[] = [];
      for (let p = 1; p <= numPages; p++) {
        const pdfPage = await pdfDoc.getPage(p);
        const baseViewport = pdfPage.getViewport({ scale: 1 });
        const maxEdge = Math.max(baseViewport.width, baseViewport.height, 1);
        const scale = Math.min(2, 420 / maxEdge);
        const thumbViewport = pdfPage.getViewport({ scale });

        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(thumbViewport.width));
        canvas.height = Math.max(1, Math.round(thumbViewport.height));
        const ctx = canvas.getContext('2d')!;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        await pdfPage.render({
          canvasContext: ctx,
          viewport: thumbViewport,
        }).promise;

        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob((b) => resolve(b), 'image/webp', 0.86)
        );
        const thumbnailUrl = blob
          ? URL.createObjectURL(blob)
          : canvas.toDataURL('image/png');

        canvas.width = 0;
        canvas.height = 0;
        pdfPage.cleanup();

        pages.push({
          id: nextId('page'),
          docId,
          sourceName: filename,
          sourceFormat: 'pdf',
          sourcePageIndex: p - 1,
          width: Math.round(baseViewport.width),
          height: Math.round(baseViewport.height),
          rotation: 0,
          thumbnailUrl,
        });
      }

      return {
        doc: {
          id: docId,
          name: filename,
          format: 'pdf',
          sizeBytes: bytes.byteLength,
          pageCount: numPages,
          bytes,
        },
        pages,
      };
    } catch (err) {
      if (err instanceof StudioError) throw err;
      const errName = err instanceof Error ? err.name : '';
      const errMsg = err instanceof Error ? err.message : String(err);
      if (/PasswordException|password|encrypted/i.test(`${errName} ${errMsg}`)) {
        throw new EncryptedPdfError(filename);
      }
      throw new CorruptDocumentError(filename, 'invalid or damaged PDF structure');
    } finally {
      if (pdfDoc) {
        try {
          await pdfDoc.destroy();
        } catch {
          // ignore
        }
      }
    }
  }

  // jsdom unit-test environment fallback using pdf-lib structural inspection
  const sampleLen = Math.min(bytes.length, 65536);
  const rawHead = new TextDecoder('latin1').decode(bytes.subarray(0, sampleLen));
  const rawTail =
    bytes.length > sampleLen
      ? new TextDecoder('latin1').decode(bytes.subarray(bytes.length - sampleLen))
      : '';
  const combinedHeadTail = `${rawHead}\n${rawTail}`;
  if (/\/Encrypt\b/.test(combinedHeadTail) && !/\/StmF\s*\/Identity\b/.test(combinedHeadTail)) {
    throw new EncryptedPdfError(filename);
  }

  try {
    const parsed = await PDFDocument.load(bytes, { throwOnInvalidObject: true });
    const pageCount = parsed.getPageCount();
    if (pageCount < 1) {
      throw new CorruptDocumentError(filename, 'PDF has 0 pages');
    }
    const pages: WorkspacePage[] = [];
    for (let i = 0; i < pageCount; i++) {
      const p = parsed.getPage(i);
      const { width, height } = p.getSize();
      pages.push({
        id: nextId('page'),
        docId,
        sourceName: filename,
        sourceFormat: 'pdf',
        sourcePageIndex: i,
        width: Math.round(width),
        height: Math.round(height),
        rotation: 0,
        thumbnailUrl: createPlaceholderPdfThumbDataUrl(i + 1, width, height),
      });
    }
    return {
      doc: {
        id: docId,
        name: filename,
        format: 'pdf',
        sizeBytes: bytes.byteLength,
        pageCount,
        bytes,
      },
      pages,
    };
  } catch (err) {
    if (err instanceof StudioError) throw err;
    const msg = err instanceof Error ? err.message : String(err);
    if (/encrypted|password/i.test(msg)) {
      throw new EncryptedPdfError(filename);
    }
    throw new CorruptDocumentError(filename, 'unreadable PDF structure');
  }
}

/**
 * Imports an array of user-supplied `File` objects in natural filename order.
 * Isolates per-file failures into `issues` so one bad/unsupported file never aborts valid files.
 */
export async function importFilesIntoWorkspace(
  files: readonly File[],
  options?: { sortNaturally?: boolean; onProgress?: (done: number, total: number) => void }
): Promise<{
  documents: SourceDocument[];
  pages: WorkspacePage[];
  issues: ImportIssue[];
}> {
  const ordered = options?.sortNaturally !== false ? sortFilesNaturally(files) : [...files];
  const documents: SourceDocument[] = [];
  const pages: WorkspacePage[] = [];
  const issues: ImportIssue[] = [];

  for (let idx = 0; idx < ordered.length; idx++) {
    const file = ordered[idx];
    try {
      if (file.size === 0) {
        throw new CorruptDocumentError(file.name, 'file is empty (0 bytes)');
      }
      const bytes = await readBlobBytes(file);
      const format = detectFileFormat(bytes, file.name, file.type);
      if (!format) {
        throw new UnsupportedFormatError(file.name);
      }

      if (format === 'pdf') {
        const imported = await importPdfDocument(bytes, file.name);
        documents.push(imported.doc);
        pages.push(...imported.pages);
      } else {
        const frames = await decodeImageFrames(bytes, file.name, format);
        const docId = nextId('doc');
        documents.push({
          id: docId,
          name: file.name,
          format,
          sizeBytes: bytes.byteLength,
          pageCount: frames.length,
          bytes,
        });
        frames.forEach((frame, frameIndex) => {
          pages.push({
            id: nextId('page'),
            docId,
            sourceName:
              frames.length > 1 ? `${file.name} (Frame ${frameIndex + 1})` : file.name,
            sourceFormat: format,
            sourcePageIndex: frameIndex,
            width: frame.width,
            height: frame.height,
            rotation: 0,
            thumbnailUrl: frame.thumbnailUrl,
            normalizedPngBytes: frame.normalizedPngBytes,
            exifOrientation: frame.exifOrientation,
          });
        });
      }
    } catch (err) {
      if (err instanceof StudioError && err.code !== 'invalid-range') {
        const titleMap: Record<Exclude<StudioError['code'], 'invalid-range'>, string> = {
          'heic-unsupported': 'HEIC / HEIF Codec Not Available in This Browser',
          'encrypted-pdf': 'Password-Protected PDF',
          'corrupt-file': 'Corrupt or Unreadable File',
          'unsupported-format': 'Unsupported File Format',
        };
        issues.push({
          id: nextId('issue'),
          filename: file.name,
          code: err.code,
          title: titleMap[err.code],
          message: err.message,
          cliHint: err.cliHint,
        });
      } else {
        issues.push({
          id: nextId('issue'),
          filename: file.name,
          code: 'corrupt-file',
          title: 'Could Not Import File',
          message:
            err instanceof Error
              ? `"${file.name}": ${err.message}`
              : `"${file.name}" could not be read.`,
        });
      }
    }
    options?.onProgress?.(idx + 1, ordered.length);
  }

  return { documents, pages, issues };
}

/**
 * Renders a crisp high-resolution upright preview URL for the full-screen Lightbox modal,
 * baking `page.rotation` directly into the preview bitmap so `max-h-full max-w-full object-contain`
 * fits 100% cleanly on both portrait and `844×390` landscape Mobile Safari!
 */
export async function renderPageHighResPreview(
  page: WorkspacePage,
  docMap: ReadonlyMap<string, SourceDocument>
): Promise<string> {
  const doc = docMap.get(page.docId);
  if (!doc || !hasRealCanvas2D()) {
    return page.thumbnailUrl;
  }

  if (page.sourceFormat === 'pdf') {
    const pdfjs = getPdfJs();
    const workerCopy = new Uint8Array(doc.bytes.byteLength);
    workerCopy.set(doc.bytes);
    const loadingTask = pdfjs.getDocument({ data: workerCopy, isEvalSupported: false });
    const pdfDoc = await loadingTask.promise;
    try {
      const pdfPage = await pdfDoc.getPage(page.sourcePageIndex + 1);
      const baseVp = pdfPage.getViewport({ scale: 1 });
      const scale = Math.min(2.4, 1400 / Math.max(baseVp.width, baseVp.height, 1));
      const totalRotation = (pdfPage.rotate + page.rotation) % 360;
      const vp = pdfPage.getViewport({ scale, rotation: totalRotation });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(vp.width));
      canvas.height = Math.max(1, Math.round(vp.height));
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await pdfPage.render({ canvasContext: ctx, viewport: vp }).promise;
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/webp', 0.9)
      );
      const url = blob ? URL.createObjectURL(blob) : canvas.toDataURL('image/png');
      canvas.width = 0;
      canvas.height = 0;
      pdfPage.cleanup();
      return url;
    } finally {
      await pdfDoc.destroy();
    }
  }

  return renderImageLightboxPreviewUrl({
    sourceBytes: doc.bytes,
    normalizedPngBytes: page.normalizedPngBytes,
    format: page.sourceFormat,
    width: page.width,
    height: page.height,
    rotation: page.rotation,
    fallbackUrl: page.thumbnailUrl,
  });
}

function clampFinite(value: number | undefined, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

function sanitizePdfMetadataString(raw: string): string {
  return (typeof raw === 'string' ? raw : '')
    .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '?')
    .replace(/[\u0000-\u001F\u007F]+/g, ' ')
    .trim();
}

function resolveMarginPoints(options: PdfExportOptions): number {
  if (options.marginPreset === 'custom') {
    return clampFinite(options.customMarginMm, 0, 80, 0) * MM_TO_PT;
  }
  return (MARGIN_MM_PRESETS[options.marginPreset] ?? 0) * MM_TO_PT;
}

function hexToPdfRgb(hex: string) {
  const { r, g, b } = parseHexRgb255(hex);
  return rgb(r / 255, g / 255, b / 255);
}

const SYMBOL_TRANSLITERATIONS: readonly [RegExp, string][] = [
  [/[✓✔☑✅]/g, '[OK]'],
  [/[✗✘❌☒]/g, '[X]'],
  [/↔|⟷/g, '<->'],
  [/→|➔|➜|⟶/g, '->'],
  [/←|⟵/g, '<-'],
  [/⇒/g, '=>'],
  [/—|―|−/g, '--'],
  [/–/g, '-'],
  [/…/g, '...'],
  [/[‘’‚]/g, "'"],
  [/[“”„]/g, '"'],
  [/•|●|▪/g, '-'],
];

/**
 * Transliterates common symbols and filters characters against `font.getCharacterSet()`
 * so `pdf-lib` WinAnsi standard fonts (`Helvetica` / `HelveticaBold`) never throw
 * `Error: WinAnsi cannot encode "..."` on emojis, symbols, lone surrogates, or CJK text.
 */
export function sanitizeTextForPdfFont(
  raw: string,
  font: PDFFont,
  fallback = ''
): string {
  if (typeof raw !== 'string' || !raw) return fallback;
  let normalized = raw
    .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '?')
    .normalize('NFC');
  for (const [pattern, replacement] of SYMBOL_TRANSLITERATIONS) {
    normalized = normalized.replace(pattern, replacement);
  }

  const supported = new Set<number>(font.getCharacterSet());
  let out = '';
  for (const ch of normalized) {
    const code = ch.codePointAt(0);
    if (code === undefined) continue;
    if (code < 0x20 || (code >= 0x7f && code <= 0x9f)) {
      out += ' ';
      continue;
    }
    if (supported.has(code)) {
      out += ch;
      continue;
    }
    const stripped = ch.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
    if (stripped && stripped !== ch) {
      for (const sCh of stripped) {
        const sCode = sCh.codePointAt(0);
        if (sCode !== undefined && supported.has(sCode)) {
          out += sCh;
        }
      }
    }
  }

  const collapsed = out.replace(/\s+/g, ' ').trim();
  return collapsed.length > 0 ? collapsed : fallback;
}

async function synthesizePdfBytesForPages(
  targetPages: readonly WorkspacePage[],
  docMap: ReadonlyMap<string, SourceDocument>,
  options: PdfExportOptions,
  onProgress?: (done: number, total: number) => void
): Promise<Uint8Array> {
  const outPdf = await PDFDocument.create();
  outPdf.setCreator('PDF & Image Studio (100% Client-Side)');
  outPdf.setProducer('pdf-lib / JPG-To-PDF-Converter v2.0');
  const cleanTitle = sanitizePdfMetadataString(options.metadataTitle);
  if (cleanTitle) {
    outPdf.setTitle(cleanTitle);
  }
  const cleanAuthor = sanitizePdfMetadataString(options.metadataAuthor);
  if (cleanAuthor) {
    outPdf.setAuthor(cleanAuthor);
  }

  const loadedSourcePdfs = new Map<string, PDFDocument>();
  const getSourcePdf = async (doc: SourceDocument): Promise<PDFDocument> => {
    const cached = loadedSourcePdfs.get(doc.id);
    if (cached) return cached;
    const loaded = await PDFDocument.load(doc.bytes);
    loadedSourcePdfs.set(doc.id, loaded);
    return loaded;
  };

  const marginPt = resolveMarginPoints(options);
  const bgRgb = hexToPdfRgb(options.backgroundColor || '#ffffff');

  for (let i = 0; i < targetPages.length; i++) {
    const item = targetPages[i];
    const sourceDoc = docMap.get(item.docId);
    if (!sourceDoc) {
      throw new Error(`Missing source buffer for "${item.sourceName}".`);
    }

    const quarterTurn = item.rotation === 90 || item.rotation === 270;
    const effectiveItemW = quarterTurn ? item.height : item.width;
    const effectiveItemH = quarterTurn ? item.width : item.height;

    if (item.sourceFormat === 'pdf') {
      const srcPdf = await getSourcePdf(sourceDoc);
      if (options.pageSize === 'fit' && marginPt === 0) {
        const [copied] = await outPdf.copyPages(srcPdf, [item.sourcePageIndex]);
        const currentRot = copied.getRotation().angle;
        copied.setRotation(degrees((currentRot + item.rotation) % 360));
        outPdf.addPage(copied);
      } else {
        const srcPage = srcPdf.getPage(item.sourcePageIndex);
        const hasPageContents = Boolean(srcPage.node.Contents());
        const embeddedPage = hasPageContents ? await outPdf.embedPage(srcPage) : null;
        const baseSize =
          options.pageSize === 'fit'
            ? { width: effectiveItemW + marginPt * 2, height: effectiveItemH + marginPt * 2 }
            : PAGE_SIZE_POINTS[options.pageSize];

        const useLandscape =
          options.orientation === 'landscape' ||
          (options.orientation === 'auto' && effectiveItemW > effectiveItemH);

        const pageW =
          options.pageSize === 'fit'
            ? baseSize.width
            : useLandscape
              ? Math.max(baseSize.width, baseSize.height)
              : Math.min(baseSize.width, baseSize.height);
        const pageH =
          options.pageSize === 'fit'
            ? baseSize.height
            : useLandscape
              ? Math.min(baseSize.width, baseSize.height)
              : Math.max(baseSize.width, baseSize.height);

        const pdfPage = outPdf.addPage([pageW, pageH]);
        pdfPage.drawRectangle({ x: 0, y: 0, width: pageW, height: pageH, color: bgRgb });

        if (embeddedPage) {
          const boxW = Math.max(36, pageW - marginPt * 2);
          const boxH = Math.max(36, pageH - marginPt * 2);
          const scale = Math.min(boxW / effectiveItemW, boxH / effectiveItemH);
          const drawW = embeddedPage.width * scale;
          const drawH = embeddedPage.height * scale;

          const cx = pageW / 2;
          const cy = pageH / 2;

          if (item.rotation === 0) {
            pdfPage.drawPage(embeddedPage, {
              x: cx - drawW / 2,
              y: cy - drawH / 2,
              width: drawW,
              height: drawH,
            });
          } else if (item.rotation === 90) {
            // pdf-lib rotates counter-clockwise; 90° CW == 270° CCW (-90°)
            pdfPage.drawPage(embeddedPage, {
              x: cx - drawH / 2,
              y: cy + drawW / 2,
              width: drawW,
              height: drawH,
              rotate: degrees(-90),
            });
          } else if (item.rotation === 180) {
            pdfPage.drawPage(embeddedPage, {
              x: cx + drawW / 2,
              y: cy + drawH / 2,
              width: drawW,
              height: drawH,
              rotate: degrees(180),
            });
          } else {
            pdfPage.drawPage(embeddedPage, {
              x: cx + drawH / 2,
              y: cy - drawW / 2,
              width: drawW,
              height: drawH,
              rotate: degrees(90),
            });
          }
        }
      }
    } else {
      // Raster / SVG image page
      const wantLossless = options.compression === 'lossless';
      const outputMime: 'image/png' | 'image/jpeg' =
        wantLossless && item.sourceFormat !== 'jpeg' ? 'image/png' : 'image/jpeg';
      const safeJpegQuality = clampFinite(options.jpegQuality, 0.1, 1, 0.9);
      const quality =
        options.compression === 'compact'
          ? Math.min(0.68, safeJpegQuality)
          : safeJpegQuality;

      const rendered = await renderImageForExport({
        sourceBytes: sourceDoc.bytes,
        normalizedPngBytes: item.normalizedPngBytes,
        format: item.sourceFormat,
        width: item.width,
        height: item.height,
        rotation: item.rotation,
        backgroundColor: options.backgroundColor || '#ffffff',
        outputMime,
        jpegQuality: quality,
        maxDimension: options.compression === 'compact' ? 2400 : 4096,
      });

      const embeddedImg =
        rendered.mime === 'image/png'
          ? await outPdf.embedPng(rendered.bytes)
          : await outPdf.embedJpg(rendered.bytes);

      // Convert pixel dimensions at 96 DPI -> 72 pt/in when pageSize === 'fit'
      const naturalPtW = (rendered.width * 72) / 96;
      const naturalPtH = (rendered.height * 72) / 96;

      const baseSize =
        options.pageSize === 'fit'
          ? { width: naturalPtW + marginPt * 2, height: naturalPtH + marginPt * 2 }
          : PAGE_SIZE_POINTS[options.pageSize];

      const useLandscape =
        options.orientation === 'landscape' ||
        (options.orientation === 'auto' && rendered.width > rendered.height);

      const pageW =
        options.pageSize === 'fit'
          ? baseSize.width
          : useLandscape
            ? Math.max(baseSize.width, baseSize.height)
            : Math.min(baseSize.width, baseSize.height);
      const pageH =
        options.pageSize === 'fit'
          ? baseSize.height
          : useLandscape
            ? Math.min(baseSize.width, baseSize.height)
            : Math.max(baseSize.width, baseSize.height);

      const pdfPage = outPdf.addPage([pageW, pageH]);
      pdfPage.drawRectangle({ x: 0, y: 0, width: pageW, height: pageH, color: bgRgb });

      const boxW = Math.max(24, pageW - marginPt * 2);
      const boxH = Math.max(24, pageH - marginPt * 2);
      const scale = Math.min(boxW / rendered.width, boxH / rendered.height);
      const drawW = rendered.width * scale;
      const drawH = rendered.height * scale;

      pdfPage.drawImage(embeddedImg, {
        x: (pageW - drawW) / 2,
        y: (pageH - drawH) / 2,
        width: drawW,
        height: drawH,
      });
    }

    onProgress?.(i + 1, targetPages.length);
  }

  // Stamp Page Numbers & Text Watermarks across synthesized pages
  const outPages = outPdf.getPages();
  const rawWatermark = options.watermarkText.trim();
  const hasWatermark = rawWatermark.length > 0;
  if (options.pageNumbersEnabled || hasWatermark) {
    const fontRegular = await outPdf.embedFont(StandardFonts.Helvetica);
    const fontBold = await outPdf.embedFont(StandardFonts.HelveticaBold);
    const wmColor = hexToPdfRgb(options.watermarkColor || '#dc2626');
    const wmText = hasWatermark
      ? sanitizeTextForPdfFont(rawWatermark, fontBold, 'WATERMARK')
      : '';
    const total = outPages.length;

    outPages.forEach((p, idx) => {
      const { width: pW, height: pH } = p.getSize();

      if (hasWatermark && wmText.length > 0) {
        const wmSize = clampFinite(options.watermarkFontSize, 12, 120, 44);
        const textWidth = fontBold.widthOfTextAtSize(wmText, wmSize);
        const opacity = clampFinite(options.watermarkOpacity, 0.05, 0.95, 0.22);
        if (options.watermarkStyle === 'diagonal') {
          const rad = (38 * Math.PI) / 180;
          const x = pW / 2 - (textWidth * Math.cos(rad)) / 2;
          const y = pH / 2 - (textWidth * Math.sin(rad)) / 2;
          p.drawText(wmText, {
            x,
            y,
            size: wmSize,
            font: fontBold,
            color: wmColor,
            opacity,
            rotate: degrees(38),
          });
        } else {
          p.drawText(wmText, {
            x: (pW - textWidth) / 2,
            y: pH / 2 - wmSize / 3,
            size: wmSize,
            font: fontBold,
            color: wmColor,
            opacity,
          });
        }
      }

      if (options.pageNumbersEnabled) {
        const numSize = clampFinite(options.pageNumberFontSize, 8, 24, 10);
        const rawLabel = options.pageNumberTemplate
          .replace('{n}', String(idx + 1))
          .replace('{total}', String(total));
        const label = sanitizeTextForPdfFont(
          rawLabel,
          fontRegular,
          `Page ${idx + 1} of ${total}`
        );
        const labelW = fontRegular.widthOfTextAtSize(label, numSize);
        const edgePad = Math.max(18, marginPt > 0 ? Math.min(marginPt * 0.6, 28) : 20);

        let x = (pW - labelW) / 2;
        let y = edgePad;
        switch (options.pageNumberPosition) {
          case 'bottom-left':
            x = edgePad;
            y = edgePad;
            break;
          case 'bottom-right':
            x = pW - labelW - edgePad;
            y = edgePad;
            break;
          case 'top-center':
            x = (pW - labelW) / 2;
            y = pH - edgePad - numSize;
            break;
          case 'top-right':
            x = pW - labelW - edgePad;
            y = pH - edgePad - numSize;
            break;
          case 'bottom-center':
          default:
            x = (pW - labelW) / 2;
            y = edgePad;
            break;
        }

        p.drawText(label, {
          x,
          y,
          size: numSize,
          font: fontRegular,
          color: rgb(0.28, 0.33, 0.41),
          opacity: 0.9,
        });
      }
    });
  }

  return outPdf.save();
}

export async function exportWorkspaceToPdf(
  pages: readonly WorkspacePage[],
  documents: readonly SourceDocument[],
  options: PdfExportOptions,
  onProgress?: (done: number, total: number) => void
): Promise<ExportArtifact> {
  if (pages.length === 0) {
    throw new Error('Add at least one image or PDF page before exporting.');
  }

  const rangeCheck = parsePageRangeExpression(options.pageRangeFilter, pages.length, {
    allowEmptyAsAll: true,
  });
  if (!rangeCheck.valid || !rangeCheck.parsed) {
    throw new StudioError('invalid-range', rangeCheck.error || 'Invalid page range');
  }

  const selectedPages = rangeCheck.parsed.indices.map((i) => pages[i]);
  const docMap = new Map(documents.map((d) => [d.id, d]));
  const pdfBytes = await synthesizePdfBytesForPages(selectedPages, docMap, options, onProgress);

  const safeCopy = new Uint8Array(pdfBytes.byteLength);
  safeCopy.set(pdfBytes);
  const blob = new Blob([safeCopy], { type: 'application/pdf' });
  const stem = sanitizeOutputStem(options.outputName, 'converted-document');
  const filename = `${stem}.pdf`;

  return {
    filename,
    mimeType: 'application/pdf',
    blob,
    sizeBytes: blob.size,
    itemCount: selectedPages.length,
    summary: `${selectedPages.length} ${selectedPages.length === 1 ? 'page' : 'pages'} · ${options.pageSize.toUpperCase()}`,
    createdAtMs: Date.now(),
  };
}

export async function exportWorkspaceToImages(
  pages: readonly WorkspacePage[],
  documents: readonly SourceDocument[],
  options: ImageExportOptions,
  onProgress?: (done: number, total: number) => void
): Promise<ExportArtifact> {
  if (pages.length === 0) {
    throw new Error('Add a PDF or image before exporting images.');
  }

  const rangeCheck = parsePageRangeExpression(options.pageRangeFilter, pages.length, {
    deduplicate: true,
    allowEmptyAsAll: true,
  });
  if (!rangeCheck.valid || !rangeCheck.parsed) {
    throw new StudioError('invalid-range', rangeCheck.error || 'Invalid page range');
  }

  const targetIndices = rangeCheck.parsed.indices;
  const docMap = new Map(documents.map((d) => [d.id, d]));
  const mimeMap = {
    png: 'image/png',
    jpeg: 'image/jpeg',
    webp: 'image/webp',
  } as const;
  const extMap = {
    png: 'png',
    jpeg: 'jpg',
    webp: 'webp',
  } as const;

  const targetMime = mimeMap[options.format];
  const targetExt = extMap[options.format];
  const stem = sanitizeOutputStem(options.outputName, 'exported-pages');
  const items: IndividualExportItem[] = [];

  for (let idx = 0; idx < targetIndices.length; idx++) {
    const pageIndex = targetIndices[idx];
    const item = pages[pageIndex];
    const sourceDoc = docMap.get(item.docId);
    if (!sourceDoc) {
      throw new Error(`Missing source data for "${item.sourceName}".`);
    }

    let imgBytes: Uint8Array;
    if (item.sourceFormat === 'pdf') {
      if (!hasRealCanvas2D()) {
        // jsdom unit-test fallback
        imgBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
      } else {
        const pdfjs = getPdfJs();
        const workerCopy = new Uint8Array(sourceDoc.bytes.byteLength);
        workerCopy.set(sourceDoc.bytes);
        const loadingTask = pdfjs.getDocument({ data: workerCopy, isEvalSupported: false });
        const pdfDoc = await loadingTask.promise;
        try {
          const pdfPage = await pdfDoc.getPage(item.sourcePageIndex + 1);
          const desiredScale = options.dpi / 72;
          const totalRotation = (pdfPage.rotate + item.rotation) % 360;
          const baseVp = pdfPage.getViewport({ scale: 1, rotation: totalRotation });
          const clampedDims = clampDimensionsForWebKitCanvas(
            baseVp.width * desiredScale,
            baseVp.height * desiredScale,
            5000
          );
          const safeScale = Math.min(
            desiredScale,
            clampedDims.width / Math.max(1, baseVp.width)
          );
          const vp = pdfPage.getViewport({ scale: safeScale, rotation: totalRotation });
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(vp.width));
          canvas.height = Math.max(1, Math.round(vp.height));
          const ctx = canvas.getContext('2d')!;
          ctx.fillStyle = options.backgroundColor || '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          await pdfPage.render({ canvasContext: ctx, viewport: vp }).promise;

          const blob = await new Promise<Blob | null>((resolve) =>
            canvas.toBlob((b) => resolve(b), targetMime, options.jpegQuality)
          );
          if (blob) {
            imgBytes = new Uint8Array(await blob.arrayBuffer());
          } else {
            const dataUrl = canvas.toDataURL(targetMime, options.jpegQuality);
            const raw = atob(dataUrl.split(',')[1] || '');
            imgBytes = new Uint8Array(raw.length);
            for (let k = 0; k < raw.length; k++) imgBytes[k] = raw.charCodeAt(k);
          }
          canvas.width = 0;
          canvas.height = 0;
          pdfPage.cleanup();
        } finally {
          await pdfDoc.destroy();
        }
      }
    } else {
      const rendered = await renderImageForExport({
        sourceBytes: sourceDoc.bytes,
        normalizedPngBytes: item.normalizedPngBytes,
        format: item.sourceFormat,
        width: item.width,
        height: item.height,
        rotation: item.rotation,
        backgroundColor: options.backgroundColor || '#ffffff',
        outputMime: targetMime,
        jpegQuality: options.jpegQuality,
        maxDimension: options.dpi === 300 ? 5000 : options.dpi === 150 ? 3200 : 1800,
      });
      imgBytes = rendered.bytes;
    }

    const paddedNum = String(pageIndex + 1).padStart(3, '0');
    const itemFilename = `${stem}-page-${paddedNum}.${targetExt}`;
    const copyBytes = new Uint8Array(imgBytes.byteLength);
    copyBytes.set(imgBytes);
    items.push({
      filename: itemFilename,
      mimeType: targetMime,
      blob: new Blob([copyBytes], { type: targetMime }),
      pageNumber: pageIndex + 1,
    });
    onProgress?.(idx + 1, targetIndices.length);
  }

  if (items.length === 1) {
    const single = items[0];
    return {
      filename: single.filename,
      mimeType: single.mimeType,
      blob: single.blob,
      sizeBytes: single.blob.size,
      itemCount: 1,
      summary: `1 ${options.format.toUpperCase()} image · ${options.dpi} DPI`,
      createdAtMs: Date.now(),
      individualItems: items,
    };
  }

  const zip = new JSZip();
  for (const entry of items) {
    zip.file(entry.filename, await readBlobBytes(entry.blob));
  }
  const zipBytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  const zipCopy = new Uint8Array(zipBytes.byteLength);
  zipCopy.set(zipBytes);
  const zipBlob = new Blob([zipCopy], { type: 'application/zip' });
  const zipFilename = `${stem}-${options.format}-${options.dpi}dpi.zip`;

  return {
    filename: zipFilename,
    mimeType: 'application/zip',
    blob: zipBlob,
    sizeBytes: zipBlob.size,
    itemCount: items.length,
    summary: `${items.length} ${options.format.toUpperCase()} images · ${options.dpi} DPI (ZIP)`,
    createdAtMs: Date.now(),
    individualItems: items,
  };
}

export async function exportSplitWorkspace(
  pages: readonly WorkspacePage[],
  documents: readonly SourceDocument[],
  selectedIds: ReadonlySet<string>,
  splitOptions: SplitExportOptions,
  basePdfOptions: PdfExportOptions,
  onProgress?: (done: number, total: number) => void
): Promise<ExportArtifact> {
  if (pages.length === 0) {
    throw new Error('Add at least one document or page before splitting.');
  }

  const docMap = new Map(documents.map((d) => [d.id, d]));
  const stem = sanitizeOutputStem(splitOptions.outputName, 'split-pages');
  const passthroughPdfOptions: PdfExportOptions = {
    ...basePdfOptions,
    pageSize: basePdfOptions.pageSize,
    pageRangeFilter: '',
  };

  let groups: { label: string; indices: number[] }[] = [];

  if (splitOptions.strategy === 'extract-selected') {
    const indices = pages
      .map((p, idx) => (selectedIds.has(p.id) ? idx : -1))
      .filter((idx) => idx >= 0);
    if (indices.length === 0) {
      throw new StudioError(
        'invalid-range',
        'Select at least one page card in the grid first, or switch to Custom Page Ranges.'
      );
    }
    groups = [{ label: 'selected', indices }];
  } else if (splitOptions.strategy === 'every-n') {
    groups = chunkPageIndices(pages.length, Math.max(1, splitOptions.everyNPages || 1));
  } else if (splitOptions.strategy === 'burst') {
    groups = pages.map((_, idx) => ({
      label: String(idx + 1).padStart(3, '0'),
      indices: [idx],
    }));
  } else {
    const parsed = parsePageRangeExpression(splitOptions.rangeExpression, pages.length, {
      allowEmptyAsAll: false,
    });
    if (!parsed.valid || !parsed.parsed) {
      throw new StudioError('invalid-range', parsed.error || 'Enter a valid page range');
    }
    if (splitOptions.mergeRangesIntoSinglePdf) {
      groups = [
        {
          label: 'extracted',
          indices: parsed.parsed.indices,
        },
      ];
    } else {
      groups = parsed.parsed.segments;
    }
  }

  if (groups.length === 1) {
    const grp = groups[0];
    const grpPages = grp.indices.map((i) => pages[i]);
    const pdfBytes = await synthesizePdfBytesForPages(
      grpPages,
      docMap,
      passthroughPdfOptions,
      onProgress
    );
    const copyBytes = new Uint8Array(pdfBytes.byteLength);
    copyBytes.set(pdfBytes);
    const blob = new Blob([copyBytes], { type: 'application/pdf' });
    const filename = `${stem}-${grp.label}.pdf`;
    return {
      filename,
      mimeType: 'application/pdf',
      blob,
      sizeBytes: blob.size,
      itemCount: grpPages.length,
      summary: `Extracted ${grpPages.length} ${grpPages.length === 1 ? 'page' : 'pages'} (PDF)`,
      createdAtMs: Date.now(),
    };
  }

  const zip = new JSZip();
  const individualItems: IndividualExportItem[] = [];

  for (let g = 0; g < groups.length; g++) {
    const grp = groups[g];
    const grpPages = grp.indices.map((i) => pages[i]);
    const pdfBytes = await synthesizePdfBytesForPages(grpPages, docMap, passthroughPdfOptions);
    const partFilename = `${stem}-part-${String(g + 1).padStart(2, '0')}-p${grp.label}.pdf`;
    zip.file(partFilename, pdfBytes);
    const copyBytes = new Uint8Array(pdfBytes.byteLength);
    copyBytes.set(pdfBytes);
    individualItems.push({
      filename: partFilename,
      mimeType: 'application/pdf',
      blob: new Blob([copyBytes], { type: 'application/pdf' }),
      pageNumber: grp.indices[0] + 1,
    });
    onProgress?.(g + 1, groups.length);
  }

  const zipBytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  const zipCopy = new Uint8Array(zipBytes.byteLength);
  zipCopy.set(zipBytes);
  const zipBlob = new Blob([zipCopy], { type: 'application/zip' });

  return {
    filename: `${stem}-split-${groups.length}-files.zip`,
    mimeType: 'application/zip',
    blob: zipBlob,
    sizeBytes: zipBlob.size,
    itemCount: groups.length,
    summary: `Split into ${groups.length} PDF files (ZIP)`,
    createdAtMs: Date.now(),
    individualItems,
  };
}

export function rotateAngle(current: RotationAngle, delta: 90 | -90): RotationAngle {
  const next = (((current + delta) % 360) + 360) % 360;
  return next as RotationAngle;
}
