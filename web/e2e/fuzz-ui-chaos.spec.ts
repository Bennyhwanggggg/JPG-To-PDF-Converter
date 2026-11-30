import fs from 'node:fs/promises';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { expect, test, type Download, type Locator, type Page } from '@playwright/test';
import { OPENPDF_TOOL_SLUGS } from '../src/lib/openpdfCatalog';
import { encodeRgbaToPng } from '../src/lib/pngCodec';
import { buildSampleLockedPdfBytes } from '../src/lib/sampleFiles';

declare global {
  interface Window {
    __xss?: unknown;
    __chaosUnhandledRejections?: string[];
  }
}

interface ChaosMonitor {
  pageErrors: string[];
  dialogs: string[];
  externalRequests: string[];
}

const MONKEY_SEED = 20261130;
const MONKEY_ACTION_COUNT = 165;

function createMulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

async function attachChaosMonitor(page: Page): Promise<ChaosMonitor> {
  const monitor: ChaosMonitor = {
    pageErrors: [],
    dialogs: [],
    externalRequests: [],
  };

  await page.addInitScript(() => {
    window.__xss = undefined;
    window.__chaosUnhandledRejections = [];
    window.addEventListener('unhandledrejection', (event) => {
      const reason = event.reason;
      const msg =
        reason instanceof Error
          ? `${reason.name}: ${reason.message}`
          : String(reason ?? 'unhandled rejection');
      window.__chaosUnhandledRejections?.push(msg);
    });
  });

  page.on('pageerror', (err) => {
    monitor.pageErrors.push(`${err.name}: ${err.message}`);
  });

  page.on('dialog', (dialog) => {
    monitor.dialogs.push(`${dialog.type()}: ${dialog.message()}`);
    void dialog.dismiss().catch(() => {});
  });

  page.on('request', (req) => {
    const url = req.url();
    if (url.startsWith('data:') || url.startsWith('blob:') || url.startsWith('about:')) {
      return;
    }
    try {
      const parsed = new URL(url);
      if (parsed.hostname !== '127.0.0.1' && parsed.hostname !== 'localhost') {
        monitor.externalRequests.push(url);
      }
    } catch {
      monitor.externalRequests.push(url);
    }
  });

  return monitor;
}

async function assertChaosInvariants(page: Page, monitor: ChaosMonitor, contextLabel: string) {
  const domState = await page.evaluate(() => ({
    rootMounted: Boolean(document.getElementById('root')),
    rootChildren: document.getElementById('root')?.childElementCount ?? 0,
    footerCount: document.querySelectorAll('footer').length,
    errorBoundaryCount: document.querySelectorAll('[data-testid="error-boundary-fallback"]').length,
    xssHost: window.__xss,
    unhandledRejections: window.__chaosUnhandledRejections ?? [],
  }));

  expect(domState.rootMounted, `[${contextLabel}] #root must stay mounted`).toBe(true);
  expect(domState.rootChildren, `[${contextLabel}] #root must not white-screen`).toBeGreaterThan(0);
  expect(domState.errorBoundaryCount, `[${contextLabel}] ErrorBoundary must not trip`).toBe(0);
  expect(domState.footerCount, `[${contextLabel}] Zero <footer> invariant`).toBe(0);
  expect(domState.xssHost, `[${contextLabel}] window.__xss must remain undefined`).toBeUndefined();
  expect(domState.unhandledRejections, `[${contextLabel}] Zero unhandled rejections`).toEqual([]);
  expect(monitor.pageErrors, `[${contextLabel}] Zero uncaught pageerrors`).toEqual([]);
  expect(monitor.dialogs, `[${contextLabel}] Zero unexpected alert/confirm dialogs`).toEqual([]);
  expect(monitor.externalRequests, `[${contextLabel}] Zero external network egress`).toEqual([]);

  for (const frame of page.frames()) {
    if (frame === page.mainFrame()) continue;
    try {
      const frameXss = await frame.evaluate(() => (window as Window).__xss);
      expect(frameXss, `[${contextLabel}] iframe window.__xss must be undefined`).toBeUndefined();
    } catch {
      // Opaque sandbox="" frames throw SecurityError or restrict cross-origin evaluation safely
    }
  }
}

async function gotoInitialRoute(page: Page, route: string) {
  await page.goto(route);
  await page.evaluate(async () => {
    if ('serviceWorker' in navigator) {
      await Promise.race([
        navigator.serviceWorker.ready.catch(() => {}),
        new Promise((resolve) => setTimeout(resolve, 1500)),
      ]);
    }
  });
}

async function readDownloadBytes(download: Download): Promise<Buffer> {
  const filePath = await download.path();
  if (!filePath) throw new Error('Download path unavailable');
  return fs.readFile(filePath);
}

async function createValidTestPdfBuffer(label = 'Chaos Recovery Packet', pages = 2): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const reg = await doc.embedFont(StandardFonts.Helvetica);

  for (let i = 0; i < pages; i++) {
    const p = doc.addPage([595.28, 841.89]);
    p.drawText(`${label} — Page ${i + 1}`, {
      x: 48,
      y: 760,
      size: 18,
      font: bold,
      color: rgb(0.1, 0.16, 0.32),
    });
    p.drawText('100% local client-side chaos recovery verification.', {
      x: 48,
      y: 724,
      size: 11.5,
      font: reg,
      color: rgb(0.2, 0.24, 0.3),
    });
  }
  return Buffer.from(await doc.save({ useObjectStreams: true }));
}

function createValidPngBuffer(): Buffer {
  const w = 32;
  const h = 32;
  const rgba = new Uint8Array(w * h * 4);
  for (let i = 0; i < rgba.length; i += 4) {
    rgba[i] = 37;
    rgba[i + 1] = 99;
    rgba[i + 2] = 235;
    rgba[i + 3] = 255;
  }
  return Buffer.from(encodeRgbaToPng(w, h, rgba));
}

async function dispatchSyntheticFileDrop(
  locator: Locator,
  files: Array<{ name: string; mimeType: string; bytes: Uint8Array | Buffer }>,
) {
  const serialized = files.map((f) => ({
    name: f.name,
    mimeType: f.mimeType,
    bytes: Array.from(f.bytes),
  }));

  await locator.evaluate((target, items) => {
    const dt = new DataTransfer();
    for (const item of items) {
      const u8 = new Uint8Array(item.bytes);
      dt.items.add(new File([u8], item.name, { type: item.mimeType }));
    }
    for (const type of ['dragenter', 'dragover', 'drop'] as const) {
      const ev = new DragEvent(type, {
        bubbles: true,
        cancelable: true,
        dataTransfer: dt,
      });
      target.dispatchEvent(ev);
    }
  }, serialized);
}

test.describe('OpenPDF Adversarial Browser Chaos, Malformed File, XSS & Monkey Fuzzing', () => {
  test('1A. Non-canvas studios survive malformed/encrypted/unsupported files, hostile filenames, drag-and-drop & 25-file batch stress with instant recovery', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const monitor = await attachChaosMonitor(page);

    const validPdfBuf = await createValidTestPdfBuffer('Clean Recovery Doc', 2);
    const validPdfBufB = await createValidTestPdfBuffer('Clean Revised Doc B', 2);
    const validPngBuf = createValidPngBuffer();
    const lockedPdfBuf = Buffer.from(buildSampleLockedPdfBytes('openpdf'));

    const hostileMalwareCorpus = [
      { name: 'zero-empty.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(0) },
      { name: 'zero-empty.jpg', mimeType: 'image/jpeg', buffer: Buffer.alloc(0) },
      { name: 'zero-empty.png', mimeType: 'image/png', buffer: Buffer.alloc(0) },
      {
        name: 'html-renamed.pdf',
        mimeType: 'application/pdf',
        buffer: Buffer.from('<!doctype html><script>window.__xss=1</script><h1>Fake PDF</h1>'),
      },
      {
        name: 'plaintext-renamed.jpg',
        mimeType: 'image/jpeg',
        buffer: Buffer.from('Plain ASCII text masquerading as a JPEG stream'),
      },
      {
        name: 'truncated-half.pdf',
        mimeType: 'application/pdf',
        buffer: Buffer.from('%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R'),
      },
      {
        name: 'corrupt-header.png',
        mimeType: 'image/png',
        buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]),
      },
      {
        name: 'corrupt-header.jpg',
        mimeType: 'image/jpeg',
        buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x02, 0x00]),
      },
      { name: 'password-locked.pdf', mimeType: 'application/pdf', buffer: lockedPdfBuf },
      {
        name: 'setup-binary.exe',
        mimeType: 'application/x-msdownload',
        buffer: Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00]),
      },
      {
        name: 'archive-bundle.zip',
        mimeType: 'application/zip',
        buffer: Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]),
      },
      {
        name: 'video-stream.mp4',
        mimeType: 'video/mp4',
        buffer: Buffer.from('\x00\x00\x00\x18ftypmp42\x00\x00\x00\x00mp42isom'),
      },
    ];

    const long240Name = `${'adversarial-segment-'.repeat(12).slice(0, 236)}.pdf`;
    const hostileNamedValidFiles = [
      {
        name: '<img src=x onerror=window.__xss=1>.pdf',
        mimeType: 'application/pdf',
        buffer: validPdfBuf,
      },
      {
        name: '../../etc/passwd.pdf',
        mimeType: 'application/pdf',
        buffer: validPdfBuf,
      },
      {
        name: long240Name,
        mimeType: 'application/pdf',
        buffer: validPdfBuf,
      },
      {
        name: 'تقرير_שלום_📄_日本語_документ.pdf',
        mimeType: 'application/pdf',
        buffer: validPdfBuf,
      },
    ];

    // 1. MERGE PDF: <input type="file"> + drag-and-drop malformed corpus -> immediate hostile-filename valid recovery
    await gotoInitialRoute(page, './merge-pdf/');
    await page.getByTestId('studio-file-input').setInputFiles(hostileMalwareCorpus);
    await expect(page.getByTestId('import-error-alert').first()).toBeVisible();
    await dispatchSyntheticFileDrop(page.getByTestId('empty-dropzone'), [
      { name: 'dropped-locked.pdf', mimeType: 'application/pdf', bytes: lockedPdfBuf },
      { name: 'dropped-trunc.pdf', mimeType: 'application/pdf', bytes: Buffer.from('%PDF-1.4\nbroken') },
    ]);
    await expect(page.getByTestId('import-error-alert').first()).toBeVisible();
    await assertChaosInvariants(page, monitor, 'merge-pdf malformed uploads');

    // Recover immediately without page refresh using hostile-filename valid PDFs
    await page.getByTestId('studio-file-input').setInputFiles(hostileNamedValidFiles);
    await expect(page.getByTestId('workspace-page-count')).toContainText('8 Pages', {
      timeout: 20_000,
    });
    const mergeDlPromise = page.waitForEvent('download');
    const mobMergeExp = page.getByTestId('mobile-export-button');
    if (await mobMergeExp.isVisible()) await mobMergeExp.click();
    else await page.getByTestId('desktop-export-button').click();
    const mergeDl = await mergeDlPromise;
    expect((await readDownloadBytes(mergeDl)).subarray(0, 5).toString('ascii')).toBe('%PDF-');
    await assertChaosInvariants(page, monitor, 'merge-pdf hostile-filename recovery');

    // 2. ORGANISE PDF: Encrypted/corrupt drop + 25-file simultaneous batch upload stress
    await page.goto('./organise-pdf/');
    await dispatchSyntheticFileDrop(page.getByTestId('empty-dropzone'), [
      { name: 'locked.pdf', mimeType: 'application/pdf', bytes: lockedPdfBuf },
      { name: 'zero.pdf', mimeType: 'application/pdf', bytes: Buffer.alloc(0) },
    ]);
    await expect(page.getByTestId('import-error-alert').first()).toBeVisible({ timeout: 15_000 });

    const batch25Files = Array.from({ length: 25 }, (_, idx) =>
      idx % 2 === 0
        ? {
            name: `batch-item-${String(idx + 1).padStart(2, '0')}.png`,
            mimeType: 'image/png',
            buffer: validPngBuf,
          }
        : {
            name: `batch-item-${String(idx + 1).padStart(2, '0')}.pdf`,
            mimeType: 'application/pdf',
            buffer: validPdfBuf,
          },
    );
    await page.getByTestId('studio-file-input').setInputFiles(batch25Files);
    // 13 PNGs (1 page each) + 12 PDFs (2 pages each) = 37 pages (allow generous timeout on 2-vCPU CI runners)
    await expect(page.getByTestId('workspace-page-count')).toContainText('37 Pages', {
      timeout: 30_000,
    });
    await assertChaosInvariants(page, monitor, 'organise-pdf 25-file batch stress');

    // 3. JPG TO PDF: Malformed image corpus -> clean PNG recovery
    await page.goto('./jpg-to-pdf/');
    await page.getByTestId('studio-file-input').setInputFiles([
      hostileMalwareCorpus[1], // 0-byte jpg
      hostileMalwareCorpus[2], // 0-byte png
      hostileMalwareCorpus[4], // plaintext-renamed.jpg
      hostileMalwareCorpus[6], // corrupt png
      hostileMalwareCorpus[7], // corrupt jpg
      hostileMalwareCorpus[11], // .mp4
    ]);
    await expect(page.getByTestId('import-error-alert').first()).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('studio-file-input').setInputFiles([
      { name: '<img src=x onerror=window.__xss=1>.png', mimeType: 'image/png', buffer: validPngBuf },
    ]);
    await expect(page.getByTestId('workspace-page-count')).toContainText('1 Page', {
      timeout: 15_000,
    });
    await assertChaosInvariants(page, monitor, 'jpg-to-pdf recovery');

    // 4. COMPRESS PDF: Malformed/encrypted uploads + drag-and-drop -> instant valid recovery
    await page.goto('./compress-pdf/');
    for (const bad of [
      hostileMalwareCorpus[0], // 0-byte pdf
      hostileMalwareCorpus[3], // html as pdf
      hostileMalwareCorpus[5], // truncated pdf
      hostileMalwareCorpus[8], // locked pdf
      hostileMalwareCorpus[9], // .exe
    ]) {
      await page.getByTestId('standalone-pdf-input').setInputFiles(bad);
      await expect(page.getByTestId('export-error-alert')).toBeVisible({ timeout: 15_000 });
    }
    await page.getByTestId('standalone-pdf-input').setInputFiles({
      name: 'recovered-compress.pdf',
      mimeType: 'application/pdf',
      buffer: validPdfBuf,
    });
    await expect(page.getByTestId('export-error-alert')).toHaveCount(0, { timeout: 15_000 });
    await expect(page.getByTestId('compression-stats-card')).toBeVisible({ timeout: 20_000 });
    await assertChaosInvariants(page, monitor, 'compress-pdf recovery');

    // 5. UNLOCK PDF: Corrupt/0-byte/.zip rejected cleanly -> drag-and-drop locked PDF -> decrypts cleanly
    await page.goto('./unlock-pdf/');
    for (const bad of [
      hostileMalwareCorpus[0], // 0-byte pdf
      hostileMalwareCorpus[3], // html as pdf
      hostileMalwareCorpus[5], // truncated pdf
      hostileMalwareCorpus[10], // .zip
    ]) {
      await page.getByTestId('standalone-pdf-input').setInputFiles(bad);
      await expect(page.getByTestId('export-error-alert')).toBeVisible();
    }
    await dispatchSyntheticFileDrop(page.getByTestId('unlock-pdf-choose-pdf'), [
      { name: 'dropped-encrypted.pdf', mimeType: 'application/pdf', bytes: lockedPdfBuf },
    ]);
    await expect(page.getByTestId('export-error-alert')).toHaveCount(0);
    await expect(page.getByTestId('input-unlock-password')).toBeVisible();
    await page.getByTestId('input-unlock-password').fill('openpdf');
    const unlockDlPromise = page.waitForEvent('download');
    await page.getByTestId('btn-run-unlock').click();
    const unlockDl = await unlockDlPromise;
    expect((await readDownloadBytes(unlockDl)).subarray(0, 5).toString('ascii')).toBe('%PDF-');
    await assertChaosInvariants(page, monitor, 'unlock-pdf recovery');

    // 6. COMPARE PDF: Corrupt/0-byte/locked uploads & drops -> instant valid A/B diff recovery
    await page.goto('./compare-pdf/');
    await page.getByTestId('compare-input-a').setInputFiles(hostileMalwareCorpus[0]);
    await expect(page.getByTestId('export-error-alert')).toBeVisible();
    await dispatchSyntheticFileDrop(page.getByTestId('compare-dropzone-b'), [
      { name: 'locked-b.pdf', mimeType: 'application/pdf', bytes: lockedPdfBuf },
    ]);
    await expect(page.getByTestId('export-error-alert')).toBeVisible();

    await dispatchSyntheticFileDrop(page.getByTestId('compare-dropzone-a'), [
      { name: 'clean-a.pdf', mimeType: 'application/pdf', bytes: validPdfBuf },
    ]);
    await dispatchSyntheticFileDrop(page.getByTestId('compare-dropzone-b'), [
      { name: 'clean-b.pdf', mimeType: 'application/pdf', bytes: validPdfBufB },
    ]);
    await expect(page.getByTestId('compare-results-panel')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('export-error-alert')).toHaveCount(0);
    await assertChaosInvariants(page, monitor, 'compare-pdf recovery');
  });

  test('1B. All 4 visual canvas studios (Edit, Sign, Crop, Redact) reject corrupt/encrypted/non-PDF inputs & drag-and-drop cleanly and recover without refresh', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const monitor = await attachChaosMonitor(page);

    const validPdfBuf = await createValidTestPdfBuffer('Canvas Studio Recovery', 2);
    const lockedPdfBuf = Buffer.from(buildSampleLockedPdfBytes('openpdf'));

    const canvasStudios = ['edit-pdf', 'sign-pdf', 'crop-pdf', 'redact-pdf'] as const;

    for (const slug of canvasStudios) {
      if (slug === canvasStudios[0]) {
        await gotoInitialRoute(page, `./${slug}/`);
      } else {
        await page.goto(`./${slug}/`);
      }

      // 1. 0-byte PDF via file input
      await page.getByTestId('visual-file-input').setInputFiles({
        name: 'empty.pdf',
        mimeType: 'application/pdf',
        buffer: Buffer.alloc(0),
      });
      await expect(page.getByTestId('export-error-alert')).toContainText(/empty/i);
      await expect(page.getByTestId('visual-choose-pdf')).toBeVisible();

      // 2. HTML disguised as .pdf via drag-and-drop
      await dispatchSyntheticFileDrop(page.getByTestId('empty-dropzone'), [
        {
          name: '<img src=x onerror=window.__xss=1>.pdf',
          mimeType: 'application/pdf',
          bytes: Buffer.from('<html><script>window.__xss=1</script>Not a PDF</html>'),
        },
      ]);
      await expect(page.getByTestId('export-error-alert')).toBeVisible();
      await expect(page.getByTestId('visual-choose-pdf')).toBeVisible();

      // 3. Truncated PDF
      await page.getByTestId('visual-file-input').setInputFiles({
        name: 'truncated.pdf',
        mimeType: 'application/pdf',
        buffer: Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog'),
      });
      await expect(page.getByTestId('export-error-alert')).toContainText(/corrupt|damaged|decoded/i);

      // 4. Password-encrypted PDF dropped onto canvas studio
      await dispatchSyntheticFileDrop(page.getByTestId('empty-dropzone'), [
        {
          name: 'encrypted-board-packet.pdf',
          mimeType: 'application/pdf',
          bytes: lockedPdfBuf,
        },
      ]);
      await expect(page.getByTestId('export-error-alert')).toContainText(/password-protected|encrypted/i);

      // 5. Unsupported .exe binary
      await page.getByTestId('visual-file-input').setInputFiles({
        name: 'payload.exe',
        mimeType: 'application/octet-stream',
        buffer: Buffer.from([0x4d, 0x5a, 0x90, 0x00]),
      });
      await expect(page.getByTestId('export-error-alert')).toContainText(/not a supported format/i);

      // 6. Immediate clean recovery without browser refresh using hostile-filename valid PDF
      await dispatchSyntheticFileDrop(page.getByTestId('empty-dropzone'), [
        {
          name: '<svg onload=window.__xss=1>-valid.pdf',
          mimeType: 'application/pdf',
          bytes: validPdfBuf,
        },
      ]);
      await expect(page.getByTestId('visual-page-stage')).toBeVisible({ timeout: 20_000 });
      await expect(page.getByTestId('export-error-alert')).toHaveCount(0);

      await assertChaosInvariants(page, monitor, `${slug} malformed + recovery`);
    }
  });

  test('2. XSS, null-byte, RTL/CJK/Emoji Unicode, extreme numeric & 10,000-char fuzzing across all interactive controls (incl. HTML-to-PDF sandbox audit)', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const monitor = await attachChaosMonitor(page);

    const xssPayloads = [
      '<script>window.__xss=1</script>',
      '<svg onload=window.__xss=1>',
      '<svg/onload=window.__xss=1>',
      '<img src=x onerror=window.__xss=1>',
      'javascript:alert(1)',
    ];
    const unicodeNullPayload =
      'Null\u0000Byte • مرحبا بالعالم • שלום עולם • 日本語テスト • 🚀🔥🛡️';
    const extremeNumbers = ['-99999', '0', '999999', 'NaN', '1e308'];
    const long10k = 'OpenPDF_Fuzz_10K_'.repeat(600).slice(0, 10_000);
    expect(long10k.length).toBe(10_000);

    // 1. Hub Search Input
    await gotoInitialRoute(page, './');
    const hubSearch = page.getByTestId('hub-tool-search');
    for (const payload of [...xssPayloads, unicodeNullPayload, long10k]) {
      await hubSearch.fill(payload);
    }
    await hubSearch.fill('');
    await expect(page.getByTestId('hub-tools-grid').locator('a')).toHaveCount(
      OPENPDF_TOOL_SLUGS.length,
    );
    await assertChaosInvariants(page, monitor, 'hub search fuzzing');

    // 2. HTML to PDF Source Editor (Strict iframe sandbox + DOMParser/CSP XSS audit)
    await page.goto('./html-to-pdf/');
    const hostileHtmlDoc = [
      '<!doctype html><html><head><title><script>window.__xss=1</script>Fuzz Report</title></head><body>',
      ...xssPayloads,
      '<iframe srcdoc="<script>window.parent.__xss=1</script>"></iframe>',
      '<form action="javascript:window.__xss=1"><button>Submit</button></form>',
      '<a href="jav&#x09;ascript:window.__xss=1">JS Link</a>',
      '<p>Entities: &#0; &#999999999; &#xFFFFFFFF; &#55296;</p>',
      `<p>${unicodeNullPayload}</p>`,
      `<p>${long10k}</p>`,
      '</body></html>',
    ].join('\n');

    await page.getByTestId('textarea-html-source').fill(hostileHtmlDoc);

    const previewTab = page.getByTestId('html-tab-preview');
    if (await previewTab.isVisible()) {
      await previewTab.click();
    }
    const previewIframe = page.getByTestId('html-preview-iframe');
    await expect(previewIframe).toHaveAttribute('sandbox', '');
    const srcDocAttr = await previewIframe.getAttribute('srcdoc');
    expect(srcDocAttr).toBeTruthy();
    expect(srcDocAttr!).not.toContain('<script');
    expect(srcDocAttr!).not.toMatch(/onload\s*=/i);
    expect(srcDocAttr!).not.toMatch(/onerror\s*=/i);

    const htmlDlPromise = page.waitForEvent('download');
    const mobStandBtn = page.getByTestId('btn-mobile-standalone-export');
    if (await mobStandBtn.isVisible()) await mobStandBtn.click();
    else await page.getByTestId('btn-export-html-pdf').click();
    const htmlDl = await htmlDlPromise;
    expect((await readDownloadBytes(htmlDl)).subarray(0, 5).toString('ascii')).toBe('%PDF-');
    await assertChaosInvariants(page, monitor, 'html-to-pdf XSS & 10k export');

    // 3. Edit PDF Inline Text Editor & Font-Size Input
    await page.goto('./edit-pdf/');
    await page.getByTestId('visual-load-sample').click();
    const firstText = page.getByTestId('existing-pdf-text').first();
    await expect(firstText).toBeVisible();
    await firstText.scrollIntoViewIfNeeded();
    await firstText.click();

    const inlineEditor = page.getByTestId('inline-pdf-text-input');
    await expect(inlineEditor).toBeVisible();
    for (const payload of [xssPayloads.join(' '), unicodeNullPayload, long10k.slice(0, 2000)]) {
      await inlineEditor.fill(payload);
    }
    await inlineEditor.fill(`Safe Heading ${unicodeNullPayload}`);

    for (const numStr of extremeNumbers) {
      await page.getByTestId('contextual-font-size').click();
      const fsInput = page.getByTestId('contextual-font-size-input');
      await expect(fsInput).toBeVisible();
      await fsInput.fill(numStr);
      await fsInput.press('Enter');
      const label = await page.getByTestId('contextual-font-size').innerText();
      expect(label).toMatch(/^\d+(\.\d+)?pt$/);
      expect(label).not.toContain('NaN');
      expect(label).not.toContain('Infinity');
    }
    // Also fuzz 10,000-char string on added text box
    await page.keyboard.press('Escape');
    await page.getByTestId('edit-tool-text').click();
    const editStage = page.getByTestId('edit-pdf-page-stage');
    await editStage.scrollIntoViewIfNeeded();
    await editStage.click({ position: { x: 80, y: 180 } });
    await page.getByTestId('inline-added-text-input').fill(long10k);
    await page.keyboard.press('Escape');

    const editDlPromise = page.waitForEvent('download');
    const mobVisBtn = page.getByTestId('btn-mobile-visual-export');
    if (await mobVisBtn.isVisible()) await mobVisBtn.click();
    else await page.getByTestId('btn-export-edit-pdf').click();
    const editDl = await editDlPromise;
    expect((await readDownloadBytes(editDl)).subarray(0, 5).toString('ascii')).toBe('%PDF-');
    await assertChaosInvariants(page, monitor, 'edit-pdf text & font-size fuzzing');

    // 4. Sign PDF Typed Signature & Signer/Date Stamp
    await page.goto('./sign-pdf/');
    await page.getByTestId('visual-load-sample').click();
    await page.getByTestId('sig-tab-type').click();
    const typedSigInput = page.getByTestId('input-typed-signature');
    for (const payload of [...xssPayloads, unicodeNullPayload, long10k]) {
      await typedSigInput.fill(payload);
    }
    await page.getByTestId('input-signer-name').fill(`${xssPayloads[0]} ${unicodeNullPayload}`);
    await page.getByTestId('input-signer-date').fill(`${xssPayloads[1]} 999999`);
    await page.getByTestId('place-signature-on-page-btn').click();
    await page.getByTestId('place-date-stamp-btn').click();
    const signDlPromise = page.waitForEvent('download');
    if (await mobVisBtn.isVisible()) await mobVisBtn.click();
    else await page.getByTestId('btn-export-sign-pdf').click();
    expect((await readDownloadBytes(await signDlPromise)).subarray(0, 5).toString('ascii')).toBe(
      '%PDF-',
    );
    await assertChaosInvariants(page, monitor, 'sign-pdf typed & stamp fuzzing');

    // 5. Watermark Text / Opacity / Rotation & 6. Page Numbers Format / Start Number
    const samplePdf2 = await createValidTestPdfBuffer('Stamp Target', 3);
    await page.goto('./watermark-pdf/');
    await page.getByTestId('standalone-pdf-input').setInputFiles({
      name: 'stamp.pdf',
      mimeType: 'application/pdf',
      buffer: samplePdf2,
    });
    const wmText = page.getByTestId('input-watermark-text');
    for (const payload of [...xssPayloads, unicodeNullPayload, long10k]) {
      await wmText.fill(payload);
    }
    for (const extreme of extremeNumbers) {
      await page.getByTestId('input-watermark-opacity').evaluate((el, v) => {
        (el as HTMLInputElement).value = v;
        el.dispatchEvent(new Event('change', { bubbles: true }));
      }, extreme);
      await page.getByTestId('input-watermark-angle').evaluate((el, v) => {
        (el as HTMLInputElement).value = v;
        el.dispatchEvent(new Event('change', { bubbles: true }));
      }, extreme);
    }
    const wmDlPromise = page.waitForEvent('download');
    await page.getByTestId('btn-export-watermark-pdf').click();
    expect((await readDownloadBytes(await wmDlPromise)).subarray(0, 5).toString('ascii')).toBe(
      '%PDF-',
    );
    await assertChaosInvariants(page, monitor, 'watermark-pdf fuzzing');

    await page.goto('./page-numbers/');
    await page.getByTestId('standalone-pdf-input').setInputFiles({
      name: 'numbers.pdf',
      mimeType: 'application/pdf',
      buffer: samplePdf2,
    });
    for (const fmt of ['numeric', 'roman-upper', 'page-x-of-n'] as const) {
      await page.getByTestId('select-pagenum-format').selectOption(fmt);
      for (const numVal of extremeNumbers) {
        await page.getByTestId('input-pagenum-start').evaluate((el, v) => {
          const inp = el as HTMLInputElement;
          const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
          setter?.call(inp, v);
          inp.dispatchEvent(new Event('input', { bubbles: true }));
        }, numVal);
        await page.getByTestId('input-pagenum-first-number').evaluate((el, v) => {
          const inp = el as HTMLInputElement;
          const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
          setter?.call(inp, v);
          inp.dispatchEvent(new Event('input', { bubbles: true }));
        }, numVal);
        await page.getByTestId('input-pagenum-font-size').evaluate((el, v) => {
          const inp = el as HTMLInputElement;
          const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
          setter?.call(inp, v);
          inp.dispatchEvent(new Event('input', { bubbles: true }));
        }, numVal);
        await page.getByTestId('input-pagenum-margin').evaluate((el, v) => {
          const inp = el as HTMLInputElement;
          const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
          setter?.call(inp, v);
          inp.dispatchEvent(new Event('input', { bubbles: true }));
        }, numVal);
      }
    }
    const pageNumText = await page.locator('main').innerText();
    expect(pageNumText).not.toContain('NaN');
    expect(pageNumText).not.toContain('Infinity');
    const pnDlPromise = page.waitForEvent('download');
    await page.getByTestId('btn-export-page-numbers').click();
    expect((await readDownloadBytes(await pnDlPromise)).subarray(0, 5).toString('ascii')).toBe(
      '%PDF-',
    );
    await assertChaosInvariants(page, monitor, 'page-numbers fuzzing');

    // 7. Split PDF Range Input
    await page.goto('./split-pdf/');
    await page.getByTestId('studio-file-input').setInputFiles({
      name: 'split-target.pdf',
      mimeType: 'application/pdf',
      buffer: samplePdf2,
    });
    const isMobile = (page.viewportSize()?.width ?? 1440) < 1024;
    if (isMobile) {
      await page.getByTestId('mobile-options-trigger').click();
    }
    const splitRangeInput = page.getByTestId(isMobile ? 'mobile-split-range' : 'desktop-split-range');
    for (const badRange of [...xssPayloads, unicodeNullPayload, ...extremeNumbers, '3-1', '1,,2', long10k]) {
      await splitRangeInput.fill(badRange);
    }
    await splitRangeInput.fill('1-2');
    if (isMobile) {
      await page.getByTestId('mobile-options-close').click();
    }
    const splitDlPromise = page.waitForEvent('download');
    if (isMobile) await page.getByTestId('mobile-export-button').click();
    else await page.getByTestId('desktop-export-button').click();
    expect((await readDownloadBytes(await splitDlPromise)).subarray(0, 5).toString('ascii')).toBe(
      '%PDF-',
    );
    await assertChaosInvariants(page, monitor, 'split-pdf range fuzzing');

    // 8. Unlock PDF Password Field
    await page.goto('./unlock-pdf/');
    await page.getByTestId('unlock-load-locked-sample').click();
    const pwdInput = page.getByTestId('input-unlock-password');
    await expect(pwdInput).toBeVisible();
    for (const badPwd of [xssPayloads[0], unicodeNullPayload, 'NaN', long10k]) {
      await pwdInput.fill(badPwd);
      await page.getByTestId('btn-run-unlock').click();
      await expect(page.getByTestId('unlock-error-msg')).toBeVisible();
    }
    await pwdInput.fill('openpdf');
    const finalUnlockDl = page.waitForEvent('download');
    await page.getByTestId('btn-run-unlock').click();
    expect((await readDownloadBytes(await finalUnlockDl)).subarray(0, 5).toString('ascii')).toBe(
      '%PDF-',
    );
    await assertChaosInvariants(page, monitor, 'unlock-pdf password fuzzing');
  });

  test('3A. Race conditions: rapid multi-click Export, in-flight PDF render route-jumping, 50x Undo/Redo spam, wild out-of-bounds drags & viewport resize thrashing', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const monitor = await attachChaosMonitor(page);

    // 1. Rapid SPA route jumping (Hub -> Edit PDF -> Sign PDF -> Merge PDF -> Back -> Forward)
    //    while sample/PDF rendering & inspection are still in flight!
    await gotoInitialRoute(page, './');
    await expect(page.getByTestId('brand-title')).toHaveText('OpenPDF');

    await page.getByTestId('tool-card-edit-pdf').click();
    await page.getByTestId('visual-load-sample').click();
    // Immediately jump to Sign PDF via canvas switcher while Edit PDF render/inspection is in flight!
    await page.getByTestId('switcher-tool-sign-pdf').click();
    // Immediately jump to Merge PDF via Quick Tool Switcher while Sign PDF render is in flight!
    await page.getByTestId('btn-quick-tool-switcher').click();
    await page.getByTestId('modal-switcher-tool-merge-pdf').or(page.getByTestId('switcher-tool-merge-pdf')).first().click();
    await page.goBack();
    await page.goBack();
    await page.goBack();
    await page.goForward();
    await page.goForward();
    await page.goForward();
    await expect(page.getByTestId('brand-title')).toHaveText('OpenPDF');
    await assertChaosInvariants(page, monitor, 'in-flight SPA route jumping');

    // 2. Rapid-fire Export button clicking while job is running (mutex deduplication)
    await page.goto('./merge-pdf/');
    await page.getByTestId('load-sample-cta').click();
    await expect(page.getByTestId('workspace-page-count')).toContainText('4 Pages');

    let downloadCount = 0;
    const onDl = () => {
      downloadCount += 1;
    };
    page.on('download', onDl);
    const firstDlPromise = page.waitForEvent('download');
    await page.evaluate(() => {
      const btn = document.querySelector<HTMLButtonElement>('[data-agent-action="export"]:not([disabled])') ??
        Array.from(document.querySelectorAll<HTMLButtonElement>('[data-agent-action="export"]')).find(
          (el) => el.offsetParent !== null,
        );
      if (btn) {
        for (let i = 0; i < 6; i++) btn.click();
      }
    });
    await firstDlPromise;
    await page.waitForTimeout(150);
    page.off('download', onDl);
    expect(downloadCount).toBe(1);
    await assertChaosInvariants(page, monitor, 'rapid export deduplication');

    // 3. Edit PDF: 50x Undo/Redo spam, Delete/Backspace/Escape/Enter with & without selection,
    //    wild out-of-bounds drags (-500,-500 -> 5000,5000), zero-distance clicks & viewport resize thrashing
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('./edit-pdf/');
    await page.getByTestId('visual-load-sample').click();
    const editStage = page.getByTestId('edit-pdf-page-stage');
    await expect(editStage).toBeVisible();
    await expect(page.getByTestId('existing-pdf-text').first()).toBeVisible();

    // Keyboard presses WITHOUT selection
    for (const key of ['Delete', 'Backspace', 'Escape', 'Enter']) {
      await page.keyboard.press(key);
    }

    // Zero-distance click & wild out-of-bounds shape/ink drags
    await page.getByTestId('edit-tool-shapes').click();
    await page.getByTestId('edit-tool-rect').click();

    // Zero-distance click directly on stage creates default rect cleanly
    await editStage.click({ position: { x: 120, y: 120 } });
    await expect(page.getByTestId('added-shape-rect').first()).toBeVisible();

    // Wild out-of-bounds drag from inside stage to (-500, -500) -> (5000, 5000)
    await page.getByTestId('edit-tool-pen').click();
    await editStage.scrollIntoViewIfNeeded();
    const stageBox = (await editStage.boundingBox())!;
    await page.mouse.move(stageBox.x + 100, stageBox.y + 100);
    await page.mouse.down();
    await page.mouse.move(-500, -500, { steps: 4 });
    await page.mouse.move(5000, 5000, { steps: 4 });
    await page.mouse.up();

    // Drag an existing text item wildly beyond boundaries
    await page.getByTestId('edit-tool-select').click();
    const txtItem = page.getByTestId('existing-pdf-text').first();
    await txtItem.scrollIntoViewIfNeeded();
    const txtBox = (await txtItem.boundingBox())!;
    await page.mouse.move(txtBox.x + 10, txtBox.y + 8);
    await page.mouse.down();
    await page.mouse.move(-500, -500, { steps: 3 });
    await page.mouse.move(5000, 5000, { steps: 3 });
    await page.mouse.up();

    // Keyboard presses WITH selection
    await txtItem.click();
    await page.keyboard.press('Escape');
    await page.getByTestId('added-shape-rect').first().click({ force: true });
    await page.keyboard.press('Delete');

    // Spam Undo 50x and Redo 50x rapidly
    await page.evaluate(() => {
      const undoBtn = document.querySelector<HTMLButtonElement>('[data-testid="edit-undo-btn"]');
      const redoBtn = document.querySelector<HTMLButtonElement>('[data-testid="edit-redo-btn"]');
      for (let i = 0; i < 50; i++) {
        undoBtn?.click();
        window.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }),
        );
      }
      for (let i = 0; i < 50; i++) {
        redoBtn?.click();
        window.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'y', ctrlKey: true, bubbles: true }),
        );
      }
    });

    // Viewport resize thrashing mid-edit in Edit PDF (1440x900 <-> 320x568)
    for (const vp of [
      { width: 320, height: 568 },
      { width: 1440, height: 900 },
      { width: 320, height: 568 },
      { width: 1440, height: 900 },
    ]) {
      await page.setViewportSize(vp);
    }

    const editExportDl = page.waitForEvent('download');
    await page.getByTestId('btn-export-edit-pdf').click();
    expect((await readDownloadBytes(await editExportDl)).subarray(0, 5).toString('ascii')).toBe(
      '%PDF-',
    );
    await assertChaosInvariants(page, monitor, 'edit-pdf race & out-of-bounds chaos');

    // 4. Sign PDF out-of-bounds signature drag + resize thrashing (1440x900 <-> 320x568)
    await page.goto('./sign-pdf/');
    await page.getByTestId('visual-load-sample').click();
    await page.getByTestId('sig-tab-type').click();
    await page.getByTestId('input-typed-signature').fill('Chaos Signer');
    await page.getByTestId('place-signature-on-page-btn').click();

    const placedSig = page
      .locator('[data-testid="signature-placement-box"][data-placed-signature="true"]')
      .first();
    await expect(placedSig).toBeVisible();
    await placedSig.scrollIntoViewIfNeeded();
    const sigBox = (await placedSig.boundingBox())!;
    await page.mouse.move(sigBox.x + sigBox.width / 2, sigBox.y + sigBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(-500, -500, { steps: 3 });
    await page.mouse.move(5000, 5000, { steps: 3 });
    await page.mouse.up();

    await page.setViewportSize({ width: 320, height: 568 });
    await expect(page.getByTestId('btn-mobile-visual-export')).toBeVisible();
    await page.setViewportSize({ width: 1440, height: 900 });

    const signExportDl = page.waitForEvent('download');
    await page.getByTestId('btn-export-sign-pdf').click();
    expect((await readDownloadBytes(await signExportDl)).subarray(0, 5).toString('ascii')).toBe(
      '%PDF-',
    );
    await assertChaosInvariants(page, monitor, 'sign-pdf out-of-bounds & resize chaos');
  });

  test(`3B. Seeded deterministic UI Monkey fuzzer (seed = ${MONKEY_SEED}, ${MONKEY_ACTION_COUNT} actions) keeps #root mounted with zero errors`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const monitor = await attachChaosMonitor(page);

    // Prevent native OS file picker popups during random button monkey clicks while keeping file inputs operable
    await page.addInitScript(() => {
      const origClick = HTMLInputElement.prototype.click;
      HTMLInputElement.prototype.click = function patchedInputClick(this: HTMLInputElement) {
        if (this.type === 'file') {
          return;
        }
        return origClick.call(this);
      };
    });

    const rng = createMulberry32(MONKEY_SEED);
    const fuzzStrings = [
      '<script>window.__xss=1</script>',
      '<svg/onload=window.__xss=1>',
      'javascript:alert(1)',
      '1-3, 5',
      '-99999',
      '0',
      '999999',
      'NaN',
      '1e308',
      'مرحبا שלום 日本語 🚀',
      'CONFIDENTIAL\u0000DRAFT',
      'openpdf',
      '',
    ];
    const keyPool = ['Escape', 'Delete', 'Backspace', 'Enter', 'Control+z', 'Control+y'];

    await gotoInitialRoute(page, './');
    await expect(page.getByTestId('brand-title')).toHaveText('OpenPDF');

    for (let step = 0; step < MONKEY_ACTION_COUNT; step++) {
      const roll = rng();

      if (roll < 0.16) {
        // Deterministic SPA route jump across all 17 canonical tool slugs, Hub & history Back/Forward
        const pickIdx = Math.floor(rng() * (OPENPDF_TOOL_SLUGS.length + 2));
        if (pickIdx === OPENPDF_TOOL_SLUGS.length) {
          await page.evaluate(() => window.openpdf?.openTool(null));
        } else if (pickIdx === OPENPDF_TOOL_SLUGS.length + 1) {
          await page.evaluate(() => window.history.back());
        } else {
          const slug = OPENPDF_TOOL_SLUGS[pickIdx];
          await page.evaluate((s) => window.openpdf?.openTool(s), slug);
        }
      } else if (roll < 0.24) {
        // Theme toggle
        const toggle = page.getByTestId('theme-toggle');
        if (await toggle.isVisible()) {
          await toggle.click({ timeout: 2000 }).catch(() => {});
        }
      } else if (roll < 0.56) {
        // Deterministic random visible button click (skipping camera getUserMedia & download triggers to stay fast)
        const pickSeed = rng();
        await page.evaluate((r) => {
          const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>('button:not([disabled])')).filter(
            (b) => {
              if (b.offsetParent === null) return false;
              const txt = (b.textContent ?? '').toLowerCase();
              if (txt.includes('live camera')) return false;
              if (b.getAttribute('data-agent-action') === 'export') return false;
              if (b.getAttribute('data-testid') === 'export-download-again') return false;
              return true;
            },
          );
          if (buttons.length > 0) {
            const target = buttons[Math.floor(r * buttons.length)];
            target.click();
          }
        }, pickSeed);
      } else if (roll < 0.80) {
        // Deterministic random text / number input fuzzing
        const strChoice = fuzzStrings[Math.floor(rng() * fuzzStrings.length)];
        const inputSeed = rng();
        await page.evaluate(
          ({ r, val }) => {
            const fields = Array.from(
              document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
                'input[type="text"], input[type="search"], input[type="password"], input[type="number"], textarea',
              ),
            ).filter((el) => !el.disabled && el.offsetParent !== null);
            if (fields.length === 0) return;
            const target = fields[Math.floor(r * fields.length)];
            const proto =
              target instanceof HTMLTextAreaElement
                ? HTMLTextAreaElement.prototype
                : HTMLInputElement.prototype;
            const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
            setter?.call(target, val);
            target.dispatchEvent(new Event('input', { bubbles: true }));
            target.dispatchEvent(new Event('change', { bubbles: true }));
          },
          { r: inputSeed, val: strChoice },
        );
      } else if (roll < 0.92) {
        // Deterministic random range slider / select mutation
        const sliderSeed = rng();
        const pct = Math.floor(rng() * 120) - 10;
        await page.evaluate(
          ({ r, v }) => {
            const controls = Array.from(
              document.querySelectorAll<HTMLInputElement | HTMLSelectElement>(
                'input[type="range"], select',
              ),
            ).filter((el) => !el.disabled && el.offsetParent !== null);
            if (controls.length === 0) return;
            const el = controls[Math.floor(r * controls.length)];
            if (el instanceof HTMLSelectElement && el.options.length > 0) {
              el.selectedIndex = Math.abs(v) % el.options.length;
              el.dispatchEvent(new Event('change', { bubbles: true }));
            } else if (el instanceof HTMLInputElement) {
              const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
              setter?.call(el, String(v));
              el.dispatchEvent(new Event('input', { bubbles: true }));
              el.dispatchEvent(new Event('change', { bubbles: true }));
            }
          },
          { r: sliderSeed, v: pct },
        );
      } else {
        // Random keyboard shortcut / navigation key
        const key = keyPool[Math.floor(rng() * keyPool.length)];
        await page.keyboard.press(key).catch(() => {});
      }

      if (step % 20 === 0 || step === MONKEY_ACTION_COUNT - 1) {
        await assertChaosInvariants(page, monitor, `monkey step ${step + 1}/${MONKEY_ACTION_COUNT}`);
      }
    }

    await assertChaosInvariants(page, monitor, 'monkey final state');
  });

  test('4. Browser-scoped offline chaos resilience (context.setOffline(true)) survives malformed uploads, XSS HTML preview & valid PDF recovery without network', async ({
    page,
    context,
    browserName,
  }) => {
    test.skip(
      browserName !== 'chromium',
      'Playwright context.setOffline + Service Worker offline navigation is verified in Chromium',
    );

    const monitor = await attachChaosMonitor(page);
    const validPdfBuf = await createValidTestPdfBuffer('Offline Chaos Recovery', 1);

    await gotoInitialRoute(page, './');
    await expect(page.getByTestId('brand-title')).toHaveText('OpenPDF');

    await page.evaluate(async () => {
      if ('serviceWorker' in navigator) {
        await navigator.serviceWorker.ready;
        if (!navigator.serviceWorker.controller) {
          await new Promise<void>((resolve) => {
            navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), {
              once: true,
            });
          });
        }
      }
    });

    try {
      await context.setOffline(true);
      await expect(page.getByTestId('offline-mode-pill')).toBeVisible();

      // Navigate offline to Edit PDF, feed corrupt 0-byte & plain-text PDFs, then recover cleanly
      await page.goto('./edit-pdf/', { waitUntil: 'domcontentloaded' });
      await page.getByTestId('visual-file-input').setInputFiles({
        name: 'offline-empty.pdf',
        mimeType: 'application/pdf',
        buffer: Buffer.alloc(0),
      });
      await expect(page.getByTestId('export-error-alert')).toContainText(/empty/i);

      await page.getByTestId('visual-file-input').setInputFiles({
        name: 'offline-recovered.pdf',
        mimeType: 'application/pdf',
        buffer: validPdfBuf,
      });
      await expect(page.getByTestId('visual-page-stage')).toBeVisible({ timeout: 20_000 });
      await expect(page.getByTestId('export-error-alert')).toHaveCount(0);

      // Navigate offline to HTML to PDF and verify XSS payload never executes offline
      await page.goto('./html-to-pdf/', { waitUntil: 'domcontentloaded' });
      await page
        .getByTestId('textarea-html-source')
        .fill('<h1>Offline Safe</h1><script>window.__xss=1</script><img src=x onerror=window.__xss=1>');
      const dlPromise = page.waitForEvent('download');
      await page.getByTestId('btn-export-html-pdf').click();
      expect((await readDownloadBytes(await dlPromise)).subarray(0, 5).toString('ascii')).toBe(
        '%PDF-',
      );

      await assertChaosInvariants(page, monitor, 'offline chaos resilience');
    } finally {
      await context.setOffline(false);
    }
  });
});
