import { PDFDocument, StandardFonts } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { findTextRedactionMatches } from '../src/lib/pdfCompressUnlockRedact';
import {
  buildComparisonReportPdf,
  comparePdfDocuments,
  convertHtmlToPdfBytes,
  diffRgbaBuffers,
  enhanceScanRgba,
} from '../src/lib/pdfScanHtmlCompare';

async function makeTextPdf(pagesText: string[][]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const lines of pagesText) {
    const page = doc.addPage([595, 842]);
    let y = 780;
    for (const ln of lines) {
      page.drawText(ln, { x: 48, y, size: 12, font });
      y -= 20;
    }
  }
  return doc.save();
}

describe('pdfScanHtmlCompare — Camera Scanner Filters, HTML to PDF & Compare PDF engines', () => {
  it('enhances RGBA camera scans with original, grayscale, magic-color, and integral-image bw-document filters', () => {
    const width = 80;
    const height = 60;
    const rgba = new Uint8ClampedArray(width * height * 4);

    // Simulate steep lighting shadow gradient left (bright paper=230) -> right (shadowed paper=96)
    // with dark ink strokes across both bright and shadowed halves
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const paperLum = Math.round(230 - (x / width) * 134);
        const isTextStroke = y >= 26 && y <= 30 && x >= 8 && x <= 72;
        const val = isTextStroke ? Math.max(12, paperLum - 65) : paperLum;
        const p = (y * width + x) * 4;
        rgba[p] = val;
        rgba[p + 1] = val;
        rgba[p + 2] = Math.min(255, val + (isTextStroke ? 25 : 0));
        rgba[p + 3] = 255;
      }
    }

    const orig = enhanceScanRgba(rgba, width, height, 'original');
    expect(orig).toEqual(rgba);

    const gray = enhanceScanRgba(rgba, width, height, 'grayscale');
    expect(gray[0]).toBe(gray[1]);
    expect(gray[1]).toBe(gray[2]);

    const magic = enhanceScanRgba(rgba, width, height, 'magic-color');
    // Bright paper top-left corner should be pushed near pure white
    expect(magic[0]).toBeGreaterThanOrEqual(240);

    const bw = enhanceScanRgba(rgba, width, height, 'bw-document');
    // Shadowed background pixel at (x=70, y=10) must become pure white (255)!
    const shadowPaperIdx = (10 * width + 70) * 4;
    expect(bw[shadowPaperIdx]).toBe(255);
    // Shadowed ink stroke pixel at (x=70, y=28) must become razor-sharp black (0)!
    const shadowInkIdx = (28 * width + 70) * 4;
    expect(bw[shadowInkIdx]).toBe(0);
  });

  it('converts rich HTML (headings, styles, lists, code, tables, Unicode, and multi-page flow) to vector PDF', async () => {
    const repeatedParagraphs = Array.from(
      { length: 42 },
      (_, idx) =>
        `<p>Paragraph #${idx + 1}: Client-side vector layout automatically wraps long sentences across multiple PDF pages cleanly.</p>`,
    ).join('\n');

    const html = `<!doctype html>
<html>
  <head>
    <title>Quarterly Architecture Report — 東京 ✅</title>
    <style>
      h1 { color: #dc2626; text-align: center; }
      .callout { background-color: #eff6ff; color: navy; }
    </style>
  </head>
  <body>
    <h1>OpenPDF HTML Engine Heading</h1>
    <p class="callout">Approved ✅ → Section 1 • Café — 東京 2026 🚀 with <strong>bold</strong>, <em>italic</em>, and <code>inlineCode()</code>.</p>
    <blockquote>Zero bytes leave the browser sandbox.</blockquote>
    <ul>
      <li>First unordered bullet item</li>
      <li>Second unordered bullet item</li>
    </ul>
    <ol>
      <li>Ordered step one</li>
    </ol>
    <pre>const answer = 42;\nconsole.log(answer);</pre>
    <hr />
    <table>
      <thead>
        <tr><th>Tier</th><th>Privacy</th><th>Price</th></tr>
      </thead>
      <tbody>
        <tr><td>OpenPDF Studio</td><td>100% Local Browser</td><td>$0 Free Forever</td></tr>
      </tbody>
    </table>
    ${repeatedParagraphs}
  </body>
</html>`;

    const pdfBytes = await convertHtmlToPdfBytes(html, {
      pageSize: 'a4',
      orientation: 'portrait',
    });

    const parsedDoc = await PDFDocument.load(pdfBytes);
    expect(parsedDoc.getPageCount()).toBeGreaterThanOrEqual(2);

    // Verify real selectable vector text extracted via pdfjs-dist!
    expect(await findTextRedactionMatches(pdfBytes, 'OpenPDF HTML Engine Heading')).toHaveLength(1);
    expect(await findTextRedactionMatches(pdfBytes, 'First unordered bullet item')).toHaveLength(1);
    expect(await findTextRedactionMatches(pdfBytes, 'OpenPDF Studio')).toHaveLength(1);
    expect(await findTextRedactionMatches(pdfBytes, 'Paragraph #42')).toHaveLength(1);
  });

  it('compares PDF documents, highlights RGBA pixel diffs, and builds Unicode-safe Comparison Report PDFs', async () => {
    const pdfA = await makeTextPdf([
      ['Contract Clause 1: Standard Terms', 'Payment Net 30 Days', 'Governing Law: NSW'],
      ['Appendix A: Unchanged Schedule'],
    ]);
    const pdfB = await makeTextPdf([
      ['Contract Clause 1: Standard Terms', 'Payment Net 14 Days', 'Governing Law: NSW', 'Late Fee: 2%'],
      ['Appendix A: Unchanged Schedule'],
    ]);

    const identicalSummary = await comparePdfDocuments(pdfA, pdfA);
    expect(identicalSummary.identical).toBe(true);
    expect(identicalSummary.overallSimilarityPercent).toBe(100);
    expect(identicalSummary.changedPagesCount).toBe(0);

    const diffSummary = await comparePdfDocuments(pdfA, pdfB);
    expect(diffSummary.identical).toBe(false);
    expect(diffSummary.changedPagesCount).toBe(1);
    expect(diffSummary.totalAdded).toBe(2);
    expect(diffSummary.totalRemoved).toBe(1);
    expect(diffSummary.overallSimilarityPercent).toBeGreaterThan(40);
    expect(diffSummary.overallSimilarityPercent).toBeLessThan(100);

    // Inject a Unicode diff entry as well to verify buildComparisonReportPdf Unicode safety
    diffSummary.pages[0].lineDiffs.push({
      type: 'added',
      value: 'Approved ✅ → Section 1 • Café — 東京 2026 🚀',
    });

    const reportBytes = await buildComparisonReportPdf(diffSummary, {
      title: 'Redline Report ✅ → 東京 2026 🚀',
    });
    const reportDoc = await PDFDocument.load(reportBytes);
    expect(reportDoc.getPageCount()).toBeGreaterThanOrEqual(1);
    const reportMatches = await findTextRedactionMatches(reportBytes, 'Payment Net 14 Days');
    expect(reportMatches.length).toBeGreaterThanOrEqual(1);

    // Verify RGBA pixel diff highlighting (#e11d48 rose on changed pixels)
    const bufA = new Uint8ClampedArray(10 * 10 * 4).fill(255);
    const bufB = new Uint8ClampedArray(10 * 10 * 4).fill(255);
    // Change 5 pixels
    for (let i = 0; i < 5; i++) {
      bufB[i * 4] = 0;
      bufB[i * 4 + 1] = 0;
      bufB[i * 4 + 2] = 0;
    }
    const visualDiff = diffRgbaBuffers(bufA, bufB, 10, 10);
    expect(visualDiff.changedPixels).toBe(5);
    expect(visualDiff.changedPixelRatio).toBeCloseTo(0.05, 4);
    expect(visualDiff.diffRgba[0]).toBe(0xe1);
    expect(visualDiff.diffRgba[1]).toBe(0x1d);
    expect(visualDiff.diffRgba[2]).toBe(0x48);
  });
});
