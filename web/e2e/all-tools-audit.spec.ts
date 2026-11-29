import fs from 'node:fs/promises';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { expect, test, type Download } from '@playwright/test';
import { OPENPDF_TOOL_SLUGS } from '../src/lib/openpdfCatalog';

async function readDownloadBytes(download: Download): Promise<Uint8Array> {
  const filePath = await download.path();
  if (!filePath) throw new Error('Download path unavailable');
  return new Uint8Array(await fs.readFile(filePath));
}

async function createMultiPageTestPdf(
  pageCount: number,
  options: { mixedOrientation?: boolean; revisedClause?: boolean } = {},
): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const regular = await doc.embedFont(StandardFonts.Helvetica);

  for (let i = 0; i < pageCount; i++) {
    const isLandscape = Boolean(options.mixedOrientation && i % 2 === 1);
    const w = isLandscape ? 841.89 : 595.28;
    const h = isLandscape ? 595.28 : 841.89;
    const p = doc.addPage([w, h]);
    p.drawText(`TEST PACKET PAGE ${i + 1} OF ${pageCount}`, {
      x: 44,
      y: h - 56,
      size: 18,
      font: bold,
      color: rgb(0.1, 0.14, 0.22),
    });
    p.drawText(
      options.revisedClause && i === 0
        ? 'Commercial Clause: REVISED $18,900 AUD Net 30 Days.'
        : 'Commercial Clause: ORIGINAL $12,000 AUD Net 14 Days.',
      { x: 44, y: h - 96, size: 12, font: regular, color: rgb(0.2, 0.25, 0.34) },
    );
  }
  return Buffer.from(await doc.save({ useObjectStreams: false }));
}

test.describe('OpenPDF All-17-Tools Aesthetic, Navigation & Zero-Footer Audit', () => {
  test('renders clean centered Hub, breadcrumb tool switcher, Undo/Redo scoping, Light/Dark parity, zero Agents button, and zero footer across all 17 routes', async ({
    page,
  }) => {
    await page.goto('./');
    await expect(page.getByTestId('hub-hero-heading')).toHaveText(
      'All your PDF tools, right in your browser.',
    );
    expect(await page.locator('footer').count()).toBe(0);
    await expect(page.locator('[data-agent-action="open-agent-guide"]')).toHaveCount(0);

    // Undo / Redo buttons are hidden on the Home Hub (history-free surface)
    await expect(page.getByTestId('undo-button')).toHaveCount(0);
    await expect(page.getByTestId('redo-button')).toHaveCount(0);

    await expect(page.getByTestId('hub-tools-grid').locator('a')).toHaveCount(
      OPENPDF_TOOL_SLUGS.length,
    );

    // Toggle dark theme and verify dark class + zero footer
    await page.getByTestId('theme-toggle').click();
    await expect(page.locator('html')).toHaveClass(/dark/);
    expect(await page.locator('footer').count()).toBe(0);

    // Audit every single one of the 17 tool routes for HTTP 200, clean breadcrumb & zero footer
    for (const slug of OPENPDF_TOOL_SLUGS) {
      const resp = await page.goto(`./${slug}/`);
      expect(resp?.status(), `Expected 200 OK on /${slug}/`).toBe(200);
      await expect(page.getByTestId('brand-home-link')).toBeVisible();
      await expect(page.getByTestId('btn-quick-tool-switcher')).toBeVisible();
      expect(
        await page.locator('footer').count(),
        `Expected zero <footer> elements on /${slug}/`,
      ).toBe(0);

      const horizontalOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(
        horizontalOverflow,
        `Expected zero horizontal overflow on /${slug}/`,
      ).toBeLessThanOrEqual(1);
    }

    // Return to All Tools via OpenPDF header mark
    await page.getByTestId('brand-home-link').click();
    await expect(page.getByTestId('hub-hero-heading')).toBeVisible();
    expect(await page.locator('footer').count()).toBe(0);
  });
});

test.describe('Real-User UX Audit Across Hub & All Non-Canvas OpenPDF Tools', () => {
  test('Hub search ("jpg", "lock", "scan", "number"), category pills, Back/Forward & Quick Tool Switcher', async ({
    page,
  }) => {
    await page.goto('./');
    const search = page.getByTestId('hub-tool-search');

    await search.fill('jpg');
    await expect(page.getByTestId('tool-card-jpg-to-pdf')).toBeVisible();
    await expect(page.getByTestId('tool-card-pdf-to-jpg')).toBeVisible();

    await search.fill('lock');
    await expect(page.getByTestId('tool-card-unlock-pdf')).toBeVisible();

    await search.fill('scan');
    await expect(page.getByTestId('tool-card-pdf-scanner')).toBeVisible();

    await search.fill('number');
    await expect(page.getByTestId('tool-card-page-numbers')).toBeVisible();

    await search.fill('');
    await page.getByTestId('category-pill-convert').click();
    await expect(page.getByTestId('tool-card-html-to-pdf')).toBeVisible();
    await page.getByTestId('category-pill-all').click();

    await page.getByTestId('tool-card-rotate-pdf').click();
    await expect(page).toHaveURL(/\/rotate-pdf\/$/);
    await page.goBack();
    await expect(page.getByTestId('hub-tools-grid')).toBeVisible();
    await page.goForward();
    await expect(page).toHaveURL(/\/rotate-pdf\/$/);

    await page.getByTestId('btn-quick-tool-switcher').click();
    await expect(page.getByTestId('quick-tool-switcher-modal')).toBeVisible();
    await page.getByTestId('switcher-tool-compress-pdf').click();
    await expect(page).toHaveURL(/\/compress-pdf\/$/);
    expect(await page.locator('footer').count()).toBe(0);
  });

  test('Organise/Merge blank page insertion between p2 & p3, Undo toast, Split range badges, and Export banner reset on tool switch', async ({
    page,
  }) => {
    const pdf4 = await createMultiPageTestPdf(4);
    await page.goto('./organise-pdf/');
    await page.getByTestId('studio-file-input').setInputFiles([
      { name: 'four-pages.pdf', mimeType: 'application/pdf', buffer: pdf4 },
    ]);
    await expect(page.getByTestId('workspace-page-count')).toContainText('4 Pages');

    // Insert blank page directly between pages 2 and 3!
    await page.getByTestId('btn-insert-blank-after').nth(1).click();
    await expect(page.getByTestId('workspace-page-count')).toContainText('5 Pages');
    await expect(page.getByTestId('page-name-2')).toHaveText('Blank Page (A4)');

    // Delete page 1 and restore via Undo toast
    await page.getByTestId('page-delete-0').click();
    await expect(page.getByTestId('workspace-page-count')).toContainText('4 Pages');
    await page.getByTestId('toast-undo-button').click();
    await expect(page.getByTestId('workspace-page-count')).toContainText('5 Pages');

    // Switch to Split mode and verify custom range badges ("1-2, 4-5" excludes page 3!)
    await page.getByTestId('mode-tab-split').filter({ visible: true }).first().click();
    const mobileOpts = page.getByTestId('mobile-options-trigger');
    if (await mobileOpts.isVisible()) {
      await mobileOpts.click();
      await page.getByTestId('mobile-split-range').fill('1-2, 4-5');
      await page.getByTestId('mobile-options-close').click();
    } else {
      await page.getByTestId('desktop-split-range').fill('1-2, 4-5');
    }
    await expect(page.getByTestId('split-chunk-badge').nth(0)).toHaveText('Split PDF #1');
    await expect(page.getByTestId('split-chunk-badge').nth(2)).toHaveText('Excluded');
    await expect(page.getByTestId('split-chunk-badge').nth(3)).toHaveText('Split PDF #2');

    // Export and verify switching tools clears ExportReadyBanner
    const dlPromise = page.waitForEvent('download');
    const mobExp = page.getByTestId('mobile-export-button');
    if (await mobExp.isVisible()) await mobExp.click();
    else await page.getByTestId('desktop-export-button').click();
    await dlPromise;
    await expect(page.getByTestId('export-ready-banner')).toBeVisible();

    await page.getByTestId('btn-quick-tool-switcher').click();
    await page.getByTestId('switcher-tool-rotate-pdf').click();
    await expect(page.getByTestId('export-ready-banner')).toHaveCount(0);
    expect(await page.locator('footer').count()).toBe(0);
  });

  test('Rotate Reset (0°), Page Numbers cover skip, Watermark Diagonal & Tiled, Compress 1-click presets, Unlock ("openpdf" + already-unlocked), Scanner, HTML & Compare Overlay Slider', async ({
    page,
  }) => {
    const pdf3Mixed = await createMultiPageTestPdf(3, { mixedOrientation: true });
    const pdfRev = await createMultiPageTestPdf(3, { mixedOrientation: true, revisedClause: true });

    // 1. Rotate PDF: batch pills + Reset (0°)
    await page.goto('./rotate-pdf/');
    await page.getByTestId('standalone-pdf-input').setInputFiles({
      name: 'mixed.pdf',
      mimeType: 'application/pdf',
      buffer: pdf3Mixed,
    });
    await page.getByTestId('pill-rotate-portrait').click();
    await page.getByTestId('pill-rotate-reset').click();
    const rotDlPromise = page.waitForEvent('download');
    await page.getByTestId('btn-export-rotate-pdf').click();
    const rotDl = await rotDlPromise;
    expect((await PDFDocument.load(await readDownloadBytes(rotDl))).getPageCount()).toBe(3);

    // 2. Add Page Numbers: Start on Page 2 (cover skipped)
    await page.getByTestId('btn-quick-tool-switcher').click();
    await page.getByTestId('switcher-tool-page-numbers').click();
    await page.getByTestId('input-pagenum-start').fill('2');
    await expect(page.getByTestId('pagenum-skipped-badge')).toHaveCount(1);
    await expect(page.getByTestId('pagenum-live-overlay').first()).toHaveText('Page 1 of 2');
    const pnDlPromise = page.waitForEvent('download');
    await page.getByTestId('btn-export-page-numbers').click();
    const pnDl = await pnDlPromise;
    expect((await PDFDocument.load(await readDownloadBytes(pnDl))).getPageCount()).toBe(3);

    // 3. Add Watermark: Diagonal + Tiled Mosaic Repeat
    await page.getByTestId('btn-quick-tool-switcher').click();
    await page.getByTestId('switcher-tool-watermark-pdf').click();
    await page.getByTestId('watermark-pos-diagonal').click();
    await page.getByTestId('watermark-pos-tiled').click();
    const wmDlPromise = page.waitForEvent('download');
    await page.getByTestId('btn-export-watermark-pdf').click();
    const wmDl = await wmDlPromise;
    expect((await PDFDocument.load(await readDownloadBytes(wmDl))).getPageCount()).toBe(3);

    // 4. Compress PDF: 1-click smooth preset switching
    await page.getByTestId('btn-quick-tool-switcher').click();
    await page.getByTestId('switcher-tool-compress-pdf').click();
    await expect(page.getByTestId('compression-stats-card')).toBeVisible();
    await page.getByTestId('compress-preset-lossless').click();
    await expect(page.getByTestId('compression-stats-card')).toContainText('Compressed (lossless)');
    await page.getByTestId('compress-preset-extreme').click();
    await expect(page.getByTestId('compression-stats-card')).toContainText('Compressed (extreme)');

    // 5. Unlock PDF: already-unlocked friendly banner + Try Locked PDF ("openpdf")
    await page.getByTestId('btn-quick-tool-switcher').click();
    await page.getByTestId('switcher-tool-unlock-pdf').click();
    await expect(page.getByTestId('unlock-already-unlocked-banner')).toContainText(
      'This PDF is already unlocked',
    );
    await page.getByTestId('unlock-switch-to-locked-sample').click();
    await expect(page.getByTestId('input-unlock-password')).toBeVisible();
    await page.getByTestId('input-unlock-password').fill('wrong-pass');
    await page.getByTestId('btn-run-unlock').click();
    await expect(page.getByTestId('unlock-error-msg')).toContainText(/incorrect/i);

    await page.getByTestId('input-unlock-password').fill('openpdf');
    const unlockDlPromise = page.waitForEvent('download');
    await page.getByTestId('btn-run-unlock').click();
    const unlockDl = await unlockDlPromise;
    expect(unlockDl.suggestedFilename()).toMatch(/-unlocked\.pdf$/);
    await expect(page.getByTestId('unlock-decrypted-banner')).toBeVisible();

    // 6. PDF Scanner + Compare PDF (Page 1/2 pills + Side-by-Side / Overlay Slider / Text Diff)
    await page.goto('./pdf-scanner/');
    await page.getByTestId('btn-scan-load-sample').click();
    await page.getByTestId('scan-filter-bw-document').click();
    const scanDlPromise = page.waitForEvent('download');
    const mobStand = page.getByTestId('btn-mobile-standalone-export');
    if (await mobStand.isVisible()) await mobStand.click();
    else await page.getByTestId('btn-export-scanned-pdf').click();
    const scanDl = await scanDlPromise;
    expect((await PDFDocument.load(await readDownloadBytes(scanDl))).getPageCount()).toBe(1);

    await page.goto('./compare-pdf/');
    await page.getByTestId('compare-input-a').setInputFiles({
      name: 'orig.pdf',
      mimeType: 'application/pdf',
      buffer: pdf3Mixed,
    });
    await page.getByTestId('compare-input-b').setInputFiles({
      name: 'rev.pdf',
      mimeType: 'application/pdf',
      buffer: pdfRev,
    });
    await expect(page.getByTestId('compare-results-panel')).toBeVisible();
    await page.getByTestId('compare-page-pill-1').click();
    await expect(page.getByTestId('compare-page-card-1')).toBeVisible();
    await expect(page.getByTestId('compare-page-card-2')).toHaveCount(0);

    await page.getByTestId('compare-mode-overlay').click();
    await expect(page.getByTestId('compare-overlay-stage')).toBeVisible();
    await page.getByTestId('compare-overlay-slider').fill('35');

    await page.getByTestId('compare-mode-text').click();
    await expect(page.getByTestId('compare-page-card-1')).toContainText('REVISED $18,900 AUD');

    await page.getByTestId('compare-page-pill-2').click();
    await expect(page.getByTestId('compare-page-card-2')).toContainText(
      'No text additions or deletions detected on Page 2',
    );
    expect(await page.locator('footer').count()).toBe(0);
  });
});
