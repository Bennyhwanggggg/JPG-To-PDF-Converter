const CRC_TABLE = (() => {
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

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function adler32(bytes: Uint8Array): number {
  let a = 1;
  let b = 0;
  const MOD = 65521;
  for (let i = 0; i < bytes.length; i++) {
    a = (a + bytes[i]) % MOD;
    b = (b + a) % MOD;
  }
  return ((b << 16) | a) >>> 0;
}

function makePngChunk(typeAscii: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(12 + data.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length, false);
  for (let i = 0; i < 4; i++) {
    chunk[4 + i] = typeAscii.charCodeAt(i);
  }
  chunk.set(data, 8);
  const crc = crc32(chunk.subarray(4, 8 + data.length));
  view.setUint32(8 + data.length, crc, false);
  return chunk;
}

/**
 * Pure TypeScript RFC-2083 PNG encoder (RGBA8, uncompressed stored zlib blocks).
 * Used as a deterministic fallback when HTMLCanvasElement is unavailable (e.g. Node/jsdom tests)
 * and for lossless small bitmap conversions.
 */
export function encodeRgbaToPngFallback(
  rgba: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
): Uint8Array {
  const rowBytes = width * 4 + 1;
  const rawScanlines = new Uint8Array(rowBytes * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * rowBytes;
    rawScanlines[rowStart] = 0; // Filter type 0 (None)
    const srcStart = y * width * 4;
    rawScanlines.set(rgba.subarray(srcStart, srcStart + width * 4), rowStart + 1);
  }

  // Zlib stream with stored (BTYPE=00) DEFLATE blocks of up to 65535 bytes each
  const maxBlock = 65535;
  const numBlocks = Math.max(1, Math.ceil(rawScanlines.length / maxBlock));
  const zlibData = new Uint8Array(2 + numBlocks * 5 + rawScanlines.length + 4);
  zlibData[0] = 0x78; // CMF (Deflate, 32K window)
  zlibData[1] = 0x01; // FLG (check bits for 0x7801)

  let offset = 2;
  for (let b = 0; b < numBlocks; b++) {
    const start = b * maxBlock;
    const end = Math.min(rawScanlines.length, start + maxBlock);
    const len = end - start;
    const isLast = b === numBlocks - 1 ? 1 : 0;
    zlibData[offset++] = isLast;
    zlibData[offset++] = len & 0xff;
    zlibData[offset++] = (len >>> 8) & 0xff;
    const nlen = ~len & 0xffff;
    zlibData[offset++] = nlen & 0xff;
    zlibData[offset++] = (nlen >>> 8) & 0xff;
    zlibData.set(rawScanlines.subarray(start, end), offset);
    offset += len;
  }

  const adler = adler32(rawScanlines);
  const adlerView = new DataView(zlibData.buffer, offset, 4);
  adlerView.setUint32(0, adler, false);

  const ihdr = new Uint8Array(13);
  const ihdrView = new DataView(ihdr.buffer);
  ihdrView.setUint32(0, width, false);
  ihdrView.setUint32(4, height, false);
  ihdr[8] = 8; // 8-bit
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const signature = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdrChunk = makePngChunk('IHDR', ihdr);
  const idatChunk = makePngChunk('IDAT', zlibData);
  const iendChunk = makePngChunk('IEND', new Uint8Array(0));

  const out = new Uint8Array(
    signature.length + ihdrChunk.length + idatChunk.length + iendChunk.length,
  );
  let pos = 0;
  out.set(signature, pos);
  pos += signature.length;
  out.set(ihdrChunk, pos);
  pos += ihdrChunk.length;
  out.set(idatChunk, pos);
  pos += idatChunk.length;
  out.set(iendChunk, pos);
  return out;
}
