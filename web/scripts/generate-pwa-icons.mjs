#!/usr/bin/env node
/**
 * Pure Node.js (zero external dependencies) RGBA PNG generator for OpenPDF PWA assets.
 * Uses built-in `node:zlib` (`deflateSync`) + IEEE 802.3 CRC32 chunk encoding to emit:
 *   - web/public/apple-touch-icon.png      (180x180, opaque full-bleed for iOS/iPadOS Safari)
 *   - web/public/icon-192.png              (192x192, purpose: "any")
 *   - web/public/icon-512.png              (512x512, purpose: "any")
 *   - web/public/icon-maskable-512.png     (512x512, purpose: "maskable" within 80% safe circle)
 *   - web/public/pwa-screenshot-wide.png   (1280x720, desktop Richer Install UI preview)
 *   - web/public/pwa-screenshot-mobile.png (390x844, mobile Richer Install UI preview)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import zlib from 'node:zlib';

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(typeAscii, dataBuf) {
  const typeBuf = Buffer.from(typeAscii, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(dataBuf.length, 0);
  const crcInput = Buffer.concat([typeBuf, dataBuf]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, dataBuf, crcBuf]);
}

export function encodePngRgba(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // 8-bit depth
  ihdr[9] = 6; // RGBA color type
  ihdr[10] = 0; // deflate compression
  ihdr[11] = 0; // adaptive filter
  ihdr[12] = 0; // non-interlaced

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // Filter type 0 (None)
    Buffer.from(rgba.buffer, rgba.byteOffset + y * stride, stride).copy(raw, rowStart + 1);
  }

  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makePngChunk('IHDR', ihdr),
    makePngChunk('IDAT', compressed),
    makePngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothCoverage(signedDist, aa = 1.0) {
  return clamp01(0.5 - signedDist / aa);
}

function sdRoundedBox(px, py, cx, cy, halfW, halfH, radius) {
  const qx = Math.abs(px - cx) - (halfW - radius);
  const qy = Math.abs(py - cy) - (halfH - radius);
  const outDist = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  const inDist = Math.min(Math.max(qx, qy), 0);
  return outDist + inDist - radius;
}

function sdSegment(px, py, ax, ay, bx, by) {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const lenSq = vx * vx + vy * vy;
  const t = lenSq > 0 ? clamp01((wx * vx + wy * vy) / lenSq) : 0;
  return Math.hypot(px - (ax + t * vx), py - (ay + t * vy));
}

function blendPixel(rgba, idx, sr, sg, sb, sa) {
  const a = clamp01(sa);
  if (a <= 0) return;
  const dr = rgba[idx] / 255;
  const dg = rgba[idx + 1] / 255;
  const db = rgba[idx + 2] / 255;
  const da = rgba[idx + 3] / 255;
  const outA = a + da * (1 - a);
  if (outA <= 0) return;
  rgba[idx] = Math.round(((sr * a + dr * da * (1 - a)) / outA) * 255);
  rgba[idx + 1] = Math.round(((sg * a + dg * da * (1 - a)) / outA) * 255);
  rgba[idx + 2] = Math.round(((sb * a + db * da * (1 - a)) / outA) * 255);
  rgba[idx + 3] = Math.round(outA * 255);
}

/**
 * Renders the crisp anti-aliased OpenPDF icon at `size x size`.
 * - `fullBleed`: true for iOS `apple-touch-icon.png` and Android `maskable` icon
 * - `emblemScale`: 1.0 for standard icons, 0.72 for maskable (strictly inside central 80% safe zone!)
 */
export function renderOpenPdfIconRgba(size, { fullBleed = false, emblemScale = 1.0 } = {}) {
  const rgba = new Uint8Array(size * size * 4);
  const half = size / 2;
  const bgRadius = fullBleed ? 0 : size * 0.225;
  const bgHalf = size * 0.5;

  // Document geometry in normalized [-0.5..0.5] emblem coordinates scaled by `size * emblemScale`
  const unit = size * emblemScale;
  const docW = unit * 0.52;
  const docH = unit * 0.64;
  const docLeft = half - docW * 0.5;
  const docTop = half - docH * 0.5;
  const docRight = docLeft + docW;
  const docBottom = docTop + docH;
  const foldSize = docW * 0.28;
  const docCornerR = unit * 0.055;

  // Badge circle in bottom-right of document (stays strictly within 80% maskable circle when emblemScale=0.72)
  const badgeCx = docRight - unit * 0.04;
  const badgeCy = docBottom - unit * 0.05;
  const badgeR = unit * 0.135;

  for (let y = 0; y < size; y++) {
    const py = y + 0.5;
    for (let x = 0; x < size; x++) {
      const px = x + 0.5;
      const idx = (y * size + x) * 4;

      // 1. Brand gradient background (#4f46e5 -> #312e81 -> #0f172a with subtle warm highlight)
      const bgAlpha = fullBleed
        ? 1
        : smoothCoverage(sdRoundedBox(px, py, half, half, bgHalf - 0.5, bgHalf - 0.5, bgRadius), 1.1);
      if (bgAlpha <= 0) continue;

      const tDiag = clamp01((px + py) / (2 * size));
      const radialGlow = clamp01(1 - Math.hypot(px - size * 0.28, py - size * 0.22) / (size * 0.85));
      const bgR = clamp01(0.31 * (1 - tDiag) + 0.08 * tDiag + 0.14 * radialGlow);
      const bgG = clamp01(0.27 * (1 - tDiag) + 0.10 * tDiag + 0.08 * radialGlow);
      const bgB = clamp01(0.90 * (1 - tDiag) + 0.36 * tDiag + 0.08 * radialGlow);
      blendPixel(rgba, idx, bgR, bgG, bgB, bgAlpha);

      // 2. Soft ambient shadow under PDF sheet
      const shadowDist = sdRoundedBox(
        px,
        py - unit * 0.022,
        half,
        half,
        docW * 0.5,
        docH * 0.5,
        docCornerR,
      );
      if (shadowDist < unit * 0.05) {
        const shA = clamp01(1 - (shadowDist + unit * 0.02) / (unit * 0.07)) * 0.28 * bgAlpha;
        blendPixel(rgba, idx, 0.02, 0.03, 0.09, shA);
      }

      // 3. White PDF document sheet with top-right folded corner cut
      const boxDist = sdRoundedBox(px, py, half, half, docW * 0.5, docH * 0.5, docCornerR);
      // Half-plane cut for top-right dog-ear: (px - (docRight - foldSize)) + ((docTop + foldSize) - py) > 0
      const cutPlane = ((px - (docRight - foldSize)) - (py - docTop)) / Math.SQRT2;
      const sheetDist = Math.max(boxDist, cutPlane);
      const sheetAlpha = smoothCoverage(sheetDist, 1.05) * bgAlpha;
      if (sheetAlpha > 0) {
        blendPixel(rgba, idx, 0.992, 0.995, 1.0, sheetAlpha);

        // Folded corner flap triangle
        const flapLeft = px - (docRight - foldSize);
        const flapBottom = (docTop + foldSize) - py;
        const flapCornerDist = Math.max(-flapLeft, -flapBottom, -cutPlane - 0.8);
        const flapAlpha = smoothCoverage(flapCornerDist, 1.0) * sheetAlpha;
        if (flapAlpha > 0) {
          blendPixel(rgba, idx, 0.84, 0.87, 0.99, flapAlpha);
        }

        // Crisp PDF crimson pill bar + indigo content lines inside sheet
        const bar1Dist = sdRoundedBox(
          px,
          py,
          docLeft + docW * 0.36,
          docTop + docH * 0.30,
          docW * 0.20,
          unit * 0.036,
          unit * 0.018,
        );
        blendPixel(rgba, idx, 0.88, 0.15, 0.22, smoothCoverage(bar1Dist, 1.0) * sheetAlpha);

        const line1Dist = sdRoundedBox(
          px,
          py,
          docLeft + docW * 0.48,
          docTop + docH * 0.48,
          docW * 0.32,
          unit * 0.022,
          unit * 0.011,
        );
        blendPixel(rgba, idx, 0.31, 0.27, 0.90, smoothCoverage(line1Dist, 1.0) * sheetAlpha);

        const line2Dist = sdRoundedBox(
          px,
          py,
          docLeft + docW * 0.42,
          docTop + docH * 0.60,
          docW * 0.26,
          unit * 0.022,
          unit * 0.011,
        );
        blendPixel(rgba, idx, 0.58, 0.64, 0.72, smoothCoverage(line2Dist, 1.0) * sheetAlpha);

        const line3Dist = sdRoundedBox(
          px,
          py,
          docLeft + docW * 0.35,
          docTop + docH * 0.72,
          docW * 0.19,
          unit * 0.022,
          unit * 0.011,
        );
        blendPixel(rgba, idx, 0.72, 0.77, 0.84, smoothCoverage(line3Dist, 1.0) * sheetAlpha);
      }

      // 4. Emerald offline-ready / local-verified circular badge + white checkmark
      const dBadge = Math.hypot(px - badgeCx, py - badgeCy) - badgeR;
      const ringOuter = smoothCoverage(dBadge - unit * 0.018, 1.05) * bgAlpha;
      if (ringOuter > 0) {
        blendPixel(rgba, idx, 0.09, 0.11, 0.22, ringOuter * 0.45);
      }
      const badgeAlpha = smoothCoverage(dBadge, 1.05) * bgAlpha;
      if (badgeAlpha > 0) {
        blendPixel(rgba, idx, 0.063, 0.725, 0.506, badgeAlpha); // #10b981

        const cAx = badgeCx - badgeR * 0.38;
        const cAy = badgeCy + badgeR * 0.02;
        const cBx = badgeCx - badgeR * 0.08;
        const cBy = badgeCy + badgeR * 0.32;
        const cCx = badgeCx + badgeR * 0.42;
        const cCy = badgeCy - badgeR * 0.28;
        const strokeHalf = Math.max(1.1, badgeR * 0.14);
        const checkDist =
          Math.min(sdSegment(px, py, cAx, cAy, cBx, cBy), sdSegment(px, py, cBx, cBy, cCx, cCy)) -
          strokeHalf;
        blendPixel(rgba, idx, 1, 1, 1, smoothCoverage(checkDist, 1.05) * badgeAlpha);
      }
    }
  }

  return rgba;
}

function fillRect(rgba, width, height, x0, y0, w, h, r, g, b, a = 255) {
  const xStart = Math.max(0, Math.round(x0));
  const yStart = Math.max(0, Math.round(y0));
  const xEnd = Math.min(width, Math.round(x0 + w));
  const yEnd = Math.min(height, Math.round(y0 + h));
  for (let y = yStart; y < yEnd; y++) {
    for (let x = xStart; x < xEnd; x++) {
      const idx = (y * width + x) * 4;
      if (a === 255) {
        rgba[idx] = r;
        rgba[idx + 1] = g;
        rgba[idx + 2] = b;
        rgba[idx + 3] = 255;
      } else {
        blendPixel(rgba, idx, r / 255, g / 255, b / 255, a / 255);
      }
    }
  }
}

export function renderStudioScreenshotRgba(width, height) {
  const rgba = new Uint8Array(width * height * 4);
  const isWide = width > height;

  // Slate-950 dark studio canvas (#0f172a)
  fillRect(rgba, width, height, 0, 0, width, height, 15, 23, 42, 255);

  // Top app bar (#1e293b) + indigo accent strip (#4f46e5)
  const headerH = isWide ? 56 : 52;
  fillRect(rgba, width, height, 0, 0, width, headerH, 30, 41, 59, 255);
  fillRect(rgba, width, height, 0, headerH, width, 2, 79, 70, 229, 255);

  // Brand badge + title placeholder + Install/Offline pill in header
  const padX = isWide ? 48 : 16;
  fillRect(rgba, width, height, padX, 12, 30, 30, 79, 70, 229, 255);
  fillRect(rgba, width, height, padX + 40, 20, 96, 14, 248, 250, 252, 255);
  fillRect(rgba, width, height, width - padX - 110, 14, 110, 26, 16, 185, 129, 60);

  // Hero card
  const contentW = isWide ? width - 96 : width - 32;
  const heroY = headerH + (isWide ? 28 : 18);
  const heroH = isWide ? 240 : 230;
  fillRect(rgba, width, height, padX, heroY, contentW, heroH, 30, 41, 59, 255);
  fillRect(rgba, width, height, padX, heroY, contentW, 4, 79, 70, 229, 255);

  // Center emblem + CTA buttons inside hero
  const ctaW = isWide ? 200 : 160;
  fillRect(rgba, width, height, Math.round(width / 2 - 24), heroY + 28, 48, 48, 79, 70, 229, 255);
  fillRect(rgba, width, height, Math.round(width / 2 - 140), heroY + 92, 280, 20, 248, 250, 252, 255);
  fillRect(rgba, width, height, Math.round(width / 2 - 170), heroY + 122, 340, 12, 148, 163, 184, 255);
  fillRect(rgba, width, height, Math.round(width / 2 - ctaW / 2), heroY + 158, ctaW, 44, 79, 70, 229, 255);

  // Tool cards grid below hero
  const gridTop = heroY + heroH + 24;
  const cols = isWide ? 4 : 2;
  const rows = isWide ? 2 : 3;
  const gap = 16;
  const cardW = Math.floor((contentW - gap * (cols - 1)) / cols);
  const cardH = isWide ? 156 : 140;
  const accents = [
    [79, 70, 229],
    [225, 29, 72],
    [245, 158, 11],
    [16, 185, 129],
  ];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cx = padX + c * (cardW + gap);
      const cy = gridTop + r * (cardH + gap);
      if (cy + cardH > height - 16) continue;
      const [ar, ag, ab] = accents[(r * cols + c) % accents.length];
      fillRect(rgba, width, height, cx, cy, cardW, cardH, 30, 41, 59, 255);
      fillRect(rgba, width, height, cx, cy, cardW, 4, ar, ag, ab, 255);
      fillRect(rgba, width, height, cx + 16, cy + 20, 32, 32, ar, ag, ab, 75);
      fillRect(rgba, width, height, cx + 16, cy + 66, Math.round(cardW * 0.65), 14, 241, 245, 249, 255);
      fillRect(rgba, width, height, cx + 16, cy + 90, Math.round(cardW * 0.82), 10, 148, 163, 184, 255);
      fillRect(rgba, width, height, cx + 16, cy + cardH - 34, cardW - 32, 22, 51, 65, 85, 255);
    }
  }

  return rgba;
}

export function generatePwaIcons(
  publicDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public'),
) {
  fs.mkdirSync(publicDir, { recursive: true });

  const specs = [
    {
      filename: 'apple-touch-icon.png',
      width: 180,
      height: 180,
      render: () => renderOpenPdfIconRgba(180, { fullBleed: true, emblemScale: 0.92 }),
    },
    {
      filename: 'icon-192.png',
      width: 192,
      height: 192,
      render: () => renderOpenPdfIconRgba(192, { fullBleed: false, emblemScale: 0.94 }),
    },
    {
      filename: 'icon-512.png',
      width: 512,
      height: 512,
      render: () => renderOpenPdfIconRgba(512, { fullBleed: false, emblemScale: 0.94 }),
    },
    {
      filename: 'icon-maskable-512.png',
      width: 512,
      height: 512,
      render: () => renderOpenPdfIconRgba(512, { fullBleed: true, emblemScale: 0.72 }),
    },
    {
      filename: 'pwa-screenshot-wide.png',
      width: 1280,
      height: 720,
      render: () => renderStudioScreenshotRgba(1280, 720),
    },
    {
      filename: 'pwa-screenshot-mobile.png',
      width: 390,
      height: 844,
      render: () => renderStudioScreenshotRgba(390, 844),
    },
  ];

  const written = [];
  for (const spec of specs) {
    const outPath = path.join(publicDir, spec.filename);
    const pngBuf = encodePngRgba(spec.width, spec.height, spec.render());
    fs.writeFileSync(outPath, pngBuf);
    written.push({ filename: spec.filename, path: outPath, width: spec.width, height: spec.height, bytes: pngBuf.length });
  }
  return written;
}

const isCli =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isCli) {
  const targetDir = process.argv[2]
    ? path.resolve(process.argv[2])
    : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public');
  const files = generatePwaIcons(targetDir);
  for (const f of files) {
    console.log(`[OpenPDF PWA] Generated ${f.filename} (${f.width}x${f.height}, ${f.bytes} bytes)`);
  }
}
