import fs from 'node:fs/promises';
import { expect, test } from '@playwright/test';

test.describe('OpenPDF 100% Offline PWA Engine, Install UX & File Handlers E2E', () => {
  test('precaches app + pdf.worker via Service Worker, reloads & navigates /merge-pdf/ and /edit-pdf/ 100% offline, and exports valid %PDF- offline', async ({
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

    // 1. First visit online -> wait for Service Worker registration, activation & controller claim
    await page.goto('./');
    await expect(page.getByTestId('brand-title')).toHaveText('OpenPDF');

    const swStatus = await page.evaluate(async () => {
      if (!('serviceWorker' in navigator)) {
        return { supported: false, controlled: false, cachedCount: 0, hasPdfWorker: false };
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
      // 2. Switch browser context strictly OFFLINE (browser-scoped only!)
      await context.setOffline(true);

      await expect(page.getByTestId('offline-mode-pill')).toContainText(
        'Offline Mode • All 17 tools work without internet',
      );

      // 3. Reload Hub while completely OFFLINE
      await page.reload({ waitUntil: 'domcontentloaded' });
      await expect(page.getByTestId('brand-title')).toHaveText('OpenPDF');
      await expect(page.getByTestId('offline-mode-pill')).toBeVisible();

      // 4. Navigate directly to `/merge-pdf/` while completely OFFLINE, load sample PDF (runs pdf.worker offline!), and export merged %PDF-
      await page.goto('./merge-pdf/', { waitUntil: 'domcontentloaded' });
      await expect(page.getByTestId('hero-tool-heading')).toHaveText('Merge PDF');
      await expect(page.getByTestId('offline-mode-pill')).toBeVisible();

      await page.getByRole('button', { name: /Load Sample PDF/i }).click();
      await expect(page.getByTestId('workspace-page-count')).toContainText('4 Pages');

      const mergeDlPromise = page.waitForEvent('download');
      await page.getByTestId('desktop-export-button').click();
      const mergeDl = await mergeDlPromise;
      expect(mergeDl.suggestedFilename()).toMatch(/\.pdf$/);
      const mergeBytes = await fs.readFile((await mergeDl.path())!);
      expect(mergeBytes.subarray(0, 5).toString('ascii')).toBe('%PDF-');
      expect(mergeBytes.byteLength).toBeGreaterThan(1000);

      // 5. Navigate directly to `/edit-pdf/` while STILL completely OFFLINE, load sample PDF, edit/rotate & annotate, and export valid %PDF-
      await page.goto('./edit-pdf/', { waitUntil: 'domcontentloaded' });
      await expect(page.getByTestId('hero-tool-heading')).toHaveText('Edit PDF');
      await expect(page.getByTestId('offline-mode-pill')).toBeVisible();

      await page.getByRole('button', { name: /Load Sample PDF/i }).click();
      await expect(page.getByTestId('workspace-page-count')).toContainText('4 Pages');

      await page.getByTestId('page-rotate-0').click();
      await expect(page.getByTestId('page-rotation-badge-0')).toHaveText('90°');
      await page.getByTestId('desktop-watermark-input').fill('OFFLINE EDITED');

      const editDlPromise = page.waitForEvent('download');
      await page.getByTestId('desktop-export-button').click();
      const editDl = await editDlPromise;
      expect(editDl.suggestedFilename()).toMatch(/\.pdf$/);
      const editBytes = await fs.readFile((await editDl.path())!);
      expect(editBytes.subarray(0, 5).toString('ascii')).toBe('%PDF-');
      expect(editBytes.byteLength).toBeGreaterThan(1000);

      // 6. Deep link with query string (`./compress-pdf/?sample=1`) ALSO loads & auto-imports sample PDF 100% offline!
      await page.goto('./compress-pdf/?sample=1', { waitUntil: 'domcontentloaded' });
      await expect(page.getByTestId('workspace-page-count')).toContainText('4 Pages');

      expect(uncaughtErrors).toEqual([]);
    } finally {
      await context.setOffline(false);
    }
  });

  test('Install App modal, beforeinstallprompt native trigger, iOS Safari Add to Home Screen sheet, body scroll lock, single-line <=56px 320px header, and standalone auto-hide', async ({
    page,
    browserName,
  }) => {
    if (browserName === 'chromium') {
      await page.addInitScript(() => {
        window.addEventListener(
          'beforeinstallprompt',
          (e) => {
            if (!(e as Event & { __syntheticTestPrompt?: boolean }).__syntheticTestPrompt) {
              e.stopImmediatePropagation();
            }
          },
          true,
        );
      });
    }

    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('./');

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

    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    ).toBeLessThanOrEqual(0);

    await page.getByTestId('install-modal-close').click();
    await expect(page.getByTestId('install-app-modal')).toBeHidden();
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('');

    if (browserName === 'chromium') {
      await page.evaluate(() => {
        (window as Window & { __promptCalledCount?: number }).__promptCalledCount = 0;
        const evt = new Event('beforeinstallprompt', { cancelable: true }) as Event & {
          __syntheticTestPrompt?: boolean;
          prompt: () => Promise<void>;
          userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
        };
        evt.__syntheticTestPrompt = true;
        evt.prompt = async () => {
          (window as Window & { __promptCalledCount?: number }).__promptCalledCount =
            ((window as Window & { __promptCalledCount?: number }).__promptCalledCount ?? 0) + 1;
        };
        evt.userChoice = Promise.resolve({ outcome: 'accepted', platform: 'web' });
        window.dispatchEvent(evt);
      });

      await page.getByTestId('install-app-button').click();
      const promptCalls = await page.evaluate(
        () => (window as Window & { __promptCalledCount?: number }).__promptCalledCount ?? 0,
      );
      expect(promptCalls).toBe(1);
      await expect(page.getByTestId('install-app-modal')).toBeHidden();
    }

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
