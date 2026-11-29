import JSZip from 'jszip';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { translatePdfError } from '../src/lib/errors';
import {
  MAX_CANVAS_PIXELS,
  MAX_CANVAS_SIDE,
  buildPdfFromPages,
  bundleFilesAsZip,
  clampCanvasViewportScale,
  computePageAndImageBox,
  exportPagesToImages,
  inspectPdfDocument,
  sanitizeTextForPdfFont,
  splitWorkspacePages,
} from '../src/lib/pdfEngine';
import { encodeRgbaToPngFallback } from '../src/lib/pngFallback';
import type { PdfExportSettings, StudioDocument, StudioPageItem } from '../src/types/studio';

const DEFAULT_SETTINGS: PdfExportSettings = {
  pageSize: 'a4',
  orientation: 'auto',
  margin: 'medium',
  imageFit: 'contain',
  backgroundColor: '#fef3c7',
  jpegQuality: 0.88,
  compressImages: false,
  pageNumberPosition: 'bottom-right',
  pageNumberFormat: 'n-of-total',
  watermarkText: 'CONFIDENTIAL',
  watermarkOpacity: 0.2,
  outputFilename: 'test-output',
  title: 'Unit Test Suite PDF',
  author: 'Studio Automated Test',
};

async function createSamplePdfBytes(numPages: number): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < numPages; i++) {
    const p = doc.addPage([595.28, 841.89]);
    p.drawText(`Page ${i + 1}`);
  }
  return doc.save();
}

describe('pdfEngine geometry, canvas clamping, PDF assembly, split & error translation', () => {
  it('computes Auto orientation, margins, Contain, Cover (clipped), and Fit-to-Image placement', () => {
    const landscapeBox = computePageAndImageBox({
      imageWidth: 1600,
      imageHeight: 900,
      pageSize: 'a4',
      orientation: 'auto',
      margin: 'small',
      imageFit: 'contain',
    });
    expect(landscapeBox.pageWidth).toBeGreaterThan(landscapeBox.pageHeight);
    expect(landscapeBox.needsClip).toBe(false);

    const coverBox = computePageAndImageBox({
      imageWidth: 1600,
      imageHeight: 900,
      pageSize: 'letter',
      orientation: 'portrait',
      margin: 'medium',
      imageFit: 'cover',
    });
    expect(coverBox.needsClip).toBe(true);
    expect(coverBox.drawWidth).toBeGreaterThanOrEqual(coverBox.clipWidth);

    const fitBox = computePageAndImageBox({
      imageWidth: 640,
      imageHeight: 480,
      pageSize: 'fit',
      orientation: 'auto',
      margin: 'none',
      imageFit: 'contain',
    });
    expect(fitBox.pageWidth).toBe(640);
    expect(fitBox.pageHeight).toBe(480);
  });

  it('clamps oversized poster/CAD viewports at 300 DPI within browser canvas pixel limits', () => {
    // Standard A4 at 300 DPI (~2480 x 3508 = 8.7M px) stays unclamped
    const normalScale = clampCanvasViewportScale(595.28, 841.89, 300 / 72);
    expect(normalScale).toBeCloseTo(300 / 72, 4);

    // Oversized 40x60 inch CAD sheet (2880 x 4320 pt) at 300 DPI would be 12000 x 18000 = 216M px
    const clampedScale = clampCanvasViewportScale(2880, 4320, 300 / 72);
    const outW = 2880 * clampedScale;
    const outH = 4320 * clampedScale;
    expect(outW).toBeLessThanOrEqual(MAX_CANVAS_SIDE + 0.01);
    expect(outH).toBeLessThanOrEqual(MAX_CANVAS_SIDE + 0.01);
    expect(outW * outH).toBeLessThanOrEqual(MAX_CANVAS_PIXELS + 1);
  });

  it('builds a merged PDF combining PDF pages, PNG images, blank pages, rotation, watermark, page numbers, and metadata', async () => {
    const srcPdfBytes = await createSamplePdfBytes(2);
    const rgba = new Uint8Array(24 * 16 * 4).fill(200);
    const pngBytes = encodeRgbaToPngFallback(rgba, 24, 16);

    const pdfDocEntry: StudioDocument = {
      id: 'doc_pdf',
      name: 'source.pdf',
      kind: 'pdf',
      formatLabel: 'PDF',
      mimeType: 'application/pdf',
      sizeBytes: srcPdfBytes.byteLength,
      rawBytes: srcPdfBytes,
      pageCount: 2,
      addedAt: 1,
    };
    const imgDocEntry: StudioDocument = {
      id: 'doc_img',
      name: 'diagram.png',
      kind: 'image',
      formatLabel: 'PNG',
      mimeType: 'image/png',
      sizeBytes: pngBytes.byteLength,
      rawBytes: pngBytes,
      pageCount: 1,
      addedAt: 2,
    };

    const docsById = new Map<string, StudioDocument>([
      ['doc_pdf', pdfDocEntry],
      ['doc_img', imgDocEntry],
    ]);

    const pages: StudioPageItem[] = [
      {
        id: 'p1',
        docId: 'doc_pdf',
        docName: 'source.pdf',
        kind: 'pdf-page',
        formatLabel: 'PDF',
        sourcePageIndex: 0,
        width: 595.28,
        height: 841.89,
        rotation: 90,
        thumbnailUrl: '',
        selected: true,
      },
      {
        id: 'p2',
        docId: 'doc_img',
        docName: 'diagram.png',
        kind: 'image',
        formatLabel: 'PNG',
        sourcePageIndex: 0,
        width: 24,
        height: 16,
        rotation: 0,
        thumbnailUrl: '',
        normalizedImageBytes: pngBytes,
        rgba,
        hasAlpha: true,
        selected: true,
      },
      {
        id: 'p3',
        docId: 'blank',
        docName: 'Blank Page',
        kind: 'blank',
        formatLabel: 'BLANK',
        sourcePageIndex: 0,
        width: 595.28,
        height: 841.89,
        rotation: 0,
        thumbnailUrl: '',
        selected: true,
      },
    ];

    const outBytes = await buildPdfFromPages({
      pages,
      documentsById: docsById,
      settings: DEFAULT_SETTINGS,
    });

    const loaded = await PDFDocument.load(outBytes);
    expect(loaded.getPageCount()).toBe(3);
    expect(loaded.getPage(0).getRotation().angle).toBe(90);
    expect(loaded.getTitle()).toBe('Unit Test Suite PDF');
    expect(loaded.getAuthor()).toBe('Studio Automated Test');
  });

  it('exports pages to PNG/BMP images and bundles them into a valid JSZip archive', async () => {
    const srcPdfBytes = await createSamplePdfBytes(2);
    const inspected = await inspectPdfDocument(srcPdfBytes, 'brief.pdf');
    expect(inspected).toHaveLength(2);

    const docEntry: StudioDocument = {
      id: 'd1',
      name: 'brief.pdf',
      kind: 'pdf',
      formatLabel: 'PDF',
      mimeType: 'application/pdf',
      sizeBytes: srcPdfBytes.byteLength,
      rawBytes: srcPdfBytes,
      pageCount: 2,
      addedAt: 1,
    };
    const docsById = new Map([['d1', docEntry]]);
    const pages: StudioPageItem[] = inspected.map((pg, idx) => ({
      id: `pg_${idx}`,
      docId: 'd1',
      docName: 'brief.pdf',
      kind: 'pdf-page',
      formatLabel: 'PDF',
      sourcePageIndex: pg.pageIndex,
      width: pg.width,
      height: pg.height,
      rotation: 0,
      thumbnailUrl: pg.thumbnailUrl,
      selected: true,
    }));

    const bmpOutputs = await exportPagesToImages({
      pages,
      documentsById: docsById,
      format: 'bmp',
      dpi: 150,
      quality: 0.9,
    });
    expect(bmpOutputs).toHaveLength(2);
    expect(bmpOutputs[0].bytes[0]).toBe(0x42);
    expect(bmpOutputs[0].bytes[1]).toBe(0x4d);

    const zipBytes = await bundleFilesAsZip(
      bmpOutputs.map((o) => ({ filename: o.filename, bytes: o.bytes })),
    );
    const zip = await JSZip.loadAsync(zipBytes);
    expect(Object.keys(zip.files)).toHaveLength(2);
  });

  it('supports extract-selected, custom-ranges, every-n, and burst PDF splitting', async () => {
    const srcPdfBytes = await createSamplePdfBytes(4);
    const docEntry: StudioDocument = {
      id: 'd_split',
      name: 'quarterly.pdf',
      kind: 'pdf',
      formatLabel: 'PDF',
      mimeType: 'application/pdf',
      sizeBytes: srcPdfBytes.byteLength,
      rawBytes: srcPdfBytes,
      pageCount: 4,
      addedAt: 1,
    };
    const docsById = new Map([['d_split', docEntry]]);
    const pages: StudioPageItem[] = [0, 1, 2, 3].map((i) => ({
      id: `sp_${i}`,
      docId: 'd_split',
      docName: 'quarterly.pdf',
      kind: 'pdf-page',
      formatLabel: 'PDF',
      sourcePageIndex: i,
      width: 595.28,
      height: 841.89,
      rotation: 0,
      thumbnailUrl: '',
      selected: i === 0 || i === 3,
    }));

    const extracted = await splitWorkspacePages({
      pages,
      documentsById: docsById,
      splitSettings: {
        mode: 'extract-selected',
        rangeInput: '',
        everyN: 2,
        outputPrefix: 'quarterly',
      },
      defaultPdfSettings: DEFAULT_SETTINGS,
    });
    expect(extracted.outputs).toHaveLength(1);
    expect((await PDFDocument.load(extracted.outputs[0].bytes)).getPageCount()).toBe(2);

    const customRanges = await splitWorkspacePages({
      pages,
      documentsById: docsById,
      splitSettings: {
        mode: 'custom-ranges',
        rangeInput: '1-2, 3-4',
        everyN: 2,
        outputPrefix: 'quarterly',
      },
      defaultPdfSettings: DEFAULT_SETTINGS,
    });
    expect(customRanges.outputs).toHaveLength(2);
    expect(customRanges.zipBytes).toBeDefined();

    const burst = await splitWorkspacePages({
      pages,
      documentsById: docsById,
      splitSettings: {
        mode: 'burst',
        rangeInput: '',
        everyN: 1,
        outputPrefix: 'quarterly',
      },
      defaultPdfSettings: DEFAULT_SETTINGS,
    });
    expect(burst.outputs).toHaveLength(4);
  });

  it('translates corrupt and password-protected PDF errors into friendly messages', async () => {
    const corruptPdf = new TextEncoder().encode('%PDF-1.7\ngarbage-corrupt-xref');
    await expect(inspectPdfDocument(corruptPdf, 'broken.pdf')).rejects.toMatchObject({
      code: 'corrupt-pdf',
      message: 'broken.pdf appears corrupt or is not a valid PDF file.',
    });

    // Simulate PDF encryption error from pdf-lib / pdfjs PasswordException
    const pwException = Object.assign(new Error('No password given'), {
      name: 'PasswordException',
    });
    const translated = translatePdfError(pwException, 'locked-tax-return.pdf');
    expect(translated.code).toBe('encrypted-pdf');
    expect(translated.message).toBe(
      'locked-tax-return.pdf is password-protected. Please unlock or decrypt it before uploading.',
    );

    const encryptedStubErr = new Error('Input document to `PDFDocument.load` is encrypted.');
    const translated2 = translatePdfError(encryptedStubErr, 'encrypted.pdf');
    expect(translated2.code).toBe('encrypted-pdf');
    expect(translated2.message).toBe(
      'encrypted.pdf is password-protected. Please unlock or decrypt it before uploading.',
    );
  });

  it('exports PDFs safely when watermarkText contains non-WinAnsi emojis, symbols, or CJK characters', async () => {
    const srcPdfBytes = await createSamplePdfBytes(1);
    const docEntry: StudioDocument = {
      id: 'doc_wm',
      name: 'unicode-watermark.pdf',
      kind: 'pdf',
      formatLabel: 'PDF',
      mimeType: 'application/pdf',
      sizeBytes: srcPdfBytes.byteLength,
      rawBytes: srcPdfBytes,
      pageCount: 1,
      addedAt: 1,
    };
    const docsById = new Map([['doc_wm', docEntry]]);
    const pages: StudioPageItem[] = [
      {
        id: 'p_wm',
        docId: 'doc_wm',
        docName: 'unicode-watermark.pdf',
        kind: 'pdf-page',
        formatLabel: 'PDF',
        sourcePageIndex: 0,
        width: 595.28,
        height: 841.89,
        rotation: 0,
        thumbnailUrl: '',
        selected: true,
      },
    ];

    const outBytes = await buildPdfFromPages({
      pages,
      documentsById: docsById,
      settings: {
        ...DEFAULT_SETTINGS,
        watermarkText: 'CONFIDENTIAL 🔒 ✓ 草稿 → REVIEW',
      },
    });

    const loaded = await PDFDocument.load(outBytes);
    expect(loaded.getPageCount()).toBe(1);

    // Also verify pure CJK watermark text succeeds without throwing
    const cjkOnlyBytes = await buildPdfFromPages({
      pages,
      documentsById: docsById,
      settings: {
        ...DEFAULT_SETTINGS,
        watermarkText: '草稿机密',
      },
    });
    expect((await PDFDocument.load(cjkOnlyBytes)).getPageCount()).toBe(1);

    const fontDoc = await PDFDocument.create();
    const font = await fontDoc.embedFont('Helvetica-Bold');
    const sanitized = sanitizeTextForPdfFont('CONFIDENTIAL 🔒 ✓ 草稿 →', font);
    expect(sanitized).toContain('CONFIDENTIAL');
    expect(sanitized).toContain('OK');
    expect(sanitized).toContain('->');
    expect(() => font.widthOfTextAtSize(sanitized, 24)).not.toThrow();
  });
});
