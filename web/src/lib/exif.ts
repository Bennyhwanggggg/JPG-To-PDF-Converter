/**
 * Reads the EXIF Orientation tag (0x0112, values 1..8) from a JPEG byte stream.
 * Returns 1 (normal upright) when absent or unparseable.
 */
export function readJpegExifOrientation(bytes: Uint8Array): number {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return 1;
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 2;

  while (offset + 4 <= bytes.length) {
    if (view.getUint8(offset) !== 0xff) {
      break;
    }
    const marker = view.getUint8(offset + 1);
    offset += 2;

    if (marker === 0xd9 || marker === 0xda) {
      break;
    }
    if (offset + 2 > bytes.length) {
      break;
    }

    const segmentLength = view.getUint16(offset, false);
    if (segmentLength < 2 || offset + segmentLength > bytes.length) {
      break;
    }

    // APP1 marker (0xFFE1) carrying "Exif\0\0"
    if (marker === 0xe1 && segmentLength >= 10) {
      const exifStart = offset + 2;
      if (
        exifStart + 6 <= bytes.length &&
        view.getUint32(exifStart, false) === 0x45786966 &&
        view.getUint16(exifStart + 4, false) === 0x0000
      ) {
        const tiffOffset = exifStart + 6;
        if (tiffOffset + 8 > bytes.length) {
          return 1;
        }
        const endianness = view.getUint16(tiffOffset, false);
        const littleEndian = endianness === 0x4949;
        if (!littleEndian && endianness !== 0x4d4d) {
          return 1;
        }
        if (view.getUint16(tiffOffset + 2, littleEndian) !== 0x002a) {
          return 1;
        }
        const firstIfdOffset = view.getUint32(tiffOffset + 4, littleEndian);
        const dirStart = tiffOffset + firstIfdOffset;
        if (dirStart + 2 > bytes.length) {
          return 1;
        }
        const entries = view.getUint16(dirStart, littleEndian);
        for (let i = 0; i < entries; i++) {
          const entryOffset = dirStart + 2 + i * 12;
          if (entryOffset + 12 > bytes.length) {
            break;
          }
          const tag = view.getUint16(entryOffset, littleEndian);
          if (tag === 0x0112) {
            const value = view.getUint16(entryOffset + 8, littleEndian);
            return value >= 1 && value <= 8 ? value : 1;
          }
        }
        return 1;
      }
    }

    offset += segmentLength;
  }

  return 1;
}

export function exifSwapsDimensions(orientation: number): boolean {
  return orientation >= 5 && orientation <= 8;
}

/**
 * Applies canvas transform for EXIF orientation 1..8 onto a canvas already sized
 * to the post-orientation (upright) width/height (`destWidth`, `destHeight`).
 */
export function applyExifTransform(
  ctx: CanvasRenderingContext2D,
  orientation: number,
  rawWidth: number,
  rawHeight: number
): void {
  switch (orientation) {
    case 2:
      ctx.transform(-1, 0, 0, 1, rawWidth, 0);
      break;
    case 3:
      ctx.transform(-1, 0, 0, -1, rawWidth, rawHeight);
      break;
    case 4:
      ctx.transform(1, 0, 0, -1, 0, rawHeight);
      break;
    case 5:
      ctx.transform(0, 1, 1, 0, 0, 0);
      break;
    case 6:
      ctx.transform(0, 1, -1, 0, rawHeight, 0);
      break;
    case 7:
      ctx.transform(0, -1, -1, 0, rawHeight, rawWidth);
      break;
    case 8:
      ctx.transform(0, -1, 1, 0, 0, rawWidth);
      break;
    default:
      break;
  }
}
