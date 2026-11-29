import crypto from 'node:crypto';
import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import {
  UnlockPdfError,
  clampViewportScale,
  compressPdfBytes,
  encodeRgbaToPngBytes,
  findTextRedactionMatches,
  redactPdfBytes,
  unlockPdfBytes,
} from '../src/lib/pdfCompressUnlockRedact';

const RC4_PADDING = Buffer.from([
  0x28, 0xbf, 0x4e, 0x5e, 0x4e, 0x75, 0x8a, 0x41, 0x64, 0x00, 0x4e, 0x56, 0xff, 0xfa, 0x01, 0x08,
  0x2e, 0x2e, 0x00, 0xb6, 0xd0, 0x68, 0x3e, 0x80, 0x2f, 0x0c, 0xa9, 0xfe, 0x64, 0x53, 0x69, 0x7a,
]);

function padPdfPassword(pwd: string): Buffer {
  return Buffer.concat([Buffer.from(pwd, 'latin1'), RC4_PADDING]).subarray(0, 32);
}

function rc4Cipher(key: Uint8Array, input: Uint8Array): Buffer {
  const s = new Uint8Array(256);
  for (let i = 0; i < 256; i++) s[i] = i;
  let j = 0;
  for (let i = 0; i < 256; i++) {
    j = (j + s[i] + key[i % key.length]) & 0xff;
    const tmp = s[i];
    s[i] = s[j];
    s[j] = tmp;
  }
  const out = Buffer.alloc(input.length);
  let x = 0;
  let y = 0;
  for (let k = 0; k < input.length; k++) {
    x = (x + 1) & 0xff;
    y = (y + s[x]) & 0xff;
    const tmp = s[x];
    s[x] = s[y];
    s[y] = tmp;
    out[k] = input[k] ^ s[(s[x] + s[y]) & 0xff];
  }
  return out;
}

/**
 * Generates a real ISO 32000-1 Standard Security Handler Revision 2 (RC4-40) encrypted PDF fixture.
 */
function buildRealEncryptedPdfFixture(userPassword: string, ownerPassword: string): Uint8Array {
  const fileId = Buffer.from('0123456789abcdef0123456789abcdef', 'hex');
  const ownerKey = crypto
    .createHash('md5')
    .update(padPdfPassword(ownerPassword || userPassword))
    .digest()
    .subarray(0, 5);
  const O = rc4Cipher(ownerKey, padPdfPassword(userPassword));
  const P = -4;
  const pLe = Buffer.alloc(4);
  pLe.writeInt32LE(P, 0);

  const encKey = crypto
    .createHash('md5')
    .update(padPdfPassword(userPassword))
    .update(O)
    .update(pLe)
    .update(fileId)
    .digest()
    .subarray(0, 5);
  const U = rc4Cipher(encKey, RC4_PADDING);

  const plainStream = Buffer.from(
    'BT /F1 16 Tf 36 120 Td (Confidential Financial Record 2026) Tj ET',
    'latin1',
  );
  const obj4Key = crypto
    .createHash('md5')
    .update(Buffer.concat([encKey, Buffer.from([4, 0, 0, 0, 0])]))
    .digest()
    .subarray(0, 10);
  const encryptedStream = rc4Cipher(obj4Key, plainStream);

  const chunks: Buffer[] = [];
  let offset = 0;
  const offsets: number[] = [0];
  const write = (buf: Buffer) => {
    chunks.push(buf);
    offset += buf.length;
  };
  const addObj = (num: number, body: Buffer) => {
    offsets[num] = offset;
    write(Buffer.from(`${num} 0 obj\n`, 'latin1'));
    write(body);
    write(Buffer.from('\nendobj\n', 'latin1'));
  };

  write(Buffer.from('%PDF-1.4\n', 'latin1'));
  addObj(1, Buffer.from('<< /Type /Catalog /Pages 2 0 R >>', 'latin1'));
  addObj(2, Buffer.from('<< /Type /Pages /Kids [3 0 R] /Count 1 >>', 'latin1'));
  addObj(
    3,
    Buffer.from(
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 240] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
      'latin1',
    ),
  );
  addObj(
    4,
    Buffer.concat([
      Buffer.from(`<< /Length ${encryptedStream.length} >>\nstream\n`, 'latin1'),
      encryptedStream,
      Buffer.from('\nendstream', 'latin1'),
    ]),
  );
  addObj(5, Buffer.from('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>', 'latin1'));
  addObj(
    6,
    Buffer.from(
      `<< /Filter /Standard /V 1 /R 2 /Length 40 /P ${P} /O <${O.toString('hex')}> /U <${U.toString('hex')}> >>`,
      'latin1',
    ),
  );

  const xrefOffset = offset;
  let xref = 'xref\n0 7\n0000000000 65535 f \n';
  for (let i = 1; i <= 6; i++) {
    xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  xref += `trailer\n<< /Size 7 /Root 1 0 R /Encrypt 6 0 R /ID [<${fileId.toString('hex')}> <${fileId.toString('hex')}>] >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  write(Buffer.from(xref, 'latin1'));

  return new Uint8Array(Buffer.concat(chunks));
}

describe('pdfCompressUnlockRedact — Compress, Unlock & Irreversible Redact engines', () => {
  it('clamps oversized PDF viewport scales within Mobile Safari pixel and side budgets', () => {
    const scale = clampViewportScale(3000, 3000, 4); // 12000x12000 = 144M px > 16.77M limit
    expect(3000 * scale).toBeLessThanOrEqual(8192);
    expect(3000 * scale * (3000 * scale)).toBeLessThanOrEqual(16_777_217);
  });

  it('compresses bloated uncompressed bitmap PDFs under recommended & extreme levels and keeps smallest on tiny vector PDFs', async () => {
    // 1. Tiny vector text PDF: 'recommended' keeps smaller lossless output automatically
    const tinyDoc = await PDFDocument.create();
    tinyDoc.setTitle('Bloated Metadata '.repeat(80));
    const tinyPage = tinyDoc.addPage([595, 842]);
    const font = await tinyDoc.embedFont(StandardFonts.Helvetica);
    tinyPage.drawText('Minimal vector invoice #1042', { x: 50, y: 760, size: 14, font });
    const tinyBytes = await tinyDoc.save({ useObjectStreams: false });

    const losslessRes = await compressPdfBytes(tinyBytes, {
      level: 'lossless',
      stripMetadata: true,
    });
    expect(losslessRes.compressedBytes).toBeLessThan(losslessRes.originalBytes);

    const recTiny = await compressPdfBytes(tinyBytes, {
      level: 'recommended',
      stripMetadata: true,
    });
    expect(recTiny.compressedBytes).toBeLessThanOrEqual(recTiny.originalBytes);

    // 2. Heavy uncompressed PNG-embedded photo PDF: 'extreme' compresses substantially while preserving dimensions
    const heavyDoc = await PDFDocument.create();
    const w = 320;
    const h = 320;
    const rgba = new Uint8ClampedArray(w * h * 4);
    let prng = 0x9e3779b9;
    for (let i = 0; i < w * h; i++) {
      prng = (Math.imul(prng, 1664525) + 1013904223) >>> 0;
      rgba[i * 4] = prng & 0xff;
      rgba[i * 4 + 1] = (prng >>> 8) & 0xff;
      rgba[i * 4 + 2] = (prng >>> 16) & 0xff;
      rgba[i * 4 + 3] = 255;
    }
    const rawPng = encodeRgbaToPngBytes(rgba, w, h);
    const pngImg = await heavyDoc.embedPng(rawPng);
    const heavyPage = heavyDoc.addPage([612, 792]);
    heavyPage.drawImage(pngImg, { x: 36, y: 36, width: 540, height: 720 });
    const heavyBytes = await heavyDoc.save({ useObjectStreams: false });

    const extremeRes = await compressPdfBytes(heavyBytes, { level: 'extreme' });
    expect(extremeRes.compressedBytes).toBeLessThan(extremeRes.originalBytes);
    expect(extremeRes.savedBytes).toBeGreaterThan(0);
    expect(extremeRes.savedPercent).toBeGreaterThan(20);

    const reloaded = await PDFDocument.load(extremeRes.bytes);
    expect(reloaded.getPageCount()).toBe(1);
    const size = reloaded.getPage(0).getSize();
    expect(size.width).toBeCloseTo(612, 1);
    expect(size.height).toBeCloseTo(792, 1);
  });

  it('unlocks unencrypted & owner-restricted PDFs and throws typed PASSWORD_REQUIRED / INCORRECT_PASSWORD errors', async () => {
    // Unencrypted vector PDF
    const cleanDoc = await PDFDocument.create();
    cleanDoc.addPage([500, 400]);
    const cleanBytes = await cleanDoc.save();
    const unlockedClean = await unlockPdfBytes(cleanBytes);
    expect(unlockedClean.pageCount).toBe(1);
    expect(unlockedClean.unlockedMode).toBe('vector');

    // Owner-restricted PDF (empty user password, non-empty owner password)
    const ownerRestricted = buildRealEncryptedPdfFixture('', 'owner-lock-999');
    const unlockedOwner = await unlockPdfBytes(ownerRestricted, '');
    expect(unlockedOwner.pageCount).toBe(1);
    expect(unlockedOwner.unlockedMode).toBe('reconstructed');
    const ownerReloaded = await PDFDocument.load(unlockedOwner.bytes);
    expect(ownerReloaded.getPageCount()).toBe(1);

    // User-password encrypted PDF
    const userProtected = buildRealEncryptedPdfFixture('secret2026', 'owner2026');

    await expect(unlockPdfBytes(userProtected, '')).rejects.toMatchObject({
      name: 'UnlockPdfError',
      code: 'PASSWORD_REQUIRED',
    });

    await expect(unlockPdfBytes(userProtected, 'wrong-password')).rejects.toMatchObject({
      name: 'UnlockPdfError',
      code: 'INCORRECT_PASSWORD',
    });

    try {
      await unlockPdfBytes(userProtected, '');
    } catch (err) {
      expect(err).toBeInstanceOf(UnlockPdfError);
    }

    const unlockedWithPwd = await unlockPdfBytes(userProtected, 'secret2026');
    expect(unlockedWithPwd.pageCount).toBe(1);
    expect(unlockedWithPwd.unlockedMode).toBe('reconstructed');

    // Verify unlocked output opens cleanly with ZERO password!
    const reopened = await PDFDocument.load(unlockedWithPwd.bytes);
    expect(reopened.getPageCount()).toBe(1);
  });

  it('permanently and irreversibly destroys secret text on redacted pages while preserving unredacted pages', async () => {
    const doc = await PDFDocument.create();
    doc.setTitle('Sensitive HR Packet');
    doc.setAuthor('Alice SecretAuthor');
    doc.setSubject('SSN Disclosure');
    doc.setKeywords(['ssn', 'confidential']);

    const font = await doc.embedFont(StandardFonts.Helvetica);

    const p1 = doc.addPage([600, 400]);
    p1.drawText('Applicant SSN: 123-45-6789 (DO NOT SHARE)', {
      x: 48,
      y: 320,
      size: 16,
      font,
      color: rgb(0, 0, 0),
    });

    const p2 = doc.addPage([600, 400]);
    p2.drawText('PUBLIC_SUMMARY_PAGE_TWO: Approved for onboarding', {
      x: 48,
      y: 320,
      size: 14,
      font,
    });

    const sourceBytes = await doc.save();

    // Locate SSN via regex search
    const matches = await findTextRedactionMatches(sourceBytes, '\\d{3}-\\d{2}-\\d{4}', {
      useRegex: true,
    });
    expect(matches).toHaveLength(1);
    expect(matches[0].pageIndex).toBe(0);
    expect(matches[0].text).toBe('123-45-6789');
    expect(matches[0].x).toBeGreaterThan(0);
    expect(matches[0].y).toBeGreaterThan(0);
    expect(matches[0].width).toBeGreaterThan(0.05);
    expect(matches[0].height).toBeGreaterThan(0.02);

    // Apply irreversible redaction with [REDACTED] label
    const redactedBytes = await redactPdfBytes(sourceBytes, matches, {
      fillColor: '#000000',
      dpi: 200,
      label: '[REDACTED]',
    });

    // CRITICAL SECURITY VERIFICATION: underlying secret text on redacted page MUST be 0 matches!
    const secretMatchesAfter = await findTextRedactionMatches(redactedBytes, '123-45-6789');
    expect(secretMatchesAfter).toHaveLength(0);
    const fullLineMatchesAfter = await findTextRedactionMatches(redactedBytes, 'Applicant SSN');
    expect(fullLineMatchesAfter).toHaveLength(0);

    // Page 2 had zero redactions, so its crisp vector text remains intact
    const page2Matches = await findTextRedactionMatches(
      redactedBytes,
      'PUBLIC_SUMMARY_PAGE_TWO',
    );
    expect(page2Matches).toHaveLength(1);
    expect(page2Matches[0].pageIndex).toBe(1);

    // Verify scrubbed PDF metadata (updateMetadata: false prevents pdf-lib load() from overwriting Producer)
    const sanitizedDoc = await PDFDocument.load(redactedBytes, { updateMetadata: false });
    expect(sanitizedDoc.getTitle()).toBe('');
    expect(sanitizedDoc.getAuthor()).toBe('');
    expect(sanitizedDoc.getSubject()).toBe('');
    expect(sanitizedDoc.getProducer()).toBe('OpenPDF');
    expect(sanitizedDoc.getCreator()).toBe('OpenPDF');
  });

  it('accurately finds and irreversibly redacts secret text on a 90°-rotated PDF page', async () => {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.HelveticaBold);
    const page = doc.addPage([600, 400]);
    page.setRotation(degrees(90));
    page.drawText('ROTATED-SECRET-TOKEN-98765', {
      x: 90,
      y: 140,
      size: 18,
      font,
    });
    const rotatedPdfBytes = await doc.save();

    const matches = await findTextRedactionMatches(rotatedPdfBytes, 'ROTATED-SECRET-TOKEN-98765');
    expect(matches).toHaveLength(1);
    const m = matches[0];
    expect(m.pageIndex).toBe(0);
    // On a 90°-rotated 600x400 page, viewport is 400x600 and text runs vertically (height > width)
    expect(m.x).toBeGreaterThanOrEqual(0);
    expect(m.y).toBeGreaterThanOrEqual(0);
    expect(m.x + m.width).toBeLessThanOrEqual(1);
    expect(m.y + m.height).toBeLessThanOrEqual(1);
    expect(m.height).toBeGreaterThan(m.width);

    const redactedRotated = await redactPdfBytes(rotatedPdfBytes, matches);
    const postCheck = await findTextRedactionMatches(
      redactedRotated,
      'ROTATED-SECRET-TOKEN-98765',
    );
    expect(postCheck).toHaveLength(0);
  });
});
