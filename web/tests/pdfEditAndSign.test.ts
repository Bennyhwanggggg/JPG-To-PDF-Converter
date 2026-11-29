import { PDFDocument, StandardFonts } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { findTextRedactionMatches } from '../src/lib/pdfCompressUnlockRedact';
import {
  applyAnnotationsToPdf,
  applySignaturesToPdf,
  encodeBytesToBase64,
  encodeRgbaToPng,
  wrapTextLines,
} from '../src/lib/pdfEditAndSign';

function toPngDataUrl(pngBytes: Uint8Array): string {
  return `data:image/png;base64,${encodeBytesToBase64(pngBytes)}`;
}

function makeTestPng(width = 48, height = 20): Uint8Array {
  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    rgba[i * 4] = 20;
    rgba[i * 4 + 1] = 40;
    rgba[i * 4 + 2] = 160;
    rgba[i * 4 + 3] = 255;
  }
  return encodeRgbaToPng(width, height, rgba);
}

describe('pdfEditAndSign — Width-aware wrapping, annotations & Sign PDF engines', () => {
  it('wraps multi-line paragraphs and ultra-long unbroken tokens strictly within maxWidthPt', async () => {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);

    const prose =
      'This paragraph contains multiple flowing sentences that must wrap cleanly within the target column width.\nExplicit second paragraph line.';
    const wrapped = wrapTextLines(prose, font, 12, 220);
    expect(wrapped.length).toBeGreaterThanOrEqual(4);
    expect(wrapped[wrapped.length - 1]).toBe('Explicit second paragraph line.');
    for (const ln of wrapped) {
      expect(font.widthOfTextAtSize(ln, 12)).toBeLessThanOrEqual(222);
    }

    const longUrl = `https://openpdf.bennyhwang.me/${'verylongtoken'.repeat(8)}`;
    const urlLines = wrapTextLines(longUrl, font, 12, 180);
    expect(urlLines.length).toBeGreaterThanOrEqual(3);
    for (const ln of urlLines) {
      expect(font.widthOfTextAtSize(ln, 12)).toBeLessThanOrEqual(182);
    }
  });

  it('applies wrapped text, rect, highlight, ellipse, line, ink, and image annotations including Unicode safely', async () => {
    const baseDoc = await PDFDocument.create();
    baseDoc.addPage([600, 800]);
    baseDoc.addPage([600, 800]);
    const baseBytes = await baseDoc.save();

    const stampPng = makeTestPng(32, 32);

    const annotatedBytes = await applyAnnotationsToPdf(baseBytes, [
      {
        kind: 'text',
        pageIndex: 0,
        x: 0.1,
        y: 0.12,
        width: 0.42,
        text: 'Approved ✅ → Section 1 • Café — 東京 2026 🚀\nSecond Annotation Line that wraps cleanly when exceeding box width',
        fontSize: 14,
        bold: true,
        color: '#111827',
        backgroundColor: '#fef9c3',
      },
      {
        kind: 'highlight',
        pageIndex: 0,
        x: 0.1,
        y: 0.28,
        width: 0.45,
        height: 0.04,
      },
      {
        kind: 'rect',
        pageIndex: 0,
        x: 0.1,
        y: 0.36,
        width: 0.3,
        height: 0.1,
        strokeColor: '#dc2626',
        fillColor: '#fee2e2',
        strokeWidth: 2,
      },
      {
        kind: 'ellipse',
        pageIndex: 0,
        x: 0.5,
        y: 0.36,
        width: 0.25,
        height: 0.1,
        strokeColor: '#2563eb',
        strokeWidth: 2,
      },
      {
        kind: 'line',
        pageIndex: 0,
        x1: 0.1,
        y1: 0.55,
        x2: 0.8,
        y2: 0.55,
        strokeColor: '#16a34a',
        strokeWidth: 3,
      },
      {
        kind: 'ink',
        pageIndex: 0,
        points: [
          { x: 0.15, y: 0.65 },
          { x: 0.22, y: 0.62 },
          { x: 0.3, y: 0.67 },
          { x: 0.38, y: 0.64 },
        ],
        strokeColor: '#7c3aed',
        thickness: 2.5,
        opacity: 0.9,
      },
      {
        kind: 'image',
        pageIndex: 1,
        x: 0.2,
        y: 0.2,
        width: 0.2,
        height: 0.1,
        dataUrl: toPngDataUrl(stampPng),
        opacity: 0.95,
      },
    ]);

    const loaded = await PDFDocument.load(annotatedBytes);
    expect(loaded.getPageCount()).toBe(2);

    const textMatches = await findTextRedactionMatches(
      annotatedBytes,
      'Approved [OK]'
    );
    expect(textMatches).toHaveLength(1);
    expect(textMatches[0].pageIndex).toBe(0);

    const line2Matches = await findTextRedactionMatches(
      annotatedBytes,
      'Second Annotation Line'
    );
    expect(line2Matches).toHaveLength(1);
  });

  it('stamps PNG signatures across target or all pages with Unicode signerName & dateText captions', async () => {
    const contractDoc = await PDFDocument.create();
    contractDoc.addPage([612, 792]);
    contractDoc.addPage([612, 792]);
    contractDoc.addPage([612, 792]);
    const contractBytes = await contractDoc.save();

    const sigPng = makeTestPng(120, 40);

    const signedBytes = await applySignaturesToPdf(contractBytes, [
      {
        applyToAllPages: true,
        x: 0.58,
        y: 0.82,
        width: 0.32,
        height: 0.09,
        dataUrl: toPngDataUrl(sigPng),
        signerName: 'Approved ✅ → Section 1 • Café — 東京 2026 🚀',
        dateText: '2026-11-29',
      },
    ]);

    const verifyDoc = await PDFDocument.load(signedBytes);
    expect(verifyDoc.getPageCount()).toBe(3);

    const dateMatches = await findTextRedactionMatches(signedBytes, '2026-11-29');
    expect(dateMatches).toHaveLength(3);
    expect(dateMatches.map((m) => m.pageIndex)).toEqual([0, 1, 2]);
  });
});
