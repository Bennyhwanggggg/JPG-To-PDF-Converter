import crypto from 'node:crypto';
import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import {
  createOpenPdfAgentSdk,
  normalizeBinaryInput,
  runOpenPdfAgentTool,
} from '../agentApi';
import { decodeBmpToRgba, encodeRgbaToBmp } from '../bmpCodec';
import { clampDimensionsForWebKitCanvas, decodeImageFrames } from '../imageCodecs';
import {
  OPENPDF_TOOL_SLUGS,
  getToolMeta,
  toWinAnsiSafe as catalogToWinAnsiSafe,
} from '../openpdfCatalog';
import {
  chunkPageIndices,
  parsePageRangeExpression,
  sanitizeOutputStem,
} from '../pageRanges';
import {
  clampViewportScale,
  compressPdfBytes,
  findTextRedactionMatches,
  redactPdfBytes,
  unlockPdfBytes,
} from '../pdfCompressUnlockRedact';
import {
  cropPdfBytes,
  rotatePdfBytes,
  stampPageNumbers,
  stampWatermark,
} from '../pdfCropRotateStamp';
import {
  applyAnnotationsToPdf,
  applySignaturesToPdf,
  cropRgbaInkBounds,
  exportCroppedSignatureCanvasDataUrl,
  toWinAnsiSafe as editSignToWinAnsiSafe,
  wrapPdfTextToWidth,
} from '../pdfEditAndSign';
import {
  exportSplitWorkspace,
  exportWorkspaceToPdf,
  importFilesIntoWorkspace,
  readBlobBytes,
  sanitizeTextForPdfFont,
} from '../pdfEngine';
import {
  cropNormalizedRegionToDataUrl,
  inspectPdfDocument,
  liftPageRegionToEditableImage,
  sampleCoreStrokeInkColor,
  samplePerimeterMaskColor,
} from '../pdfPageInspector';
import {
  buildComparisonReportPdf,
  comparePdfDocuments,
  convertHtmlToPdfBytes,
  diffRgbaBuffers,
  enhanceScanRgba,
} from '../pdfScanHtmlCompare';
import { encodeRgbaToPng } from '../pngCodec';
import {
  buildBaseAssetPath,
  buildToolPath,
  normalizeBasePath,
  resolveToolSlugFromUrl,
} from '../router';
import { parseUrlDeepLinkParams } from '../urlDeepLinks';

/** Deterministic Mulberry32 PRNG for reproducible property-based fuzzing. */
function createSeededPrng(seed = 0x20261130) {
  let state = seed >>> 0;
  return {
    nextFloat(): number {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    nextInt(min: number, maxInclusive: number): number {
      return min + Math.floor(this.nextFloat() * (maxInclusive - min + 1));
    },
    nextBytes(length: number): Uint8Array {
      const out = new Uint8Array(length);
      for (let i = 0; i < length; i++) {
        out[i] = this.nextInt(0, 255);
      }
      return out;
    },
    pick<T>(items: readonly T[]): T {
      return items[this.nextInt(0, items.length - 1)];
    },
  };
}

const RC4_PAD = Buffer.from([
  0x28, 0xbf, 0x4e, 0x5e, 0x4e, 0x75, 0x8a, 0x41, 0x64, 0x00, 0x4e, 0x56, 0xff, 0xfa, 0x01, 0x08,
  0x2e, 0x2e, 0x00, 0xb6, 0xd0, 0x68, 0x3e, 0x80, 0x2f, 0x0c, 0xa9, 0xfe, 0x64, 0x53, 0x69, 0x7a,
]);

function rc4(key: Uint8Array, data: Uint8Array): Buffer {
  const s = new Uint8Array(256);
  for (let i = 0; i < 256; i++) s[i] = i;
  let j = 0;
  for (let i = 0; i < 256; i++) {
    j = (j + s[i] + key[i % key.length]) & 0xff;
    [s[i], s[j]] = [s[j], s[i]];
  }
  const out = Buffer.alloc(data.length);
  let x = 0;
  let y = 0;
  for (let k = 0; k < data.length; k++) {
    x = (x + 1) & 0xff;
    y = (y + s[x]) & 0xff;
    [s[x], s[y]] = [s[y], s[x]];
    out[k] = data[k] ^ s[(s[x] + s[y]) & 0xff];
  }
  return out;
}

function buildEncryptedPdfFixture(userPwd = 'fuzz-pass-2026'): Uint8Array {
  const padPwd = (p: string) => Buffer.concat([Buffer.from(p, 'latin1'), RC4_PAD]).subarray(0, 32);
  const fileId = Buffer.from('abcdef0123456789abcdef0123456789', 'hex');
  const ownerKey = crypto.createHash('md5').update(padPwd('owner-key')).digest().subarray(0, 5);
  const O = rc4(ownerKey, padPwd(userPwd));
  const pBuf = Buffer.alloc(4);
  pBuf.writeInt32LE(-4, 0);
  const encKey = crypto
    .createHash('md5')
    .update(padPwd(userPwd))
    .update(O)
    .update(pBuf)
    .update(fileId)
    .digest()
    .subarray(0, 5);
  const U = rc4(encKey, RC4_PAD);
  const streamKey = crypto
    .createHash('md5')
    .update(Buffer.concat([encKey, Buffer.from([4, 0, 0, 0, 0])]))
    .digest()
    .subarray(0, 10);
  const cipherStream = rc4(streamKey, Buffer.from('BT /F1 12 Tf 40 100 Td (Secret) Tj ET', 'latin1'));

  const chunks: Buffer[] = [];
  const offsets: number[] = [0];
  let pos = 0;
  const push = (b: Buffer) => {
    chunks.push(b);
    pos += b.length;
  };
  const addObj = (n: number, body: Buffer) => {
    offsets[n] = pos;
    push(Buffer.from(`${n} 0 obj\n`, 'latin1'));
    push(body);
    push(Buffer.from('\nendobj\n', 'latin1'));
  };

  push(Buffer.from('%PDF-1.4\n', 'latin1'));
  addObj(1, Buffer.from('<< /Type /Catalog /Pages 2 0 R >>', 'latin1'));
  addObj(2, Buffer.from('<< /Type /Pages /Kids [3 0 R] /Count 1 >>', 'latin1'));
  addObj(
    3,
    Buffer.from(
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
      'latin1',
    ),
  );
  addObj(
    4,
    Buffer.concat([
      Buffer.from(`<< /Length ${cipherStream.length} >>\nstream\n`, 'latin1'),
      cipherStream,
      Buffer.from('\nendstream', 'latin1'),
    ]),
  );
  addObj(5, Buffer.from('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>', 'latin1'));
  addObj(
    6,
    Buffer.from(
      `<< /Filter /Standard /V 1 /R 2 /Length 40 /P -4 /O <${O.toString('hex')}> /U <${U.toString('hex')}> >>`,
      'latin1',
    ),
  );

  const xrefStart = pos;
  let xref = 'xref\n0 7\n0000000000 65535 f \n';
  for (let i = 1; i <= 6; i++) {
    xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  xref += `trailer\n<< /Size 7 /Root 1 0 R /Encrypt 6 0 R /ID [<${fileId.toString('hex')}> <${fileId.toString('hex')}>] >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  push(Buffer.from(xref, 'latin1'));
  return new Uint8Array(Buffer.concat(chunks));
}

async function buildSamplePdf(
  pageSizes: Array<[number, number]> = [
    [595.28, 841.89],
    [612, 792],
  ],
  textLines: string[] = ['OpenPDF Fuzz Baseline Token ALPHA-99', 'Second Line Reference'],
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < pageSizes.length; i++) {
    const [w, h] = pageSizes[i];
    const p = doc.addPage([w, h]);
    textLines.forEach((ln, idx) => {
      p.drawText(`P${i + 1}: ${ln}`, {
        x: 36,
        y: Math.max(24, h - 48 - idx * 20),
        size: 12,
        font,
        color: rgb(0.1, 0.15, 0.25),
      });
    });
  }
  return doc.save();
}

async function buildZeroPagePdfBytes(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  return doc.save({ addDefaultPage: false });
}

describe('OpenPDF Core Engines — Seeded Property-Based & Adversarial Input Fuzzing', () => {
  it('fuzzes all 17 OpenPDF tools against 0-byte, 1-byte, truncated, random-noise, 0-page, and encrypted inputs', async () => {
    const rng = createSeededPrng(20261130);
    const sdk = createOpenPdfAgentSdk();
    const validPdf = await buildSamplePdf();
    const validPng = encodeRgbaToPng(20, 20, new Uint8Array(20 * 20 * 4).fill(180));
    const zeroPagePdf = await buildZeroPagePdfBytes();
    const encryptedPdf = buildEncryptedPdfFixture('topsecret');

    const hostileBuffers: Array<{ label: string; bytes: Uint8Array }> = [
      { label: '0-byte', bytes: new Uint8Array(0) },
      { label: '1-byte-0x00', bytes: new Uint8Array([0x00]) },
      { label: '1-byte-0x25', bytes: new Uint8Array([0x25]) },
      { label: 'truncated-pdf-8b', bytes: validPdf.subarray(0, 8) },
      { label: 'truncated-pdf-half', bytes: validPdf.subarray(0, Math.floor(validPdf.length / 2)) },
      { label: 'truncated-png-12b', bytes: validPng.subarray(0, 12) },
      { label: 'random-noise-64b', bytes: rng.nextBytes(64) },
      { label: 'random-noise-512b', bytes: rng.nextBytes(512) },
      { label: 'zero-page-pdf', bytes: zeroPagePdf },
      { label: 'encrypted-pdf', bytes: encryptedPdf },
    ];

    expect(OPENPDF_TOOL_SLUGS).toHaveLength(17);

    for (const slug of OPENPDF_TOOL_SLUGS) {
      for (const sample of hostileBuffers) {
        const params: Record<string, unknown> =
          slug === 'merge-pdf'
            ? { files: [sample.bytes] }
            : slug === 'jpg-to-pdf' || slug === 'pdf-scanner'
              ? { images: [sample.bytes] }
              : slug === 'compare-pdf'
                ? { fileA: sample.bytes, fileB: validPdf }
                : slug === 'html-to-pdf'
                  ? { html: '' }
                  : { file: sample.bytes };

        const res = await sdk.run(slug, params);
        expect(res.ok, `Expected ${slug} to reject ${sample.label} cleanly`).toBe(false);
        if (!res.ok) {
          expect(res.tool).toBe(slug);
          expect(['INVALID_INPUT', 'PASSWORD_REQUIRED', 'INCORRECT_PASSWORD']).toContain(res.code);
          expect(res.error.length).toBeGreaterThan(3);
        }
      }
    }

    // Verify `importFilesIntoWorkspace` isolates hostile File objects without aborting valid siblings
    const toBlobPart = (u8: Uint8Array): Uint8Array<ArrayBuffer> => {
      const copy = new Uint8Array(u8.byteLength);
      copy.set(u8);
      return copy;
    };
    const mixedFiles: File[] = [
      new File([new Uint8Array(0)], 'empty.pdf', { type: 'application/pdf' }),
      new File([new Uint8Array([0xff])], 'one-byte.jpg', { type: 'image/jpeg' }),
      new File([toBlobPart(rng.nextBytes(128))], 'noise.png', { type: 'image/png' }),
      new File([toBlobPart(encryptedPdf)], 'locked.pdf', { type: 'application/pdf' }),
      new File([toBlobPart(zeroPagePdf)], 'zero-pages.pdf', { type: 'application/pdf' }),
      new File([toBlobPart(validPng)], 'good.png', { type: 'image/png' }),
      new File([toBlobPart(validPdf)], 'good.pdf', { type: 'application/pdf' }),
    ];
    const imported = await importFilesIntoWorkspace(mixedFiles);
    expect(imported.issues).toHaveLength(5);
    expect(imported.documents).toHaveLength(2);
    expect(imported.pages).toHaveLength(3);

    // Direct `compressPdfBytes` and `unlockPdfBytes` NaN / 0-page / encrypted fuzzing
    const compNan = await compressPdfBytes(validPdf, {
      level: 'recommended',
      customDpi: Number.NaN,
      customQuality: Number.NaN,
    });
    expect(compNan.compressedBytes).toBeGreaterThan(0);
    await expect(compressPdfBytes(zeroPagePdf, { level: 'lossless' })).rejects.toThrow(/0 pages/i);
    await expect(unlockPdfBytes(zeroPagePdf)).rejects.toThrow(/0 pages/i);
    await expect(unlockPdfBytes(encryptedPdf, '')).rejects.toMatchObject({
      code: 'PASSWORD_REQUIRED',
    });
  });

  it('fuzzes image codecs (PNG, BMP, ICO, SVG, GIF, JPEG EXIF 1..8, TIFF, HEIC) against truncated and mutated byte streams', async () => {
    const rng = createSeededPrng(0x2026abcd);
    const validPng = encodeRgbaToPng(16, 12, new Uint8Array(16 * 12 * 4).fill(210));
    const validBmp = encodeRgbaToBmp(16, 12, new Uint8Array(16 * 12 * 4).fill(140));
    const validSvg = new TextEncoder().encode(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 80"><rect width="120" height="80" fill="#2563eb"/></svg>',
    );

    const codecSamples: Array<{ ext: 'png' | 'bmp' | 'svg' | 'ico' | 'gif' | 'jpeg' | 'tiff' | 'heic'; bytes: Uint8Array }> = [
      { ext: 'png', bytes: validPng },
      { ext: 'bmp', bytes: validBmp },
      { ext: 'svg', bytes: validSvg },
      { ext: 'ico', bytes: new Uint8Array([0, 0, 1, 0, 1, 0, 1, 1, 0, 0, 1, 0, 32, 0, 4, 0, 0, 0, 22, 0, 0, 0]) },
      { ext: 'gif', bytes: new TextEncoder().encode('GIF89a') },
      { ext: 'jpeg', bytes: new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0x00, 0x10, 0x45, 0x78, 0x69, 0x66]) },
      { ext: 'tiff', bytes: new Uint8Array([0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x00, 0x00]) },
      { ext: 'heic', bytes: new TextEncoder().encode('\x00\x00\x00\x18ftypheic\x00\x00\x00\x00heicmif1') },
    ];

    for (const item of codecSamples) {
      for (const cut of [0, 1, 3, Math.floor(item.bytes.length / 2)]) {
        await expect(
          decodeImageFrames(item.bytes.subarray(0, cut), `trunc.${item.ext}`, item.ext),
        ).rejects.toThrow();
      }
      for (let trial = 0; trial < 12; trial++) {
        const mutated = new Uint8Array(item.bytes);
        for (let k = 0; k < Math.max(1, Math.floor(mutated.length / 3)); k++) {
          mutated[rng.nextInt(0, Math.max(0, mutated.length - 1))] = rng.nextInt(0, 255);
        }
        try {
          const frames = await decodeImageFrames(mutated, `mut_${trial}.${item.ext}`, item.ext);
          for (const frame of frames) {
            expect(frame.width).toBeGreaterThan(0);
            expect(frame.height).toBeGreaterThan(0);
          }
        } catch (err) {
          expect(err).toBeInstanceOf(Error);
        }
      }
    }
  });

  it('fuzzes WinAnsi / Unicode / surrogate pairs / emojis / CJK / 20,000-char unbroken tokens across every text engine', async () => {
    const basePdf = await buildSamplePdf([[595.28, 841.89]]);
    const doc = await PDFDocument.create();
    const fonts = await Promise.all([
      doc.embedFont(StandardFonts.Helvetica),
      doc.embedFont(StandardFonts.TimesRomanBoldItalic),
      doc.embedFont(StandardFonts.Courier),
    ]);

    const unbroken20k = 'UnbrokenToken'.repeat(1540); // > 20,000 chars with zero whitespace!
    expect(unbroken20k.length).toBeGreaterThan(20_000);

    const adversarialStrings = [
      '',
      '     \t\r\n   ',
      '\u200B\u200C\u200D\uFEFF\uFE0F',
      'LoneHigh:\uD800 LoneLow:\uDC00 Reversed:\uDC00\uD800 Pair:🚀',
      'ZWJ Family 👨‍👩‍👧‍👦 Rainbow 🏳️‍🌈 Keycap 1️⃣ SkinTone 👍🏽 ✅ ❌ → — • € ™',
      'CJK 東京・大阪 | Hangul 서울 | Arabic العربية | Hebrew עברית | Hindi हिन्दी | Extended Łódź İstanbul Đà Nẵng',
      Array.from({ length: 160 }, (_, code) => String.fromCharCode(code)).join(''),
      unbroken20k,
      `${'🚀東京Café'.repeat(600)}\n${'B'.repeat(5000)}`,
    ];

    // 1. Direct `toWinAnsiSafe`, `sanitizeTextForPdfFont`, and `wrapPdfTextToWidth` fuzzing across StandardFonts
    for (const font of fonts) {
      for (const s of adversarialStrings) {
        const catSafe = catalogToWinAnsiSafe(s, font);
        expect(() => font.encodeText(catSafe)).not.toThrow();
        expect(() => font.widthOfTextAtSize(catSafe, 11)).not.toThrow();

        const editSafe = editSignToWinAnsiSafe(s, font);
        for (const line of editSafe.split('\n')) {
          expect(() => font.encodeText(line)).not.toThrow();
          expect(() => font.widthOfTextAtSize(line, 11)).not.toThrow();
        }

        const engineSafe = sanitizeTextForPdfFont(s, font, 'FALLBACK');
        expect(() => font.encodeText(engineSafe)).not.toThrow();

        // Direct `wrapPdfTextToWidth` with raw unsanitized emojis/surrogates + NaN/0/narrow/wide widths
        for (const maxW of [undefined, 0, -50, Number.NaN, Number.POSITIVE_INFINITY, 45, 240, 5000]) {
          const wrapped = wrapPdfTextToWidth(s, font, Number.NaN, maxW);
          expect(wrapped.length).toBeGreaterThanOrEqual(1);
          for (const wLine of wrapped) {
            expect(() => font.widthOfTextAtSize(wLine, 12)).not.toThrow();
          }
        }
      }
    }

    // 2. `Edit PDF` (`applyAnnotationsToPdf`) with emojis, surrogates, and 20k unbroken token
    const editedBytes = await applyAnnotationsToPdf(
      basePdf,
      adversarialStrings.map((text, idx) => ({
        kind: 'text' as const,
        pageIndex: 0,
        x: 0.05,
        y: Math.min(0.9, 0.05 + idx * 0.08),
        width: 0.8,
        text,
        fontSize: 9,
        fontFamily: (['sans', 'serif', 'mono'] as const)[idx % 3],
        backgroundColor: idx % 2 === 0 ? '#fef9c3' : undefined,
      })),
    );
    expect((await PDFDocument.load(editedBytes)).getPageCount()).toBe(1);

    // 3. `Sign PDF` (`applySignaturesToPdf`) with multi-line + emoji + lone-surrogate captions
    const sigPng = encodeRgbaToPng(32, 16, new Uint8Array(32 * 16 * 4).fill(120));
    const signedBytes = await applySignaturesToPdf(basePdf, [
      {
        pageIndex: 0,
        x: 0.5,
        y: 0.75,
        width: 0.35,
        height: 0.12,
        pngBytes: sigPng,
        signerName: 'Dr. 東京 🚀\nChief Executive\uD800Officer — Łódź',
        dateText: '2026-11-30\nUTC+11 ✅',
      },
    ]);
    expect((await PDFDocument.load(signedBytes)).getPageCount()).toBe(1);

    // 4. `Page Numbers` & `Watermark` with emojis, surrogates, and 20k unbroken strings
    const numberedBytes = await stampPageNumbers(basePdf, {
      prefix: '🚀 東京 \uD800 — ',
      suffix: ' • Łódź ✅',
      format: 'bogus-format' as never,
      position: 'bogus-pos' as never,
      fontSize: Number.NaN,
      startPage: Number.NaN,
      startNumber: Number.NaN,
      marginPt: Number.NaN,
    });
    const numberedMatches = await findTextRedactionMatches(numberedBytes, 'undefined');
    expect(numberedMatches).toHaveLength(0);

    await expect(
      stampWatermark(basePdf, { text: '\u200B\uFEFF' }),
    ).rejects.toThrow(/printable|empty/i);

    const watermarkedBytes = await stampWatermark(basePdf, {
      text: `CONFIDENTIAL 🚀 東京 \uD800 ${'W'.repeat(2000)}`,
      placement: 'bogus-placement' as never,
      opacity: Number.NaN,
      rotationDeg: Number.NaN,
      fontSize: Number.NaN,
    });
    expect((await PDFDocument.load(watermarkedBytes)).getPageCount()).toBe(1);

    // 5. Workspace PDF export (`exportWorkspaceToPdf`) with lone surrogates in metadata, watermark, and template
    const pngFile = new File([new Uint8Array(sigPng)], 'stamp.png', { type: 'image/png' });
    const ws = await importFilesIntoWorkspace([pngFile]);
    const wsArtifact = await exportWorkspaceToPdf(ws.pages, ws.documents, {
      outputName: 'unicode-🚀-\uD800-test',
      pageSize: 'a4',
      orientation: 'portrait',
      marginPreset: 'custom',
      customMarginMm: Number.NaN,
      backgroundColor: 'not-a-hex',
      compression: 'balanced',
      jpegQuality: Number.NaN,
      pageRangeFilter: '',
      pageNumbersEnabled: true,
      pageNumberTemplate: '🚀 東京 {n}/{total} \uD800' as never,
      pageNumberPosition: 'bottom-center',
      pageNumberFontSize: Number.NaN,
      watermarkText: '🌊 DRAFT 東京 \uDC00',
      watermarkStyle: 'diagonal',
      watermarkOpacity: Number.NaN,
      watermarkFontSize: Number.NaN,
      watermarkColor: '#dc2626',
      metadataTitle: 'Title 🚀 \uD800 東京',
      metadataAuthor: 'Author \uDC00 Łódź',
    });
    const wsExportBytes = await readBlobBytes(wsArtifact.blob);
    expect((await PDFDocument.load(wsExportBytes)).getPageCount()).toBe(1);

    // 6. `HTML to PDF` with empty/whitespace, out-of-range numeric HTML entities, 250-deep nested tags, emojis & 20k token
    const deepNestedHtml = `${'<div>'.repeat(250)}Deep Content 🚀 東京 &#xFFFFFFFF; &#99999999; &#xD800;${'</div>'.repeat(250)}`;
    const html20k = `<h1>🚀 東京 Report \uD800</h1><p>${unbroken20k.slice(0, 6000)}</p><pre>${'C'.repeat(4000)}</pre>${deepNestedHtml}`;
    const htmlPdfBytes = await convertHtmlToPdfBytes(html20k, {
      marginPt: Number.NaN,
      title: 'HTML 🚀 \uD800 Title',
    });
    expect((await PDFDocument.load(htmlPdfBytes)).getPageCount()).toBeGreaterThanOrEqual(1);

    const emptyHtmlBytes = await convertHtmlToPdfBytes('   \n\t  ');
    expect((await PDFDocument.load(emptyHtmlBytes)).getPageCount()).toBe(1);
  });

  it('fuzzes geometric bounds (NaN, Infinity, negative, zero-area, out-of-page) across Crop, Redact, Edit, Sign, Inspector & Compare', async () => {
    const rng = createSeededPrng(0x5eedcafe);
    const pdf2Pages = await buildSamplePdf([
      [500, 700],
      [800, 400],
    ]);

    // 1. Crop PDF geometric fuzzing
    const badCrops = [
      { top: -1, right: 0, bottom: 0, left: 0, unit: 'pt' as const },
      { top: Number.NaN, right: 0, bottom: 0, left: 0, unit: 'pt' as const },
      { top: Number.POSITIVE_INFINITY, right: 0, bottom: 0, left: 0, unit: 'mm' as const },
      { top: 0.6, right: 0, bottom: 0.6, left: 0, unit: 'fraction' as const },
      { top: 346, right: 0, bottom: 346, left: 0, unit: 'pt' as const },
      { top: 10, right: 10, bottom: 10, left: 10, unit: 'lightyears' as never },
    ];
    for (const crop of badCrops) {
      await expect(cropPdfBytes(pdf2Pages, crop)).rejects.toThrow();
    }

    // 2. Redact PDF adversarial regions (NaN, Infinity, negative, zero-width, out-of-page, bad pageIndex)
    const fuzzedRegions = [
      { pageIndex: 0, x: -2, y: -2, width: 5, height: 5 },
      { pageIndex: 0, x: Number.NaN, y: 0.2, width: 0.3, height: 0.2 },
      { pageIndex: 0, x: 0.2, y: 0.2, width: Number.NaN, height: 0.2 },
      { pageIndex: 0, x: 0.2, y: 0.2, width: 0, height: 0.3 },
      { pageIndex: 0, x: 0.2, y: 0.2, width: -0.4, height: 0.3 },
      { pageIndex: 0, x: 1.5, y: 1.5, width: 0.5, height: 0.5 },
      { pageIndex: -3, x: 0.1, y: 0.1, width: 0.2, height: 0.2 },
      { pageIndex: 999, x: 0.1, y: 0.1, width: 0.2, height: 0.2 },
      { pageIndex: Number.NaN, x: 0.1, y: 0.1, width: 0.2, height: 0.2 },
    ];
    const redactedBytes = await redactPdfBytes(pdf2Pages, fuzzedRegions, {
      dpi: Number.NaN,
      fillColor: 'not-a-color',
      label: 'REDACTED 🚀 \uD800',
    });
    expect((await PDFDocument.load(redactedBytes)).getPageCount()).toBe(2);

    // 3. Edit PDF & Sign PDF randomized extreme coordinate fuzzing on rotated + cropped pages
    const rotDoc = await PDFDocument.load(pdf2Pages);
    rotDoc.getPage(0).setRotation(degrees(90));
    rotDoc.getPage(0).setCropBox(20, 30, 440, 620);
    const rotatedCroppedPdf = await rotDoc.save();

    const extremeNumbers = [-999, -0.5, 0, 0.0001, 0.5, 0.9999, 1, 2.5, 1e9, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
    const randomAnns = Array.from({ length: 60 }, () => {
      const kind = rng.pick(['mask', 'rect', 'highlight', 'ellipse', 'line', 'ink', 'text', 'image'] as const);
      return {
        kind,
        pageIndex: rng.pick([-1, 0, 1, 99, Number.NaN]),
        x: rng.pick(extremeNumbers),
        y: rng.pick(extremeNumbers),
        width: rng.pick(extremeNumbers),
        height: rng.pick(extremeNumbers),
        fontSize: rng.pick(extremeNumbers),
        lineHeight: rng.pick(extremeNumbers),
        ascentRatio: rng.pick(extremeNumbers),
        strokeWidth: rng.pick(extremeNumbers),
        thickness: rng.pick(extremeNumbers),
        opacity: rng.pick(extremeNumbers),
        text: 'Fuzz 🚀 Test',
        points: [
          { x: rng.pick(extremeNumbers), y: rng.pick(extremeNumbers) },
          { x: rng.pick(extremeNumbers), y: rng.pick(extremeNumbers) },
        ],
      };
    });
    const fuzzEdited = await applyAnnotationsToPdf(rotatedCroppedPdf, randomAnns);
    const loadedEdited = await PDFDocument.load(fuzzEdited);
    expect(loadedEdited.getPageCount()).toBe(2);

    // Ensure zero literal `NaN` operands leaked into raw PDF streams
    const uncompressedCheck = await loadedEdited.save({ useObjectStreams: false });
    const rawPdfText = new TextDecoder('latin1').decode(uncompressedCheck);
    expect(rawPdfText).not.toMatch(/\bNaN\b/);

    // 4. Signature auto-crop (`cropRgbaInkBounds` & `exportCroppedSignatureCanvasDataUrl`) on blank, 1x1, NaN, and negative padding
    expect(cropRgbaInkBounds(new Uint8Array(400), 10, 10)).toBeNull(); // completely blank canvas
    expect(cropRgbaInkBounds(new Uint8Array(4), 0, 1)).toBeNull();
    expect(cropRgbaInkBounds(new Uint8Array(4), Number.NaN, 1)).toBeNull();
    expect(cropRgbaInkBounds(new Uint8Array(2), 1, 1)).toBeNull(); // truncated RGBA

    const onePxInk = new Uint8Array([15, 23, 42, 255]);
    const cropped1x1 = cropRgbaInkBounds(onePxInk, 1, 1, -50); // negative paddingPx!
    expect(cropped1x1).not.toBeNull();
    expect(cropped1x1!.width).toBe(1);
    expect(cropped1x1!.height).toBe(1);

    const croppedNanPad = cropRgbaInkBounds(onePxInk, 1, 1, Number.NaN);
    expect(croppedNanPad).not.toBeNull();
    expect(croppedNanPad!.width).toBe(1);

    const blankCanvas = document.createElement('canvas');
    blankCanvas.width = 1;
    blankCanvas.height = 1;
    expect(exportCroppedSignatureCanvasDataUrl(blankCanvas)).toBeNull();

    // 5. `pdfPageInspector` sampling & cropping out-of-page / NaN / truncated raster buffers
    const validRaster = {
      width: 40,
      height: 40,
      rgba: new Uint8Array(40 * 40 * 4).fill(240),
    };
    const truncatedRaster = {
      width: 40,
      height: 40,
      rgba: new Uint8Array(12),
    };
    for (const coord of extremeNumbers) {
      const maskHex = samplePerimeterMaskColor(validRaster, coord, coord, coord, coord);
      expect(maskHex).toMatch(/^#[0-9a-f]{6}$/);
      const inkHex = sampleCoreStrokeInkColor(validRaster, coord, coord, coord, coord, maskHex);
      expect(inkHex).toMatch(/^#[0-9a-f]{6}$/);

      expect(samplePerimeterMaskColor(truncatedRaster, coord, coord, 0.5, 0.5)).toBe('#ffffff');
      expect(sampleCoreStrokeInkColor(truncatedRaster, coord, coord, 0.5, 0.5, '#ffffff')).toBe('#000000');

      const url = cropNormalizedRegionToDataUrl({ raster: validRaster }, coord, coord, coord, coord);
      expect(url.startsWith('data:image/png;base64,')).toBe(true);

      const lifted = liftPageRegionToEditableImage(
        0,
        { x: coord, y: coord, width: coord, height: coord },
        { raster: validRaster },
        'fuzz',
      );
      expect(lifted.x).toBeGreaterThanOrEqual(0);
      expect(lifted.y).toBeGreaterThanOrEqual(0);
      expect(lifted.x + lifted.width).toBeLessThanOrEqual(1.0001);
      expect(lifted.y + lifted.height).toBeLessThanOrEqual(1.0001);
      expect(lifted.maskColor).toMatch(/^#[0-9a-f]{6}$/);
    }

    // 6. `Compare PDF` with mismatched page counts, mismatched dimensions, and 20,000-char diff lines
    const pdf1Page = await buildSamplePdf([[300, 400]], ['Short Baseline']);
    const pdf4Pages = await buildSamplePdf(
      [
        [842, 595],
        [500, 500],
        [612, 792],
        [400, 900],
      ],
      ['Revised Wide Layout'],
    );
    const cmp = await comparePdfDocuments(pdf1Page, pdf4Pages);
    expect(cmp.maxPages).toBe(4);
    expect(cmp.changedPagesCount).toBe(4);
    expect(cmp.pages[0].dimensionsChanged).toBe(true);
    expect(cmp.pages[3].existsInA).toBe(false);
    expect(cmp.pages[3].existsInB).toBe(true);

    cmp.pages[0].lineDiffs.push({
      type: 'added',
      value: `${'LONGTKN'.repeat(3000)} 🚀 東京 \uD800`,
    });
    const reportPdf = await buildComparisonReportPdf(cmp, {
      title: 'Fuzz Report 🚀 \uD800',
      labelA: 'A \uDC00',
      labelB: 'B 東京',
    });
    expect((await PDFDocument.load(reportPdf)).getPageCount()).toBeGreaterThanOrEqual(2);

    // Invalid RGBA buffer sizes / NaN dimensions in `diffRgbaBuffers` and `enhanceScanRgba`
    expect(() => diffRgbaBuffers(new Uint8Array(16), new Uint8Array(16), Number.NaN, 2)).toThrow();
    expect(() => diffRgbaBuffers(new Uint8Array(8), new Uint8Array(16), 2, 2)).toThrow();
    expect(() => enhanceScanRgba(new Uint8ClampedArray(16), Number.NaN, 2, 'bw-document')).toThrow();
    expect(() => enhanceScanRgba(new Uint8ClampedArray(8), 4, 4, 'magic-color')).toThrow();

    // Paletted BMP truncation & oversized TIFF protection
    const validBmp = encodeRgbaToBmp(8, 8, new Uint8Array(8 * 8 * 4).fill(150));
    const corruptPalBmp = new Uint8Array(validBmp);
    corruptPalBmp[28] = 8; // Change bpp from 24 to 8-bit paletted with truncated palette/pixels
    expect(() => decodeBmpToRgba(corruptPalBmp.subarray(0, 56))).toThrow();

    expect(clampDimensionsForWebKitCanvas(Number.NaN, Number.POSITIVE_INFINITY)).toEqual({
      width: 1,
      height: 1,
    });
    expect(clampViewportScale(Number.NaN, -100, Number.NaN)).toBeGreaterThan(0);

    // Craft minimal little-endian TIFF header claiming 65535 x 65535 dimensions (decompression bomb)
    const bombTiff = new Uint8Array([
      0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00,
      0x02, 0x00,
      0x00, 0x01, 0x04, 0x00, 0x01, 0x00, 0x00, 0x00, 0xff, 0xff, 0x00, 0x00,
      0x01, 0x01, 0x04, 0x00, 0x01, 0x00, 0x00, 0x00, 0xff, 0xff, 0x00, 0x00,
      0x00, 0x00, 0x00, 0x00,
    ]);
    await expect(decodeImageFrames(bombTiff, 'bomb.tiff', 'tiff')).rejects.toThrow();
  });

  it('fuzzes Split / Organise / Rotate page ranges, out-of-bounds indices, router URLs, and invalid window.openpdf payloads', async () => {
    const samplePdf = await buildSamplePdf([
      [500, 700],
      [500, 700],
      [500, 700],
    ]);

    // 1. Page range parser & chunking fuzzing
    const badRangeSpecs = ['', '   ', '0', '-3', '3-', '10-2', '999999', '1--2', 'abc', ',', '1,,2', '1-999999999999999999999'];
    for (const expr of badRangeSpecs) {
      const res = parsePageRangeExpression(expr, 3, { allowEmptyAsAll: false });
      expect(res.valid, `Expected range "${expr}" to be invalid`).toBe(false);
    }
    expect(parsePageRangeExpression('1', Number.NaN).valid).toBe(false);
    expect(parsePageRangeExpression('1', 0).valid).toBe(false);
    expect(parsePageRangeExpression(null as never, 3, { allowEmptyAsAll: false }).valid).toBe(false);

    expect(chunkPageIndices(Number.NaN, 2)).toEqual([]);
    expect(chunkPageIndices(4, Number.NaN)).toHaveLength(4);
    expect(chunkPageIndices(4, -5)).toHaveLength(4);
    expect(sanitizeOutputStem('a'.repeat(1000))).toHaveLength(180);
    expect(sanitizeOutputStem(null as never, 'safe-default')).toBe('safe-default');

    // `exportSplitWorkspace` with invalid ranges and empty selection
    const ws = await importFilesIntoWorkspace([
      new File([new Uint8Array(samplePdf)], 'three.pdf', { type: 'application/pdf' }),
    ]);
    await expect(
      exportSplitWorkspace(
        ws.pages,
        ws.documents,
        new Set(),
        {
          strategy: 'extract-selected',
          rangeExpression: '',
          everyNPages: 1,
          mergeRangesIntoSinglePdf: true,
          outputName: 'split',
        },
        {
          outputName: 'base',
          pageSize: 'fit',
          orientation: 'auto',
          marginPreset: 'none',
          customMarginMm: 0,
          backgroundColor: '#ffffff',
          compression: 'balanced',
          jpegQuality: 0.9,
          pageRangeFilter: '',
          pageNumbersEnabled: false,
          pageNumberTemplate: '{n}',
          pageNumberPosition: 'bottom-center',
          pageNumberFontSize: 10,
          watermarkText: '',
          watermarkStyle: 'diagonal',
          watermarkOpacity: 0.2,
          watermarkFontSize: 40,
          watermarkColor: '#000000',
          metadataTitle: '',
          metadataAuthor: '',
        },
      ),
    ).rejects.toThrow();

    // 2. Rotate & Organise out-of-bounds / invalid angle fuzzing
    for (const badAngle of [45, -45, 361, 90.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      await expect(rotatePdfBytes(samplePdf, { delta: badAngle })).rejects.toThrow();
    }
    const outOfBoundsMapRot = await rotatePdfBytes(samplePdf, {
      [-5]: 90,
      999: 180,
      1: 90,
    });
    expect((await PDFDocument.load(outOfBoundsMapRot)).getPage(1).getRotation().angle).toBe(90);

    // 3. `router.ts` & `urlDeepLinks.ts` fuzzing with malformed URLs, percent-encoding, schemes, and basePaths
    const weirdBasePaths = [
      '',
      '.',
      './',
      '///JPG-To-PDF-Converter///',
      'JPG-To-PDF-Converter',
      '\\JPG-To-PDF-Converter\\',
      'https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/?foo=1#bar',
      null as never,
      undefined as never,
    ];
    for (const bp of weirdBasePaths) {
      const norm = normalizeBasePath(bp);
      expect(norm.startsWith('/')).toBe(true);
      expect(norm.endsWith('/')).toBe(true);
      expect(norm).not.toContain('//');
    }

    expect(buildBaseAssetPath('javascript:alert(1)', '/JPG-To-PDF-Converter/')).toBe(
      '/JPG-To-PDF-Converter/',
    );
    expect(buildBaseAssetPath('data:text/html,<script>', '/JPG-To-PDF-Converter/')).toBe(
      '/JPG-To-PDF-Converter/',
    );
    expect(buildToolPath('merge-pdf', '/JPG-To-PDF-Converter/', '?')).toBe(
      '/JPG-To-PDF-Converter/merge-pdf/',
    );
    expect(buildToolPath('unknown' as never, '/JPG-To-PDF-Converter/', '??sample=1')).toBe(
      '/JPG-To-PDF-Converter/?sample=1',
    );

    expect(
      resolveToolSlugFromUrl(
        'https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/edit-pdf/?sample=1#canvas',
        '',
        '/JPG-To-PDF-Converter/',
      ),
    ).toBe('edit-pdf');
    expect(
      resolveToolSlugFromUrl(
        '/JPG-To-PDF-Converter/redact-pdf.md',
        '',
        '/JPG-To-PDF-Converter/',
      ),
    ).toBe('redact-pdf');
    expect(
      resolveToolSlugFromUrl(
        '/JPG-To-PDF-Converter/%E0%A4%A/sign%2Dpdf#hash',
        '',
        '/JPG-To-PDF-Converter/',
      ),
    ).toBe('sign-pdf');
    expect(
      resolveToolSlugFromUrl(
        '/JPG-To-PDF-Converter/?tool=organize-pdf',
        '',
        '/JPG-To-PDF-Converter/',
      ),
    ).toBe('organise-pdf');
    expect(resolveToolSlugFromUrl(null as never, null as never, null as never)).toBeNull();
    expect(getToolMeta(123 as never)).toBeUndefined();

    // Fuzz `parseUrlDeepLinkParams` with malformed percent sequences & extreme numbers
    expect(() =>
      parseUrlDeepLinkParams('?sample=1&dpi=NaN&angle=45&margin=-99&format=__proto__&%E0%A4%A=1'),
    ).not.toThrow();

    // 4. `window.openpdf` SDK adversarial payload fuzzing
    const sdk = createOpenPdfAgentSdk();
    for (const badSlug of [null, undefined, 123, {}, [], '', 'not-a-tool']) {
      const r = await runOpenPdfAgentTool(badSlug as never, null as never);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.code).toBe('UNKNOWN_TOOL');
    }
    expect(sdk.openTool(123 as never).ok).toBe(false);
    expect((await sdk.loadSample(123 as never)).ok).toBe(false);

    await expect(normalizeBinaryInput(['not', 'bytes'])).rejects.toThrow();
    await expect(normalizeBinaryInput([-1, 300])).rejects.toThrow();
    await expect(normalizeBinaryInput('data:application/pdf;base64')).rejects.toThrow();
    await expect(inspectPdfDocument(await buildZeroPagePdfBytes())).rejects.toThrow(/0 pages/i);

    const badPayloads: Array<[string, Record<string, unknown>]> = [
      ['split-pdf', { file: samplePdf, strategy: 'every-n', everyNPages: 'nan' }],
      ['split-pdf', { file: samplePdf, ranges: '10-2' }],
      ['organise-pdf', { file: samplePdf, pageOrder: [99, -1, 0] }],
      ['organise-pdf', { file: samplePdf, deletePages: [1, 2, 3], insertBlankAfter: [999] }],
      ['organise-pdf', { file: samplePdf, rotations: { 0: 45 } }],
      ['rotate-pdf', { file: samplePdf, angle: 0 }],
      ['rotate-pdf', { file: samplePdf, angle: 45 }],
      ['rotate-pdf', { file: samplePdf, angle: 361 }],
      ['redact-pdf', { file: samplePdf, search: '[unclosed', useRegex: true }],
      ['compare-pdf', { fileA: samplePdf }],
      ['unlock-pdf', { file: buildEncryptedPdfFixture('secret'), password: 'wrong' }],
    ];

    for (const [slug, payload] of badPayloads) {
      const res = await sdk.run(slug, payload);
      expect(res.ok, `Expected ${slug} with ${JSON.stringify(payload)} to fail cleanly`).toBe(
        false,
      );
      if (!res.ok) {
        expect(['INVALID_INPUT', 'INCORRECT_PASSWORD', 'PASSWORD_REQUIRED']).toContain(res.code);
      }
    }
  });
});
