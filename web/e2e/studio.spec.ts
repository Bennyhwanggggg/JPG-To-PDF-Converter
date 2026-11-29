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

test.describe('PDF & Image Studio — Cross-Browser Desktop & Mobile Safari E2E', () => {
  test('imports sample files, rotates page, configures options, exports valid PDF, and enforces zero network egress', async ({
    page,
  }) => {
    const getExternalRequests = attachZeroExternalEgressGuard(page);
    await page.goto('./');

    await expect(page.getByTestId('brand-title')).toHaveText(/OpenPDF|PDF Studio/);
    await page.getByTestId('load-sample-cta').click();
    await expect(page.getByTestId('workspace-page-count')).toContainText('4 Pages');

    // Rotate page 1 clockwise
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
      const dlPath = await download.path();
      expect(dlPath).toBeTruthy();
      const pdfBytes = await fs.readFile(dlPath!);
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
      const dlPath = await download.path();
      expect(dlPath).toBeTruthy();
      const pdfBytes = await fs.readFile(dlPath!);
      expect(pdfBytes.subarray(0, 5).toString('ascii')).toBe('%PDF-');
    }

    await expect(page.getByTestId('export-ready-banner')).toBeVisible();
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

    // 1. PDF -> Images (ZIP)
    await page.getByTestId('mode-tab-pdf2img').click();
    const zipDownloadPromise = page.waitForEvent('download');
    if (isMobileLayout) {
      await page.getByTestId('mobile-export-button').click();
    } else {
      await page.getByTestId('desktop-export-button').click();
    }
    const zipDownload = await zipDownloadPromise;
    expect(zipDownload.suggestedFilename()).toMatch(/\.zip$/);
    const zipBytes = await fs.readFile((await zipDownload.path())!);
    // ZIP magic bytes PK\x03\x04
    expect(zipBytes[0]).toBe(0x50);
    expect(zipBytes[1]).toBe(0x4b);

    // 2. Split & Extract range 1-2
    await page.getByTestId('mode-tab-split').click();
    if (isMobileLayout) {
      await page.getByTestId('mobile-options-trigger').click();
      await page.getByTestId('mobile-split-range').fill('1-2');
      await page.getByTestId('mobile-options-close').click();
      const splitDlPromise = page.waitForEvent('download');
      await page.getByTestId('mobile-export-button').click();
      const splitDl = await splitDlPromise;
      expect(splitDl.suggestedFilename()).toMatch(/\.pdf$/);
    } else {
      await page.getByTestId('desktop-split-range').fill('1-2');
      const splitDlPromise = page.waitForEvent('download');
      await page.getByTestId('desktop-export-button').click();
      const splitDl = await splitDlPromise;
      expect(splitDl.suggestedFilename()).toMatch(/\.pdf$/);
    }

    expect(getExternalRequests()).toEqual([]);
  });

  test('restores deleted page via Undo action and surfaces corrupt/unsupported file alerts gracefully', async ({
    page,
  }) => {
    await page.goto('./');
    await page.getByTestId('load-sample-cta').click();
    await expect(page.getByTestId('workspace-page-count')).toContainText('4 Pages');

    // Delete page 1 -> count drops to 3 -> click toast Undo -> count returns to 4
    await page.getByTestId('page-delete-0').click();
    await expect(page.getByTestId('workspace-page-count')).toContainText('3 Pages');
    await page.getByTestId('toast-undo-button').click();
    await expect(page.getByTestId('workspace-page-count')).toContainText('4 Pages');

    // Upload corrupt & unsupported files -> shows alert while keeping workspace alive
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
    await expect(page.getByTestId('workspace-page-count')).toContainText('4 Pages');
  });

  test('Mobile Safari viewport ergonomics: zero overflow (390/375/320px), >=16px inputs, shrunk 390x660 dock clearance, pointer touch reorder, 844x390 landscape preview fit, and body scroll lock', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('./');

    // Verify viewport meta never blocks pinch-zoom
    const viewportMeta = await page
      .locator('meta[name="viewport"]')
      .getAttribute('content');
    expect(viewportMeta).toContain('viewport-fit=cover');
    expect(viewportMeta).not.toContain('user-scalable=no');
    expect(viewportMeta).not.toContain('maximum-scale=1');

    // Zero horizontal overflow across 390x844, 375x667, and 320x568 on Empty Hub
    for (const vp of [
      { width: 390, height: 844 },
      { width: 375, height: 667 },
      { width: 320, height: 568 },
    ]) {
      await page.setViewportSize(vp);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      );
      expect(overflow).toBeLessThanOrEqual(0);
    }

    // Load sample files on 320x568 ultra-narrow phone and assert all 4 mode tabs fit onscreen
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
    const narrowDockBox = await page.getByTestId('mobile-action-dock').boundingBox();
    expect(narrowDockBox!.height).toBeLessThanOrEqual(76);

    const populatedOverflow320 = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(populatedOverflow320).toBeLessThanOrEqual(0);

    // Check computed font-size >= 16px on mobile inputs/selects inside bottom-sheet drawer + body scroll lock
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('');

    await page.getByTestId('mobile-options-trigger').click();
    await expect(page.getByTestId('mobile-options-sheet')).toBeVisible();
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('hidden');

    const fontSizes = await page
      .getByTestId('mobile-options-sheet')
      .locator('input:not([type="checkbox"]):not([type="range"]), select')
      .evaluateAll((els) =>
        els.map((el) => parseFloat(window.getComputedStyle(el).fontSize))
      );
    expect(fontSizes.length).toBeGreaterThan(0);
    for (const fsPx of fontSizes) {
      expect(fsPx).toBeGreaterThanOrEqual(16);
    }

    await page.getByTestId('mobile-options-close').click();
    await expect(page.getByTestId('mobile-options-sheet')).toBeHidden();
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('');

    // Shrunk 390x660 (expanded Mobile Safari toolbars) sticky dock visibility & bottom card clearance
    await page.setViewportSize({ width: 390, height: 660 });
    const dockAt660 = await page.getByTestId('mobile-action-dock').boundingBox();
    expect(dockAt660).not.toBeNull();
    expect(dockAt660!.y + dockAt660!.height).toBeLessThanOrEqual(660.5);

    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(100);
    const lastCardBox = await page.getByTestId('page-card-3').boundingBox();
    const dockAfterScroll = await page.getByTestId('mobile-action-dock').boundingBox();
    expect(lastCardBox!.y + lastCardBox!.height).toBeLessThanOrEqual(dockAfterScroll!.y + 2);

    // Pointer-Event touch drag-and-drop reorder from Page #3 (02-pipeline-diagram.svg) to Page #1 slot
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(100);

    const initialFirstTitle = await page.getByTestId('page-name-0').textContent();
    const initialThirdTitle = await page.getByTestId('page-name-2').textContent();
    expect(initialFirstTitle).not.toBe(initialThirdTitle);

    const handle2Box = await page.getByTestId('page-drag-handle-2').boundingBox();
    const card0Box = await page.getByTestId('page-card-0').boundingBox();
    expect(handle2Box).not.toBeNull();
    expect(card0Box).not.toBeNull();

    const startX = handle2Box!.x + handle2Box!.width / 2;
    const startY = handle2Box!.y + handle2Box!.height / 2;
    const endX = card0Box!.x + card0Box!.width / 2;
    const endY = card0Box!.y + card0Box!.height / 2;

    await page.dispatchEvent('[data-testid="page-drag-handle-2"]', 'pointerdown', {
      pointerId: 11,
      pointerType: 'touch',
      isPrimary: true,
      clientX: startX,
      clientY: startY,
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
          })
        );
        window.dispatchEvent(
          new PointerEvent('pointerup', {
            pointerId: 11,
            pointerType: 'touch',
            isPrimary: true,
            clientX: x,
            clientY: y,
            bubbles: true,
          })
        );
      },
      { x: endX, y: endY }
    );

    await expect(page.getByTestId('page-name-0')).toHaveText(initialThirdTitle!);

    // 844x390 Landscape Mobile Safari Preview Modal — zero vertical clipping & body scroll lock
    await page.setViewportSize({ width: 844, height: 390 });
    await page.getByTestId('page-preview-trigger-1').click();
    await expect(page.getByTestId('lightbox-modal')).toBeVisible();
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('hidden');

    const stageBox = await page.getByTestId('lightbox-stage').boundingBox();
    const imgBox = await page.getByTestId('lightbox-image').boundingBox();
    const footerBox = await page.getByTestId('lightbox-footer').boundingBox();
    expect(stageBox).not.toBeNull();
    expect(imgBox).not.toBeNull();
    expect(footerBox).not.toBeNull();

    expect(imgBox!.height).toBeLessThanOrEqual(stageBox!.height + 1);
    expect(imgBox!.y + imgBox!.height).toBeLessThanOrEqual(footerBox!.y + 1);

    await page.getByTestId('lightbox-close').click();
    await expect(page.getByTestId('lightbox-modal')).toBeHidden();
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('');
  });
});
