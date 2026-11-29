import * as UTIF from 'utif';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { decodeBmpToRgba, encodeRgbaToBmp } from '../src/lib/bmpCodec';
import {
  StudioFileError,
  isEncryptedPdfError,
  translatePdfError,
  translateStudioFileError,
} from '../src/lib/errors';
import { getExifOrientedDimensions, readJpegExifOrientation } from '../src/lib/exif';
import {
  decodeImageFile,
  extractLargestIcoEntry,
  flattenRgbaWithBackground,
  normalizeSvgBytes,
  revokeUnusedPageBlobUrls,
  rotateRgbaBuffer,
} from '../src/lib/imageCodecs';
import { encodeRgbaToPngFallback } from '../src/lib/pngFallback';

function makeExifJpeg(orientation: number, littleEndian: boolean): Uint8Array {
  const buf = new Uint8Array(64);
  const view = new DataView(buf.buffer);
  buf[0] = 0xff;
  buf[1] = 0xd8; // SOI
  buf[2] = 0xff;
  buf[3] = 0xe1; // APP1
  view.setUint16(4, 38, false); // segment length
  // "Exif\0\0"
  buf.set([0x45, 0x78, 0x69, 0x66, 0x00, 0x00], 6);
  const tiff = 12;
  view.setUint16(tiff, littleEndian ? 0x4949 : 0x4d4d, false);
  view.setUint16(tiff + 2, 0x002a, littleEndian);
  view.setUint32(tiff + 4, 8, littleEndian); // IFD0 offset
  const ifd = tiff + 8;
  view.setUint16(ifd, 1, littleEndian); // 1 entry
  view.setUint16(ifd + 2, 0x0112, littleEndian); // Orientation tag
  view.setUint16(ifd + 4, 3, littleEndian); // SHORT
  view.setUint32(ifd + 6, 1, littleEndian); // count = 1
  view.setUint16(ifd + 10, orientation, littleEndian);
  return buf;
}

/**
 * Builds a genuine multi-IFD uncompressed RGB TIFF binary in pure TypeScript
 * so `UTIF.decode(buffer)` parses multiple pages (`ifds[0..N-1]`).
 */
function buildMultiPageTiff(pages: Array<{ width: number; height: number; rgb: [number, number, number] }>): Uint8Array {
  // Calculate byte offsets: 8-byte header, followed by each page's IFD + pixel data
  const chunks: Uint8Array[] = [];
  let currentOffset = 8;

  const header = new Uint8Array(8);
  const hView = new DataView(header.buffer);
  header[0] = 0x49; // 'I'
  header[1] = 0x49; // 'I' (little-endian)
  hView.setUint16(2, 42, true);
  hView.setUint32(4, 8, true); // first IFD at offset 8
  chunks.push(header);

  pages.forEach((pg, idx) => {
    const numEntries = 8;
    const bitsPerSampleOffset = currentOffset + 2 + numEntries * 12 + 4;
    const stripOffset = bitsPerSampleOffset + 6;
    const stripByteCount = pg.width * pg.height * 3;
    const nextIfdOffset = idx < pages.length - 1 ? stripOffset + stripByteCount : 0;

    const pageBuf = new Uint8Array(2 + numEntries * 12 + 4 + 6 + stripByteCount);
    const view = new DataView(pageBuf.buffer);
    view.setUint16(0, numEntries, true);

    const writeEntry = (
      eIdx: number,
      tag: number,
      type: number,
      count: number,
      valOrOffset: number,
    ) => {
      const off = 2 + eIdx * 12;
      view.setUint16(off, tag, true);
      view.setUint16(off + 2, type, true);
      view.setUint32(off + 4, count, true);
      if (type === 3 && count === 1) {
        view.setUint16(off + 8, valOrOffset, true);
      } else {
        view.setUint32(off + 8, valOrOffset, true);
      }
    };

    writeEntry(0, 256, 4, 1, pg.width); // ImageWidth
    writeEntry(1, 257, 4, 1, pg.height); // ImageLength
    writeEntry(2, 258, 3, 3, bitsPerSampleOffset); // BitsPerSample (8,8,8)
    writeEntry(3, 259, 3, 1, 1); // Compression = None
    writeEntry(4, 262, 3, 1, 2); // PhotometricInterpretation = RGB
    writeEntry(5, 273, 4, 1, stripOffset); // StripOffsets
    writeEntry(6, 277, 3, 1, 3); // SamplesPerPixel = 3
    writeEntry(7, 279, 4, 1, stripByteCount); // StripByteCounts

    view.setUint32(2 + numEntries * 12, nextIfdOffset, true);

    const bpsLocal = 2 + numEntries * 12 + 4;
    view.setUint16(bpsLocal, 8, true);
    view.setUint16(bpsLocal + 2, 8, true);
    view.setUint16(bpsLocal + 4, 8, true);

    const stripLocal = bpsLocal + 6;
    for (let p = 0; p < pg.width * pg.height; p++) {
      pageBuf[stripLocal + p * 3] = pg.rgb[0];
      pageBuf[stripLocal + p * 3 + 1] = pg.rgb[1];
      pageBuf[stripLocal + p * 3 + 2] = pg.rgb[2];
    }

    chunks.push(pageBuf);
    currentOffset += pageBuf.byteLength;
  });

  const totalLen = chunks.reduce((s, c) => s + c.byteLength, 0);
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.byteLength;
  }
  return out;
}

function buildMultiEntryIco(): Uint8Array {
  const smallPng = encodeRgbaToPngFallback(new Uint8Array(16 * 16 * 4).fill(200), 16, 16);
  const largePng = encodeRgbaToPngFallback(new Uint8Array(32 * 32 * 4).fill(255), 32, 32);

  const headerAndDir = 6 + 2 * 16;
  const out = new Uint8Array(headerAndDir + smallPng.length + largePng.length);
  const view = new DataView(out.buffer);
  view.setUint16(0, 0, true);
  view.setUint16(2, 1, true); // ICO type
  view.setUint16(4, 2, true); // 2 entries

  // Entry 0: 16x16
  out[6] = 16;
  out[7] = 16;
  view.setUint16(12, 32, true);
  view.setUint32(14, smallPng.length, true);
  view.setUint32(18, headerAndDir, true);

  // Entry 1: 32x32
  out[22] = 32;
  out[23] = 32;
  view.setUint16(28, 32, true);
  view.setUint32(30, largePng.length, true);
  view.setUint32(34, headerAndDir + smallPng.length, true);

  out.set(smallPng, headerAndDir);
  out.set(largePng, headerAndDir + smallPng.length);
  return out;
}

describe('EXIF, BMP, PNG, TIFF, ICO, SVG & Error Translation', () => {
  it('parses EXIF orientation in both little-endian and big-endian JPEGs', () => {
    expect(readJpegExifOrientation(makeExifJpeg(6, true))).toBe(6);
    expect(readJpegExifOrientation(makeExifJpeg(8, false))).toBe(8);
    expect(readJpegExifOrientation(new Uint8Array([1, 2, 3]))).toBe(1);
    expect(getExifOrientedDimensions(1200, 800, 6)).toEqual({ width: 800, height: 1200 });
    expect(getExifOrientedDimensions(1200, 800, 3)).toEqual({ width: 1200, height: 800 });
  });

  it('round-trips non-aligned 3x2 RGBA buffers through 24-bit BMP codec', () => {
    const rgba = new Uint8Array([
      255, 0, 0, 255,   0, 255, 0, 255,   0, 0, 255, 255,
      128, 64, 32, 255, 10, 20, 30, 255,  250, 240, 230, 255,
    ]);
    const bmp = encodeRgbaToBmp(rgba, 3, 2);
    expect(bmp[0]).toBe(0x42);
    expect(bmp[1]).toBe(0x4d);

    const decoded = decodeBmpToRgba(bmp);
    expect(decoded.width).toBe(3);
    expect(decoded.height).toBe(2);
    expect(Array.from(decoded.rgba)).toEqual(Array.from(rgba));
  });

  it('flattens alpha onto custom hex background and rotates RGBA buffers', () => {
    const semiTransparent = new Uint8Array([0, 0, 0, 0, 255, 0, 0, 255]);
    const flattened = flattenRgbaWithBackground(semiTransparent, '#102030');
    expect(Array.from(flattened.subarray(0, 4))).toEqual([0x10, 0x20, 0x30, 255]);
    expect(Array.from(flattened.subarray(4, 8))).toEqual([255, 0, 0, 255]);

    const rot = rotateRgbaBuffer(flattened, 2, 1, 90);
    expect(rot.width).toBe(1);
    expect(rot.height).toBe(2);
  });

  it('produces valid RFC-2083 PNG bytes embeddable by pdf-lib', async () => {
    const singleTiff = new Uint8Array(UTIF.encodeImage(new Uint8Array(8 * 8 * 4).fill(180), 8, 8));
    const frames = await decodeImageFile(singleTiff, 'single.tiff');
    expect(frames).toHaveLength(1);
    const pdf = await PDFDocument.create();
    const embedded = await pdf.embedPng(frames[0].normalizedPngBytes!);
    expect(embedded.width).toBe(8);
    expect(embedded.height).toBe(8);
  });

  it('extracts ALL IFDs from a multi-page TIFF file', async () => {
    const multiTiff = buildMultiPageTiff([
      { width: 20, height: 14, rgb: [220, 40, 40] },
      { width: 32, height: 24, rgb: [40, 190, 80] },
      { width: 16, height: 28, rgb: [50, 90, 230] },
    ]);

    const frames = await decodeImageFile(multiTiff, 'scan-bundle.tiff', 'image/tiff');
    expect(frames).toHaveLength(3);
    expect(frames.map((f) => [f.width, f.height])).toEqual([
      [20, 14],
      [32, 24],
      [16, 28],
    ]);
    expect(frames[0].rgba?.[0]).toBe(220);
    expect(frames[1].rgba?.[1]).toBe(190);
    expect(frames[2].rgba?.[2]).toBe(230);
  });

  it('selects the highest-resolution frame from a multi-entry ICO container', async () => {
    const icoBytes = buildMultiEntryIco();
    const entry = extractLargestIcoEntry(icoBytes);
    expect(entry.width).toBe(32);
    expect(entry.height).toBe(32);

    const decoded = await decodeImageFile(icoBytes, 'favicon.ico');
    expect(decoded).toHaveLength(1);
    expect(decoded[0].formatLabel).toBe('ICO');
    expect(decoded[0].width).toBe(32);
    expect(decoded[0].height).toBe(32);
  });

  it('derives SVG dimensions from viewBox when explicit width/height are omitted', async () => {
    const rawSvg = new TextEncoder().encode(
      '<svg viewBox="0 0 200 100"><circle cx="50" cy="50" r="40" fill="indigo"/></svg>',
    );
    const norm = normalizeSvgBytes(rawSvg);
    expect(norm.width).toBe(800);
    expect(norm.height).toBe(400);
    expect(new TextDecoder().decode(norm.svgBytes)).toContain('xmlns="http://www.w3.org/2000/svg"');

    const frames = await decodeImageFile(rawSvg, 'diagram.svg', 'image/svg+xml');
    expect(frames[0].width).toBe(800);
    expect(frames[0].height).toBe(400);
  });

  it('surfaces friendly errors for corrupt images and actionable CLI guidance for .heic/.heif', async () => {
    const corruptJpg = new TextEncoder().encode('this-is-not-a-valid-jpeg');
    await expect(decodeImageFile(corruptJpg, 'bad.jpg', 'image/jpeg')).rejects.toMatchObject({
      code: 'corrupt-image',
      message: 'bad.jpg appears corrupt or is not a valid image file.',
    });

    // Truncated JPEG with valid SOI header but no SOF frame
    const truncatedJpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x02]);
    await expect(decodeImageFile(truncatedJpg, 'truncated.jpg', 'image/jpeg')).rejects.toThrow(
      'truncated.jpg appears corrupt or is not a valid image file.',
    );

    const heicStub = new Uint8Array([
      0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63,
    ]);
    try {
      await decodeImageFile(heicStub, 'iphone-photo.heic', 'image/heic');
      expect.unreachable('Expected HEIC error');
    } catch (err) {
      expect(err).toBeInstanceOf(StudioFileError);
      expect((err as StudioFileError).code).toBe('unsupported-heic');
      expect((err as Error).message).toMatch(/pillow-heif/);
    }
  });

  it('maps PasswordException and EncryptedPDFError to StudioFileError code encrypted-pdf', () => {
    const pwErr = Object.assign(new Error('Password required'), { name: 'PasswordException' });
    expect(isEncryptedPdfError(pwErr)).toBe(true);
    const mapped = translatePdfError(pwErr, 'bank-statement.pdf');
    expect(mapped).toBeInstanceOf(StudioFileError);
    expect(mapped.code).toBe('encrypted-pdf');
    expect(mapped.message).toBe(
      'bank-statement.pdf is password-protected. Please unlock or decrypt it before uploading.',
    );

    const encErr = Object.assign(new Error('Document is encrypted'), {
      name: 'EncryptedPDFError',
    });
    const studioMapped = translateStudioFileError(encErr, 'payroll.pdf', 'pdf');
    expect(studioMapped.code).toBe('encrypted-pdf');
    expect(studioMapped.message).toContain('payroll.pdf is password-protected.');
  });

  it('revokes unreferenced blob: URLs when pages are deleted while preserving shared duplicate URLs', () => {
    const revoked: string[] = [];
    const origRevoke = URL.revokeObjectURL;
    URL.revokeObjectURL = (u: string) => {
      revoked.push(u);
    };
    try {
      const prev = [
        { thumbnailUrl: 'blob:page-1-thumb', previewUrl: 'blob:page-1-full' },
        { thumbnailUrl: 'blob:page-1-thumb', previewUrl: 'blob:page-1-full' }, // duplicated card
        { thumbnailUrl: 'blob:page-2-thumb', previewUrl: 'blob:page-2-full' },
      ];
      // Deleting page 2 + one copy of page 1 should revoke ONLY page 2's URLs
      const remaining = [{ thumbnailUrl: 'blob:page-1-thumb', previewUrl: 'blob:page-1-full' }];
      revokeUnusedPageBlobUrls(prev, remaining);
      expect(revoked).toEqual(['blob:page-2-thumb', 'blob:page-2-full']);

      // Clearing all remaining pages revokes page 1's URLs
      revokeUnusedPageBlobUrls(remaining, []);
      expect(revoked).toEqual([
        'blob:page-2-thumb',
        'blob:page-2-full',
        'blob:page-1-thumb',
        'blob:page-1-full',
      ]);
    } finally {
      URL.revokeObjectURL = origRevoke;
    }
  });
});
