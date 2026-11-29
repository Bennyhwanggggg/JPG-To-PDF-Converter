/**
 * Encodes an RGBA8 pixel buffer (width * height * 4 bytes, top-to-bottom)
 * into a standard uncompressed 24-bit Windows BMP file.
 *
 * Browsers do not natively encode `image/bmp` in `HTMLCanvasElement.toBlob()`
 * (Chromium silently falls back to `image/png`), so this pure binary encoder
 * guarantees genuine BMP output across all browsers and tests.
 */
export function encodeRgbaToBmp(
  rgba: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
  backgroundRgb: [number, number, number] = [255, 255, 255],
): Uint8Array {
  if (width <= 0 || height <= 0) {
    throw new Error(`Invalid BMP dimensions: ${width}x${height}`);
  }
  if (rgba.length < width * height * 4) {
    throw new Error(`RGBA buffer too small for ${width}x${height} BMP`);
  }

  const rowStride = Math.ceil((width * 3) / 4) * 4;
  const pixelDataSize = rowStride * height;
  const headerSize = 14 + 40;
  const fileSize = headerSize + pixelDataSize;

  const out = new Uint8Array(fileSize);
  const view = new DataView(out.buffer);

  // BITMAPFILEHEADER (14 bytes)
  out[0] = 0x42; // 'B'
  out[1] = 0x4d; // 'M'
  view.setUint32(2, fileSize, true);
  view.setUint16(6, 0, true);
  view.setUint16(8, 0, true);
  view.setUint32(10, headerSize, true);

  // BITMAPINFOHEADER (40 bytes)
  view.setUint32(14, 40, true); // biSize
  view.setInt32(18, width, true); // biWidth
  view.setInt32(22, height, true); // biHeight (positive = bottom-up rows)
  view.setUint16(26, 1, true); // biPlanes
  view.setUint16(28, 24, true); // biBitCount (24-bit BGR)
  view.setUint32(30, 0, true); // biCompression (BI_RGB)
  view.setUint32(34, pixelDataSize, true); // biSizeImage
  view.setInt32(38, 2835, true); // biXPelsPerMeter (~72 DPI)
  view.setInt32(42, 2835, true); // biYPelsPerMeter (~72 DPI)
  view.setUint32(46, 0, true); // biClrUsed
  view.setUint32(50, 0, true); // biClrImportant

  const [bgR, bgG, bgB] = backgroundRgb;

  // BMP stores rows bottom-to-top when biHeight > 0
  for (let y = 0; y < height; y++) {
    const srcRow = height - 1 - y;
    const dstRowOffset = headerSize + y * rowStride;
    for (let x = 0; x < width; x++) {
      const srcIdx = (srcRow * width + x) * 4;
      const alpha = rgba[srcIdx + 3] / 255;
      const r = Math.round(rgba[srcIdx] * alpha + bgR * (1 - alpha));
      const g = Math.round(rgba[srcIdx + 1] * alpha + bgG * (1 - alpha));
      const b = Math.round(rgba[srcIdx + 2] * alpha + bgB * (1 - alpha));

      const dstIdx = dstRowOffset + x * 3;
      out[dstIdx] = b;
      out[dstIdx + 1] = g;
      out[dstIdx + 2] = r;
    }
  }

  return out;
}

/**
 * Decodes uncompressed 24-bit or 32-bit Windows BMP bytes into top-to-bottom RGBA8.
 */
export function decodeBmpToRgba(bytes: Uint8Array): {
  width: number;
  height: number;
  rgba: Uint8Array;
} {
  if (bytes.length < 54 || bytes[0] !== 0x42 || bytes[1] !== 0x4d) {
    throw new Error('Invalid BMP signature.');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const dataOffset = view.getUint32(10, true);
  const rawWidth = view.getInt32(18, true);
  const rawHeight = view.getInt32(22, true);
  const bitCount = view.getUint16(28, true);
  const compression = view.getUint32(30, true);

  if (compression !== 0 && compression !== 3) {
    throw new Error(`Unsupported compressed BMP (compression=${compression}).`);
  }
  if (bitCount !== 24 && bitCount !== 32) {
    throw new Error(`Unsupported BMP bit depth: ${bitCount}.`);
  }

  const width = Math.abs(rawWidth);
  const height = Math.abs(rawHeight);
  const bottomUp = rawHeight > 0;
  const bytesPerPixel = bitCount / 8;
  const rowStride = Math.ceil((width * bytesPerPixel) / 4) * 4;
  const rgba = new Uint8Array(width * height * 4);

  for (let y = 0; y < height; y++) {
    const srcRow = bottomUp ? height - 1 - y : y;
    const srcRowOffset = dataOffset + srcRow * rowStride;
    for (let x = 0; x < width; x++) {
      const srcIdx = srcRowOffset + x * bytesPerPixel;
      const dstIdx = (y * width + x) * 4;
      if (srcIdx + bytesPerPixel <= bytes.length) {
        rgba[dstIdx] = bytes[srcIdx + 2]; // R
        rgba[dstIdx + 1] = bytes[srcIdx + 1]; // G
        rgba[dstIdx + 2] = bytes[srcIdx]; // B
        rgba[dstIdx + 3] = bitCount === 32 ? bytes[srcIdx + 3] : 255;
      }
    }
  }

  return { width, height, rgba };
}
