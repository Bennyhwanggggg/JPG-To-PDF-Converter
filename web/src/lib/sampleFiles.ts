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

    const p2 = doc.addPage([595.28, 841.89]);
    p2.drawText('SCHEDULE B — ZERO-UPLOAD SECURITY COMPLIANCE', {
      x: 48,
      y: 775,
      size: 16,
      font: bold,
      color: rgb(0.1, 0.14, 0.24),
    });
    p2.drawText(
      'Appendix Page 2: Unchanged across both Revision A and Revision B for multi-page diff verification.',
      { x: 48, y: 742, size: 11, font: reg, color: rgb(0.22, 0.27, 0.36) }
    );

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

const PDF_RC4_PADDING = new Uint8Array([
  0x28, 0xbf, 0x4e, 0x5e, 0x4e, 0x75, 0x8a, 0x41, 0x64, 0x00, 0x4e, 0x56, 0xff, 0xfa, 0x01, 0x08,
  0x2e, 0x2e, 0x00, 0xb6, 0xd0, 0x68, 0x3e, 0x80, 0x2f, 0x0c, 0xa9, 0xfe, 0x64, 0x53, 0x69, 0x7a,
]);

function md5Bytes(input: Uint8Array): Uint8Array {
  const s = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9,
    14, 20, 5, 9, 14, 20, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10, 15,
    21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
  ];
  const K = new Uint32Array(64);
  for (let i = 0; i < 64; i++) {
    K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;
  }

  const bitLen = input.length * 8;
  const padLen = (((56 - ((input.length + 1) % 64)) + 64) % 64) + 1;
  const totalLen = input.length + padLen + 8;
  const buf = new Uint8Array(totalLen);
  buf.set(input, 0);
  buf[input.length] = 0x80;
  const view = new DataView(buf.buffer);
  view.setUint32(totalLen - 8, bitLen >>> 0, true);
  view.setUint32(totalLen - 4, Math.floor(bitLen / 0x100000000) >>> 0, true);

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  const M = new Uint32Array(16);
  for (let offset = 0; offset < totalLen; offset += 64) {
    for (let j = 0; j < 16; j++) M[j] = view.getUint32(offset + j * 4, true);
    let A = a0;
    let B = b0;
    let C = c0;
    let D = d0;
    for (let i = 0; i < 64; i++) {
      let F = 0;
      let g = 0;
      if (i < 16) {
        F = (B & C) | (~B & D);
        g = i;
      } else if (i < 32) {
        F = (D & B) | (~D & C);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        F = B ^ C ^ D;
        g = (3 * i + 5) % 16;
      } else {
        F = C ^ (B | ~D);
        g = (7 * i) % 16;
      }
      const temp = (A + F + K[i] + M[g]) >>> 0;
      A = D;
      D = C;
      C = B;
      B = (B + (((temp << s[i]) | (temp >>> (32 - s[i]))) >>> 0)) >>> 0;
    }
    a0 = (a0 + A) >>> 0;
    b0 = (b0 + B) >>> 0;
    c0 = (c0 + C) >>> 0;
    d0 = (d0 + D) >>> 0;
  }

  const out = new Uint8Array(16);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, a0, true);
  outView.setUint32(4, b0, true);
  outView.setUint32(8, c0, true);
  outView.setUint32(12, d0, true);
  return out;
}

function rc4Transform(key: Uint8Array, data: Uint8Array): Uint8Array {
  const S = new Uint8Array(256);
  for (let i = 0; i < 256; i++) S[i] = i;
  let j = 0;
  for (let i = 0; i < 256; i++) {
    j = (j + S[i] + key[i % key.length]) & 0xff;
    const tmp = S[i];
    S[i] = S[j];
    S[j] = tmp;
  }
  const out = new Uint8Array(data.length);
  let x = 0;
  let y = 0;
  for (let k = 0; k < data.length; k++) {
    x = (x + 1) & 0xff;
    y = (y + S[x]) & 0xff;
    const tmp = S[x];
    S[x] = S[y];
    S[y] = tmp;
    out[k] = data[k] ^ S[(S[x] + S[y]) & 0xff];
  }
  return out;
}

function asciiBytes(str: string): Uint8Array {
  const out = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) out[i] = str.charCodeAt(i) & 0xff;
  return out;
}

function concatUint8(arrays: Uint8Array[]): Uint8Array {
  const total = arrays.reduce((acc, a) => acc + a.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const a of arrays) {
    out.set(a, offset);
    offset += a.length;
  }
  return out;
}

function toHexString(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function padStandardPdfPassword(pwd: string): Uint8Array {
  return concatUint8([asciiBytes(pwd), PDF_RC4_PADDING]).subarray(0, 32);
}

/**
 * Generates a real ISO 32000-1 Standard Security Handler Revision 2 (RC4-40) password-encrypted PDF
 * 100% locally in browser memory (`password = "openpdf"`).
 */
export function buildSampleLockedPdfBytes(userPassword = 'openpdf'): Uint8Array {
  const fileId = new Uint8Array(16);
  for (let i = 0; i < 16; i++) fileId[i] = (i * 17 + 0x23) & 0xff;

  const ownerKey = md5Bytes(padStandardPdfPassword(`${userPassword}-owner`)).subarray(0, 5);
  const O = rc4Transform(ownerKey, padStandardPdfPassword(userPassword));
  const P = -4;
  const pLe = new Uint8Array(4);
  new DataView(pLe.buffer).setInt32(0, P, true);

  const encKey = md5Bytes(
    concatUint8([padStandardPdfPassword(userPassword), O, pLe, fileId]),
  ).subarray(0, 5);
  const U = rc4Transform(encKey, PDF_RC4_PADDING);

  const contentCommands = [
    'BT',
    '/F1 18 Tf 48 760 Td (CONFIDENTIAL BOARD PACKET - 2026) Tj',
    '/F1 12 Tf 0 -30 Td (Decrypted 100% locally in your browser via OpenPDF Unlock PDF.) Tj',
    '0 -22 Td (Sample Password Used: openpdf - Zero bytes ever left your device.) Tj',
    'ET',
  ].join('\n');
  const plainStream = asciiBytes(contentCommands);
  const obj4Key = md5Bytes(concatUint8([encKey, new Uint8Array([4, 0, 0, 0, 0])])).subarray(0, 10);
  const encryptedStream = rc4Transform(obj4Key, plainStream);

  const chunks: Uint8Array[] = [];
  let offset = 0;
  const offsets: number[] = [0];
  const push = (b: Uint8Array) => {
    chunks.push(b);
    offset += b.length;
  };
  const addObj = (num: number, body: Uint8Array) => {
    offsets[num] = offset;
    push(asciiBytes(`${num} 0 obj\n`));
    push(body);
    push(asciiBytes('\nendobj\n'));
  };

  push(asciiBytes('%PDF-1.4\n'));
  addObj(1, asciiBytes('<< /Type /Catalog /Pages 2 0 R >>'));
  addObj(2, asciiBytes('<< /Type /Pages /Kids [3 0 R] /Count 1 >>'));
  addObj(
    3,
    asciiBytes(
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    ),
  );
  addObj(
    4,
    concatUint8([
      asciiBytes(`<< /Length ${encryptedStream.length} >>\nstream\n`),
      encryptedStream,
      asciiBytes('\nendstream'),
    ]),
  );
  addObj(5, asciiBytes('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'));
  addObj(
    6,
    asciiBytes(
      `<< /Filter /Standard /V 1 /R 2 /Length 40 /P ${P} /O <${toHexString(O)}> /U <${toHexString(U)}> >>`,
    ),
  );

  const xrefOffset = offset;
  const xrefLines = ['xref', '0 7', '0000000000 65535 f '];
  for (let i = 1; i <= 6; i++) {
    xrefLines.push(`${String(offsets[i]).padStart(10, '0')} 00000 n `);
  }
  const idHex = toHexString(fileId);
  push(
    asciiBytes(
      [
        ...xrefLines,
        'trailer',
        `<< /Size 7 /Root 1 0 R /Encrypt 6 0 R /ID [<${idHex}> <${idHex}>] >>`,
        'startxref',
        String(xrefOffset),
        '%%EOF',
        '',
      ].join('\n'),
    ),
  );

  return concatUint8(chunks);
}

export function createSampleLockedPdfFile(password = 'openpdf'): File {
  const bytes = buildSampleLockedPdfBytes(password);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new File([copy], '01-Locked-Board-Packet.pdf', { type: 'application/pdf' });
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
