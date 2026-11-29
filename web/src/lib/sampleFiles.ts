import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { encodeRgbaToPng } from './pngCodec';

/**
 * Generates 3 crisp, realistic sample files 100% client-side in memory (< 30ms)
 * so mobile and desktop users can test every workflow (Organize, Images->PDF, PDF->Images, Split)
 * in a single tap without hunting through their device filesystem.
 */
export async function generateSampleFiles(): Promise<File[]> {
  // 1. 2-page vector PDF brief
  const pdf = await PDFDocument.create();
  const fontBold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await pdf.embedFont(StandardFonts.Helvetica);

  const page1 = pdf.addPage([595.28, 841.89]);
  page1.drawRectangle({
    x: 0,
    y: 745,
    width: 595.28,
    height: 96.89,
    color: rgb(0.145, 0.388, 0.922),
  });
  page1.drawText('VERIFICATION PACKET — PAGE 1', {
    x: 44,
    y: 792,
    size: 20,
    font: fontBold,
    color: rgb(1, 1, 1),
  });
  page1.drawText('100% Private Browser Processing · Zero Server Uploads', {
    x: 44,
    y: 766,
    size: 11,
    font: fontRegular,
    color: rgb(0.88, 0.93, 1),
  });
  page1.drawText('Document Summary', {
    x: 44,
    y: 696,
    size: 16,
    font: fontBold,
    color: rgb(0.08, 0.11, 0.18),
  });
  const bullets = [
    '• Drag page handles on Mobile Safari or Desktop to reorder in real time.',
    '• Rotate sideways camera scans 90 degrees clockwise or counter-clockwise.',
    '• Stamp page numbers ("Page 1 of N") or diagonal CONFIDENTIAL watermarks.',
    '• Export as A4/Letter PDF, split custom page ranges, or render 300 DPI PNGs.',
  ];
  bullets.forEach((line, idx) => {
    page1.drawText(line, {
      x: 52,
      y: 662 - idx * 24,
      size: 11.5,
      font: fontRegular,
      color: rgb(0.2, 0.25, 0.34),
    });
  });
  page1.drawRectangle({
    x: 44,
    y: 440,
    width: 507,
    height: 110,
    color: rgb(0.95, 0.97, 1),
    borderColor: rgb(0.75, 0.84, 0.98),
    borderWidth: 1,
  });
  page1.drawText('Sample Attachment Slot — ID / Receipt Scan', {
    x: 64,
    y: 515,
    size: 13,
    font: fontBold,
    color: rgb(0.145, 0.388, 0.922),
  });
  page1.drawText('All bytes remain inside your browser sandbox.', {
    x: 64,
    y: 490,
    size: 11,
    font: fontRegular,
    color: rgb(0.3, 0.36, 0.46),
  });
  page1.drawText(
    'Confidential Sample PII • contact@openpdf.example • +61 2 9000 1234 • SSN 123-45-6789',
    {
      x: 44,
      y: 36,
      size: 9.5,
      font: fontRegular,
      color: rgb(0.45, 0.5, 0.6),
    }
  );

  const page2 = pdf.addPage([595.28, 841.89]);
  page2.drawRectangle({
    x: 0,
    y: 745,
    width: 595.28,
    height: 96.89,
    color: rgb(0.05, 0.58, 0.53),
  });
  page2.drawText('APPENDIX CHECKLIST — PAGE 2', {
    x: 44,
    y: 792,
    size: 20,
    font: fontBold,
    color: rgb(1, 1, 1),
  });
  page2.drawText('Multi-Format Parity: PDF · JPG · PNG · WebP · TIFF · SVG · AVIF · BMP · GIF · ICO', {
    x: 44,
    y: 766,
    size: 10.5,
    font: fontRegular,
    color: rgb(0.86, 0.98, 0.95),
  });
  page2.drawText('Try rotating or moving this page before exporting!', {
    x: 44,
    y: 690,
    size: 14,
    font: fontBold,
    color: rgb(0.08, 0.11, 0.18),
  });

  const pdfBytes = await pdf.save();
  const pdfCopy = new Uint8Array(pdfBytes.byteLength);
  pdfCopy.set(pdfBytes);

  // 2. Crisp landscape SVG architecture diagram
  const svgMarkup = `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="600" viewBox="0 0 960 600">
    <rect width="960" height="600" rx="24" fill="#f8fafc"/>
    <rect x="36" y="36" width="888" height="528" rx="18" fill="#ffffff" stroke="#e2e8f0" stroke-width="3"/>
    <text x="80" y="104" font-family="system-ui, -apple-system, sans-serif" font-size="30" font-weight="700" fill="#0f172a">Client-Side Conversion Pipeline (SVG Vector)</text>
    <text x="80" y="140" font-family="system-ui, -apple-system, sans-serif" font-size="18" fill="#475569">Landscape vector graphic preserved with crisp aspect-ratio containment</text>
    <rect x="80" y="210" width="230" height="170" rx="16" fill="#eff6ff" stroke="#3b82f6" stroke-width="3"/>
    <text x="195" y="285" text-anchor="middle" font-family="system-ui, sans-serif" font-size="22" font-weight="700" fill="#1d4ed8">1. Drop Files</text>
    <text x="195" y="320" text-anchor="middle" font-family="system-ui, sans-serif" font-size="15" fill="#3b82f6">9 Image Formats + PDF</text>
    <rect x="365" y="210" width="230" height="170" rx="16" fill="#fef2f2" stroke="#ef4444" stroke-width="3"/>
    <text x="480" y="285" text-anchor="middle" font-family="system-ui, sans-serif" font-size="22" font-weight="700" fill="#b91c1c">2. Organize</text>
    <text x="480" y="320" text-anchor="middle" font-family="system-ui, sans-serif" font-size="15" fill="#ef4444">Touch Reorder &amp; Rotate</text>
    <rect x="650" y="210" width="230" height="170" rx="16" fill="#ecfdf5" stroke="#10b981" stroke-width="3"/>
    <text x="765" y="285" text-anchor="middle" font-family="system-ui, sans-serif" font-size="22" font-weight="700" fill="#047857">3. Export / Share</text>
    <text x="765" y="320" text-anchor="middle" font-family="system-ui, sans-serif" font-size="15" fill="#10b981">PDF · ZIP · iOS Share</text>
  </svg>`;

  // 3. Transparent RGBA PNG badge (demonstrating clean white background alpha compositing)
  const w = 180;
  const h = 180;
  const rgba = new Uint8Array(w * h * 4);
  const cx = w / 2;
  const cy = h / 2;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const dist = Math.hypot(x - cx, y - cy);
      if (dist <= 76) {
        const ring = dist > 62;
        rgba[idx] = ring ? 37 : 239;
        rgba[idx + 1] = ring ? 99 : 68;
        rgba[idx + 2] = ring ? 235 : 68;
        rgba[idx + 3] = 255;
      } else {
        // Transparent outer corners!
        rgba[idx + 3] = 0;
      }
    }
  }
  const pngBytes = encodeRgbaToPng(w, h, rgba);
  const pngCopy = new Uint8Array(pngBytes.byteLength);
  pngCopy.set(pngBytes);

  return [
    new File([pdfCopy], '01-verification-packet.pdf', { type: 'application/pdf' }),
    new File([svgMarkup], '02-pipeline-diagram.svg', { type: 'image/svg+xml' }),
    new File([pngCopy], '03-transparent-seal.png', { type: 'image/png' }),
  ];
}

export async function generateSingleSamplePdfFile(): Promise<File> {
  const all = await generateSampleFiles();
  return all[0];
}

export async function generateSampleComparePair(): Promise<{
  fileA: File;
  fileB: File;
  bytesA: Uint8Array;
  bytesB: Uint8Array;
}> {
  const makeVariant = async (isRevised: boolean) => {
    const doc = await PDFDocument.create();
    const bold = await doc.embedFont(StandardFonts.HelveticaBold);
    const reg = await doc.embedFont(StandardFonts.Helvetica);

    const p1 = doc.addPage([595.28, 841.89]);
    p1.drawText('MASTER SERVICES AGREEMENT — 2026', {
      x: 48,
      y: 775,
      size: 18,
      font: bold,
      color: rgb(0.1, 0.14, 0.24),
    });
    p1.drawText(
      isRevised ? 'Revision B — Updated Commercial Terms' : 'Revision A — Initial Draft',
      {
        x: 48,
        y: 748,
        size: 12,
        font: reg,
        color: isRevised ? rgb(0.05, 0.52, 0.34) : rgb(0.4, 0.45, 0.55),
      }
    );
    p1.drawText(
      isRevised
        ? '1. Payment Schedule: Net 30 days upon milestone acceptance ($14,800 AUD).'
        : '1. Payment Schedule: Net 14 days upon invoice issue ($12,500 AUD).',
      { x: 48, y: 695, size: 11.5, font: reg, color: rgb(0.15, 0.18, 0.26) }
    );
    p1.drawText(
      '2. Data Privacy: 100% client-side execution; zero confidential files uploaded.',
      { x: 48, y: 666, size: 11.5, font: reg, color: rgb(0.15, 0.18, 0.26) }
    );
    if (isRevised) {
      p1.drawRectangle({
        x: 48,
        y: 560,
        width: 240,
        height: 54,
        color: rgb(0.92, 0.98, 0.95),
        borderColor: rgb(0.08, 0.62, 0.44),
        borderWidth: 1.5,
      });
      p1.drawText('3. SLA Guarantee: 99.95% Uptime Credit Clause Added.', {
        x: 60,
        y: 582,
        size: 10.5,
        font: bold,
        color: rgb(0.05, 0.45, 0.3),
      });
    }

    const saved = await doc.save({ useObjectStreams: true });
    const bytes = new Uint8Array(saved.byteLength);
    bytes.set(saved);
    const file = new File(
      [bytes],
      isRevised ? 'Contract-v2-Revised.pdf' : 'Contract-v1-Original.pdf',
      { type: 'application/pdf' }
    );
    return { file, bytes };
  };

  const [a, b] = await Promise.all([makeVariant(false), makeVariant(true)]);
  return { fileA: a.file, fileB: b.file, bytesA: a.bytes, bytesB: b.bytes };
}

export function generateSampleScanPhoto(): {
  name: string;
  width: number;
  height: number;
  rgba: Uint8ClampedArray;
} {
  const w = 480;
  const h = 640;
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const shade = Math.round(236 - (x / w) * 40 - (y / h) * 32);
      const off = (y * w + x) * 4;
      rgba[off] = shade;
      rgba[off + 1] = shade - 4;
      rgba[off + 2] = shade - 10;
      rgba[off + 3] = 255;
    }
  }
  const fillRect = (
    rx: number,
    ry: number,
    rw: number,
    rh: number,
    r: number,
    g: number,
    b: number
  ) => {
    for (let py = ry; py < Math.min(h, ry + rh); py++) {
      for (let px = rx; px < Math.min(w, rx + rw); px++) {
        const off = (py * w + px) * 4;
        rgba[off] = r;
        rgba[off + 1] = g;
        rgba[off + 2] = b;
        rgba[off + 3] = 255;
      }
    }
  };
  fillRect(44, 52, 240, 20, 24, 28, 38);
  fillRect(44, 88, 380, 4, 220, 38, 38);
  for (let row = 0; row < 10; row++) {
    fillRect(44, 126 + row * 36, row % 3 === 2 ? 270 : 372, 8, 32, 36, 46);
  }
  fillRect(280, 515, 140, 48, 29, 78, 216);
  return { name: 'Sample-Camera-Receipt.png', width: w, height: h, rgba };
}
