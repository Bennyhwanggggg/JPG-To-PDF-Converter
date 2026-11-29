import fs from 'node:fs/promises';
import JSZip from 'jszip';
import { PDFDocument } from 'pdf-lib';
import { expect, test, type Download } from '@playwright/test';
import { encodeRgbaToBmp } from '../src/lib/bmpCodec';
import { encodeRgbaToPngFallback } from '../src/lib/pngFallback';

async function readDownloadBytes(download: Download): Promise<Uint8Array> {
  const filePath = await download.path();
  if (!filePath) {
    throw new Error('Playwright download path unavailable.');
  }
  const buf = await fs.readFile(filePath);
  return new Uint8Array(buf);
}

function makeTwoPageTiffBuffer(): Buffer {
  const pages = [
    { width: 24, height: 20, rgb: [220, 50, 50] as [number, number, number] },
    { width: 20, height: 28, rgb: [40, 140, 220] as [number, number, number] },
  ];
  const chunks: Uint8Array[] = [];
  let currentOffset = 8;

  const header = new Uint8Array(8);
  const hView = new DataView(header.buffer);
  header[0] = 0x49;
  header[1] = 0x49;
  hView.setUint16(2, 42, true);
  hView.setUint32(4, 8, true);
  chunks.push(header);

  pages.forEach((pg, idx) => {
    const numEntries = 8;
    const bpsOffset = currentOffset + 2 + numEntries * 12 + 4;
    const stripOffset = bpsOffset + 6;
    const stripByteCount = pg.width * pg.height * 3;
    const nextIfd = idx < pages.length - 1 ? stripOffset + stripByteCount : 0;

    const buf = new Uint8Array(2 + numEntries * 12 + 4 + 6 + stripByteCount);
    const v = new DataView(buf.buffer);
    v.setUint16(0, numEntries, true);

    const entry = (i: number, tag: number, type: number, count: number, val: number) => {
      const o = 2 + i * 12;
      v.setUint16(o, tag, true);
      v.setUint16(o + 2, type, true);
      v.setUint32(o + 4, count, true);
      if (type === 3 && count === 1) v.setUint16(o + 8, val, true);
      else v.setUint32(o + 8, val, true);
    };

    entry(0, 256, 4, 1, pg.width);
    entry(1, 257, 4, 1, pg.height);
    entry(2, 258, 3, 3, bpsOffset);
    entry(3, 259, 3, 1, 1);
    entry(4, 262, 3, 1, 2);
    entry(5, 273, 4, 1, stripOffset);
    entry(6, 277, 3, 1, 3);
    entry(7, 279, 4, 1, stripByteCount);
    v.setUint32(2 + numEntries * 12, nextIfd, true);

    const bpsLocal = 2 + numEntries * 12 + 4;
    v.setUint16(bpsLocal, 8, true);
    v.setUint16(bpsLocal + 2, 8, true);
    v.setUint16(bpsLocal + 4, 8, true);

    const stripLocal = bpsLocal + 6;
    for (let p = 0; p < pg.width * pg.height; p++) {
      buf[stripLocal + p * 3] = pg.rgb[0];
      buf[stripLocal + p * 3 + 1] = pg.rgb[1];
      buf[stripLocal + p * 3 + 2] = pg.rgb[2];
    }

    chunks.push(buf);
    currentOffset += buf.byteLength;
  });

  const total = chunks.reduce((s, c) => s + c.byteLength, 0);
  const out = new Uint8Array(total);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.byteLength;
  }
  return Buffer.from(out);
}

test.describe('PDF & Image Studio — End-to-End Browser Verification', () => {
  test('GitHub Pages subpath (/JPG-To-PDF-Converter/) loads with zero 404s or console errors and renders local PDF.js thumbnails', async ({
    page,
  }) => {
    const failedResponses: string[] = [];
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const loadedUrls: string[] = [];

    page.on('response', (resp) => {
      loadedUrls.push(resp.url());
      if (resp.status() >= 400) {
        failedResponses.push(`${resp.status()} ${resp.url()}`);
      }
    });
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });

    await page.goto('./');
    await expect(page.getByTestId('privacy-badge')).toContainText(
      '100% Client-Side • Files Never Leave Your Browser',
    );

    await page.getByTestId('hero-load-samples').click();
    const cards = page.getByTestId('page-card');
    await expect(cards).toHaveCount(6);

    // Confirm real rendered image thumbnails have non-zero intrinsic pixel width
    const firstImgWidth = await cards
      .first()
      .locator('img')
      .evaluate((el: HTMLImageElement) => el.naturalWidth);
    expect(firstImgWidth).toBeGreaterThan(50);

    // Confirm local Vite-bundled pdf.worker loaded under /JPG-To-PDF-Converter/assets/
    expect(
      loadedUrls.some((u) => u.includes('/JPG-To-PDF-Converter/assets/pdf.worker')),
    ).toBe(true);
    expect(failedResponses).toEqual([]);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('Organize & Merge: HTML5 dragTo card reordering, rotation, blank page, Document View toggle, Lightbox, and Merged PDF export', async ({
    page,
  }) => {
    await page.goto('./');
    await page.getByTestId('hero-load-samples').click();

    const cards = page.getByTestId('page-card');
    await expect(cards).toHaveCount(6);
    await expect(cards.nth(0).getByTestId('page-card-title')).toHaveText(
      '01-Architecture-Brief.pdf',
    );
    await expect(cards.nth(3).getByTestId('page-card-title')).toHaveText(
      '02-Alpine-Horizon.jpg',
    );

    // HTML5 drag-and-drop card #4 (index 3) onto card #1 (index 0)
    await cards.nth(3).dragTo(cards.nth(0));
    await expect(cards.nth(0).getByTestId('page-card-title')).toHaveText(
      '02-Alpine-Horizon.jpg',
    );

    // Keyboard accessibility reorder: Alt+ArrowRight moves card #1 -> #2, Alt+ArrowLeft moves it back #2 -> #1
    await cards.nth(0).focus();
    await page.keyboard.press('Alt+ArrowRight');
    await expect(cards.nth(1).getByTestId('page-card-title')).toHaveText(
      '02-Alpine-Horizon.jpg',
    );
    await cards.nth(1).focus();
    await page.keyboard.press('Alt+ArrowLeft');
    await expect(cards.nth(0).getByTestId('page-card-title')).toHaveText(
      '02-Alpine-Horizon.jpg',
    );

    // Rotate card #1 90° clockwise
    await cards.nth(0).getByTestId('btn-rotate-cw').click();
    await expect(cards.nth(0).getByTestId('rotation-badge')).toHaveText('90°');

    // Insert a Blank Page -> 7 pages total
    await page.getByTestId('btn-insert-blank').click();
    await expect(cards).toHaveCount(7);

    // Inspect page in Lightbox modal and close
    await cards.nth(1).getByTestId('btn-preview-page').click();
    await expect(page.getByTestId('lightbox-modal')).toBeVisible();
    await page.getByTestId('btn-close-lightbox').click();

    // Switch to Document View and back to Page View
    await page.getByTestId('view-documents').click();
    await expect(page.getByTestId('document-card')).toHaveCount(4);
    await page.getByTestId('view-pages').click();

    // Export Merged PDF and verify downloaded bytes
    const downloadPromise = page.waitForEvent('download');
    await page.getByTestId('btn-export-merged-pdf').click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('studio-merged.pdf');

    const pdfBytes = await readDownloadBytes(download);
    const mergedDoc = await PDFDocument.load(pdfBytes);
    expect(mergedDoc.getPageCount()).toBe(7);
  });

  test('Images to PDF: uploads SVG, BMP, alpha PNG, and 2-page TIFF and exports configured PDF', async ({
    page,
  }) => {
    await page.goto('./');
    await page.getByTestId('tab-images-to-pdf').click();

    const svgBytes = Buffer.from(
      '<svg viewBox="0 0 320 180"><rect width="320" height="180" rx="20" fill="#4f46e5"/><text x="160" y="100" text-anchor="middle" fill="#fff" font-size="28">Vector SVG</text></svg>',
      'utf-8',
    );
    const bmpBytes = Buffer.from(
      encodeRgbaToBmp(new Uint8Array(16 * 12 * 4).fill(210), 16, 12),
    );
    const pngBytes = Buffer.from(
      encodeRgbaToPngFallback(new Uint8Array(20 * 20 * 4).fill(140), 20, 20),
    );
    const multiTiffBytes = makeTwoPageTiffBuffer();

    await page.getByTestId('file-input').setInputFiles([
      { name: 'banner.svg', mimeType: 'image/svg+xml', buffer: svgBytes },
      { name: 'tile.bmp', mimeType: 'image/bmp', buffer: bmpBytes },
      { name: 'badge.png', mimeType: 'image/png', buffer: pngBytes },
      { name: 'multi-scan.tiff', mimeType: 'image/tiff', buffer: multiTiffBytes },
    ]);

    // 1 SVG + 1 BMP + 1 PNG + 2 TIFF pages = 5 page cards
    await expect(page.getByTestId('page-card')).toHaveCount(5);

    await page.getByTestId('select-page-size').selectOption('letter');
    await page.getByTestId('select-margin').selectOption('medium');
    await page.getByTestId('select-page-numbers').selectOption('bottom-right');
    await page.getByTestId('input-watermark').fill('APPROVED');
    await page.getByTestId('input-output-filename').fill('e2e-multi-format');
    await page.getByTestId('input-pdf-title').fill('Multi-Format E2E Spec');

    const downloadPromise = page.waitForEvent('download');
    await page.getByTestId('btn-export-images-pdf').click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('e2e-multi-format.pdf');

    const pdfBytes = await readDownloadBytes(download);
    const outPdf = await PDFDocument.load(pdfBytes);
    expect(outPdf.getPageCount()).toBe(5);
    expect(outPdf.getTitle()).toBe('Multi-Format E2E Spec');
  });

  test('PDF to Images: exports single 24-bit BMP and multi-page 150 DPI PNG ZIP archive', async ({
    page,
  }) => {
    await page.goto('./');
    await page.getByTestId('tab-pdf-to-images').click();
    await page.getByTestId('hero-load-samples').click();

    await expect(page.getByTestId('page-card')).toHaveCount(3);

    // Filter to pages 1 and 3 via range input
    await page.getByTestId('input-pdf-to-img-range').fill('1, 3');

    // Render individual BMP outputs first and verify genuine 'BM' signature
    await page.getByTestId('select-img-format').selectOption('bmp');
    await page.getByTestId('select-dpi').selectOption('72');
    await page.getByTestId('btn-render-images').click();

    await expect(page.getByTestId('rendered-image-card')).toHaveCount(2);
    const singleDlPromise = page.waitForEvent('download');
    await page.getByTestId('btn-download-single-image').first().click();
    const bmpDownload = await singleDlPromise;
    expect(bmpDownload.suggestedFilename()).toMatch(/\.bmp$/);
    const bmpBytes = await readDownloadBytes(bmpDownload);
    expect(bmpBytes[0]).toBe(0x42);
    expect(bmpBytes[1]).toBe(0x4d);

    // Export 150 DPI PNG ZIP bundle
    await page.getByTestId('select-img-format').selectOption('png');
    await page.getByTestId('select-dpi').selectOption('150');
    const zipDlPromise = page.waitForEvent('download');
    await page.getByTestId('btn-download-images-zip').click();
    const zipDownload = await zipDlPromise;
    expect(zipDownload.suggestedFilename()).toMatch(/\.zip$/);

    const zipBytes = await readDownloadBytes(zipDownload);
    const zip = await JSZip.loadAsync(zipBytes);
    const entryNames = Object.keys(zip.files);
    expect(entryNames).toHaveLength(2);
    const firstPng = await zip.files[entryNames[0]].async('uint8array');
    expect(Array.from(firstPng.subarray(0, 4))).toEqual([0x89, 0x50, 0x4e, 0x47]);
  });

  test('Split & Extract PDF: custom ranges ZIP bundle and single-page selection extraction', async ({
    page,
  }) => {
    await page.goto('./');
    await page.getByTestId('tab-split').click();
    await page.getByTestId('hero-load-samples').click();
    await expect(page.getByTestId('page-card')).toHaveCount(3);

    // 1. Custom ranges "1-2, 3" -> ZIP with 2 PDFs
    await page.getByTestId('select-split-mode').selectOption('custom-ranges');
    await page.getByTestId('input-split-ranges').fill('1-2, 3');

    const zipDlPromise = page.waitForEvent('download');
    await page.getByTestId('btn-export-split').click();
    const zipDl = await zipDlPromise;
    expect(zipDl.suggestedFilename()).toMatch(/\.zip$/);

    const zip = await JSZip.loadAsync(await readDownloadBytes(zipDl));
    const names = Object.keys(zip.files).sort();
    expect(names).toHaveLength(2);
    const chunk1 = await PDFDocument.load(await zip.files[names[0]].async('uint8array'));
    const chunk2 = await PDFDocument.load(await zip.files[names[1]].async('uint8array'));
    expect(chunk1.getPageCount()).toBe(2);
    expect(chunk2.getPageCount()).toBe(1);

    // 2. Extract single selected page -> direct .pdf download
    await page.getByTestId('select-split-mode').selectOption('extract-selected');
    await page.getByTestId('btn-select-none').click();
    await page.getByTestId('page-card').nth(1).getByTestId('btn-toggle-select').click();

    const singlePdfPromise = page.waitForEvent('download');
    await page.getByTestId('btn-export-split').click();
    const singlePdfDl = await singlePdfPromise;
    expect(singlePdfDl.suggestedFilename()).toMatch(/\.pdf$/);
    const extractedPdf = await PDFDocument.load(await readDownloadBytes(singlePdfDl));
    expect(extractedPdf.getPageCount()).toBe(1);
  });

  test('Friendly Error Toasts: corrupt image, corrupt PDF, and .heic stub show clear guidance and studio stays interactive', async ({
    page,
  }) => {
    await page.goto('./');

    await page.getByTestId('file-input').setInputFiles([
      {
        name: 'bad.jpg',
        mimeType: 'image/jpeg',
        buffer: Buffer.from('not-a-valid-jpeg-stream'),
      },
      {
        name: 'bad.pdf',
        mimeType: 'application/pdf',
        buffer: Buffer.from('%PDF-1.4\ncorrupt-pdf-body'),
      },
      {
        name: 'photo.heic',
        mimeType: 'image/heic',
        buffer: Buffer.from([
          0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63, 0x00, 0x00,
          0x00, 0x00,
        ]),
      },
    ]);

    const errorToasts = page.getByTestId('toast-error');
    await expect(errorToasts).toHaveCount(3);
    await expect(page.getByTestId('toast-stack')).toContainText(
      'bad.jpg appears corrupt or is not a valid image file.',
    );
    await expect(page.getByTestId('toast-stack')).toContainText(
      'bad.pdf appears corrupt or is not a valid PDF file.',
    );
    await expect(page.getByTestId('toast-stack')).toContainText('pillow-heif');

    // Toggle dark theme and verify studio still imports valid sample files cleanly
    await page.getByTestId('btn-theme-toggle').click();
    await page.getByTestId('hero-load-samples').click();
    await expect(page.getByTestId('page-card')).toHaveCount(6);
  });
});
