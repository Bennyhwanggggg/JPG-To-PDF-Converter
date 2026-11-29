import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import {
  buildSampleVisualPdfBytes,
  createRichSamplePdfForCanvas,
} from '../src/components/VisualCanvasWorkspace';
import {
  buildAnnotationsForExport,
  isExistingTextModified,
  type DocumentEditState,
} from '../src/components/canvas/EditPdfStudio';
import { findTextRedactionMatches } from '../src/lib/pdfCompressUnlockRedact';
import {
  applyAnnotationsToPdf,
  applySignaturesToPdf,
  cropRgbaInkBounds,
  encodeBytesToBase64,
  encodeRgbaToPng,
  renderTypedSignaturePng,
  sortAnnotationsForExport,
  toWinAnsiSafe,
  type PdfAnnotation,
  type TextPdfAnnotation,
} from '../src/lib/pdfEditAndSign';
import {
  extractEditablePageElements,
  liftPageRegionToEditableImage,
  samplePerimeterMaskColor,
  sampleSurroundingBackgroundHex,
} from '../src/lib/pdfPageInspector';

describe('pdfEditSignUpgrade — Smart Field/Paragraph Grouping, Origin Masking, Baseline Parity & Reflow', () => {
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
    expect(cropped!.bounds.minX).toBe(59 - 6);
    expect(cropped!.bounds.maxX).toBe(131 + 6);
    expect(cropped!.bounds.minY).toBe(39 - 6);
    expect(cropped!.bounds.maxY).toBe(86 + 6);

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

  it('keeps stacked form fields separate while merging multi-line prose into ONE reflowable paragraph block', async () => {
    const sampleBytes = await createRichSamplePdfForCanvas();
    expect(buildSampleVisualPdfBytes).toBe(createRichSamplePdfForCanvas);

    const page0 = await extractEditablePageElements(sampleBytes, 0);

    // Top banner title (y < 0.18, bold)
    const topTitle = page0.textItems.find((t) =>
      t.text.includes('VERIFICATION PACKET')
    );
    expect(topTitle).toBeDefined();
    expect(topTitle!.y).toBeLessThan(0.18);
    expect(topTitle!.bold).toBe(true);
    expect(isExistingTextModified(topTitle!)).toBe(false);

    // Stacked form fields MUST remain separate editable blocks!
    const nameField = page0.textItems.find((t) =>
      t.text.startsWith('Full Name: Christopher Alexander')
    );
    const dobField = page0.textItems.find((t) =>
      t.text.startsWith('Date of Birth: 14/03/1990')
    );
    const deptField = page0.textItems.find((t) =>
      t.text.startsWith('Department: Product Engineering')
    );
    expect(nameField).toBeDefined();
    expect(dobField).toBeDefined();
    expect(deptField).toBeDefined();
    expect(nameField!.id).not.toBe(dobField!.id);
    expect(dobField!.id).not.toBe(deptField!.id);
    expect(nameField!.isParagraph).toBe(false);
    expect(dobField!.isParagraph).toBe(false);

    // 3-line body paragraph MUST merge into ONE single paragraph block!
    const paragraphBlock = page0.textItems.find((t) =>
      t.text.includes('This document certifies that the applicant named above')
    );
    expect(paragraphBlock).toBeDefined();
    expect(paragraphBlock!.isParagraph).toBe(true);
    expect(paragraphBlock!.lineCount).toBe(3);
    expect(paragraphBlock!.text).toContain('signature and approval.');

    // Generous originMaskBox padding (>= 0.004) covering ascenders & descenders
    expect(paragraphBlock!.originMaskBox.x).toBeLessThan(paragraphBlock!.x);
    expect(paragraphBlock!.originMaskBox.width).toBeGreaterThan(0.75);

    // Embedded PNG badge image XObject on Page 1
    expect(page0.imageItems.length).toBeGreaterThanOrEqual(1);
    const stampImg = page0.imageItems[0];
    expect(stampImg.x).toBeGreaterThan(0.5);
    expect(stampImg.imageDataUrl.startsWith('data:image/png;base64,')).toBe(true);
  });

  it('merges same-line split spans (dx <= 1.5*fs) while keeping wide multi-column fields separate & dead-level on export', async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage([595.28, 841.89]);
    const boldFont = await doc.embedFont(StandardFonts.HelveticaBold);
    const regFont = await doc.embedFont(StandardFonts.Helvetica);

    // Split spans on the left (`dx` small) + wide gap to right column (`dx` > 1.5 * 12 = 18pt)
    page.drawText('Name: ', { x: 48, y: 740, size: 12, font: boldFont });
    page.drawText('John', { x: 88, y: 740, size: 12, font: regFont });
    page.drawText('Citizen', { x: 118, y: 740, size: 12, font: regFont });
    page.drawText('Date of Birth: 01/01/1990', {
      x: 280,
      y: 740,
      size: 12,
      font: regFont,
    });

    // Adjacent unedited label + editable value column on row 2 for exact 0.90*fontSizePt baseline verification
    page.drawText('Applicant Label:', {
      x: 48,
      y: 700,
      size: 12,
      font: boldFont,
      color: rgb(0.1, 0.1, 0.15),
    });
    page.drawText('Christopher Alexander', {
      x: 185,
      y: 700,
      size: 12,
      font: regFont,
      color: rgb(0.1, 0.1, 0.15),
    });

    const rawBytes = new Uint8Array(await doc.save());
    const extracted = await extractEditablePageElements(rawBytes, 0);

    expect(extracted.textItems).toHaveLength(4);
    expect(extracted.textItems[0].text).toBe('Name: John Citizen');
    expect(extracted.textItems[1].text).toBe('Date of Birth: 01/01/1990');
    expect(extracted.textItems[2].text).toBe('Applicant Label:');
    expect(extracted.textItems[3].text).toBe('Christopher Alexander');

    // Edit "Christopher Alexander" -> "Benny Hwang" and export
    const docState: DocumentEditState = {
      0: {
        inspected: true,
        existingTexts: extracted.textItems.map((item, i) =>
          i === 3 ? { ...item, text: 'Benny Hwang' } : item
        ),
        existingImages: [],
        addedItems: [],
      },
    };
    const annotations = buildAnnotationsForExport(docState);

    // Polish Fix #2: source-replacement text defaults to paper background (`item.maskColor`)
    const replText = annotations.find(
      (a) => a.layer === 'source-replacement'
    ) as TextPdfAnnotation;
    expect(replText).toBeDefined();
    expect(replText.backgroundColor).toBe('#ffffff');

    // Polish Fix #3: Exported baseline of "Benny Hwang" matches unedited "Applicant Label:" to < 0.002!
    const exportedBytes = await applyAnnotationsToPdf(rawBytes, annotations);
    const reInspected = await extractEditablePageElements(exportedBytes, 0);
    const labelAfter = reInspected.textItems.find(
      (t) => t.text === 'Applicant Label:'
    )!;
    const valueAfter = reInspected.textItems.find(
      (t) => t.text === 'Benny Hwang'
    )!;
    expect(Math.abs(labelAfter.y - valueAfter.y)).toBeLessThan(0.002);
  });

  it('samples pure outer-border paper background without dark glyph tinting and lifts marquee regions', () => {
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

    // Add a few stray dark glyph pixels right along the bottom perimeter on white paper
    for (let x = 15; x < 25; x++) {
      const idx = (64 * width + x) * 4;
      rgba[idx] = 15;
      rgba[idx + 1] = 23;
      rgba[idx + 2] = 42;
    }

    expect(
      samplePerimeterMaskColor({ width, height, rgba }, 0.1, 0.06, 0.4, 0.12)
    ).toBe('#2563eb');
    expect(
      sampleSurroundingBackgroundHex({ width, height, rgba }, 0.1, 0.5, 0.4, 0.12)
    ).toBe('#ffffff');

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

  it('reflows expanded 5-line paragraphs cleanly within box width and enforces 3-pass Z-order', async () => {
    const sampleBytes = await createRichSamplePdfForCanvas();
    const extracted = await extractEditablePageElements(sampleBytes, 0);

    const para = extracted.textItems.find((t) => t.isParagraph)!;
    const embeddedImg = extracted.imageItems[0];

    const expandedParagraph =
      'This document certifies that Benny Hwang has completed full identity verification and agrees to uphold all security, privacy, reliability, and product engineering standards established across the entire organization. Furthermore, all amendments recorded on this form have been reviewed, reflowed cleanly across five wrapped lines, and approved for immediate execution.';

    const docState: DocumentEditState = {
      0: {
        inspected: true,
        existingTexts: extracted.textItems.map((t) =>
          t.id === para.id ? { ...t, text: expandedParagraph } : t
        ),
        existingImages: extracted.imageItems.map((im) =>
          im.id === embeddedImg.id ? { ...im, x: 0.62, y: 0.14 } : im
        ),
        addedItems: [
          {
            id: 'user-text-1',
            kind: 'added-text',
            pageIndex: 0,
            x: 0.12,
            y: 0.76,
            width: 0.38,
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
            x: 0.11,
            y: 0.75,
            width: 0.4,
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
    expect(sortAnnotationsForExport(scrambled)[0].layer).toBe('source-mask');

    const exportedBytes = await applyAnnotationsToPdf(sampleBytes, built);
    const afterPage0 = await extractEditablePageElements(exportedBytes, 0);
    const afterPara = afterPage0.textItems.find((t) =>
      t.text.includes('reflowed cleanly across five wrapped lines')
    );
    expect(afterPara).toBeDefined();
    expect(afterPara!.lineCount).toBeGreaterThanOrEqual(4);
    expect(afterPara!.origX + afterPara!.origW).toBeLessThanOrEqual(0.98);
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
