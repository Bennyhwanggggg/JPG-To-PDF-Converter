export interface DecodedRgbaBitmap {
  width: number;
  height: number;
  rgba: Uint8Array;
}

/**
 * Pure-JS uncompressed Windows BITMAPINFOHEADER (1, 4, 8, 24, 32-bit) decoder.
 * Used as a deterministic fallback when browser native BMP decoding is unavailable.
 */
export function decodeBmpToRgba(bytes: Uint8Array): DecodedRgbaBitmap {
  if (bytes.length < 54 || bytes[0] !== 0x42 || bytes[1] !== 0x4d) {
    throw new Error('Invalid BMP header');
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const pixelDataOffset = view.getUint32(10, true);
  const dibHeaderSize = view.getUint32(14, true);
  if (dibHeaderSize < 40) {
    throw new Error('Unsupported OS/2 BMP header');
  }

  const width = view.getInt32(18, true);
  const rawHeight = view.getInt32(22, true);
  const topDown = rawHeight < 0;
  const height = Math.abs(rawHeight);
  const bpp = view.getUint16(28, true);
  const compression = view.getUint32(30, true);
  const colorsUsed = view.getUint32(46, true);

  if (
    !Number.isSafeInteger(width) ||
    !Number.isSafeInteger(height) ||
    width <= 0 ||
    height <= 0 ||
    width > 16384 ||
    height > 16384
  ) {
    throw new Error('Invalid BMP dimensions');
  }
  if (dibHeaderSize > bytes.length - 14) {
    throw new Error('Truncated BMP DIB header');
  }
  if (compression !== 0 && compression !== 3) {
    throw new Error('Compressed RLE BMP is not supported in fallback decoder');
  }
  if (![1, 4, 8, 24, 32].includes(bpp)) {
    throw new Error(`Unsupported BMP bit depth: ${bpp}`);
  }

  const rgba = new Uint8Array(width * height * 4);
  const rowStride = Math.floor((bpp * width + 31) / 32) * 4;
  const paletteOffset = 14 + dibHeaderSize;
  const maxPaletteEntries = bpp <= 8 ? Math.floor(Math.max(0, bytes.length - paletteOffset) / 4) : 0;
  const paletteCount =
    bpp <= 8 ? Math.min(maxPaletteEntries, colorsUsed > 0 ? colorsUsed : 1 << bpp) : 0;
  if (bpp <= 8 && paletteCount < 1) {
    throw new Error('Truncated BMP color palette');
  }

  if (pixelDataOffset + rowStride * height > bytes.length) {
    throw new Error('Truncated BMP pixel array');
  }

  for (let row = 0; row < height; row++) {
    const srcRow = topDown ? row : height - 1 - row;
    const rowStart = pixelDataOffset + srcRow * rowStride;
    for (let col = 0; col < width; col++) {
      const dstIdx = (row * width + col) * 4;
      if (bpp === 24) {
        const srcIdx = rowStart + col * 3;
        rgba[dstIdx] = bytes[srcIdx + 2];
        rgba[dstIdx + 1] = bytes[srcIdx + 1];
        rgba[dstIdx + 2] = bytes[srcIdx];
        rgba[dstIdx + 3] = 255;
      } else if (bpp === 32) {
        const srcIdx = rowStart + col * 4;
        rgba[dstIdx] = bytes[srcIdx + 2];
        rgba[dstIdx + 1] = bytes[srcIdx + 1];
        rgba[dstIdx + 2] = bytes[srcIdx];
        rgba[dstIdx + 3] = bytes[srcIdx + 3];
      } else if (bpp === 8) {
        const colorIdx = bytes[rowStart + col];
        const pIdx = paletteOffset + Math.min(colorIdx, paletteCount - 1) * 4;
        rgba[dstIdx] = bytes[pIdx + 2];
        rgba[dstIdx + 1] = bytes[pIdx + 1];
        rgba[dstIdx + 2] = bytes[pIdx];
        rgba[dstIdx + 3] = 255;
      } else if (bpp === 4) {
        const byteVal = bytes[rowStart + (col >> 1)];
        const colorIdx = col % 2 === 0 ? (byteVal >> 4) & 0x0f : byteVal & 0x0f;
        const pIdx = paletteOffset + Math.min(colorIdx, paletteCount - 1) * 4;
        rgba[dstIdx] = bytes[pIdx + 2];
        rgba[dstIdx + 1] = bytes[pIdx + 1];
        rgba[dstIdx + 2] = bytes[pIdx];
        rgba[dstIdx + 3] = 255;
      } else {
        const byteVal = bytes[rowStart + (col >> 3)];
        const bit = 7 - (col & 7);
        const colorIdx = (byteVal >> bit) & 1;
        const pIdx = paletteOffset + Math.min(colorIdx, paletteCount - 1) * 4;
        rgba[dstIdx] = bytes[pIdx + 2];
        rgba[dstIdx + 1] = bytes[pIdx + 1];
        rgba[dstIdx + 2] = bytes[pIdx];
        rgba[dstIdx + 3] = 255;
      }
    }
  }

  return { width, height, rgba };
}

/**
 * Encodes an RGBA buffer into a clean 24-bit uncompressed BMP byte array
 * (compositing alpha against white). Useful for deterministic test fixtures.
 */
export function encodeRgbaToBmp(width: number, height: number, rgba: Uint8Array): Uint8Array {
  const rowStride = Math.floor((24 * width + 31) / 32) * 4;
  const pixelBytes = rowStride * height;
  const totalSize = 54 + pixelBytes;
  const out = new Uint8Array(totalSize);
  const view = new DataView(out.buffer);

  out[0] = 0x42; // 'B'
  out[1] = 0x4d; // 'M'
  view.setUint32(2, totalSize, true);
  view.setUint32(10, 54, true);
  view.setUint32(14, 40, true);
  view.setInt32(18, width, true);
  view.setInt32(22, height, true);
  view.setUint16(26, 1, true);
  view.setUint16(28, 24, true);
  view.setUint32(34, pixelBytes, true);
  view.setInt32(38, 2835, true);
  view.setInt32(42, 2835, true);

  for (let y = 0; y < height; y++) {
    const dstRow = height - 1 - y;
    const dstRowOffset = 54 + dstRow * rowStride;
    for (let x = 0; x < width; x++) {
      const srcIdx = (y * width + x) * 4;
      const alpha = (rgba[srcIdx + 3] ?? 255) / 255;
      const r = Math.round(rgba[srcIdx] * alpha + 255 * (1 - alpha));
      const g = Math.round(rgba[srcIdx + 1] * alpha + 255 * (1 - alpha));
      const b = Math.round(rgba[srcIdx + 2] * alpha + 255 * (1 - alpha));
      const pOffset = dstRowOffset + x * 3;
      out[pOffset] = b;
      out[pOffset + 1] = g;
      out[pOffset + 2] = r;
    }
  }

  return out;
}
