import type { RotationAngle } from '../types/studio';

/**
 * Reads the EXIF Orientation tag (0x0112) from a JPEG byte buffer.
 * Returns an integer 1..8 per the EXIF 2.32 specification, or 1 if absent/invalid.
 */
export function readJpegExifOrientation(bytes: Uint8Array): number {
  if (bytes.length < 12 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return 1;
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 2;

  while (offset + 4 <= bytes.length) {
    const marker = view.getUint16(offset, false);
    offset += 2;

    if (marker === 0xffda || marker === 0xffd9) {
      // Start of Scan (SOS) or End of Image (EOI)
      break;
    }

    if ((marker & 0xff00) !== 0xff00) {
      break;
    }

    if (offset + 2 > bytes.length) break;
    const segmentLength = view.getUint16(offset, false);
    if (segmentLength < 2 || offset + segmentLength > bytes.length) {
      break;
    }

    // APP1 marker (0xFFE1) with "Exif\0\0"
    if (marker === 0xffe1 && segmentLength >= 10) {
      const exifHeaderOffset = offset + 2;
      if (
        exifHeaderOffset + 6 <= bytes.length &&
        view.getUint32(exifHeaderOffset, false) === 0x45786966 && // "Exif"
        view.getUint16(exifHeaderOffset + 4, false) === 0x0000
      ) {
        const tiffStart = exifHeaderOffset + 6;
        if (tiffStart + 8 > bytes.length) return 1;

        const byteOrder = view.getUint16(tiffStart, false);
        const littleEndian = byteOrder === 0x4949;
        if (!littleEndian && byteOrder !== 0x4d4d) {
          return 1;
        }

        if (view.getUint16(tiffStart + 2, littleEndian) !== 0x002a) {
          return 1;
        }

        const firstIfdOffset = view.getUint32(tiffStart + 4, littleEndian);
        const ifdStart = tiffStart + firstIfdOffset;
        if (ifdStart + 2 > bytes.length) return 1;

        const entries = view.getUint16(ifdStart, littleEndian);
        for (let i = 0; i < entries; i++) {
          const entryOffset = ifdStart + 2 + i * 12;
          if (entryOffset + 12 > bytes.length) break;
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

/**
 * Computes display dimensions after applying an EXIF orientation (1..8).
 * Orientations 5, 6, 7, 8 transpose width and height.
 */
export function getExifOrientedDimensions(
  width: number,
  height: number,
  orientation: number,
): { width: number; height: number } {
  if (orientation >= 5 && orientation <= 8) {
    return { width: height, height: width };
  }
  return { width, height };
}

/**
 * Applies the 2D canvas affine transform corresponding to EXIF orientation 1..8
 * prior to drawing an un-oriented image of raw dimensions (rawWidth x rawHeight).
 */
export function applyExifCanvasTransform(
  ctx: CanvasRenderingContext2D,
  rawWidth: number,
  rawHeight: number,
  orientation: number,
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

/**
 * Normalizes any degree delta into a canonical RotationAngle (0 | 90 | 180 | 270).
 */
export function rotateAngle(current: RotationAngle, deltaDegrees: number): RotationAngle {
  const normalized = (((current + deltaDegrees) % 360) + 360) % 360;
  if (normalized === 90 || normalized === 180 || normalized === 270) {
    return normalized;
  }
  return 0;
}
