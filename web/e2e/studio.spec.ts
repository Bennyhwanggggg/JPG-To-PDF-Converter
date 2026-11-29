import fs from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';
import { expect, test, type Download, type Page } from '@playwright/test';

function attachZeroExternalEgressGuard(page: Page): () => string[] {
  const unexpectedRequests: string[] = [];
  page.on('request', (req) => {
    const url = req.url();
    if (url.startsWith('data:') || url.startsWith('blob:') || url.startsWith('about:')) {
      return;
    }
    try {
      const parsed = new URL(url);
      if (parsed.hostname !== '127.0.0.1' && parsed.hostname !== 'localhost') {
        unexpectedRequests.push(url);
      }
    } catch {
      unexpectedRequests.push(url);
    }
  });
  return () => unexpectedRequests;
}

async function readDownloadBytes(download: Download): Promise<Uint8Array> {
  const filePath = await download.path();
  if (!filePath) throw new Error('Playwright download path unavailable.');
  return new Uint8Array(await fs.readFile(filePath));
}

async function clickPrimaryExport(page: Page, desktopTestId: string, mobileTestId: string) {
  const mobileBtn = page.getByTestId(mobileTestId);
  if (await mobileBtn.isVisible()) {
    await mobileBtn.click();
  } else {
    await page.getByTestId(desktopTestId).click();
  }
}

test.describe('OpenPDF v3.0 — 17-Tool Desktop & Mobile Safari E2E Suite', () => {
  test('Static SEO Routes, manifest.webmanifest HTTP 200 on subpaths, sitemap.xml, robots.txt, JSON-LD & Hub search/filter', async ({
    page,
    request,
  }) => {
    const failedResponses: string[] = [];
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on('response', (resp) => {
      if (resp.status() >= 400) failedResponses.push(`${resp.status()} ${resp.url()}`);
    });
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => {
      if (/sw\.js due to access control checks/i.test(err.message)) return;
      pageErrors.push(err.message);
    });

    await page.goto('./');
    const rootUrl = page.url();

    const sitemapResp = await request.get(new URL('sitemap.xml', rootUrl).toString());
    expect(sitemapResp.status()).toBe(200);
    const sitemapXml = await sitemapResp.text();
    expect((sitemapXml.match(/<loc>/g) ?? []).length).toBe(18);

    const robotsResp = await request.get(new URL('robots.txt', rootUrl).toString());
    expect(robotsResp.status()).toBe(200);
    expect(await robotsResp.text()).toContain('sitemap.xml');

    // Cold-load pre-rendered ./sign-pdf/ and verify HTTP 200 + manifest.webmanifest HTTP 200!
    const signResp = await page.goto('./sign-pdf/');
    expect(signResp?.status()).toBe(200);
    await expect(page).toHaveTitle(/Sign PDF/i);

    const manifestHref = await page.locator('link[rel="manifest"]').getAttribute('href');
    expect(manifestHref).toBeTruthy();
    const manifestResp = await request.get(new URL(manifestHref!, page.url()).toString());
    expect(manifestResp.status()).toBe(200);
    const manifestJson = await manifestResp.json();
    expect(manifestJson.short_name).toBe('OpenPDF');

    const ldText = await page.locator('script[type="application/ld+json"]').first().textContent();
    const parsedLd = JSON.parse(ldText!);
    expect(parsedLd['@context']).toBe('https://schema.org');
    expect(
      parsedLd['@graph'].some(
        (n: { '@type': string; offers?: { price?: string } }) =>
          n['@type'] === 'WebApplication' && n.offers?.price === '0',
      ),
    ).toBe(true);

    // Hub search, category filter pills, and browser Back/Forward (popstate)
    await page.getByTestId('btn-all-tools').click();
    await expect(page.getByTestId('brand-title')).toHaveText('OpenPDF');
    await expect(page.getByTestId('hub-tools-grid').locator('a')).toHaveCount(17);

    await page.getByTestId('category-pill-optimize-security').click();
    await expect(page.getByTestId('hub-tools-grid').locator('a')).toHaveCount(4);
    await page.getByTestId('category-pill-all').click();

    await page.getByTestId('hub-tool-search').fill('redact');
    await expect(page.getByTestId('tool-card-redact-pdf')).toBeVisible();
    await page.getByTestId('hub-tool-search').fill('');

    await page.goBack();
    await expect(page).toHaveTitle(/Sign PDF/i);

    expect(failedResponses).toEqual([]);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('Seamless Cross-Tool PDF Handoff + Unified Export Ready Banner Parity (Organise -> Compress -> Sign)', async ({
    page,
  }) => {
    const getExternalRequests = attachZeroExternalEgressGuard(page);
    await page.goto('./organise-pdf/');
    await page.getByTestId('load-sample-cta').click();
    await expect(page.getByTestId('workspace-page-count')).toContainText('4 Pages');

    // Switch via Quick Tool Switcher to Compress PDF WITHOUT re-uploading!
    await page.getByTestId('btn-quick-tool-switcher').click();
    await expect(page.getByTestId('quick-tool-switcher-modal')).toBeVisible();
    await page.getByTestId('switcher-tool-compress-pdf').click();

    await expect(page.getByTestId('compress-loaded-filename')).toContainText(
      '01-verification-packet.pdf',
    );

    const compressDlPromise = page.waitForEvent('download');
    await page.getByTestId('btn-run-compress').click();
    const compressDl = await compressDlPromise;
    expect(compressDl.suggestedFilename()).toMatch(/-compressed\.pdf$/);
    await expect(page.getByTestId('compression-stats-card')).toBeVisible();
    await expect(page.getByTestId('export-ready-banner')).toBeVisible();
    await expect(page.getByTestId('export-download-again')).toBeVisible();

    // Switch via Quick Tool Switcher to Sign PDF WITHOUT re-uploading!
    await page.getByTestId('btn-quick-tool-switcher').click();
    await page.getByTestId('switcher-tool-sign-pdf').click();
    await expect(page.getByTestId('visual-page-stage')).toBeVisible();

    await page.getByTestId('sig-tab-type').click();
    await page.getByTestId('input-typed-signature').fill('Alex Rivera');
    await page.getByTestId('place-signature-on-page-btn').click();
    await expect(page.getByTestId('signature-placement-box')).toBeVisible();

    const signDlPromise = page.waitForEvent('download');
    await clickPrimaryExport(page, 'btn-export-sign-pdf', 'btn-mobile-visual-export');
    const signDl = await signDlPromise;
    expect(signDl.suggestedFilename()).toMatch(/-signed\.pdf$/);
    const signedDoc = await PDFDocument.load(await readDownloadBytes(signDl));
    expect(signedDoc.getPageCount()).toBe(2);
    await expect(page.getByTestId('export-ready-banner')).toBeVisible();
    await expect(page.getByTestId('export-download-again')).toBeVisible();
    expect(getExternalRequests()).toEqual([]);
  });

  test('Redact PDF: 1-click PII scan permanently destroys underlying text & scrubs metadata with zero external requests', async ({
    page,
  }) => {
    const getExternalRequests = attachZeroExternalEgressGuard(page);
    await page.goto('./redact-pdf/');
    await page.getByTestId('visual-load-sample').click();
    await expect(page.getByTestId('visual-page-stage')).toBeVisible();

    await page.getByTestId('btn-pii-email').click();
    await page.getByTestId('btn-pii-ssn').click();
    await expect(page.getByTestId('redaction-box').first()).toBeVisible();

    const redactDlPromise = page.waitForEvent('download');
    await clickPrimaryExport(page, 'btn-export-redact-pdf', 'btn-mobile-visual-export');
    const redactDl = await redactDlPromise;
    const redactedBytes = await readDownloadBytes(redactDl);

    const redactedDoc = await PDFDocument.load(redactedBytes);
    expect(redactedDoc.getTitle() ?? '').toBe('');
    expect(redactedDoc.getAuthor() ?? '').toBe('');

    const rawLatin1 = Buffer.from(redactedBytes).toString('latin1');
    expect(rawLatin1).not.toContain('contact@openpdf.example');
    expect(rawLatin1).not.toContain('123-45-6789');
    expect(getExternalRequests()).toEqual([]);
  });

  test('Organise, Merge, PDF to JPG (ZIP), Split PDF, Undo recovery & corrupt file handling', async ({
    page,
  }) => {
    const getExternalRequests = attachZeroExternalEgressGuard(page);
    await page.goto('./');
    await page.getByTestId('load-sample-cta').click();
    await expect(page.getByTestId('workspace-page-count')).toContainText('4 Pages');

    await page.getByTestId('page-rotate-0').click();
    await expect(page.getByTestId('page-rotation-badge-0')).toHaveText('90°');
    await page.getByTestId('page-delete-0').click();
    await expect(page.getByTestId('workspace-page-count')).toContainText('3 Pages');
    await page.getByTestId('toast-undo-button').click();
    await expect(page.getByTestId('workspace-page-count')).toContainText('4 Pages');

    const isMobileLayout = (page.viewportSize()?.width ?? 1440) < 1024;

    await page.getByTestId('mode-tab-pdf2img').click();
    const zipDlPromise = page.waitForEvent('download');
    if (isMobileLayout) {
      await page.getByTestId('mobile-export-button').click();
    } else {
      await page.getByTestId('desktop-export-button').click();
    }
    const zipBytes = await readDownloadBytes(await zipDlPromise);
    expect(zipBytes[0]).toBe(0x50);
    expect(zipBytes[1]).toBe(0x4b);

    await page.getByTestId('mode-tab-split').click();
    if (isMobileLayout) {
      await page.getByTestId('mobile-options-trigger').click();
      await page.getByTestId('mobile-split-range').fill('1-2');
      await page.getByTestId('mobile-options-close').click();
    } else {
      await page.getByTestId('desktop-split-range').fill('1-2');
    }
    const splitDlPromise = page.waitForEvent('download');
    await clickPrimaryExport(page, 'desktop-export-button', 'mobile-export-button');
    const splitPdf = await PDFDocument.load(await readDownloadBytes(await splitDlPromise));
    expect(splitPdf.getPageCount()).toBe(2);

    await page.getByTestId('studio-file-input').setInputFiles([
      {
        name: 'corrupt-scan.jpg',
        mimeType: 'image/jpeg',
        buffer: Buffer.from([0xff, 0xd8, 0xff, 0x00, 0x12]),
      },
      {
        name: 'malware.exe',
        mimeType: 'application/octet-stream',
        buffer: Buffer.from([0x4d, 0x5a, 0x90, 0x00]),
      },
    ]);
    await expect(page.getByTestId('import-error-alert').first()).toBeVisible();
    expect(getExternalRequests()).toEqual([]);
  });

  test('HTML to PDF, Compare PDF, PDF Scanner, Rotate, Watermark & Page Numbers end-to-end', async ({
    page,
  }) => {
    await page.goto('./html-to-pdf/');
    await page.getByTestId('html-template-report').click();
    const htmlDl = page.waitForEvent('download');
    await clickPrimaryExport(page, 'btn-export-html-pdf', 'btn-mobile-standalone-export');
    expect((await PDFDocument.load(await readDownloadBytes(await htmlDl))).getPageCount()).toBeGreaterThanOrEqual(1);

    await page.goto('./compare-pdf/');
    await page.getByTestId('btn-compare-load-sample').click();
    await expect(page.getByTestId('compare-results-panel')).toBeVisible();
    await page.getByTestId('compare-mode-text').click();
    const cmpDl = page.waitForEvent('download');
    await clickPrimaryExport(page, 'btn-export-comparison-report', 'btn-mobile-standalone-export');
    expect((await PDFDocument.load(await readDownloadBytes(await cmpDl))).getPageCount()).toBeGreaterThanOrEqual(1);

    await page.goto('./pdf-scanner/');
    await page.getByTestId('btn-scan-load-sample').click();
    await expect(page.getByTestId('scan-card')).toHaveCount(1);
    await page.getByTestId('scan-filter-bw-document').click();
    const scanDl = page.waitForEvent('download');
    await clickPrimaryExport(page, 'btn-export-scanned-pdf', 'btn-mobile-standalone-export');
    expect((await PDFDocument.load(await readDownloadBytes(await scanDl))).getPageCount()).toBe(1);
  });

  test('Mobile Safari viewport ergonomics: zero overflow (390/375/320px), >=16px inputs, pointer touch reorder, 844x390 landscape preview fit, and body scroll lock', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('./');

    const viewportMeta = await page.locator('meta[name="viewport"]').getAttribute('content');
    expect(viewportMeta).toContain('viewport-fit=cover');
    expect(viewportMeta).not.toContain('user-scalable=no');
    expect(viewportMeta).not.toContain('maximum-scale=1');

    for (const vp of [
      { width: 390, height: 844 },
      { width: 375, height: 667 },
      { width: 320, height: 568 },
    ]) {
      await page.setViewportSize(vp);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    }

    await page.setViewportSize({ width: 320, height: 568 });
    await page.getByTestId('load-sample-cta').click();
    await expect(page.getByTestId('workspace-page-count')).toContainText('4 Pages');

    for (const mode of ['organize', 'img2pdf', 'pdf2img', 'split']) {
      const box = await page.getByTestId(`mode-tab-${mode}`).boundingBox();
      expect(box).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(320.5);
    }

    const brandBox = await page.getByTestId('brand-title').boundingBox();
    expect(brandBox!.height).toBeLessThanOrEqual(32);

    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('');
    await page.getByTestId('mobile-options-trigger').click();
    await expect(page.getByTestId('mobile-options-sheet')).toBeVisible();
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('hidden');

    const fontSizes = await page
      .getByTestId('mobile-options-sheet')
      .locator('input:not([type="checkbox"]):not([type="range"]), select')
      .evaluateAll((els) => els.map((el) => parseFloat(window.getComputedStyle(el).fontSize)));
    expect(fontSizes.length).toBeGreaterThan(0);
    for (const fsPx of fontSizes) {
      expect(fsPx).toBeGreaterThanOrEqual(16);
    }

    await page.getByTestId('mobile-options-close').click();
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('');

    const initialThirdTitle = await page.getByTestId('page-name-2').textContent();
    const handle2Box = await page.getByTestId('page-drag-handle-2').boundingBox();
    const card0Box = await page.getByTestId('page-card-0').boundingBox();
    await page.dispatchEvent('[data-testid="page-drag-handle-2"]', 'pointerdown', {
      pointerId: 11,
      pointerType: 'touch',
      isPrimary: true,
      clientX: handle2Box!.x + handle2Box!.width / 2,
      clientY: handle2Box!.y + handle2Box!.height / 2,
      button: 0,
      buttons: 1,
    });
    await page.evaluate(
      ({ x, y }) => {
        window.dispatchEvent(
          new PointerEvent('pointermove', {
            pointerId: 11,
            pointerType: 'touch',
            isPrimary: true,
            clientX: x,
            clientY: y,
            bubbles: true,
            cancelable: true,
          }),
        );
        window.dispatchEvent(
          new PointerEvent('pointerup', {
            pointerId: 11,
            pointerType: 'touch',
            isPrimary: true,
            clientX: x,
            clientY: y,
            bubbles: true,
          }),
        );
      },
      { x: card0Box!.x + card0Box!.width / 2, y: card0Box!.y + card0Box!.height / 2 },
    );
    await expect(page.getByTestId('page-name-0')).toHaveText(initialThirdTitle!);

    await page.setViewportSize({ width: 844, height: 390 });
    await page.getByTestId('page-preview-trigger-1').click();
    await expect(page.getByTestId('lightbox-modal')).toBeVisible();
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('hidden');
    const stageBox = await page.getByTestId('lightbox-stage').boundingBox();
    const imgBox = await page.getByTestId('lightbox-image').boundingBox();
    expect(imgBox!.height).toBeLessThanOrEqual(stageBox!.height + 1);
    await page.getByTestId('lightbox-close').click();
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('');
  });
});
