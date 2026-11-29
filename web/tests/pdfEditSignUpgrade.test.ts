import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { buildSampleVisualPdfBytes } from '../src/components/VisualCanvasWorkspace';
import {
  buildAnnotationsForExport,
  getPdfFontFamilyCss,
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
  resolvePdfFontStyle,
  sampleCoreStrokeInkColor,
  samplePerimeterMaskColor,
  sampleSurroundingBackgroundHex,
} from '../src/lib/pdfPageInspector';
import { encodeRgbaToPng } from '../src/lib/pngCodec';

describe('pdfEditSignUpgrade — High-Fidelity Font/Style Matching, Sign PDF & 3-Pass WYSIWYG Edit PDF', () => {
  it('resolves real PDF font descriptors through opaque g_d0_f* aliases and subset prefixes', () => {
    const fakeCommonObjs = {
      has: (key: string) =>
        key === 'g_d0_f1' || key === 'g_d0_f2' || key === 'g_d0_f3',
      get: (key: string) => {
        if (key === 'g_d0_f1') {
          return {
            name: 'BCDEEE+TimesNewRomanPS-BoldItalicMT',
            bold: true,
            italic: true,
            isSerifFont: true,
            ascent: 0.891,
          };
        }
        if (key === 'g_d0_f2') {
          return {
            name: 'QWERTY+Calibri-SemiBold',
            ascent: 0.86,
          };
        }
        return {
          name: 'ZXCVBN+JetBrainsMono-Oblique',
          isMonospace: true,
          ascent: 1.25, // should clamp to 1.05
        };
      },
    };

    const serifBoldItalic = resolvePdfFontStyle(
      { fontName: 'g_d0_f1' },
      { g_d0_f1: { fontFamily: 'serif', ascent: 0.89 } },
      { commonObjs: fakeCommonObjs as never }
    );
    expect(serifBoldItalic.cleanFontName).toBe('TimesNewRomanPS-BoldItalicMT');
    expect(serifBoldItalic.fontFamily).toBe('serif');
    expect(serifBoldItalic.bold).toBe(true);
    expect(serifBoldItalic.fontWeight).toBe(700);
    expect(serifBoldItalic.italic).toBe(true);
    expect(serifBoldItalic.ascentRatio).toBeCloseTo(0.891, 3);

    const sansSemiBold = resolvePdfFontStyle(
      { fontName: 'g_d0_f2' },
      { g_d0_f2: { fontFamily: 'sans-serif', ascent: 0.86 } },
      { commonObjs: fakeCommonObjs as never }
    );
    expect(sansSemiBold.cleanFontName).toBe('Calibri-SemiBold');
    expect(sansSemiBold.fontFamily).toBe('sans');
    expect(sansSemiBold.bold).toBe(true);
    expect(sansSemiBold.fontWeight).toBe(600);
    expect(sansSemiBold.italic).toBe(false);

    const monoOblique = resolvePdfFontStyle(
      { fontName: 'g_d0_f3' },
      { g_d0_f3: { fontFamily: 'monospace' } },
      { commonObjs: fakeCommonObjs as never }
    );
    expect(monoOblique.fontFamily).toBe('mono');
    expect(monoOblique.bold).toBe(false);
    expect(monoOblique.italic).toBe(true);
    expect(monoOblique.ascentRatio).toBe(1.05);

    // Calibrated CSS font stacks
    expect(getPdfFontFamilyCss('serif')).toContain('Times New Roman');
    expect(getPdfFontFamilyCss('sans')).toContain('Helvetica');
    expect(getPdfFontFamilyCss('mono')).toContain('Courier New');
  });

  it('extracts core-stroke ink colors accurately while rejecting washed-out anti-aliased fringe pixels', () => {
    const width = 40;
    const height = 24;
    const rgba = new Uint8Array(width * height * 4);
    // Fill white background
    for (let i = 0; i < width * height; i++) {
      rgba[i * 4] = 255;
      rgba[i * 4 + 1] = 255;
      rgba[i * 4 + 2] = 255;
      rgba[i * 4 + 3] = 255;
    }

    // Paint many anti-aliased fringe pixels (#93a8d8) + core navy stroke pixels (#1e3a8a = 30, 58, 138)
    for (let y = 6; y <= 17; y++) {
      for (let x = 8; x <= 31; x++) {
        const idx = (y * width + x) * 4;
        if (y >= 10 && y <= 12 && x >= 12 && x <= 27) {
          // Core stroke pixels
          rgba[idx] = 30;
          rgba[idx + 1] = 58;
          rgba[idx + 2] = 138;
        } else {
          // Washed-out anti-aliased fringe
          rgba[idx] = 147;
          rgba[idx + 1] = 168;
          rgba[idx + 2] = 216;
        }
      }
    }

    const extractedNavy = sampleCoreStrokeInkColor(
      { width, height, rgba },
      0.15,
      0.2,
      0.7,
      0.6,
      '#ffffff'
    );
    expect(extractedNavy).toBe('#1e3a8a');

    // Near-achromatic dark ink (12, 14, 15) snaps cleanly to #000000
    const blackRaster = new Uint8Array(20 * 20 * 4).fill(255);
    for (let x = 5; x < 15; x++) {
      const idx = (10 * 20 + x) * 4;
      blackRaster[idx] = 12;
      blackRaster[idx + 1] = 14;
      blackRaster[idx + 2] = 15;
    }
    expect(
      sampleCoreStrokeInkColor(
        { width: 20, height: 20, rgba: blackRaster },
        0.1,
        0.2,
        0.8,
        0.6,
        '#ffffff'
      )
    ).toBe('#000000');

    // Genuine charcoal (#1f2937 = 31, 41, 55) stays #1f2937 without snapping to #000000
    const charcoalRaster = new Uint8Array(20 * 20 * 4).fill(255);
    for (let x = 5; x < 15; x++) {
      const idx = (10 * 20 + x) * 4;
      charcoalRaster[idx] = 31;
      charcoalRaster[idx + 1] = 41;
      charcoalRaster[idx + 2] = 55;
    }
    expect(
      sampleCoreStrokeInkColor(
        { width: 20, height: 20, rgba: charcoalRaster },
        0.1,
        0.2,
        0.8,
        0.6,
        '#ffffff'
      )
    ).toBe('#1f2937');
  });

  it('detects all 5 styled regions on the Multi-Font Showcase PDF and preserves exact styling across round-trip edits', async () => {
    const sampleBytes = await buildSampleVisualPdfBytes();
    const page0 = await extractEditablePageElements(sampleBytes, 0);

    // 1. Bold Navy Serif Heading (Times-Bold, 20pt, #1e3a8a, y < 0.18)
    const heading = page0.textItems.find((t) =>
      t.text.includes('Executive Verification & Architecture Packet')
    );
    expect(heading).toBeDefined();
    expect(heading!.fontFamily).toBe('serif');
    expect(heading!.bold).toBe(true);
    expect(heading!.italic).toBe(false);
    expect(heading!.fontSizePt).toBe(20);
    expect(heading!.textColor).toBe('#1e3a8a');
    expect(heading!.y).toBeLessThan(0.18);

    // 2. Form Rows: Bold "Full Name:" split cleanly from Regular "Christopher Alexander" on same baseline
    const fullNameLabel = page0.textItems.find((t) => t.text.trim() === 'Full Name:');
    const fullNameValue = page0.textItems.find(
      (t) => t.text.trim() === 'Christopher Alexander'
    );
    expect(fullNameLabel).toBeDefined();
    expect(fullNameValue).toBeDefined();
    expect(fullNameLabel!.bold).toBe(true);
    expect(fullNameLabel!.fontFamily).toBe('sans');
    expect(fullNameValue!.bold).toBe(false);
    expect(fullNameValue!.fontFamily).toBe('sans');
    expect(fullNameValue!.fontSizePt).toBe(11);
    expect(fullNameValue!.textColor).toBe('#111827');
    expect(Math.abs(fullNameLabel!.y - fullNameValue!.y)).toBeLessThan(0.005);
    // Value mask must never overlap the label's right edge
    expect(fullNameValue!.origX).toBeGreaterThan(
      fullNameLabel!.origX + fullNameLabel!.origW * 0.92
    );

    // 3. 4-Line Serif Body Paragraph (Times-Roman, 11.5pt, measured 1.38 lineHeight, #1f2937)
    const bodyParagraph = page0.textItems.find((t) =>
      t.text.includes('architectural specifications')
    );
    expect(bodyParagraph).toBeDefined();
    expect(bodyParagraph!.fontFamily).toBe('serif');
    expect(bodyParagraph!.bold).toBe(false);
    expect(bodyParagraph!.italic).toBe(false);
    expect(bodyParagraph!.fontSizePt).toBe(11.5);
    expect(bodyParagraph!.lineHeight).toBeCloseTo(1.38, 2);
    expect(bodyParagraph!.textColor).toBe('#1f2937');
    expect(bodyParagraph!.lineCount).toBe(4);

    // 4. Italic Note (Times-Italic, 10pt, #475569)
    const italicNote = page0.textItems.find((t) =>
      t.text.startsWith('Note: Amendments')
    );
    expect(italicNote).toBeDefined();
    expect(italicNote!.fontFamily).toBe('serif');
    expect(italicNote!.italic).toBe(true);
    expect(italicNote!.bold).toBe(false);
    expect(italicNote!.fontSizePt).toBe(10);
    expect(italicNote!.textColor).toBe('#475569');

    // 5. Monospace Reference ID (Courier, 10pt, #0f766e)
    const monoRef = page0.textItems.find((t) =>
      t.text.startsWith('REF-CODE:')
    );
    expect(monoRef).toBeDefined();
    expect(monoRef!.fontFamily).toBe('mono');
    expect(monoRef!.bold).toBe(false);
    expect(monoRef!.italic).toBe(false);
    expect(monoRef!.fontSizePt).toBe(10);
    expect(monoRef!.textColor).toBe('#0f766e');

    // Embedded PNG XObject stamp present on Page 1
    expect(page0.imageItems.length).toBeGreaterThanOrEqual(1);
    expect(page0.imageItems[0].x).toBeGreaterThan(0.5);

    // Round-trip edit across all 5 styled regions!
    const docState: DocumentEditState = {
      0: {
        inspected: true,
        existingTexts: page0.textItems.map((t) => {
          if (t.id === heading!.id) {
            return {
              ...t,
              text: 'Executive Verification & Release Charter',
            };
          }
          if (t.id === fullNameValue!.id) {
            return {
              ...t,
              text: 'Eleanor Vance',
            };
          }
          if (t.id === bodyParagraph!.id) {
            return {
              ...t,
              text: t.text.replace(
                'thoroughly audited for strict',
                'independently verified for complete'
              ),
            };
          }
          if (t.id === italicNote!.id) {
            return {
              ...t,
              text: 'Note: Updated records preserve exact italic serif styling and slate tone.',
            };
          }
          if (t.id === monoRef!.id) {
            return {
              ...t,
              text: 'REF-CODE: OPDF-2026-9999-SYD',
            };
          }
          return t;
        }),
        existingImages: page0.imageItems,
        addedItems: [],
      },
    };

    const annotations = buildAnnotationsForExport(docState);
    const exportedBytes = await applyAnnotationsToPdf(sampleBytes, annotations);
    const reInspected = await extractEditablePageElements(exportedBytes, 0);

    const editedHeading = reInspected.textItems.find((t) =>
      t.text.includes('Release Charter')
    );
    expect(editedHeading).toBeDefined();
    expect(editedHeading!.fontFamily).toBe('serif');
    expect(editedHeading!.bold).toBe(true);
    expect(editedHeading!.textColor).toBe('#1e3a8a');

    const preservedLabel = reInspected.textItems.find(
      (t) => t.text.trim() === 'Full Name:'
    );
    const editedValue = reInspected.textItems.find(
      (t) => t.text.trim() === 'Eleanor Vance'
    );
    expect(preservedLabel).toBeDefined();
    expect(preservedLabel!.bold).toBe(true);
    expect(editedValue).toBeDefined();
    expect(editedValue!.bold).toBe(false);
    expect(editedValue!.fontFamily).toBe('sans');
    expect(editedValue!.textColor).toBe('#111827');
    expect(Math.abs(preservedLabel!.y - editedValue!.y)).toBeLessThan(0.005);

    const editedBody = reInspected.textItems.find((t) =>
      t.text.includes('independently verified for complete')
    );
    expect(editedBody).toBeDefined();
    expect(editedBody!.fontFamily).toBe('serif');
    expect(editedBody!.fontSizePt).toBe(11.5);
    expect(editedBody!.lineHeight).toBeCloseTo(1.38, 2);
    expect(editedBody!.textColor).toBe('#1f2937');

    const editedItalic = reInspected.textItems.find((t) =>
      t.text.includes('preserve exact italic serif')
    );
    expect(editedItalic).toBeDefined();
    expect(editedItalic!.fontFamily).toBe('serif');
    expect(editedItalic!.italic).toBe(true);
    expect(editedItalic!.textColor).toBe('#475569');

    const editedMono = reInspected.textItems.find((t) =>
      t.text.includes('OPDF-2026-9999-SYD')
    );
    expect(editedMono).toBeDefined();
    expect(editedMono!.fontFamily).toBe('mono');
    expect(editedMono!.textColor).toBe('#0f766e');
  });

  it('returns null for blank signature buffers and tightly auto-crops drawn ink strokes', async () => {
    const w = 300;
    const h = 140;
    const blankRgba = new Uint8Array(w * h * 4);
    expect(cropRgbaInkBounds(blankRgba, w, h, 8)).toBeNull();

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
    expect(cropped!.bounds.minX).toBe(53);
    expect(cropped!.bounds.maxX).toBe(137);
    expect(cropped!.bounds.minY).toBe(33);
    expect(cropped!.bounds.maxY).toBe(92);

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

  it('samples background perimeter colors, lifts marquee regions, and enforces strict 3-pass Z-order', async () => {
    const width = 100;
    const height = 100;
    const rgba = new Uint8Array(width * height * 4);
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

    expect(
      samplePerimeterMaskColor({ width, height, rgba }, 0.1, 0.06, 0.4, 0.12)
    ).toBe('#2563eb');
    expect(
      samplePerimeterMaskColor({ width, height, rgba }, 0.1, 0.5, 0.4, 0.12)
    ).toBe('#ffffff');

    const lifted = liftPageRegionToEditableImage(
      0,
      { x: 0.2, y: 0.45, width: 0.25, height: 0.2 },
      { raster: { width, height, rgba } },
      'unit'
    );
    expect(lifted.isLiftedRegion).toBe(true);
    expect(lifted.maskColor).toBe('#ffffff');

    const sampleBytes = await buildSampleVisualPdfBytes();
    const extracted = await extractEditablePageElements(sampleBytes, 0);
    const titleItem = extracted.textItems[0];
    const secondText = extracted.textItems[1];

    const docState: DocumentEditState = {
      0: {
        inspected: true,
        existingTexts: extracted.textItems.map((t) => {
          if (t.id === titleItem.id) return { ...t, text: 'UPDATED HEADER TITLE 2026' };
          if (t.id === secondText.id) return { ...t, deleted: true };
          return t;
        }),
        existingImages: extracted.imageItems,
        addedItems: [
          {
            id: 'user-text-1',
            kind: 'added-text',
            pageIndex: 0,
            x: 0.15,
            y: 0.78,
            width: 0.35,
            height: 0.04,
            text: 'First User Added Note',
            fontSizePt: 14,
            fontFamily: 'sans',
            bold: true,
            italic: false,
            lineHeight: 1.24,
            textColor: '#0f172a',
          },
          {
            id: 'user-whiteout-2',
            kind: 'added-shape',
            shapeType: 'whiteout',
            pageIndex: 0,
            x: 0.14,
            y: 0.77,
            width: 0.36,
            height: 0.06,
            strokeColor: '#ffffff',
            fillColor: '#ffffff',
            strokeWidth: 0,
          },
        ],
      },
    };

    const built = buildAnnotationsForExport(docState);
    const layers = built.map((a) => a.layer);
    expect(layers.indexOf('source-replacement')).toBeGreaterThan(
      layers.lastIndexOf('source-mask')
    );
    expect(layers.indexOf('user')).toBeGreaterThan(
      layers.lastIndexOf('source-replacement')
    );

    const scrambled: PdfAnnotation[] = [built[built.length - 1], built[0]];
    const sorted = sortAnnotationsForExport(scrambled);
    expect(sorted[0].layer).toBe('source-mask');
    expect(sorted[1].layer).toBe('user');

    const typed = renderTypedSignaturePng('Alex Morgan', '#1d4ed8', 'script');
    expect(typed.pngBytes.byteLength).toBeGreaterThan(32);
    expect(toWinAnsiSafe('Done ✅ → Café — 2026')).toBe(
      'Done [OK] -> Café - 2026'
    );
  });

  it('preserves originMaskBox separation, avoids stray glyph gray-tinting on light paper, and reflows expanded 5-line paragraphs cleanly', async () => {
    const width = 100;
    const height = 100;
    const rgba = new Uint8Array(width * height * 4).fill(255);
    for (let x = 15; x < 25; x++) {
      const idx = (64 * width + x) * 4;
      rgba[idx] = 15;
      rgba[idx + 1] = 23;
      rgba[idx + 2] = 42;
    }
    expect(
      sampleSurroundingBackgroundHex({ width, height, rgba }, 0.1, 0.5, 0.4, 0.12)
    ).toBe('#ffffff');

    const sampleBytes = await buildSampleVisualPdfBytes();
    const extracted = await extractEditablePageElements(sampleBytes, 0);
    const para = extracted.textItems.find((t) => t.isParagraph)!;
    expect(para).toBeDefined();
    expect(para.originMaskBox).toBeDefined();
    expect(para.originMaskBox!.x).toBeLessThanOrEqual(para.x);

    const expandedParagraph =
      'This document certifies that Benny Hwang has completed full identity verification and agrees to uphold all security, privacy, reliability, and product engineering standards established across the entire organization. Furthermore, all amendments recorded on this form have been reviewed, reflowed cleanly across five wrapped lines, and approved for immediate execution.';

    const docState: DocumentEditState = {
      0: {
        inspected: true,
        existingTexts: extracted.textItems.map((t) =>
          t.id === para.id ? { ...t, text: expandedParagraph } : t
        ),
        existingImages: extracted.imageItems,
        addedItems: [],
      },
    };

    const exportedBytes = await applyAnnotationsToPdf(
      sampleBytes,
      buildAnnotationsForExport(docState)
    );
    const afterPage0 = await extractEditablePageElements(exportedBytes, 0);
    const afterPara = afterPage0.textItems.find((t) =>
      t.text.includes('reflowed cleanly across five wrapped lines')
    );
    expect(afterPara).toBeDefined();
    expect(afterPara!.lineCount).toBeGreaterThanOrEqual(4);
    expect(afterPara!.origX + afterPara!.origW).toBeLessThanOrEqual(0.98);
  });
});
