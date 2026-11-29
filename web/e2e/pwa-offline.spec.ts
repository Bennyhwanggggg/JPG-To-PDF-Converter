import fs from 'node:fs/promises';
import { expect, test } from '@playwright/test';

test.describe('OpenPDF 100% Offline PWA Engine, Immediate SW Sync & Install UX E2E', () => {
  test('immediately activates SW, precaches app + pdf.worker, navigates & exports %PDF- 100% offline, with zero footer', async ({
    page,
    context,
    browserName,
  }) => {
    test.skip(
      browserName !== 'chromium',
      'Playwright context.setOffline + Service Worker navigation interception is verified in Chromium project',
    );

    const uncaughtErrors: string[] = [];
    page.on('pageerror', (err) => {
      uncaughtErrors.push(err.message);
    });

    await page.goto('./');
    await expect(page.getByTestId('brand-title')).toHaveText('OpenPDF');
    expect(await page.locator('footer').count()).toBe(0);

    const swStatus = await page.evaluate(async () => {
      if (!('serviceWorker' in navigator)) {
        return {
          supported: false,
          controlled: false,
          cacheKeys: [],
          cachedCount: 0,
          hasPdfWorker: false,
          hasMergeRoute: false,
          hasEditRoute: false,
        };
      }
      await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller) {
        await new Promise<void>((resolve) => {
          navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), {
            once: true,
          });
        });
      }
      const cacheKeys = await caches.keys();
      const activeKey = cacheKeys.find((k) => k.startsWith('openpdf-v3.3-')) ?? cacheKeys[0];
      const cache = activeKey ? await caches.open(activeKey) : null;
      const requests = cache ? await cache.keys() : [];
      const urls = requests.map((r) => new URL(r.url).pathname);
      return {
        supported: true,
        controlled: Boolean(navigator.serviceWorker.controller),
        cacheKeys,
        cachedCount: urls.length,
        hasPdfWorker: urls.some((u) => u.includes('pdf.worker')),
        hasMergeRoute: urls.some((u) => u.endsWith('/merge-pdf/')),
        hasEditRoute: urls.some((u) => u.endsWith('/edit-pdf/')),
      };
    });

    expect(swStatus.supported).toBe(true);
    expect(swStatus.controlled).toBe(true);
    expect(swStatus.hasPdfWorker).toBe(true);
    expect(swStatus.hasMergeRoute).toBe(true);
    expect(swStatus.hasEditRoute).toBe(true);
    expect(swStatus.cachedCount).toBeGreaterThanOrEqual(25);

    try {
      await context.setOffline(true);

      await expect(page.getByTestId('offline-mode-pill')).toContainText(
        'Offline Mode • All 17 tools work without internet',
      );

      await page.reload({ waitUntil: 'domcontentloaded' });
      await expect(page.getByTestId('brand-title')).toHaveText('OpenPDF');
      await expect(page.getByTestId('offline-mode-pill')).toBeVisible();
      expect(await page.locator('footer').count()).toBe(0);

      await page.goto('./merge-pdf/', { waitUntil: 'domcontentloaded' });
      await expect(page.getByTestId('offline-mode-pill')).toBeVisible();

      await page.getByTestId('load-sample-cta').click();
      await expect(page.getByTestId('workspace-page-count')).toContainText('4 Pages');

      const mergeDlPromise = page.waitForEvent('download');
      await page.getByTestId('desktop-export-button').click();
      const mergeDl = await mergeDlPromise;
      expect(mergeDl.suggestedFilename()).toMatch(/\.pdf$/);
      const mergeBytes = await fs.readFile((await mergeDl.path())!);
      expect(mergeBytes.subarray(0, 5).toString('ascii')).toBe('%PDF-');
      expect(mergeBytes.byteLength).toBeGreaterThan(1000);

      await page.goto('./compress-pdf/?sample=1', { waitUntil: 'domcontentloaded' });
      await expect(page.getByTestId('compress-loaded-filename')).toBeVisible();

      const compDlPromise = page.waitForEvent('download');
      await page.getByTestId('btn-run-compress').click();
      const compDl = await compDlPromise;
      const compBytes = await fs.readFile((await compDl.path())!);
      expect(compBytes.subarray(0, 5).toString('ascii')).toBe('%PDF-');

      expect(uncaughtErrors).toEqual([]);
    } finally {
      await context.setOffline(false);
    }
  });

  test('Install App modal, iOS Safari Add to Home Screen sheet, body scroll lock, single-line <=56px 320px header, standalone auto-hide & zero footer', async ({
    page,
    browserName,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('./');
    expect(await page.locator('footer').count()).toBe(0);

    const headerBox320 = await page.getByTestId('studio-header').boundingBox();
    expect(headerBox320).not.toBeNull();
    expect(headerBox320!.height).toBeLessThanOrEqual(56);

    const overflow320 = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow320).toBeLessThanOrEqual(0);
    await expect(page.getByTestId('install-app-button')).toBeVisible();

    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('');

    await page.getByTestId('install-app-button').click();
    await expect(page.getByTestId('install-app-modal')).toBeVisible();
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('hidden');

    if (browserName === 'webkit') {
      await expect(page.getByTestId('install-instructions-ios')).toBeVisible();
    } else {
      await page.getByTestId('install-tab-ios').click();
      await expect(page.getByTestId('install-instructions-ios')).toBeVisible();
    }

    await expect(page.getByTestId('install-instructions-ios')).toContainText('Add to Home Screen');
    await expect(page.getByTestId('install-modal-offline-status')).toBeVisible();

    await page.getByTestId('install-modal-close').click();
    await expect(page.getByTestId('install-app-modal')).toBeHidden();
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('');

    await page.addInitScript(() => {
      Object.defineProperty(window.navigator, 'standalone', {
        configurable: true,
        get: () => true,
      });
    });
    await page.reload();
    await expect(page.getByTestId('install-app-button')).toBeHidden();
  });
});
