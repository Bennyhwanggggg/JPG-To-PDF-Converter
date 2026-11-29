import fs from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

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

test.describe('OpenPDF v3.4 — Clean Zero-Footer Studio & 17-Tool E2E Suite', () => {
  test('imports sample files, rotates page, configures options, exports valid PDF, enforces zero network egress & zero footer', async ({
    page,
  }) => {
    const getExternalRequests = attachZeroExternalEgressGuard(page);
    await page.goto('./');
    expect(await page.locator('footer').count()).toBe(0);

    await expect(page.getByTestId('brand-title')).toHaveText('OpenPDF');
    await page.getByTestId('load-sample-cta').click();
    await expect(page.getByTestId('workspace-page-count')).toContainText('4 Pages');

    await page.getByTestId('page-rotate-0').click();
    await expect(page.getByTestId('page-rotation-badge-0')).toHaveText('90°');

    const vp = page.viewportSize();
    const isMobileLayout = (vp?.width ?? 1440) < 1024;

    if (isMobileLayout) {
      await page.getByTestId('mobile-options-trigger').click();
      await expect(page.getByTestId('mobile-options-sheet')).toBeVisible();
      await page.getByTestId('mobile-output-name').fill('mobile-safari-packet');
      await page.getByTestId('mobile-watermark-input').fill('VERIFIED');
      await page.getByTestId('mobile-page-numbers-toggle').check();
      await page.getByTestId('mobile-options-close').click();
      await expect(page.getByTestId('mobile-options-sheet')).toBeHidden();

      const downloadPromise = page.waitForEvent('download');
      await page.getByTestId('mobile-export-button').click();
      const download = await downloadPromise;
      expect(download.suggestedFilename()).toBe('mobile-safari-packet.pdf');
      const pdfBytes = await fs.readFile((await download.path())!);
      expect(pdfBytes.subarray(0, 5).toString('ascii')).toBe('%PDF-');
    } else {
      await expect(page.getByTestId('desktop-inspector')).toBeVisible();
      await page.getByTestId('desktop-output-name').fill('desktop-studio-packet');
      await page.getByTestId('desktop-watermark-input').fill('CONFIDENTIAL');
      await page.getByTestId('desktop-page-numbers-toggle').check();

      const downloadPromise = page.waitForEvent('download');
      await page.getByTestId('desktop-export-button').click();
      const download = await downloadPromise;
      expect(download.suggestedFilename()).toBe('desktop-studio-packet.pdf');
      const pdfBytes = await fs.readFile((await download.path())!);
      expect(pdfBytes.subarray(0, 5).toString('ascii')).toBe('%PDF-');
    }

    await expect(page.getByTestId('export-ready-banner')).toBeVisible();
    expect(await page.locator('footer').count()).toBe(0);
    expect(getExternalRequests()).toEqual([]);
  });

  test('exports multi-page PDF to ZIP images and splits custom page ranges', async ({
    page,
  }) => {
    const getExternalRequests = attachZeroExternalEgressGuard(page);
    await page.goto('./');
    await page.getByTestId('load-sample-cta').click();
    await expect(page.getByTestId('workspace-page-count')).toContainText('4 Pages');

    const isMobileLayout = (page.viewportSize()?.width ?? 1440) < 1024;

    await page.getByTestId('mode-tab-pdf2img').filter({ visible: true }).first().click();
    const zipDownloadPromise = page.waitForEvent('download');
    if (isMobileLayout) {
      await page.getByTestId('mobile-export-button').click();
    } else {
      await page.getByTestId('desktop-export-button').click();
    }
    const zipDownload = await zipDownloadPromise;
    expect(zipDownload.suggestedFilename()).toMatch(/\.zip$/);
    const zipBytes = await fs.readFile((await zipDownload.path())!);
    expect(zipBytes[0]).toBe(0x50);
    expect(zipBytes[1]).toBe(0x4b);

    await page.getByTestId('mode-tab-split').filter({ visible: true }).first().click();
    if (isMobileLayout) {
      await page.getByTestId('mobile-options-trigger').click();
      await page.getByTestId('mobile-split-range').fill('1-2');
      await page.getByTestId('mobile-options-close').click();
      const splitDlPromise = page.waitForEvent('download');
      await page.getByTestId('mobile-export-button').click();
      const splitDl = await splitDlPromise;
      const splitBytes = await fs.readFile((await splitDl.path())!);
      expect(splitBytes.subarray(0, 5).toString('ascii')).toBe('%PDF-');
    } else {
      await page.getByTestId('desktop-split-range').fill('1-2');
      const splitDlPromise = page.waitForEvent('download');
      await page.getByTestId('desktop-export-button').click();
      const splitDl = await splitDlPromise;
      const splitBytes = await fs.readFile((await splitDl.path())!);
      expect(splitBytes.subarray(0, 5).toString('ascii')).toBe('%PDF-');
    }

    expect(getExternalRequests()).toEqual([]);
  });

  test('executes Compress PDF, Compare PDF, HTML to PDF, and Redact PDF standalone tools cleanly', async ({
    page,
  }) => {
    const clickStandaloneExport = async (desktopId: string) => {
      const mobileDock = page.getByTestId('btn-mobile-standalone-export');
      if (await mobileDock.isVisible()) {
        await mobileDock.click();
      } else {
        await page.getByTestId(desktopId).click();
      }
    };

    // 1. Compress PDF
    await page.goto('./compress-pdf/');
    await page.getByTestId('compress-load-sample').click();
    await expect(page.getByTestId('compress-loaded-filename')).toBeVisible();
    const compDlPromise = page.waitForEvent('download');
    await page.getByTestId('btn-run-compress').click();
    const compDl = await compDlPromise;
    expect((await fs.readFile((await compDl.path())!)).subarray(0, 5).toString('ascii')).toBe('%PDF-');
    await expect(page.getByTestId('compression-stats-card')).toBeVisible();

    // 2. Compare PDF
    await page.goto('./compare-pdf/');
    await page.getByTestId('btn-compare-load-sample').click();
    await expect(page.getByTestId('compare-results-panel')).toBeVisible();
    await page.getByTestId('compare-mode-text').click();
    const cmpDlPromise = page.waitForEvent('download');
    await clickStandaloneExport('btn-export-comparison-report');
    const cmpDl = await cmpDlPromise;
    expect((await fs.readFile((await cmpDl.path())!)).subarray(0, 5).toString('ascii')).toBe('%PDF-');

    // 3. HTML to PDF
    await page.goto('./html-to-pdf/');
    await page.getByTestId('html-template-report').click();
    const htmlDlPromise = page.waitForEvent('download');
    await clickStandaloneExport('btn-export-html-pdf');
    const htmlDl = await htmlDlPromise;
    expect((await fs.readFile((await htmlDl.path())!)).subarray(0, 5).toString('ascii')).toBe('%PDF-');

    // 4. Redact PDF
    await page.goto('./redact-pdf/');
    const loadVisSample = page.getByTestId('visual-load-sample');
    if (await loadVisSample.isVisible()) {
      await loadVisSample.click();
    }
    await expect(page.getByTestId('visual-page-stage')).toBeVisible();
    await page.getByTestId('btn-pii-email').click();
    await expect(page.getByTestId('redaction-box').first()).toBeVisible();
    const redDlPromise = page.waitForEvent('download');
    const mobileVisBtn = page.getByTestId('btn-mobile-visual-export');
    if (await mobileVisBtn.isVisible()) {
      await mobileVisBtn.click();
    } else {
      await page.getByTestId('btn-export-redact-pdf').click();
    }
    const redDl = await redDlPromise;
    const redBytes = await fs.readFile((await redDl.path())!);
    expect(redBytes.subarray(0, 5).toString('ascii')).toBe('%PDF-');
    expect(redBytes.toString('latin1')).not.toContain('contact@openpdf.example');
  });

  test('Mobile Safari 320x568 & 844x390 Landscape Ergonomics: zero overflow, single-line header, >=16px inputs, and zero footer', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('./');
    expect(await page.locator('footer').count()).toBe(0);

    const overflow320 = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow320).toBeLessThanOrEqual(1);

    const headerBox = await page.getByTestId('studio-header').boundingBox();
    expect(headerBox).not.toBeNull();
    expect(headerBox!.height).toBeLessThanOrEqual(56);

    const searchFontSize = await page
      .getByTestId('hub-tool-search')
      .evaluate((el) => Number.parseFloat(window.getComputedStyle(el).fontSize));
    expect(searchFontSize).toBeGreaterThanOrEqual(16);

    await page.setViewportSize({ width: 844, height: 390 });
    const overflowLandscape = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflowLandscape).toBeLessThanOrEqual(1);
  });
});
