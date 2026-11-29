import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { encodeRgbaToPngFallback } from './pngFallback';

function hasCanvas(): boolean {
  if (typeof document === 'undefined') return false;
  if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent)) return false;
  try {
    const c = document.createElement('canvas');
    c.width = 2;
    c.height = 2;
    const ctx = c.getContext('2d');
    return Boolean(ctx && c.toDataURL('image/png').length > 30);
  } catch {
    return false;
  }
}

async function createSampleMultiPagePdf(): Promise<File> {
  const pdf = await PDFDocument.create();
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);

  // Page 1: Executive Overview
  const p1 = pdf.addPage([595.28, 841.89]);
  p1.drawRectangle({ x: 0, y: 0, width: 595.28, height: 841.89, color: rgb(0.98, 0.985, 1) });
  p1.drawRectangle({ x: 0, y: 690, width: 595.28, height: 151.89, color: rgb(0.19, 0.18, 0.51) });
  p1.drawRectangle({ x: 42, y: 672, width: 88, height: 6, color: rgb(0.39, 0.4, 0.95) });
  p1.drawText('Q4 DESIGN & ARCHITECTURE BRIEF', {
    x: 42,
    y: 775,
    size: 11,
    font: bold,
    color: rgb(0.78, 0.82, 0.99),
  });
  p1.drawText('Client-Side Document Studio', {
    x: 42,
    y: 738,
    size: 26,
    font: bold,
    color: rgb(1, 1, 1),
  });
  p1.drawText('Sample Multi-Page PDF • Page 1 of 3', {
    x: 42,
    y: 710,
    size: 12,
    font: regular,
    color: rgb(0.82, 0.85, 0.98),
  });

  const highlights = [
    ['Zero Server Uploads', 'Every byte stays inside WebAssembly & Canvas memory in your browser.'],
    ['Multi-Format Pipeline', 'Combine PDFs with JPG, PNG, WebP, SVG, BMP, GIF, AVIF, TIFF & ICO.'],
    ['Precision Page Control', 'Reorder, rotate 90°, duplicate, split ranges, or export 300 DPI images.'],
  ];
  highlights.forEach(([title, desc], idx) => {
    const y = 575 - idx * 95;
    p1.drawRectangle({
      x: 42,
      y: y - 24,
      width: 511,
      height: 74,
      color: rgb(1, 1, 1),
      borderColor: rgb(0.86, 0.89, 0.95),
      borderWidth: 1.2,
    });
    p1.drawRectangle({ x: 42, y: y - 24, width: 6, height: 74, color: rgb(0.31, 0.27, 0.9) });
    p1.drawText(title, { x: 64, y: y + 24, size: 14, font: bold, color: rgb(0.11, 0.14, 0.23) });
    p1.drawText(desc, { x: 64, y: y + 2, size: 11, font: regular, color: rgb(0.35, 0.4, 0.5) });
  });
  p1.drawText('Confidential Sample Fixture • Page 1', {
    x: 42,
    y: 36,
    size: 10,
    font: regular,
    color: rgb(0.5, 0.55, 0.65),
  });

  // Page 2: Visual Metrics & Color Bars
  const p2 = pdf.addPage([595.28, 841.89]);
  p2.drawRectangle({ x: 0, y: 0, width: 595.28, height: 841.89, color: rgb(1, 1, 1) });
  p2.drawText('02 / BENCHMARK TELEMETRY', {
    x: 42,
    y: 780,
    size: 12,
    font: bold,
    color: rgb(0.31, 0.27, 0.9),
  });
  p2.drawText('Format Throughput & Fidelity Matrix', {
    x: 42,
    y: 748,
    size: 22,
    font: bold,
    color: rgb(0.08, 0.1, 0.18),
  });

  const bars: Array<[string, number, [number, number, number]]> = [
    ['Vector PDF Copy', 0.96, [0.31, 0.27, 0.9]],
    ['300 DPI PNG Render', 0.88, [0.06, 0.62, 0.52]],
    ['Lossy JPEG 88% Quality', 0.92, [0.92, 0.45, 0.12]],
    ['WebP / TIFF / BMP Codec', 0.84, [0.82, 0.22, 0.48]],
  ];
  bars.forEach(([label, pct, [r, g, b]], idx) => {
    const y = 650 - idx * 82;
    p2.drawText(label, { x: 42, y: y + 24, size: 12, font: bold, color: rgb(0.18, 0.21, 0.3) });
    p2.drawRectangle({ x: 42, y, width: 511, height: 16, color: rgb(0.93, 0.95, 0.98) });
    p2.drawRectangle({ x: 42, y, width: 511 * pct, height: 16, color: rgb(r, g, b) });
  });
  p2.drawText('Sample Multi-Page PDF • Page 2 of 3', {
    x: 42,
    y: 36,
    size: 10,
    font: regular,
    color: rgb(0.5, 0.55, 0.65),
  });

  // Page 3: Release Sign-off Page (Landscape to showcase mixed orientations!)
  const p3 = pdf.addPage([841.89, 595.28]);
  p3.drawRectangle({ x: 0, y: 0, width: 841.89, height: 595.28, color: rgb(0.96, 0.99, 0.98) });
  p3.drawRectangle({ x: 42, y: 42, width: 757.89, height: 511.28, borderColor: rgb(0.08, 0.6, 0.48), borderWidth: 2 });
  p3.drawText('03 / LANDSCAPE DIAGRAM & SIGN-OFF SHEET', {
    x: 76,
    y: 495,
    size: 13,
    font: bold,
    color: rgb(0.05, 0.52, 0.42),
  });
  p3.drawText('Ready for Merge, Split, Rotation & ZIP Export', {
    x: 76,
    y: 455,
    size: 24,
    font: bold,
    color: rgb(0.08, 0.14, 0.16),
  });
  p3.drawText(
    'Try dragging this page before Page 1, rotating it 90 degrees, or bursting this PDF into separate files.',
    { x: 76, y: 420, size: 12, font: regular, color: rgb(0.25, 0.34, 0.36) },
  );
  p3.drawCircle({ x: 690, y: 210, size: 68, color: rgb(0.07, 0.64, 0.51) });
  p3.drawText('PASS', { x: 662, y: 202, size: 22, font: bold, color: rgb(1, 1, 1) });
  p3.drawText('Sample Multi-Page PDF • Page 3 of 3', {
    x: 76,
    y: 72,
    size: 10,
    font: regular,
    color: rgb(0.4, 0.48, 0.5),
  });

  pdf.setTitle('Sample Architecture Brief');
  pdf.setAuthor('PDF & Image Studio');
  const bytes = await pdf.save();
  return new File([bytes.slice()], '01-Architecture-Brief.pdf', { type: 'application/pdf' });
}

async function createSampleImageFiles(): Promise<File[]> {
  if (!hasCanvas()) {
    // Deterministic RGBA fallback for headless unit tests
    const makeSolidPng = (r: number, g: number, b: number, a: number, name: string) => {
      const w = 64;
      const h = 48;
      const rgba = new Uint8Array(w * h * 4);
      for (let i = 0; i < w * h; i++) {
        rgba[i * 4] = r;
        rgba[i * 4 + 1] = g;
        rgba[i * 4 + 2] = b;
        rgba[i * 4 + 3] = a;
      }
      const png = encodeRgbaToPngFallback(rgba, w, h);
      return new File([png.slice()], name, { type: 'image/png' });
    };
    return [
      makeSolidPng(234, 88, 12, 255, '02-Alpine-Sunset.png'),
      makeSolidPng(79, 70, 229, 180, '03-Studio-Badge-Alpha.png'),
    ];
  }

  // Image 1: Scenic Sunset Mountain Illustration (JPEG)
  const c1 = document.createElement('canvas');
  c1.width = 960;
  c1.height = 680;
  const ctx1 = c1.getContext('2d')!;
  const sky = ctx1.createLinearGradient(0, 0, 0, 680);
  sky.addColorStop(0, '#1e1b4b');
  sky.addColorStop(0.48, '#7c2d12');
  sky.addColorStop(0.82, '#fb923c');
  sky.addColorStop(1, '#fde68a');
  ctx1.fillStyle = sky;
  ctx1.fillRect(0, 0, 960, 680);

  // Sun
  ctx1.fillStyle = '#fef08a';
  ctx1.beginPath();
  ctx1.arc(680, 230, 78, 0, Math.PI * 2);
  ctx1.fill();

  // Mountain layers
  ctx1.fillStyle = '#312e81';
  ctx1.beginPath();
  ctx1.moveTo(0, 680);
  ctx1.lineTo(0, 440);
  ctx1.lineTo(250, 270);
  ctx1.lineTo(510, 450);
  ctx1.lineTo(760, 290);
  ctx1.lineTo(960, 420);
  ctx1.lineTo(960, 680);
  ctx1.closePath();
  ctx1.fill();

  ctx1.fillStyle = '#0f172a';
  ctx1.beginPath();
  ctx1.moveTo(0, 680);
  ctx1.lineTo(0, 520);
  ctx1.lineTo(340, 360);
  ctx1.lineTo(620, 520);
  ctx1.lineTo(840, 400);
  ctx1.lineTo(960, 490);
  ctx1.lineTo(960, 680);
  ctx1.closePath();
  ctx1.fill();

  ctx1.fillStyle = 'rgba(255,255,255,0.92)';
  ctx1.font = 'bold 34px system-ui, -apple-system, sans-serif';
  ctx1.fillText('Alpine Horizon • Sample JPG', 52, 82);
  ctx1.font = '20px system-ui, -apple-system, sans-serif';
  ctx1.fillStyle = 'rgba(254, 240, 138, 0.9)';
  ctx1.fillText('960 × 680 px • Landscape Photo Fixture', 52, 118);

  const jpgBlob = await new Promise<Blob>((resolve) =>
    c1.toBlob((b) => resolve(b!), 'image/jpeg', 0.92),
  );

  // Image 2: Transparent Alpha Sticker / UI Stamp (PNG with alpha channel)
  const c2 = document.createElement('canvas');
  c2.width = 720;
  c2.height = 720;
  const ctx2 = c2.getContext('2d')!;
  ctx2.clearRect(0, 0, 720, 720);

  const ringGrad = ctx2.createLinearGradient(80, 80, 640, 640);
  ringGrad.addColorStop(0, '#4f46e5');
  ringGrad.addColorStop(0.5, '#0ea5e9');
  ringGrad.addColorStop(1, '#10b981');
  ctx2.fillStyle = ringGrad;
  ctx2.beginPath();
  ctx2.arc(360, 360, 275, 0, Math.PI * 2);
  ctx2.fill();

  ctx2.fillStyle = 'rgba(255,255,255,0.96)';
  ctx2.beginPath();
  ctx2.arc(360, 360, 222, 0, Math.PI * 2);
  ctx2.fill();

  ctx2.fillStyle = '#0f172a';
  ctx2.textAlign = 'center';
  ctx2.font = 'bold 42px system-ui, -apple-system, sans-serif';
  ctx2.fillText('VERIFIED', 360, 340);
  ctx2.fillStyle = '#4f46e5';
  ctx2.font = 'bold 24px system-ui, -apple-system, sans-serif';
  ctx2.fillText('TRANSPARENT PNG', 360, 386);
  ctx2.fillStyle = '#64748b';
  ctx2.font = '18px system-ui, -apple-system, sans-serif';
  ctx2.fillText('Alpha Channel Background Test', 360, 424);

  const pngBlob = await new Promise<Blob>((resolve) => c2.toBlob((b) => resolve(b!), 'image/png'));

  // Image 3: Portrait Infographic Card (WebP)
  const c3 = document.createElement('canvas');
  c3.width = 640;
  c3.height = 880;
  const ctx3 = c3.getContext('2d')!;
  const cardGrad = ctx3.createLinearGradient(0, 0, 640, 880);
  cardGrad.addColorStop(0, '#0f172a');
  cardGrad.addColorStop(1, '#1e293b');
  ctx3.fillStyle = cardGrad;
  ctx3.fillRect(0, 0, 640, 880);

  ctx3.fillStyle = '#38bdf8';
  ctx3.fillRect(56, 64, 96, 8);
  ctx3.fillStyle = '#f8fafc';
  ctx3.font = 'bold 38px system-ui, -apple-system, sans-serif';
  ctx3.fillText('Sprint Velocity', 56, 132);
  ctx3.fillStyle = '#94a3b8';
  ctx3.font = '22px system-ui, -apple-system, sans-serif';
  ctx3.fillText('Sample WebP Graphic • 640 × 880', 56, 172);

  const heights = [180, 260, 220, 340, 410];
  const colors = ['#6366f1', '#8b5cf6', '#ec4899', '#14b8a6', '#22c55e'];
  heights.forEach((bh, idx) => {
    const bx = 72 + idx * 102;
    const by = 740 - bh;
    ctx3.fillStyle = colors[idx];
    ctx3.fillRect(bx, by, 68, bh);
  });

  const webpBlob = await new Promise<Blob>((resolve) =>
    c3.toBlob((b) => resolve(b!), 'image/webp', 0.9),
  );
  const isRealWebp = webpBlob.type === 'image/webp';

  return [
    new File([jpgBlob], '02-Alpine-Horizon.jpg', { type: 'image/jpeg' }),
    new File([pngBlob], '03-Verified-Stamp-Alpha.png', { type: 'image/png' }),
    new File(
      [webpBlob],
      isRealWebp ? '04-Sprint-Velocity.webp' : '04-Sprint-Velocity.png',
      { type: isRealWebp ? 'image/webp' : 'image/png' },
    ),
  ];
}

/**
 * Generates a realistic starter workspace in memory (1 multi-page PDF + 3 JPG/PNG/WebP images)
 * so users can test Organize/Merge, Images->PDF, PDF->Images, and Split immediately with 1 click.
 */
export async function generateSampleStudioFiles(
  mode: 'all' | 'images-only' | 'pdf-only' = 'all',
): Promise<File[]> {
  if (mode === 'images-only') {
    return createSampleImageFiles();
  }
  if (mode === 'pdf-only') {
    return [await createSampleMultiPagePdf()];
  }
  const [pdfFile, imageFiles] = await Promise.all([
    createSampleMultiPagePdf(),
    createSampleImageFiles(),
  ]);
  return [pdfFile, ...imageFiles];
}
