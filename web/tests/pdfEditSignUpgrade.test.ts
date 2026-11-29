import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { buildSampleVisualPdfBytes } from '../src/components/VisualCanvasWorkspace';
import {
  buildAnnotationsForExport,
  type DocumentEditState,
} from '../src/components/canvas/EditPdfStudio';
import { findTextRedactionMatches } from '../src/lib/pdfCompressUnlockRedact';
import {
  applyAnnotationsToPdf,
  applySignaturesToPdf,
  cropRgbaInkBounds,
  encodeBytesToBase64,
  renderTypedSignaturePng,
  sortAnnotationsForExport,
  toWinAnsiSafe,
  type PdfAnnotation,
} from '../src/lib/pdfEditAndSign';
import {
  extractEditablePageElements,
  liftPageRegionToEditableImage,
  samplePerimeterMaskColor,
} from '../src/lib/pdfPageInspector';
import { encodeRgbaToPng } from '../src/lib/pngCodec';

describe('pdfEditSignUpgrade — Sign PDF auto-crop, Page Inspector & 3-Pass WYSIWYG Edit PDF', () => {
  it('returns null for blank signature buffers and tightly auto-crops drawn ink strokes', async () => {
    const w = 300;
    const h = 140;
    const blankRgba = new Uint8Array(w * h * 4);
    expect(cropRgbaInkBounds(blankRgba, w, h, 8)).toBeNull();

    // Draw a diagonal Royal Blue (#1d4ed8) stroke from (60, 40) to (130, 85)
    const drawnRgba = new Uint8Array(w * h * 4);
    for (let t = 0; t <= 70; t++) {
      const x = 60 + t;
      const y = Math.round(40 + (t * 45) / 70);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const px = x + dx;
          const py = y + dy;
          const idx = (py * w + px) * 4;
          drawnRgba[idx] = 0x1d;
          drawnRgba[idx + 1] = 0x4e;
          drawnRgba[idx + 2] = 0xd8;
          drawnRgba[idx + 3] = 255;
        }
      }
    }

    const cropped = cropRgbaInkBounds(drawnRgba, w, h, 6);
    expect(cropped).not.toBeNull();
    expect(cropped!.bounds.minX).toBe(59 - 6);
    expect(cropped!.bounds.maxX).toBe(131 + 6);
    expect(cropped!.bounds.minY).toBe(39 - 6);
    expect(cropped!.bounds.maxY).toBe(86 + 6);
    expect(cropped!.width).toBe(137 - 53 + 1);
    expect(cropped!.height).toBe(92 - 33 + 1);

    // Stamp cropped signature PNG onto a 2-page PDF and verify output
    const pngBytes = encodeRgbaToPng(
      cropped!.width,
      cropped!.height,
      cropped!.croppedRgba
    );
    const dataUrl = `data:image/png;base64,${encodeBytesToBase64(pngBytes)}`;

    const doc = await PDFDocument.create();
    doc.addPage([595.28, 841.89]);
    doc.addPage([595.28, 841.89]);
    const rawPdf = new Uint8Array(await doc.save());

    const signedBytes = await applySignaturesToPdf(rawPdf, [
      {
        pageIndex: 0,
        applyToAllPages: true,
        x: 0.36,
        y: 0.55,
        width: 0.28,
        height: 0.1,
        dataUrl,
        signerName: 'Jane Signer ✅',
        dateText: '2026-11-29',
        includeCaption: true,
      },
    ]);

    const inspectedPage0 = await extractEditablePageElements(signedBytes, 0);
    const inspectedPage1 = await extractEditablePageElements(signedBytes, 1);
    expect(inspectedPage0.imageItems.length).toBeGreaterThanOrEqual(1);
    expect(inspectedPage1.imageItems.length).toBeGreaterThanOrEqual(1);

    const captionMatches = await findTextRedactionMatches(
      signedBytes,
      'Signed by: Jane Signer [OK]'
    );
    expect(captionMatches).toHaveLength(2);
  });

  it('extracts both existing text blocks (including top y < 0.18 title) and embedded PNG XObject from Sample PDF', async () => {
    const sampleBytes = await buildSampleVisualPdfBytes();
    const page0 = await extractEditablePageElements(sampleBytes, 0);

    expect(page0.textItems.length).toBeGreaterThanOrEqual(5);
    const topTitle = page0.textItems.find(
      (t) =>
        t.text.includes('Q4 DESIGN') ||
        t.text.includes('Client-Side Document Studio') ||
        t.text.includes('VERIFICATION PACKET')
    );
    expect(topTitle).toBeDefined();
    expect(topTitle!.y).toBeLessThan(0.18);
    expect(topTitle!.bold).toBe(true);

    // Sample PDF must embed at least 1 raster PNG XObject on Page 1!
    expect(page0.imageItems.length).toBeGreaterThanOrEqual(1);
    const stampImg = page0.imageItems[0];
    expect(stampImg.x).toBeGreaterThan(0.5);
    expect(stampImg.width).toBeGreaterThan(0.15);
    expect(stampImg.height).toBeGreaterThan(0.06);
    expect(stampImg.imageDataUrl.startsWith('data:image/png;base64,')).toBe(true);
  });

  it('samples background perimeter colors and lifts arbitrary marquee regions cleanly', () => {
    const width = 100;
    const height = 100;
    const rgba = new Uint8Array(width * height * 4);
    // Fill top 30 rows with header blue (#2563eb -> 37, 99, 235), rest white
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = (y * width + x) * 4;
        if (y < 30) {
          rgba[idx] = 37;
          rgba[idx + 1] = 99;
          rgba[idx + 2] = 235;
        } else {
          rgba[idx] = 255;
          rgba[idx + 1] = 255;
          rgba[idx + 2] = 255;
        }
        rgba[idx + 3] = 255;
      }
    }

    const headerBg = samplePerimeterMaskColor(
      { width, height, rgba },
      0.1,
      0.06,
      0.4,
      0.12
    );
    expect(headerBg).toBe('#2563eb');

    const bodyBg = samplePerimeterMaskColor(
      { width, height, rgba },
      0.1,
      0.5,
      0.4,
      0.12
    );
    expect(bodyBg).toBe('#ffffff');

    const lifted = liftPageRegionToEditableImage(
      0,
      { x: 0.2, y: 0.45, width: 0.25, height: 0.2 },
      { raster: { width, height, rgba } },
      'unit'
    );
    expect(lifted.isLiftedRegion).toBe(true);
    expect(lifted.maskColor).toBe('#ffffff');
    expect(lifted.imageDataUrl.startsWith('data:image/png;base64,')).toBe(true);
  });

  it('enforces strict 3-pass Z-order: Pass 1 source-mask -> Pass 2 source-replacement -> Pass 3 user items in creation order', async () => {
    const sampleBytes = await buildSampleVisualPdfBytes();
    const extracted = await extractEditablePageElements(sampleBytes, 0);

    const titleItem = extracted.textItems[0];
    const secondText = extracted.textItems[1];
    const thirdText = extracted.textItems[2];
    const embeddedImg = extracted.imageItems[0];

    const docState: DocumentEditState = {
      0: {
        inspected: true,
        existingTexts: extracted.textItems.map((t) => {
          if (t.id === titleItem.id) {
            return { ...t, text: 'UPDATED HEADER TITLE 2026' };
          }
          if (t.id === secondText.id) {
            return { ...t, x: secondText.x + 0.08, y: secondText.y + 0.12 };
          }
          if (t.id === thirdText.id) {
            return { ...t, deleted: true };
          }
          return t;
        }),
        existingImages: extracted.imageItems.map((im) =>
          im.id === embeddedImg.id
            ? { ...im, x: 0.12, y: 0.62 }
            : im
        ),
        addedItems: [
          {
            id: 'user-text-1',
            kind: 'added-text',
            pageIndex: 0,
            x: 0.15,
            y: 0.78,
            width: 0.3,
            height: 0.04,
            text: 'First User Added Note',
            fontSizePt: 14,
            fontFamily: 'sans',
            bold: true,
            textColor: '#0f172a',
          },
          {
            id: 'user-whiteout-2',
            kind: 'added-shape',
            shapeType: 'whiteout',
            pageIndex: 0,
            x: 0.14,
            y: 0.77,
            width: 0.32,
            height: 0.06,
            strokeColor: '#ffffff',
            fillColor: '#ffffff',
            strokeWidth: 0,
          },
          {
            id: 'user-rect-3',
            kind: 'added-shape',
            shapeType: 'rect',
            pageIndex: 0,
            x: 0.5,
            y: 0.75,
            width: 0.25,
            height: 0.08,
            strokeColor: '#1d4ed8',
            strokeWidth: 2,
          },
        ],
      },
    };

    const built = buildAnnotationsForExport(docState);

    // Verify Pass 1 (all source-mask), Pass 2 (all source-replacement), Pass 3 (all user in exact creation order)
    const layers = built.map((a) => a.layer);
    const firstReplIdx = layers.indexOf('source-replacement');
    const lastMaskIdx = layers.lastIndexOf('source-mask');
    const firstUserIdx = layers.indexOf('user');
    const lastReplIdx = layers.lastIndexOf('source-replacement');

    expect(lastMaskIdx).toBeGreaterThanOrEqual(0);
    expect(firstReplIdx).toBeGreaterThan(lastMaskIdx);
    expect(firstUserIdx).toBeGreaterThan(lastReplIdx);

    const userIds = built
      .filter((a) => a.layer === 'user')
      .map((a) => a.id);
    expect(userIds).toEqual([
      'user-text-1',
      'user-whiteout-2',
      'user-rect-3',
    ]);

    // Also verify sortAnnotationsForExport re-sorts scrambled input while preserving Pass 3 creation order
    const scrambled: PdfAnnotation[] = [
      built[built.length - 2], // user-whiteout-2
      built[firstReplIdx], // source-replacement
      built[built.length - 1], // user-rect-3
      built[0], // source-mask
    ];
    const sorted = sortAnnotationsForExport(scrambled);
    expect(sorted[0].layer).toBe('source-mask');
    expect(sorted[1].layer).toBe('source-replacement');
    expect(sorted[2].id).toBe('user-whiteout-2');
    expect(sorted[3].id).toBe('user-rect-3');

    // Export edited PDF and verify text content & image count
    const exportedBytes = await applyAnnotationsToPdf(sampleBytes, built);
    const updatedMatches = await findTextRedactionMatches(
      exportedBytes,
      'UPDATED HEADER TITLE 2026'
    );
    expect(updatedMatches.length).toBeGreaterThanOrEqual(1);

    const addedMatches = await findTextRedactionMatches(
      exportedBytes,
      'First User Added Note'
    );
    expect(addedMatches.length).toBeGreaterThanOrEqual(1);
  });

  it('supports typed signature PNG helper and WinAnsi Unicode sanitization', () => {
    const typed = renderTypedSignaturePng('Alex Morgan', '#1d4ed8', 'script');
    expect(typed.pngBytes.byteLength).toBeGreaterThan(32);
    expect(typed.dataUrl.startsWith('data:image/png;base64,')).toBe(true);
    expect(toWinAnsiSafe('Done ✅ → Café — 2026')).toBe(
      'Done [OK] -> Café - 2026'
    );
  });
});
