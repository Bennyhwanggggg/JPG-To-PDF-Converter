import { PDFDocument } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';
import { toWinAnsiSafe } from './openpdfCatalog';

export const MAX_CANVAS_PIXELS = 16_777_216; // 4096 * 4096 Mobile Safari safe ceiling
export const MAX_CANVAS_SIDE = 8192;

let pdfJsWorkerInitialized = false;

function getPdfJsRuntime(): typeof pdfjsLib {
  if (
    !pdfJsWorkerInitialized &&
    typeof window !== 'undefined' &&
    typeof Worker !== 'undefined' &&
    !(typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent))
  ) {
    try {
      pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
        'pdfjs-dist/build/pdf.worker.min.mjs',
        import.meta.url,
      ).toString();
      pdfJsWorkerInitialized = true;
    } catch {
      // Fallback for non-Vite test environments
    }
  }
  return pdfjsLib;
}

export function clampViewportScale(
  baseWidth: number,
  baseHeight: number,
  requestedScale: number,
  maxPixels: number = MAX_CANVAS_PIXELS,
  maxSide: number = MAX_CANVAS_SIDE,
): number {
  const safeW = Number.isFinite(baseWidth) && baseWidth > 0 ? baseWidth : 1;
  const safeH = Number.isFinite(baseHeight) && baseHeight > 0 ? baseHeight : 1;
  const safeReq = Number.isFinite(requestedScale) && requestedScale > 0 ? requestedScale : 1;
  let scale = Math.max(0.05, safeReq);

  const sideLimit = Math.min(maxSide / safeW, maxSide / safeH);
  if (scale > sideLimit) {
    scale = sideLimit;
  }

  const totalPixels = safeW * scale * (safeH * scale);
  if (totalPixels > maxPixels) {
    scale = Math.min(scale, Math.sqrt(maxPixels / (safeW * safeH)));
  }

  return scale;
}

function hasUsableBrowserCanvas(): boolean {
  if (typeof document === 'undefined') return false;
  if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent)) return false;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;
    const dataUrl = canvas.toDataURL('image/png');
    return dataUrl.startsWith('data:image/png;base64,') && dataUrl.length > 30;
  } catch {
    return false;
  }
}

function parseHexRgb(hex: string, fallback: [number, number, number] = [0, 0, 0]): [number, number, number] {
  const clean = (hex || '').trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    return [
      parseInt(clean[0] + clean[0], 16),
      parseInt(clean[1] + clean[1], 16),
      parseInt(clean[2] + clean[2], 16),
    ];
  }
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }
  return fallback;
}

function dataUrlToBytes(dataUrl: string): Uint8Array {
  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  if (typeof atob === 'function') {
    const bin = atob(base64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      out[i] = bin.charCodeAt(i);
    }
    return out;
  }
  return new Uint8Array(Buffer.from(base64, 'base64'));
}

// ============================================================================
// Pure-TS RFC-2083 PNG & ITU-T.81 Baseline DCT JPEG Encoders (for Node/Vitest
// and Worker environments without HTMLCanvasElement)
// ============================================================================

const PNG_CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function pngCrc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = PNG_CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngAdler32(bytes: Uint8Array): number {
  let a = 1;
  let b = 0;
  for (let i = 0; i < bytes.length; i++) {
    a = (a + bytes[i]) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
}

function makePngChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(12 + data.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length, false);
  for (let i = 0; i < 4; i++) chunk[4 + i] = type.charCodeAt(i);
  chunk.set(data, 8);
  view.setUint32(8 + data.length, pngCrc32(chunk.subarray(4, 8 + data.length)), false);
  return chunk;
}

export function encodeRgbaToPngBytes(
  rgba: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
): Uint8Array {
  const rowBytes = width * 4 + 1;
  const raw = new Uint8Array(rowBytes * height);
  for (let y = 0; y < height; y++) {
    const dst = y * rowBytes;
    raw[dst] = 0;
    const src = y * width * 4;
    raw.set(rgba.subarray(src, src + width * 4), dst + 1);
  }
  const maxBlock = 65535;
  const blocks = Math.max(1, Math.ceil(raw.length / maxBlock));
  const zlib = new Uint8Array(2 + blocks * 5 + raw.length + 4);
  zlib[0] = 0x78;
  zlib[1] = 0x01;
  let pos = 2;
  for (let b = 0; b < blocks; b++) {
    const start = b * maxBlock;
    const end = Math.min(raw.length, start + maxBlock);
    const len = end - start;
    zlib[pos++] = b === blocks - 1 ? 1 : 0;
    zlib[pos++] = len & 0xff;
    zlib[pos++] = (len >>> 8) & 0xff;
    const nlen = ~len & 0xffff;
    zlib[pos++] = nlen & 0xff;
    zlib[pos++] = (nlen >>> 8) & 0xff;
    zlib.set(raw.subarray(start, end), pos);
    pos += len;
  }
  new DataView(zlib.buffer, pos, 4).setUint32(0, pngAdler32(raw), false);

  const ihdr = new Uint8Array(13);
  const ihdrView = new DataView(ihdr.buffer);
  ihdrView.setUint32(0, width, false);
  ihdrView.setUint32(4, height, false);
  ihdr[8] = 8;
  ihdr[9] = 6;

  const sig = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const cIhdr = makePngChunk('IHDR', ihdr);
  const cIdat = makePngChunk('IDAT', zlib);
  const cIend = makePngChunk('IEND', new Uint8Array(0));
  const out = new Uint8Array(sig.length + cIhdr.length + cIdat.length + cIend.length);
  let o = 0;
  for (const part of [sig, cIhdr, cIdat, cIend]) {
    out.set(part, o);
    o += part.length;
  }
  return out;
}

const ZIGZAG = [
  0, 1, 5, 6, 14, 15, 27, 28,
  2, 4, 7, 13, 16, 26, 29, 42,
  3, 8, 12, 17, 25, 30, 41, 43,
  9, 11, 18, 24, 31, 40, 44, 53,
  10, 19, 23, 32, 39, 45, 52, 54,
  20, 22, 33, 38, 46, 51, 55, 60,
  21, 34, 37, 47, 50, 56, 59, 61,
  35, 36, 48, 49, 57, 58, 62, 63,
];

const STD_Y_QUANT = [
  16, 11, 10, 16, 24, 40, 51, 61,
  12, 12, 14, 19, 26, 58, 60, 55,
  14, 13, 16, 24, 40, 57, 69, 56,
  14, 17, 22, 29, 51, 87, 80, 62,
  18, 22, 37, 56, 68, 109, 103, 77,
  24, 35, 55, 64, 81, 104, 113, 92,
  49, 64, 78, 87, 103, 121, 120, 101,
  72, 92, 95, 98, 112, 100, 103, 99,
];

const STD_UV_QUANT = [
  17, 18, 24, 47, 99, 99, 99, 99,
  18, 21, 26, 66, 99, 99, 99, 99,
  24, 26, 56, 99, 99, 99, 99, 99,
  47, 66, 99, 99, 99, 99, 99, 99,
  99, 99, 99, 99, 99, 99, 99, 99,
  99, 99, 99, 99, 99, 99, 99, 99,
  99, 99, 99, 99, 99, 99, 99, 99,
  99, 99, 99, 99, 99, 99, 99, 99,
];

const STD_DC_Y_NRCODES = [0, 0, 1, 5, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0];
const STD_DC_Y_VALUES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const STD_DC_UV_NRCODES = [0, 0, 3, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0];
const STD_DC_UV_VALUES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

const STD_AC_Y_NRCODES = [0, 0, 2, 1, 3, 3, 2, 4, 3, 5, 5, 4, 4, 0, 0, 1, 0x7d];
const STD_AC_Y_VALUES = [
  0x01, 0x02, 0x03, 0x00, 0x04, 0x11, 0x05, 0x12, 0x21, 0x31, 0x41, 0x06, 0x13, 0x51, 0x61, 0x07,
  0x22, 0x71, 0x14, 0x32, 0x81, 0x91, 0xa1, 0x08, 0x23, 0x42, 0xb1, 0xc1, 0x15, 0x52, 0xd1, 0xf0,
  0x24, 0x33, 0x62, 0x72, 0x82, 0x09, 0x0a, 0x16, 0x17, 0x18, 0x19, 0x1a, 0x25, 0x26, 0x27, 0x28,
  0x29, 0x2a, 0x34, 0x35, 0x36, 0x37, 0x38, 0x39, 0x3a, 0x43, 0x44, 0x45, 0x46, 0x47, 0x48, 0x49,
  0x4a, 0x53, 0x54, 0x55, 0x56, 0x57, 0x58, 0x59, 0x5a, 0x63, 0x64, 0x65, 0x66, 0x67, 0x68, 0x69,
  0x6a, 0x73, 0x74, 0x75, 0x76, 0x77, 0x78, 0x79, 0x7a, 0x83, 0x84, 0x85, 0x86, 0x87, 0x88, 0x89,
  0x8a, 0x92, 0x93, 0x94, 0x95, 0x96, 0x97, 0x98, 0x99, 0x9a, 0xa2, 0xa3, 0xa4, 0xa5, 0xa6, 0xa7,
  0xa8, 0xa9, 0xaa, 0xb2, 0xb3, 0xb4, 0xb5, 0xb6, 0xb7, 0xb8, 0xb9, 0xba, 0xc2, 0xc3, 0xc4, 0xc5,
  0xc6, 0xc7, 0xc8, 0xc9, 0xca, 0xd2, 0xd3, 0xd4, 0xd5, 0xd6, 0xd7, 0xd8, 0xd9, 0xda, 0xe1, 0xe2,
  0xe3, 0xe4, 0xe5, 0xe6, 0xe7, 0xe8, 0xe9, 0xea, 0xf1, 0xf2, 0xf3, 0xf4, 0xf5, 0xf6, 0xf7, 0xf8,
  0xf9, 0xfa,
];

const STD_AC_UV_NRCODES = [0, 0, 2, 1, 2, 4, 4, 3, 4, 7, 5, 4, 4, 0, 1, 2, 0x77];
const STD_AC_UV_VALUES = [
  0x00, 0x01, 0x02, 0x03, 0x11, 0x04, 0x05, 0x21, 0x31, 0x06, 0x12, 0x41, 0x51, 0x07, 0x61, 0x71,
  0x13, 0x22, 0x32, 0x81, 0x08, 0x14, 0x42, 0x91, 0xa1, 0xb1, 0xc1, 0x09, 0x23, 0x33, 0x52, 0xf0,
  0x15, 0x62, 0x72, 0xd1, 0x0a, 0x16, 0x24, 0x34, 0xe1, 0x25, 0xf1, 0x17, 0x18, 0x19, 0x1a, 0x26,
  0x27, 0x28, 0x29, 0x2a, 0x35, 0x36, 0x37, 0x38, 0x39, 0x3a, 0x43, 0x44, 0x45, 0x46, 0x47, 0x48,
  0x49, 0x4a, 0x53, 0x54, 0x55, 0x56, 0x57, 0x58, 0x59, 0x5a, 0x63, 0x64, 0x65, 0x66, 0x67, 0x68,
  0x69, 0x6a, 0x73, 0x74, 0x75, 0x76, 0x77, 0x78, 0x79, 0x7a, 0x82, 0x83, 0x84, 0x85, 0x86, 0x87,
  0x88, 0x89, 0x8a, 0x92, 0x93, 0x94, 0x95, 0x96, 0x97, 0x98, 0x99, 0x9a, 0xa2, 0xa3, 0xa4, 0xa5,
  0xa6, 0xa7, 0xa8, 0xa9, 0xaa, 0xb2, 0xb3, 0xb4, 0xb5, 0xb6, 0xb7, 0xb8, 0xb9, 0xba, 0xc2, 0xc3,
  0xc4, 0xc5, 0xc6, 0xc7, 0xc8, 0xc9, 0xca, 0xd2, 0xd3, 0xd4, 0xd5, 0xd6, 0xd7, 0xd8, 0xd9, 0xda,
  0xe2, 0xe3, 0xe4, 0xe5, 0xe6, 0xe7, 0xe8, 0xe9, 0xea, 0xf2, 0xf3, 0xf4, 0xf5, 0xf6, 0xf7, 0xf8,
  0xf9, 0xfa,
];

const DCT_COS = (() => {
  const table = new Float64Array(64);
  for (let u = 0; u < 8; u++) {
    for (let x = 0; x < 8; x++) {
      table[u * 8 + x] = Math.cos(((2 * x + 1) * u * Math.PI) / 16);
    }
  }
  return table;
})();

function buildHuffmanTable(nrcodes: number[], values: number[]): Array<[number, number]> {
  const table: Array<[number, number]> = new Array(256);
  let p = 0;
  let code = 0;
  for (let k = 1; k <= 16; k++) {
    for (let i = 1; i <= nrcodes[k]; i++) {
      table[values[p]] = [code, k];
      p++;
      code++;
    }
    code <<= 1;
  }
  return table;
}

const YDC_HT = buildHuffmanTable(STD_DC_Y_NRCODES, STD_DC_Y_VALUES);
const UVDC_HT = buildHuffmanTable(STD_DC_UV_NRCODES, STD_DC_UV_VALUES);
const YAC_HT = buildHuffmanTable(STD_AC_Y_NRCODES, STD_AC_Y_VALUES);
const UVAC_HT = buildHuffmanTable(STD_AC_UV_NRCODES, STD_AC_UV_VALUES);

export function encodeRgbaToJpegBytes(
  rgba: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
  quality: number = 0.75,
): Uint8Array {
  const qPercent = Math.max(1, Math.min(100, Math.round(quality * 100)));
  const sf = qPercent < 50 ? Math.floor(5000 / qPercent) : 200 - qPercent * 2;

  const yQuantZig = new Uint8Array(64);
  const uvQuantZig = new Uint8Array(64);
  const yQuantRaw = new Float64Array(64);
  const uvQuantRaw = new Float64Array(64);

  for (let i = 0; i < 64; i++) {
    const yq = Math.max(1, Math.min(255, Math.floor((STD_Y_QUANT[i] * sf + 50) / 100)));
    const uvq = Math.max(1, Math.min(255, Math.floor((STD_UV_QUANT[i] * sf + 50) / 100)));
    yQuantRaw[i] = yq;
    uvQuantRaw[i] = uvq;
    yQuantZig[ZIGZAG[i]] = yq;
    uvQuantZig[ZIGZAG[i]] = uvq;
  }

  const out: number[] = [];
  const writeByte = (b: number) => out.push(b & 0xff);
  const writeWord = (w: number) => {
    out.push((w >> 8) & 0xff, w & 0xff);
  };

  // SOI + APP0 (JFIF)
  writeWord(0xffd8);
  writeWord(0xffe0);
  writeWord(16);
  out.push(0x4a, 0x46, 0x49, 0x46, 0x00, 1, 1, 0, 0, 1, 0, 1, 0, 0);

  // DQT
  writeWord(0xffdb);
  writeWord(132);
  writeByte(0);
  for (let i = 0; i < 64; i++) writeByte(yQuantZig[i]);
  writeByte(1);
  for (let i = 0; i < 64; i++) writeByte(uvQuantZig[i]);

  // SOF0 (Baseline DCT, 4:4:4)
  writeWord(0xffc0);
  writeWord(17);
  writeByte(8);
  writeWord(height);
  writeWord(width);
  writeByte(3);
  writeByte(1);
  writeByte(0x11);
  writeByte(0);
  writeByte(2);
  writeByte(0x11);
  writeByte(1);
  writeByte(3);
  writeByte(0x11);
  writeByte(1);

  // DHT
  const writeHuffSegment = (htId: number, nrcodes: number[], values: number[]) => {
    writeByte(htId);
    for (let i = 1; i <= 16; i++) writeByte(nrcodes[i]);
    for (let i = 0; i < values.length; i++) writeByte(values[i]);
  };
  writeWord(0xffc4);
  writeWord(
    2 +
      (1 + 16 + STD_DC_Y_VALUES.length) +
      (1 + 16 + STD_AC_Y_VALUES.length) +
      (1 + 16 + STD_DC_UV_VALUES.length) +
      (1 + 16 + STD_AC_UV_VALUES.length),
  );
  writeHuffSegment(0x00, STD_DC_Y_NRCODES, STD_DC_Y_VALUES);
  writeHuffSegment(0x10, STD_AC_Y_NRCODES, STD_AC_Y_VALUES);
  writeHuffSegment(0x01, STD_DC_UV_NRCODES, STD_DC_UV_VALUES);
  writeHuffSegment(0x11, STD_AC_UV_NRCODES, STD_AC_UV_VALUES);

  // SOS
  writeWord(0xffda);
  writeWord(12);
  writeByte(3);
  writeByte(1);
  writeByte(0x00);
  writeByte(2);
  writeByte(0x11);
  writeByte(3);
  writeByte(0x11);
  writeByte(0);
  writeByte(63);
  writeByte(0);

  let bitBuf = 0;
  let bitCnt = 0;
  const writeBits = (code: number, len: number) => {
    bitBuf = (bitBuf << len) | (code & ((1 << len) - 1));
    bitCnt += len;
    while (bitCnt >= 8) {
      bitCnt -= 8;
      const b = (bitBuf >>> bitCnt) & 0xff;
      out.push(b);
      if (b === 0xff) out.push(0x00);
    }
  };

  const encodeNumber = (val: number): [number, number] => {
    let absVal = val < 0 ? -val : val;
    let nbits = 0;
    while (absVal > 0) {
      absVal >>= 1;
      nbits++;
    }
    const bits = val < 0 ? val + (1 << nbits) - 1 : val;
    return [bits, nbits];
  };

  const tmp = new Float64Array(64);
  const zz = new Int32Array(64);
  const blockY = new Float64Array(64);
  const blockCb = new Float64Array(64);
  const blockCr = new Float64Array(64);

  const processBlock = (
    block: Float64Array,
    quant: Float64Array,
    prevDc: number,
    dcHt: Array<[number, number]>,
    acHt: Array<[number, number]>,
  ): number => {
    // 1D DCT rows
    for (let y = 0; y < 8; y++) {
      const rowOff = y * 8;
      for (let u = 0; u < 8; u++) {
        let sum = 0;
        const cosOff = u * 8;
        for (let x = 0; x < 8; x++) {
          sum += block[rowOff + x] * DCT_COS[cosOff + x];
        }
        tmp[rowOff + u] = sum * (u === 0 ? Math.SQRT1_2 : 1);
      }
    }
    // 1D DCT cols + quantize + zigzag
    for (let u = 0; u < 8; u++) {
      for (let v = 0; v < 8; v++) {
        let sum = 0;
        const cosOff = v * 8;
        for (let y = 0; y < 8; y++) {
          sum += tmp[y * 8 + u] * DCT_COS[cosOff + y];
        }
        const coeff = 0.25 * sum * (v === 0 ? Math.SQRT1_2 : 1);
        const idx = v * 8 + u;
        zz[ZIGZAG[idx]] = Math.round(coeff / quant[idx]);
      }
    }

    const dcDiff = zz[0] - prevDc;
    if (dcDiff === 0) {
      writeBits(dcHt[0][0], dcHt[0][1]);
    } else {
      const [magBits, magLen] = encodeNumber(dcDiff);
      writeBits(dcHt[magLen][0], dcHt[magLen][1]);
      writeBits(magBits, magLen);
    }

    let endNonZero = 63;
    while (endNonZero > 0 && zz[endNonZero] === 0) endNonZero--;

    if (endNonZero === 0) {
      writeBits(acHt[0x00][0], acHt[0x00][1]);
      return zz[0];
    }

    let i = 1;
    while (i <= endNonZero) {
      let zeroRun = 0;
      while (i <= endNonZero && zz[i] === 0) {
        zeroRun++;
        i++;
      }
      while (zeroRun >= 16) {
        writeBits(acHt[0xf0][0], acHt[0xf0][1]);
        zeroRun -= 16;
      }
      const [magBits, magLen] = encodeNumber(zz[i]);
      const sym = (zeroRun << 4) | magLen;
      writeBits(acHt[sym][0], acHt[sym][1]);
      writeBits(magBits, magLen);
      i++;
    }
    if (endNonZero < 63) {
      writeBits(acHt[0x00][0], acHt[0x00][1]);
    }
    return zz[0];
  };

  let dcY = 0;
  let dcCb = 0;
  let dcCr = 0;

  for (let by = 0; by < height; by += 8) {
    for (let bx = 0; bx < width; bx += 8) {
      for (let py = 0; py < 8; py++) {
        const sy = Math.min(height - 1, by + py);
        for (let px = 0; px < 8; px++) {
          const sx = Math.min(width - 1, bx + px);
          const off = (sy * width + sx) * 4;
          const a = rgba[off + 3] / 255;
          const r = rgba[off] * a + 255 * (1 - a);
          const g = rgba[off + 1] * a + 255 * (1 - a);
          const b = rgba[off + 2] * a + 255 * (1 - a);
          const k = py * 8 + px;
          blockY[k] = 0.299 * r + 0.587 * g + 0.114 * b - 128;
          blockCb[k] = -0.168736 * r - 0.331264 * g + 0.5 * b;
          blockCr[k] = 0.5 * r - 0.418688 * g - 0.081312 * b;
        }
      }
      dcY = processBlock(blockY, yQuantRaw, dcY, YDC_HT, YAC_HT);
      dcCb = processBlock(blockCb, uvQuantRaw, dcCb, UVDC_HT, UVAC_HT);
      dcCr = processBlock(blockCr, uvQuantRaw, dcCr, UVDC_HT, UVAC_HT);
    }
  }

  if (bitCnt > 0) {
    writeBits((1 << (8 - bitCnt)) - 1, 8 - bitCnt);
  }

  // EOI
  writeWord(0xffd9);
  return new Uint8Array(out);
}

// ============================================================================
// Page Rasterizer (Browser Canvas + Software Fallback for Node/Vitest)
// ============================================================================

interface RasterRectOverlay {
  x: number; // normalized 0..1
  y: number; // normalized 0..1
  width: number; // normalized 0..1
  height: number; // normalized 0..1
  fillColor: string;
  label?: string;
  labelColor?: string;
}

function fillSoftwareRect(
  rgba: Uint8ClampedArray,
  imgW: number,
  imgH: number,
  x0: number,
  y0: number,
  w: number,
  h: number,
  rgbTuple: [number, number, number],
): void {
  const startX = Math.max(0, Math.min(imgW, Math.floor(x0)));
  const endX = Math.max(0, Math.min(imgW, Math.ceil(x0 + w)));
  const startY = Math.max(0, Math.min(imgH, Math.floor(y0)));
  const endY = Math.max(0, Math.min(imgH, Math.ceil(y0 + h)));
  for (let y = startY; y < endY; y++) {
    for (let x = startX; x < endX; x++) {
      const idx = (y * imgW + x) * 4;
      rgba[idx] = rgbTuple[0];
      rgba[idx + 1] = rgbTuple[1];
      rgba[idx + 2] = rgbTuple[2];
      rgba[idx + 3] = 255;
    }
  }
}

async function renderPdfPageToEncodedImage(
  pdfPage: pdfjsLib.PDFPageProxy,
  dpi: number,
  format: 'jpeg' | 'png',
  jpegQuality: number,
  overlays: RasterRectOverlay[] = [],
): Promise<{ bytes: Uint8Array; ptWidth: number; ptHeight: number; pixelWidth: number; pixelHeight: number }> {
  const baseVp = pdfPage.getViewport({ scale: 1 });
  const ptWidth = baseVp.width;
  const ptHeight = baseVp.height;
  const scale = clampViewportScale(ptWidth, ptHeight, dpi / 72);
  const renderVp = pdfPage.getViewport({ scale });
  const pixelWidth = Math.max(1, Math.round(renderVp.width));
  const pixelHeight = Math.max(1, Math.round(renderVp.height));

  if (hasUsableBrowserCanvas()) {
    const canvas = document.createElement('canvas');
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Unable to acquire 2D canvas context for PDF page rasterization.');
    }

    try {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, pixelWidth, pixelHeight);
      await pdfPage.render({
        canvasContext: ctx,
        viewport: renderVp,
      }).promise;

      for (const box of overlays) {
        const bx = box.x * pixelWidth;
        const by = box.y * pixelHeight;
        const bw = box.width * pixelWidth;
        const bh = box.height * pixelHeight;
        ctx.fillStyle = box.fillColor;
        ctx.fillRect(bx, by, bw, bh);

        if (box.label) {
          const safeLabel = toWinAnsiSafe(box.label);
          if (safeLabel && bh >= 8 && bw >= 16) {
            const fontPx = Math.max(8, Math.min(Math.floor(bh * 0.65), 18));
            ctx.save();
            ctx.beginPath();
            ctx.rect(bx, by, bw, bh);
            ctx.clip();
            ctx.fillStyle =
              box.labelColor ??
              (box.fillColor.toLowerCase() === '#ffffff' ? '#000000' : '#ffffff');
            ctx.font = `bold ${fontPx}px sans-serif`;
            ctx.textBaseline = 'middle';
            ctx.fillText(safeLabel, bx + 4, by + bh / 2);
            ctx.restore();
          }
        }
      }

      const mime = format === 'jpeg' ? 'image/jpeg' : 'image/png';
      const dataUrl =
        format === 'jpeg' ? canvas.toDataURL(mime, jpegQuality) : canvas.toDataURL(mime);
      return {
        bytes: dataUrlToBytes(dataUrl),
        ptWidth,
        ptHeight,
        pixelWidth,
        pixelHeight,
      };
    } finally {
      canvas.width = 0;
      canvas.height = 0;
    }
  }

  // Software fallback rasterizer for headless Vitest/jsdom environments
  // Caps fallback buffer side to 1024px for fast deterministic tests while preserving aspect ratio
  const fallbackScale = clampViewportScale(ptWidth, ptHeight, scale, 1_048_576, 1024);
  const fbVp = pdfPage.getViewport({ scale: fallbackScale });
  const fbW = Math.max(1, Math.round(fbVp.width));
  const fbH = Math.max(1, Math.round(fbVp.height));
  const rgba = new Uint8ClampedArray(fbW * fbH * 4);
  rgba.fill(255); // Pure white paper background

  // Paint subtle dark glyph bars for non-redacted text items so visual structure is faithful
  try {
    const tc = await pdfPage.getTextContent();
    for (const rawItem of tc.items) {
      if (!('str' in rawItem) || !rawItem.str.trim()) continue;
      const rect = computeSubstringNormalizedBox(fbVp, rawItem, 0, rawItem.str.length, 0);
      if (rect) {
        fillSoftwareRect(
          rgba,
          fbW,
          fbH,
          rect.x * fbW,
          rect.y * fbH,
          rect.width * fbW,
          Math.max(1, rect.height * fbH * 0.7),
          [40, 44, 52],
        );
      }
    }
  } catch {
    // Ignore fallback text hint errors
  }

  // Paint solid opaque redaction rectangles over the RGBA buffer BEFORE encoding
  for (const box of overlays) {
    const fillRgb = parseHexRgb(box.fillColor, [0, 0, 0]);
    fillSoftwareRect(
      rgba,
      fbW,
      fbH,
      box.x * fbW,
      box.y * fbH,
      box.width * fbW,
      box.height * fbH,
      fillRgb,
    );
  }

  const encoded =
    format === 'jpeg'
      ? encodeRgbaToJpegBytes(rgba, fbW, fbH, jpegQuality)
      : encodeRgbaToPngBytes(rgba, fbW, fbH);

  return {
    bytes: encoded,
    ptWidth,
    ptHeight,
    pixelWidth: fbW,
    pixelHeight: fbH,
  };
}

// ============================================================================
// 1. Compress PDF Engine
// ============================================================================

export type PdfCompressionLevel = 'extreme' | 'recommended' | 'lossless';

export interface CompressPdfOptions {
  level: PdfCompressionLevel;
  customDpi?: number;
  customQuality?: number;
  stripMetadata?: boolean;
  keepSmallest?: boolean;
  forceRasterize?: boolean;
}

export interface CompressPdfResult {
  bytes: Uint8Array;
  originalBytes: number;
  compressedBytes: number;
  savedBytes: number;
  savedPercent: number;
}

function scrubDocumentMetadata(doc: PDFDocument): void {
  doc.setTitle('');
  doc.setAuthor('');
  doc.setSubject('');
  doc.setKeywords([]);
  doc.setProducer('OpenPDF');
  doc.setCreator('OpenPDF');
}

export async function compressPdfBytes(
  pdfBytes: Uint8Array,
  options: CompressPdfOptions,
): Promise<CompressPdfResult> {
  if (!pdfBytes || pdfBytes.byteLength === 0) {
    throw new Error('Cannot compress an empty PDF buffer.');
  }

  const originalBytes = pdfBytes.byteLength;

  // Always build a clean object-stream lossless baseline first
  const srcLibDoc = await PDFDocument.load(pdfBytes);
  if (srcLibDoc.getPageCount() === 0) {
    throw new Error('Cannot compress a PDF with 0 pages.');
  }
  const losslessDoc = await PDFDocument.create();
  const copiedPages = await losslessDoc.copyPages(srcLibDoc, srcLibDoc.getPageIndices());
  for (const page of copiedPages) {
    losslessDoc.addPage(page);
  }
  if (options.stripMetadata) {
    scrubDocumentMetadata(losslessDoc);
  }
  const losslessBytes = await losslessDoc.save({ useObjectStreams: true });

  if (options.level === 'lossless') {
    const finalBytes =
      options.keepSmallest !== false &&
      !options.stripMetadata &&
      losslessBytes.byteLength > originalBytes
        ? pdfBytes.slice()
        : losslessBytes;
    const compressedBytes = finalBytes.byteLength;
    const savedBytes = Math.max(0, originalBytes - compressedBytes);
    const savedPercent =
      originalBytes > 0
        ? Number((((originalBytes - compressedBytes) / originalBytes) * 100).toFixed(2))
        : 0;
    return {
      bytes: finalBytes,
      originalBytes,
      compressedBytes,
      savedBytes,
      savedPercent,
    };
  }

  const defaultDpi = options.level === 'extreme' ? 85 : 130;
  const defaultQuality = options.level === 'extreme' ? 0.48 : 0.72;
  const rawDpi =
    typeof options.customDpi === 'number' && Number.isFinite(options.customDpi)
      ? options.customDpi
      : defaultDpi;
  const rawQuality =
    typeof options.customQuality === 'number' && Number.isFinite(options.customQuality)
      ? options.customQuality
      : defaultQuality;
  const targetDpi = Math.max(36, Math.min(600, rawDpi));
  const targetQuality = Math.max(0.1, Math.min(0.98, rawQuality));

  const pdfjs = getPdfJsRuntime();
  const loadingTask = pdfjs.getDocument({
    data: pdfBytes.slice(),
    isEvalSupported: false,
    disableFontFace: true,
    verbosity: pdfjsLib.VerbosityLevel.ERRORS,
  });
  let pdfJsDoc: pdfjsLib.PDFDocumentProxy | null = null;

  let rasterBytes: Uint8Array;
  try {
    pdfJsDoc = await loadingTask.promise;
    const rasterDoc = await PDFDocument.create();
    if (options.stripMetadata !== false) {
      scrubDocumentMetadata(rasterDoc);
    }

    for (let p = 1; p <= pdfJsDoc.numPages; p++) {
      const pdfPage = await pdfJsDoc.getPage(p);
      try {
        const rendered = await renderPdfPageToEncodedImage(
          pdfPage,
          targetDpi,
          'jpeg',
          targetQuality,
        );
        const embeddedJpg = await rasterDoc.embedJpg(rendered.bytes);
        const outPage = rasterDoc.addPage([rendered.ptWidth, rendered.ptHeight]);
        outPage.drawImage(embeddedJpg, {
          x: 0,
          y: 0,
          width: rendered.ptWidth,
          height: rendered.ptHeight,
        });
      } finally {
        pdfPage.cleanup();
      }
    }

    rasterBytes = await rasterDoc.save({ useObjectStreams: true });
  } finally {
    if (pdfJsDoc) {
      await pdfJsDoc.destroy();
    } else {
      await loadingTask.destroy();
    }
  }

  const chooseLossless =
    options.keepSmallest !== false &&
    options.level !== 'extreme' &&
    !options.forceRasterize &&
    losslessBytes.byteLength < rasterBytes.byteLength;

  const chosenBytes = chooseLossless ? losslessBytes : rasterBytes;
  const compressedBytes = chosenBytes.byteLength;
  const savedBytes = Math.max(0, originalBytes - compressedBytes);
  const savedPercent =
    originalBytes > 0
      ? Number((((originalBytes - compressedBytes) / originalBytes) * 100).toFixed(2))
      : 0;

  return {
    bytes: chosenBytes,
    originalBytes,
    compressedBytes,
    savedBytes,
    savedPercent,
  };
}

// ============================================================================
// 2. Unlock PDF Engine
// ============================================================================

export type UnlockPdfErrorCode = 'PASSWORD_REQUIRED' | 'INCORRECT_PASSWORD' | 'INVALID_PDF';

export class UnlockPdfError extends Error {
  readonly code: UnlockPdfErrorCode;

  constructor(code: UnlockPdfErrorCode, message: string) {
    super(message);
    this.name = 'UnlockPdfError';
    this.code = code;
  }
}

export interface UnlockPdfResult {
  bytes: Uint8Array;
  pageCount: number;
  unlockedMode: 'vector' | 'reconstructed';
}

function hasEncryptedStreams(pdfBytes: Uint8Array): boolean {
  // Inspect ASCII/Latin1 markers for /Encrypt dictionary without /StmF /Identity
  const sampleLen = Math.min(pdfBytes.byteLength, 262_144);
  const head = new TextDecoder('latin1').decode(pdfBytes.subarray(0, sampleLen));
  const tail =
    pdfBytes.byteLength > sampleLen
      ? new TextDecoder('latin1').decode(pdfBytes.subarray(pdfBytes.byteLength - sampleLen))
      : '';
  const combined = `${head}\n${tail}`;
  if (!/\/Encrypt\b/.test(combined)) {
    return false;
  }
  if (/\/StmF\s*\/Identity\b/.test(combined)) {
    return false;
  }
  return true;
}

export async function unlockPdfBytes(
  pdfBytes: Uint8Array,
  password: string = '',
): Promise<UnlockPdfResult> {
  if (!pdfBytes || pdfBytes.byteLength === 0) {
    throw new UnlockPdfError('INVALID_PDF', 'Cannot unlock an empty PDF file.');
  }

  const pdfjs = getPdfJsRuntime();
  const loadingTask = pdfjs.getDocument({
    data: pdfBytes.slice(),
    password,
    isEvalSupported: false,
    disableFontFace: true,
    verbosity: pdfjsLib.VerbosityLevel.ERRORS,
  });

  let pdfJsDoc: pdfjsLib.PDFDocumentProxy | null = null;
  try {
    try {
      pdfJsDoc = await loadingTask.promise;
    } catch (err: unknown) {
      const errorObj = err as { name?: string; code?: number; message?: string };
      const isPwdError =
        errorObj?.name === 'PasswordException' ||
        errorObj?.code === pdfjsLib.PasswordResponses.NEED_PASSWORD ||
        errorObj?.code === pdfjsLib.PasswordResponses.INCORRECT_PASSWORD ||
        /password/i.test(errorObj?.message ?? '');

      if (isPwdError) {
        if (
          password === '' ||
          errorObj?.code === pdfjsLib.PasswordResponses.NEED_PASSWORD
        ) {
          throw new UnlockPdfError(
            'PASSWORD_REQUIRED',
            'This PDF requires an open password. Enter the password to unlock and save an unencrypted copy.',
          );
        }
        throw new UnlockPdfError(
          'INCORRECT_PASSWORD',
          'The password entered is incorrect for this PDF. Please check your password and try again.',
        );
      }

      throw new UnlockPdfError(
        'INVALID_PDF',
        `Unable to read PDF file: ${errorObj?.message ?? 'Invalid or corrupted PDF structure.'}`,
      );
    }

    const pageCount = pdfJsDoc.numPages;
    if (pageCount < 1) {
      throw new UnlockPdfError('INVALID_PDF', 'PDF contains 0 pages.');
    }

    // Fast vector path when PDF streams are not ciphered
    if (!hasEncryptedStreams(pdfBytes)) {
      try {
        const srcDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
        const outDoc = await PDFDocument.create();
        const copied = await outDoc.copyPages(srcDoc, srcDoc.getPageIndices());
        for (const page of copied) {
          outDoc.addPage(page);
        }
        const cleanBytes = await outDoc.save({ useObjectStreams: true });
        return {
          bytes: cleanBytes,
          pageCount: outDoc.getPageCount(),
          unlockedMode: 'vector',
        };
      } catch {
        // Fall through to high-DPI decrypted page reconstruction
      }
    }

    // Reconstruct decrypted pages at 200 DPI into a fresh unencrypted PDFDocument
    const outDoc = await PDFDocument.create();
    for (let p = 1; p <= pageCount; p++) {
      const pdfPage = await pdfJsDoc.getPage(p);
      try {
        const rendered = await renderPdfPageToEncodedImage(pdfPage, 200, 'jpeg', 0.88);
        const embeddedJpg = await outDoc.embedJpg(rendered.bytes);
        const outPage = outDoc.addPage([rendered.ptWidth, rendered.ptHeight]);
        outPage.drawImage(embeddedJpg, {
          x: 0,
          y: 0,
          width: rendered.ptWidth,
          height: rendered.ptHeight,
        });
      } finally {
        pdfPage.cleanup();
      }
    }

    const reconstructedBytes = await outDoc.save({ useObjectStreams: true });
    return {
      bytes: reconstructedBytes,
      pageCount,
      unlockedMode: 'reconstructed',
    };
  } finally {
    if (pdfJsDoc) {
      await pdfJsDoc.destroy();
    } else {
      await loadingTask.destroy();
    }
  }
}

// ============================================================================
// 3. Search & Security-Grade Irreversible Redact Engine
// ============================================================================

export interface TextRedactionMatch {
  pageIndex: number;
  x: number;
  y: number;
  width: number;
  height: number;
  text: string;
}

export interface RedactionRegion {
  pageIndex: number;
  x: number;
  y: number;
  width: number;
  height: number;
  label?: string;
}

export interface FindTextRedactionOptions {
  caseSensitive?: boolean;
  useRegex?: boolean;
}

export interface RedactPdfOptions {
  fillColor?: '#000000' | '#ffffff' | string;
  dpi?: number;
  sanitizeAllPages?: boolean;
  label?: string;
  labelColor?: string;
}

interface PdfJsTextItemLike {
  str: string;
  transform: number[];
  width: number;
  height: number;
}

function escapeRegExp(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Computes normalized (0..1) top-left bounding box for a substring [startChar, endChar)
 * of a PDF.js TextItem across 0°, 90°, 180°, 270°, or arbitrary rotated text transforms.
 */
function computeSubstringNormalizedBox(
  viewport: pdfjsLib.PageViewport,
  item: PdfJsTextItemLike,
  startChar: number,
  endChar: number,
  padPx: number = 2,
): { x: number; y: number; width: number; height: number } | null {
  const vpW = Math.max(1, viewport.width);
  const vpH = Math.max(1, viewport.height);
  const strLen = Math.max(1, item.str.length);

  // Compose viewport transform with text item transform: [m0, m1, m2, m3, tx, ty]
  const m = pdfjsLib.Util.transform(viewport.transform, item.transform);
  const scaleX = Math.hypot(m[0], m[1]);
  const scaleY = Math.hypot(m[2], m[3]);

  const ux = scaleX > 1e-6 ? m[0] / scaleX : 1;
  const uy = scaleX > 1e-6 ? m[1] / scaleX : 0;
  const vx = scaleY > 1e-6 ? m[2] / scaleY : 0;
  const vy = scaleY > 1e-6 ? m[3] / scaleY : -1;

  const glyphHeight = Math.max(4, item.height * viewport.scale, scaleY);
  const totalAdvance = Math.max(glyphHeight * 0.35, Math.abs(item.width) * viewport.scale);

  const fracStart = Math.max(0, Math.min(1, startChar / strLen));
  const fracEnd = Math.max(fracStart, Math.min(1, endChar / strLen));

  const adv0 = fracStart * totalAdvance;
  const adv1 = Math.max(adv0 + 2, fracEnd * totalAdvance);

  // Include baseline descent (-0.25 * glyphHeight) up to full cap/ascender height (+1.05 * glyphHeight)
  const descent = -0.25 * glyphHeight;
  const ascent = 1.05 * glyphHeight;

  const tx = m[4];
  const ty = m[5];

  const cornersX = [
    tx + ux * adv0 + vx * descent,
    tx + ux * adv1 + vx * descent,
    tx + ux * adv1 + vx * ascent,
    tx + ux * adv0 + vx * ascent,
  ];
  const cornersY = [
    ty + uy * adv0 + vy * descent,
    ty + uy * adv1 + vy * descent,
    ty + uy * adv1 + vy * ascent,
    ty + uy * adv0 + vy * ascent,
  ];

  const minX = Math.max(0, Math.min(...cornersX) - padPx);
  const maxX = Math.min(vpW, Math.max(...cornersX) + padPx);
  const minY = Math.max(0, Math.min(...cornersY) - padPx);
  const maxY = Math.min(vpH, Math.max(...cornersY) + padPx);

  if (maxX <= minX || maxY <= minY) {
    return null;
  }

  return {
    x: minX / vpW,
    y: minY / vpH,
    width: (maxX - minX) / vpW,
    height: (maxY - minY) / vpH,
  };
}

export async function findTextRedactionMatches(
  pdfBytes: Uint8Array,
  query: string,
  options?: FindTextRedactionOptions,
): Promise<TextRedactionMatch[]> {
  if (!pdfBytes || pdfBytes.byteLength === 0 || !query) {
    return [];
  }

  const flags = options?.caseSensitive ? 'g' : 'gi';
  const pattern = options?.useRegex ? query : escapeRegExp(query);
  const regex = new RegExp(pattern, flags);

  const pdfjs = getPdfJsRuntime();
  const loadingTask = pdfjs.getDocument({
    data: pdfBytes.slice(),
    isEvalSupported: false,
    disableFontFace: true,
    verbosity: pdfjsLib.VerbosityLevel.ERRORS,
  });

  let pdfJsDoc: pdfjsLib.PDFDocumentProxy | null = null;
  const matches: TextRedactionMatch[] = [];

  try {
    pdfJsDoc = await loadingTask.promise;

    for (let p = 1; p <= pdfJsDoc.numPages; p++) {
      const pageIndex = p - 1;
      const pdfPage = await pdfJsDoc.getPage(p);
      try {
        const viewport = pdfPage.getViewport({ scale: 1 });
        const textContent = await pdfPage.getTextContent();
        const textItems: PdfJsTextItemLike[] = [];

        for (const raw of textContent.items) {
          if ('str' in raw && typeof raw.str === 'string' && raw.str.length > 0) {
            textItems.push(raw as PdfJsTextItemLike);
          }
        }

        if (textItems.length === 0) continue;

        // Build concatenated page text + per-character mapping back to source TextItems
        // so matches split across adjacent TJ runs are also caught cleanly.
        let joined = '';
        const charMap: Array<{ itemIdx: number; charIdx: number } | null> = [];

        for (let idx = 0; idx < textItems.length; idx++) {
          const item = textItems[idx];
          for (let c = 0; c < item.str.length; c++) {
            joined += item.str[c];
            charMap.push({ itemIdx: idx, charIdx: c });
          }
          // Insert space separator between items if neither ends/starts with whitespace
          const nextItem = textItems[idx + 1];
          if (
            nextItem &&
            !item.str.endsWith(' ') &&
            !nextItem.str.startsWith(' ')
          ) {
            joined += ' ';
            charMap.push(null);
          }
        }

        regex.lastIndex = 0;
        let match: RegExpExecArray | null;
        while ((match = regex.exec(joined)) !== null) {
          const matchedText = match[0];
          if (matchedText.length === 0) {
            regex.lastIndex++;
            continue;
          }

          const startGlobal = match.index;
          const endGlobal = startGlobal + matchedText.length;

          // Group spanned characters by itemIdx and merge their bounding boxes
          const itemSpans = new Map<number, { minChar: number; maxChar: number }>();
          for (let g = startGlobal; g < endGlobal; g++) {
            const ref = charMap[g];
            if (!ref) continue;
            const existing = itemSpans.get(ref.itemIdx);
            if (!existing) {
              itemSpans.set(ref.itemIdx, { minChar: ref.charIdx, maxChar: ref.charIdx + 1 });
            } else {
              existing.minChar = Math.min(existing.minChar, ref.charIdx);
              existing.maxChar = Math.max(existing.maxChar, ref.charIdx + 1);
            }
          }

          let minX = Infinity;
          let minY = Infinity;
          let maxX = -Infinity;
          let maxY = -Infinity;

          for (const [itemIdx, span] of itemSpans.entries()) {
            const subBox = computeSubstringNormalizedBox(
              viewport,
              textItems[itemIdx],
              span.minChar,
              span.maxChar,
              2,
            );
            if (subBox) {
              minX = Math.min(minX, subBox.x);
              minY = Math.min(minY, subBox.y);
              maxX = Math.max(maxX, subBox.x + subBox.width);
              maxY = Math.max(maxY, subBox.y + subBox.height);
            }
          }

          if (Number.isFinite(minX) && maxX > minX && maxY > minY) {
            matches.push({
              pageIndex,
              x: minX,
              y: minY,
              width: maxX - minX,
              height: maxY - minY,
              text: matchedText,
            });
          }
        }
      } finally {
        pdfPage.cleanup();
      }
    }
  } finally {
    if (pdfJsDoc) {
      await pdfJsDoc.destroy();
    } else {
      await loadingTask.destroy();
    }
  }

  return matches;
}

export async function redactPdfBytes(
  pdfBytes: Uint8Array,
  redactions: readonly RedactionRegion[],
  options?: RedactPdfOptions,
): Promise<Uint8Array> {
  if (!pdfBytes || pdfBytes.byteLength === 0) {
    throw new Error('Cannot redact an empty PDF buffer.');
  }

  const fillColor = typeof options?.fillColor === 'string' ? options.fillColor : '#000000';
  const rawDpi =
    typeof options?.dpi === 'number' && Number.isFinite(options.dpi) ? options.dpi : 200;
  const dpi = Math.max(72, Math.min(600, rawDpi));
  const sanitizeAllPages = Boolean(options?.sanitizeAllPages);

  const byPage = new Map<number, RasterRectOverlay[]>();
  if (Array.isArray(redactions)) {
    for (const r of redactions) {
      if (!r || typeof r !== 'object') continue;
      if (
        !Number.isInteger(r.pageIndex) ||
        r.pageIndex < 0 ||
        !Number.isFinite(r.x) ||
        !Number.isFinite(r.y) ||
        !Number.isFinite(r.width) ||
        !Number.isFinite(r.height) ||
        r.width <= 0 ||
        r.height <= 0
      ) {
        continue;
      }
      const x = Math.max(0, Math.min(1, r.x));
      const y = Math.max(0, Math.min(1, r.y));
      const width = Math.max(0, Math.min(1 - x, r.width));
      const height = Math.max(0, Math.min(1 - y, r.height));
      if (width <= 0 || height <= 0) continue;

      const list = byPage.get(r.pageIndex) ?? [];
      list.push({
        x,
        y,
        width,
        height,
        fillColor,
        label: r.label ?? options?.label,
        labelColor: options?.labelColor,
      });
      byPage.set(r.pageIndex, list);
    }
  }

  const srcLibDoc = await PDFDocument.load(pdfBytes);
  if (srcLibDoc.getPageCount() === 0) {
    throw new Error('Cannot redact a PDF with 0 pages.');
  }
  const outDoc = await PDFDocument.create();
  scrubDocumentMetadata(outDoc);

  const pdfjs = getPdfJsRuntime();
  const loadingTask = pdfjs.getDocument({
    data: pdfBytes.slice(),
    isEvalSupported: false,
    disableFontFace: true,
    verbosity: pdfjsLib.VerbosityLevel.ERRORS,
  });

  let pdfJsDoc: pdfjsLib.PDFDocumentProxy | null = null;
  try {
    pdfJsDoc = await loadingTask.promise;
    const totalPages = pdfJsDoc.numPages;

    for (let pageIndex = 0; pageIndex < totalPages; pageIndex++) {
      const pageOverlays = byPage.get(pageIndex) ?? [];
      const mustRasterSanitize = sanitizeAllPages || pageOverlays.length > 0;

      if (!mustRasterSanitize) {
        const [copiedPage] = await outDoc.copyPages(srcLibDoc, [pageIndex]);
        outDoc.addPage(copiedPage);
        continue;
      }

      const pdfPage = await pdfJsDoc.getPage(pageIndex + 1);
      try {
        const rendered = await renderPdfPageToEncodedImage(
          pdfPage,
          dpi,
          'jpeg',
          0.92,
          pageOverlays,
        );
        const embeddedImg = await outDoc.embedJpg(rendered.bytes);
        const cleanPage = outDoc.addPage([rendered.ptWidth, rendered.ptHeight]);
        cleanPage.drawImage(embeddedImg, {
          x: 0,
          y: 0,
          width: rendered.ptWidth,
          height: rendered.ptHeight,
        });
      } finally {
        pdfPage.cleanup();
      }
    }
  } finally {
    if (pdfJsDoc) {
      await pdfJsDoc.destroy();
    } else {
      await loadingTask.destroy();
    }
  }

  return outDoc.save({ useObjectStreams: true });
}
