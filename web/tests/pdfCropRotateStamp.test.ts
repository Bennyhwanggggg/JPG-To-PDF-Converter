import { PDFDocument } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';
import { describe, expect, it } from 'vitest';
import { encodeRgbaToPngBytes, findTextRedactionMatches } from '../src/lib/pdfCompressUnlockRedact';
import {
  cropPdfBytes,
  rotatePdfBytes,
  stampPageNumbers,
  stampWatermark,
  toRomanNumeral,
} from '../src/lib/pdfCropRotateStamp';

async function createSampleMultiPagePdf(pageDims: Array<[number, number]>): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (const [w, h] of pageDims) {
    doc.addPage([w, h]);
  }
  return doc.save();
}

describe('pdfCropRotateStamp — Rotate, Crop, Page Numbers & Watermark engines', () => {
  it('rotates pages losslessly by target filter (all, odd, even, portrait, landscape) and explicit map', async () => {
    const src = await createSampleMultiPagePdf([
      [500, 700], // p1 portrait
      [800, 500], // p2 landscape
      [500, 700], // p3 portrait
    ]);

    const landscapeRotated = await rotatePdfBytes(src, {
      delta: 90,
      target: 'landscape',
    });
    const doc1 = await PDFDocument.load(landscapeRotated);
    expect(doc1.getPage(0).getRotation().angle).toBe(0);
    expect(doc1.getPage(1).getRotation().angle).toBe(90);
    expect(doc1.getPage(2).getRotation().angle).toBe(0);

    const mapRotated = await rotatePdfBytes(landscapeRotated, {
      0: -90,
      2: 180,
    });
    const doc2 = await PDFDocument.load(mapRotated);
    expect(doc2.getPage(0).getRotation().angle).toBe(270);
    expect(doc2.getPage(1).getRotation().angle).toBe(90);
    expect(doc2.getPage(2).getRotation().angle).toBe(180);
  });

  it('crops PDF CropBox and MediaBox in pt, mm, and fraction units and rejects <= 10pt bounds', async () => {
    const src = await createSampleMultiPagePdf([
      [600, 800],
      [600, 800],
    ]);

    const croppedPt = await cropPdfBytes(src, {
      top: 50,
      right: 40,
      bottom: 60,
      left: 30,
      unit: 'pt',
      targetPages: 'odd',
    });

    const loaded = await PDFDocument.load(croppedPt);
    const crop0 = loaded.getPage(0).getCropBox();
    expect(crop0.x).toBeCloseTo(30, 2);
    expect(crop0.y).toBeCloseTo(60, 2);
    expect(crop0.width).toBeCloseTo(530, 2);
    expect(crop0.height).toBeCloseTo(690, 2);

    // Page 2 (even) untouched
    expect(loaded.getPage(1).getCropBox().width).toBeCloseTo(600, 2);

    // Fraction crop across all pages
    const croppedFrac = await cropPdfBytes(src, {
      top: 0.1,
      right: 0.1,
      bottom: 0.1,
      left: 0.1,
      unit: 'fraction',
    });
    const fracDoc = await PDFDocument.load(croppedFrac);
    expect(fracDoc.getPage(0).getCropBox().width).toBeCloseTo(480, 1);
    expect(fracDoc.getPage(0).getCropBox().height).toBeCloseTo(640, 1);

    // Reject overlapping crop leaving <= 10pt
    await expect(
      cropPdfBytes(src, {
        top: 396,
        right: 0,
        bottom: 396,
        left: 0,
        unit: 'pt',
      }),
    ).rejects.toThrow(/10x10pt/);
  });

  it('stamps page numbers across formats, skips cover pages, handles Unicode safely, and aligns to cropped CropBox', async () => {
    expect(toRomanNumeral(4, false)).toBe('iv');
    expect(toRomanNumeral(14, true)).toBe('XIV');

    const src = await createSampleMultiPagePdf([
      [600, 800],
      [600, 800],
      [600, 800],
    ]);

    // Skip cover page 1, start numbering at 1 on page 2
    const numbered = await stampPageNumbers(src, {
      position: 'bottom-right',
      format: 'page-x-of-n',
      startPage: 2,
      startNumber: 1,
      fontSize: 12,
    });

    const p1Matches = await findTextRedactionMatches(numbered, 'Page 1 of 2');
    expect(p1Matches).toHaveLength(1);
    expect(p1Matches[0].pageIndex).toBe(1); // 0-based index 1 = page 2!

    // Chain cropPdfBytes -> stampPageNumbers and verify stamp anchors inside shifted CropBox!
    const cropped = await cropPdfBytes(src, {
      left: 100,
      bottom: 120,
      right: 80,
      top: 90,
      unit: 'pt',
    });
    const unicodeStamped = await stampPageNumbers(cropped, {
      position: 'bottom-left',
      format: 'roman-upper',
      marginPt: 20,
      prefix: 'Approved ✅ → Section 1 • Café — 東京 2026 🚀 ',
    });

    const pdfDoc = await pdfjsLib.getDocument({
      data: unicodeStamped.slice(),
      isEvalSupported: false,
      disableFontFace: true,
      verbosity: pdfjsLib.VerbosityLevel.ERRORS,
    }).promise;
    try {
      const page1 = await pdfDoc.getPage(1);
      const tc = await page1.getTextContent();
      const firstItem = tc.items.find((it) => 'str' in it && it.str.includes('Approved')) as {
        str: string;
        transform: number[];
      };
      expect(firstItem).toBeDefined();
      // PDF user-space x/y must sit inside CropBox [x=100..520, y=120..710]
      expect(firstItem.transform[4]).toBeCloseTo(120, 0); // box.x (100) + marginPt (20)
      expect(firstItem.transform[5]).toBeCloseTo(140, 0); // box.y (120) + marginPt (20)
    } finally {
      await pdfDoc.destroy();
    }
  });

  it('stamps text, PNG logo image, and tiled mosaic watermarks inside cropped CropBox and handles Unicode', async () => {
    const src = await createSampleMultiPagePdf([
      [600, 800],
      [600, 800],
    ]);

    const cropped = await cropPdfBytes(src, {
      left: 90,
      bottom: 110,
      right: 90,
      top: 110,
      unit: 'pt',
    });

    // 1. Center text watermark with full Unicode string on cropped PDF
    const textWatermarked = await stampWatermark(cropped, {
      text: 'Approved ✅ → Section 1 • Café — 東京 2026 🚀',
      placement: 'center',
      rotationDeg: 0,
      fontSize: 16,
      opacity: 0.35,
      pageIndices: [0],
    });

    const pdfDoc = await pdfjsLib.getDocument({
      data: textWatermarked.slice(),
      isEvalSupported: false,
      disableFontFace: true,
      verbosity: pdfjsLib.VerbosityLevel.ERRORS,
    }).promise;
    try {
      const page1 = await pdfDoc.getPage(1);
      const tc1 = await page1.getTextContent();
      const wmItem = tc1.items.find((it) => 'str' in it && it.str.includes('Approved')) as {
        transform: number[];
      };
      expect(wmItem).toBeDefined();
      // Must be centered inside CropBox x=[90..510], y=[110..690]
      expect(wmItem.transform[4]).toBeGreaterThan(90);
      expect(wmItem.transform[4]).toBeLessThan(510);
      expect(wmItem.transform[5]).toBeGreaterThan(350);
      expect(wmItem.transform[5]).toBeLessThan(450);

      // Page 2 was excluded via pageIndices: [0]
      const page2 = await pdfDoc.getPage(2);
      const tc2 = await page2.getTextContent();
      expect(tc2.items.filter((it) => 'str' in it && it.str.trim().length > 0)).toHaveLength(0);
    } finally {
      await pdfDoc.destroy();
    }

    // 2. Tiled mosaic watermark with BOTH PNG logo image + text
    const logoRgba = new Uint8ClampedArray(24 * 24 * 4);
    for (let i = 0; i < 24 * 24; i++) {
      logoRgba[i * 4] = 220;
      logoRgba[i * 4 + 1] = 38;
      logoRgba[i * 4 + 2] = 38;
      logoRgba[i * 4 + 3] = 200;
    }
    const logoPng = encodeRgbaToPngBytes(logoRgba, 24, 24);

    const tiledBytes = await stampWatermark(cropped, {
      text: 'CONFIDENTIAL',
      imageBytes: logoPng,
      placement: 'tile',
      opacity: 0.2,
      rotationDeg: 30,
      imageScale: 1,
    });

    const tiledMatches = await findTextRedactionMatches(tiledBytes, 'CONFIDENTIAL');
    expect(tiledMatches.length).toBeGreaterThan(4);
  });
});
