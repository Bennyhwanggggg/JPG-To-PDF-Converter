import { describe, expect, it } from 'vitest';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { decodeBmpToRgba, encodeRgbaToBmp } from '../src/lib/bmpCodec';
import { readJpegExifOrientation } from '../src/lib/exif';
import {
  WEBKIT_MAX_CANVAS_AREA,
  clampDimensionsForWebKitCanvas,
  detectFileFormat,
  parseSvgIntrinsicDimensions,
} from '../src/lib/imageCodecs';
import {
  exportSplitWorkspace,
  exportWorkspaceToPdf,
  importFilesIntoWorkspace,
  readBlobBytes,
  sanitizeTextForPdfFont,
} from '../src/lib/pdfEngine';
import { compositeRgbaOntoBackground, encodeRgbaToPng } from '../src/lib/pngCodec';
import { generateSampleFiles } from '../src/lib/sampleFiles';

describe('Image codecs, WebKit canvas safeguards, and PDF engine', () => {
  it('detects magic bytes and extensions across all 9 core formats + PDF + HEIC', () => {
    expect(detectFileFormat(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]), 'a.bin')).toBe('pdf');
    expect(detectFileFormat(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), 'a.bin')).toBe('jpeg');
    expect(
      detectFileFormat(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), 'a.bin')
    ).toBe('png');
    expect(
      detectFileFormat(new TextEncoder().encode('GIF89a'), 'anim.gif')
    ).toBe('gif');
    expect(
      detectFileFormat(new TextEncoder().encode('RIFFxxxxWEBP'), 'pic.webp')
    ).toBe('webp');
    expect(detectFileFormat(new Uint8Array([0x42, 0x4d, 0x00]), 'pic.bmp')).toBe('bmp');
    expect(detectFileFormat(new Uint8Array([0x49, 0x49, 0x2a, 0x00]), 'scan.tiff')).toBe('tiff');
    expect(detectFileFormat(new Uint8Array([0x00, 0x00, 0x01, 0x00]), 'fav.ico')).toBe('ico');
    expect(
      detectFileFormat(new TextEncoder().encode('<svg viewBox="0 0 100 50"></svg>'), 'vec.svg')
    ).toBe('svg');
    expect(
      detectFileFormat(new TextEncoder().encode('\0\0\0\x18ftypavif\0\0\0\0'), 'modern.avif')
    ).toBe('avif');
    expect(
      detectFileFormat(new TextEncoder().encode('\0\0\0\x18ftypheic\0\0\0\0'), 'iphone.heic')
    ).toBe('heic');
  });

  it('clamps oversized raster dimensions below Mobile Safari 16.7 MP canvas ceiling', () => {
    const clamped = clampDimensionsForWebKitCanvas(6000, 5000, 6000);
    expect(clamped.width * clamped.height).toBeLessThanOrEqual(WEBKIT_MAX_CANVAS_AREA);
  });

  it('parses SVG viewBox dimensions and round-trips BMP + RGBA compositing cleanly', () => {
    expect(parseSvgIntrinsicDimensions('<svg viewBox="0 0 200 100"></svg>')).toEqual({
      width: 1200,
      height: 600,
    });

    const rgba = new Uint8Array([
      255, 0, 0, 128,
      0, 255, 0, 255,
      0, 0, 255, 0,
      255, 255, 255, 255,
    ]);
    const composited = compositeRgbaOntoBackground(rgba, '#ffffff');
    // Transparent pixel (3rd pixel) composites to pure white (255,255,255) instead of black!
    expect(Array.from(composited.slice(8, 12))).toEqual([255, 255, 255, 255]);

    const bmpBytes = encodeRgbaToBmp(2, 2, composited);
    const decodedBmp = decodeBmpToRgba(bmpBytes);
    expect(decodedBmp.width).toBe(2);
    expect(decodedBmp.height).toBe(2);
  });

  it('reads JPEG EXIF orientation tag accurately', () => {
    // Minimal JPEG SOI + APP1 Exif little-endian orientation = 6 (90° CW)
    const exifJpeg = new Uint8Array([
      0xff, 0xd8,
      0xff, 0xe1, 0x00, 0x22,
      0x45, 0x78, 0x69, 0x66, 0x00, 0x00,
      0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00,
      0x01, 0x00,
      0x12, 0x01, 0x03, 0x00, 0x01, 0x00, 0x00, 0x00, 0x06, 0x00, 0x00, 0x00,
      0x00, 0x00, 0x00, 0x00,
      0xff, 0xd9,
    ]);
    expect(readJpegExifOrientation(exifJpeg)).toBe(6);
  });

  it('synthesizes multi-page mixed PDFs with rotation, page numbers, watermarks, and splits ranges', async () => {
    const sampleFiles = await generateSampleFiles();
    const imported = await importFilesIntoWorkspace(sampleFiles);
    expect(imported.issues).toEqual([]);
    expect(imported.pages.length).toBe(4); // 2 PDF pages + 1 SVG + 1 PNG

    // Rotate page 2 by 90 degrees
    imported.pages[1] = { ...imported.pages[1], rotation: 90 };

    const pdfArtifact = await exportWorkspaceToPdf(imported.pages, imported.documents, {
      outputName: 'packet-test',
      pageSize: 'a4',
      orientation: 'auto',
      marginPreset: 'small',
      customMarginMm: 10,
      backgroundColor: '#ffffff',
      compression: 'lossless',
      jpegQuality: 0.92,
      pageRangeFilter: '',
      pageNumbersEnabled: true,
      pageNumberTemplate: 'Page {n} of {total}',
      pageNumberPosition: 'bottom-center',
      pageNumberFontSize: 10,
      watermarkText: 'CONFIDENTIAL',
      watermarkStyle: 'diagonal',
      watermarkOpacity: 0.2,
      watermarkFontSize: 42,
      watermarkColor: '#dc2626',
      metadataTitle: 'Verification Packet',
      metadataAuthor: 'Alex',
    });

    expect(pdfArtifact.filename).toBe('packet-test.pdf');
    const outPdf = await PDFDocument.load(await readBlobBytes(pdfArtifact.blob));
    expect(outPdf.getPageCount()).toBe(4);
    expect(outPdf.getTitle()).toBe('Verification Packet');

    // Split custom range "1-2" into a single 2-page PDF
    const splitSingle = await exportSplitWorkspace(
      imported.pages,
      imported.documents,
      new Set(),
      {
        outputName: 'subset',
        strategy: 'custom-ranges',
        rangeExpression: '1-2',
        mergeRangesIntoSinglePdf: true,
        everyNPages: 1,
      },
      {
        outputName: 'subset',
        pageSize: 'fit',
        orientation: 'auto',
        marginPreset: 'none',
        customMarginMm: 0,
        backgroundColor: '#ffffff',
        compression: 'lossless',
        jpegQuality: 0.9,
        pageRangeFilter: '',
        pageNumbersEnabled: false,
        pageNumberTemplate: 'Page {n} of {total}',
        pageNumberPosition: 'bottom-center',
        pageNumberFontSize: 10,
        watermarkText: '',
        watermarkStyle: 'diagonal',
        watermarkOpacity: 0.2,
        watermarkFontSize: 40,
        watermarkColor: '#dc2626',
        metadataTitle: '',
        metadataAuthor: '',
      }
    );
    expect(splitSingle.mimeType).toBe('application/pdf');
    const splitDoc = await PDFDocument.load(await readBlobBytes(splitSingle.blob));
    expect(splitDoc.getPageCount()).toBe(2);

    // Verify PNG fixture helper produces valid PNG signature
    const png = encodeRgbaToPng(2, 2, new Uint8Array(16).fill(255));
    expect(Array.from(png.slice(0, 4))).toEqual([137, 80, 78, 71]);
  });

  it('sanitizes non-WinAnsi emojis, symbols, and CJK in watermarks and page numbers without throwing', async () => {
    const tmpDoc = await PDFDocument.create();
    const boldFont = await tmpDoc.embedFont(StandardFonts.HelveticaBold);
    expect(sanitizeTextForPdfFont('CONFIDENTIAL 🔒 ✓ 草稿 → REVIEW', boldFont, 'WATERMARK')).toBe(
      'CONFIDENTIAL [OK] -> REVIEW'
    );
    expect(sanitizeTextForPdfFont('草稿机密 🔒', boldFont, 'WATERMARK')).toBe('WATERMARK');

    const sampleFiles = await generateSampleFiles();
    const imported = await importFilesIntoWorkspace(sampleFiles);

    const unicodeExport = await exportWorkspaceToPdf(imported.pages, imported.documents, {
      outputName: 'unicode-watermark-test',
      pageSize: 'a4',
      orientation: 'auto',
      marginPreset: 'small',
      customMarginMm: 10,
      backgroundColor: '#ffffff',
      compression: 'balanced',
      jpegQuality: 0.9,
      pageRangeFilter: '',
      pageNumbersEnabled: true,
      pageNumberTemplate: 'Page {n} of {total}',
      pageNumberPosition: 'bottom-right',
      pageNumberFontSize: 10,
      watermarkText: 'CONFIDENTIAL 🔒 ✓ 草稿',
      watermarkStyle: 'diagonal',
      watermarkOpacity: 0.25,
      watermarkFontSize: 40,
      watermarkColor: '#dc2626',
      metadataTitle: 'Unicode Test 🔒 草稿',
      metadataAuthor: 'Tester',
    });

    const verifiedPdf = await PDFDocument.load(await readBlobBytes(unicodeExport.blob));
    expect(verifiedPdf.getPageCount()).toBe(4);
  });

  it('exports PDFs containing streamless blank pages in A4 mode without throwing missing Contents error', async () => {
    const docWithBlank = await PDFDocument.create();
    const font = await docWithBlank.embedFont(StandardFonts.HelveticaBold);
    const p1 = docWithBlank.addPage([595.28, 841.89]);
    p1.drawText('Page 1 Before Streamless Blank', { x: 48, y: 760, size: 16, font });
    // Intentionally add an empty page with zero drawing commands (no /Contents stream)
    docWithBlank.addPage([595.28, 841.89]);
    const rawBytes = await docWithBlank.save();
    const copy = new Uint8Array(rawBytes.byteLength);
    copy.set(rawBytes);

    const file = new File([copy], 'with-blank.pdf', { type: 'application/pdf' });
    const imported = await importFilesIntoWorkspace([file]);
    expect(imported.pages).toHaveLength(2);

    const exported = await exportWorkspaceToPdf(imported.pages, imported.documents, {
      outputName: 'blank-safe-a4',
      pageSize: 'a4',
      orientation: 'auto',
      marginPreset: 'small',
      customMarginMm: 10,
      backgroundColor: '#ffffff',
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
      metadataTitle: '',
      metadataAuthor: '',
    });

    const outPdf = await PDFDocument.load(await readBlobBytes(exported.blob));
    expect(outPdf.getPageCount()).toBe(2);
  });
});
