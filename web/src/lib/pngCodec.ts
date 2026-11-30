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

function crc32(typeBytes: Uint8Array, dataBytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < typeBytes.length; i++) {
    c = CRC_TABLE[(c ^ typeBytes[i]) & 0xff] ^ (c >>> 8);
  }
  for (let i = 0; i < dataBytes.length; i++) {
    c = CRC_TABLE[(c ^ dataBytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function adler32(data: Uint8Array): number {
  let a = 1;
  let b = 0;
  const MOD = 65521;
  for (let i = 0; i < data.length; i++) {
    a = (a + data[i]) % MOD;
    b = (b + a) % MOD;
  }
  return ((b << 16) | a) >>> 0;
}

function buildChunk(type: string, data: Uint8Array): Uint8Array {
  const typeBytes = new Uint8Array(4);
  for (let i = 0; i < 4; i++) {
    typeBytes[i] = type.charCodeAt(i);
  }
  const chunk = new Uint8Array(12 + data.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length, false);
  chunk.set(typeBytes, 4);
  chunk.set(data, 8);
  view.setUint32(8 + data.length, crc32(typeBytes, data), false);
  return chunk;
}

/**
 * Pure-TypeScript browser/jsdom-safe RGBA -> PNG encoder using valid stored zlib blocks.
 * Used when canvas.toBlob is unavailable (e.g. jsdom unit tests) or for lossless RGBA frames.
 */
export function encodeRgbaToPng(width: number, height: number, rgba: Uint8Array): Uint8Array {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 1 || height < 1) {
    throw new Error(`Invalid PNG dimensions: ${width}x${height}`);
  }
  const w = Math.floor(width);
  const h = Math.floor(height);
  if (rgba.length < w * h * 4) {
    throw new Error(`Invalid RGBA buffer length ${rgba.length} for ${w}x${h} PNG.`);
  }
  const rowByteLen = w * 4 + 1;
  const rawScanlines = new Uint8Array(rowByteLen * h);
  for (let y = 0; y < h; y++) {
    const dstOffset = y * rowByteLen;
    rawScanlines[dstOffset] = 0; // Filter type 0 (None)
    const srcOffset = y * w * 4;
    rawScanlines.set(rgba.subarray(srcOffset, srcOffset + w * 4), dstOffset + 1);
  }

  // Wrap rawScanlines into zlib stream (CMF=0x78, FLG=0x01) + stored deflate blocks (max 65535 bytes each) + Adler32
  const maxBlock = 65535;
  const blockCount = Math.max(1, Math.ceil(rawScanlines.length / maxBlock));
  const zlibBytes = new Uint8Array(2 + blockCount * 5 + rawScanlines.length + 4);
  zlibBytes[0] = 0x78;
  zlibBytes[1] = 0x01;

  let srcPos = 0;
  let dstPos = 2;
  for (let b = 0; b < blockCount; b++) {
    const isFinal = b === blockCount - 1;
    const len = Math.min(maxBlock, rawScanlines.length - srcPos);
    const nlen = ~len & 0xffff;
    zlibBytes[dstPos++] = isFinal ? 0x01 : 0x00;
    zlibBytes[dstPos++] = len & 0xff;
    zlibBytes[dstPos++] = (len >>> 8) & 0xff;
    zlibBytes[dstPos++] = nlen & 0xff;
    zlibBytes[dstPos++] = (nlen >>> 8) & 0xff;
    zlibBytes.set(rawScanlines.subarray(srcPos, srcPos + len), dstPos);
    srcPos += len;
    dstPos += len;
  }

  const zView = new DataView(zlibBytes.buffer);
  zView.setUint32(dstPos, adler32(rawScanlines), false);

  const ihdr = new Uint8Array(13);
  const ihdrView = new DataView(ihdr.buffer);
  ihdrView.setUint32(0, w, false);
  ihdrView.setUint32(4, h, false);
  ihdr[8] = 8; // bit depth 8
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const signature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdrChunk = buildChunk('IHDR', ihdr);
  const idatChunk = buildChunk('IDAT', zlibBytes);
  const iendChunk = buildChunk('IEND', new Uint8Array(0));

  const out = new Uint8Array(
    signature.length + ihdrChunk.length + idatChunk.length + iendChunk.length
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

export function compositeRgbaOntoBackground(
  rgba: Uint8Array,
  hexBackground: string
): Uint8Array {
  const { r: bgR, g: bgG, b: bgB } = parseHexRgb255(hexBackground);
  const out = new Uint8Array(rgba.length);
  for (let i = 0; i < rgba.length; i += 4) {
    const alpha = rgba[i + 3] / 255;
    out[i] = Math.round(rgba[i] * alpha + bgR * (1 - alpha));
    out[i + 1] = Math.round(rgba[i + 1] * alpha + bgG * (1 - alpha));
    out[i + 2] = Math.round(rgba[i + 2] * alpha + bgB * (1 - alpha));
    out[i + 3] = 255;
  }
  return out;
}

export function parseHexRgb255(hex: string): { r: number; g: number; b: number } {
  const clean = (typeof hex === 'string' ? hex : '').trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    return {
      r: parseInt(clean[0] + clean[0], 16),
      g: parseInt(clean[1] + clean[1], 16),
      b: parseInt(clean[2] + clean[2], 16),
    };
  }
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return {
      r: parseInt(clean.slice(0, 2), 16),
      g: parseInt(clean.slice(2, 4), 16),
      b: parseInt(clean.slice(4, 6), 16),
    };
  }
  return { r: 255, g: 255, b: 255 };
}
