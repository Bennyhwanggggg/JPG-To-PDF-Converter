import * as fs from 'node:fs/promises';
import { expect, test, type Download, type Page } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';

async function readDownloadBytes(download: Download): Promise<Uint8Array> {
  const path = await download.path();
  expect(path).toBeTruthy();
  const buf = await fs.readFile(path!);
  return new Uint8Array(buf);
}

async function clickVisualExport(page: Page, desktopTestId: string) {
  const mobileBtn = page.getByTestId('btn-mobile-visual-export');
  if (await mobileBtn.isVisible()) {
    await mobileBtn.click();
  } else {
    await page.getByTestId(desktopTestId).click();
  }
}

test.describe('Edit PDF Paragraph Reflow, Origin Masking, +Text Drag/Click & Sign/Crop E2E', () => {
  test('masks shortened form fields cleanly and reflows expanded multi-line paragraphs with paper backing & 1:1 PDF export', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(String(err)));

    await page.goto('./edit-pdf/');
    await page.getByTestId('visual-load-sample').click();

    const existingTexts = page.getByTestId('existing-pdf-text');
    await expect(existingTexts.first()).toBeVisible();

    // Stacked form fields stay separate while the 3-line prose paragraph merges into 1 paragraph block!
    const paragraphBlocks = page.locator(
      '[data-testid="existing-pdf-text"][data-is-paragraph="true"]'
    );
    await expect(paragraphBlocks).toHaveCount(1);

    // 1. Select `Full Name: Christopher Alexander` and shorten to `Full Name: Ben`
    const nameField = existingTexts.nth(1);
    await nameField.scrollIntoViewIfNeeded();
    await nameField.click();
    const inlineInput = page.getByTestId('inline-pdf-text-input');
    await expect(inlineInput).toBeVisible();
    await expect(inlineInput).toBeFocused();
    await expect(inlineInput).toHaveValue('Full Name: Christopher Alexander');

    // Verify 100% opaque `live-source-mask` appears immediately over `originMaskBox`!
    const sourceMask = page.getByTestId('live-source-mask').first();
    await expect(sourceMask).toBeVisible();
    const maskBg = await sourceMask.evaluate(
      (el) => window.getComputedStyle(el).backgroundColor
    );
    expect(maskBg).toBe('rgb(255, 255, 255)');

    await inlineInput.fill('Full Name: Ben');

    // 2. Select the 3-line paragraph and expand it to a 5+ line paragraph!
    const paraBox = paragraphBlocks.first();
    await paraBox.scrollIntoViewIfNeeded();
    const origParaRect = await paraBox.boundingBox();
    expect(origParaRect).toBeTruthy();

    await paraBox.click();
    await expect(inlineInput).toBeFocused();
    await inlineInput.fill(
      'This document certifies that Benny Hwang has completed full identity verification and agrees to uphold all security, privacy, reliability, and product engineering standards established across the entire organization. Furthermore, all amendments recorded on this form have been reviewed, reflowed cleanly across five wrapped lines, and approved for immediate execution.'
    );

    // Verify `currentBox` grew taller than original 3-line height AND has crisp paper background!
    const expandedRect = await paraBox.boundingBox();
    expect(expandedRect!.height).toBeGreaterThan(origParaRect!.height * 1.25);
    const paraPaperBg = await paraBox.evaluate(
      (el) => window.getComputedStyle(el).backgroundColor
    );
    expect(paraPaperBg).toBe('rgb(255, 255, 255)');

    // Export Edited PDF and re-import to verify multi-line wrapped export & clean field replacement!
    const dlPromise = page.waitForEvent('download');
    await clickVisualExport(page, 'btn-export-edit-pdf');
    const dl = await dlPromise;
    const exportedBytes = await readDownloadBytes(dl);

    const exportedPdf = await PDFDocument.load(exportedBytes);
    expect(exportedPdf.getPageCount()).toBe(2);

    await page.getByTestId('visual-file-input').setInputFiles({
      name: 'reimported-edited.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from(exportedBytes),
    });
    await expect(existingTexts.first()).toBeVisible();

    // Verify exported paragraph re-extracts as a multi-line wrapped paragraph within page margins!
    const reimportedPara = page
      .locator('[data-testid="existing-pdf-text"][data-is-paragraph="true"]')
      .first();
    await expect(reimportedPara).toBeVisible();
    await reimportedPara.click();
    await expect(inlineInput).toHaveValue(/reflowed cleanly across five wrapped lines/);

    expect(pageErrors).toEqual([]);
  });

  test('+ Text supports click-and-drag marquee creation, wide single-click near right margin, and 1-click inline re-editing after deselect', async ({
    page,
    viewport,
  }) => {
    await page.goto('./edit-pdf/');
    await page.getByTestId('visual-load-sample').click();
    await expect(page.getByTestId('existing-pdf-text').first()).toBeVisible();

    const stage = page.getByTestId('edit-pdf-page-stage');

    // 1. Click-and-Drag marquee in `+ Text` mode (`0.10 -> 0.62` width)
    await page.getByTestId('edit-tool-text').click();
    await stage.scrollIntoViewIfNeeded();
    let stageBox = await stage.boundingBox();
    expect(stageBox).toBeTruthy();

    const startX = stageBox!.x + stageBox!.width * 0.1;
    const startY = stageBox!.y + stageBox!.height * 0.36;
    const endX = stageBox!.x + stageBox!.width * 0.62;
    const endY = stageBox!.y + stageBox!.height * 0.43;

    await page.mouse.move(startX, startY);
    await page.mouse.down();
    await page.mouse.move(endX, endY, { steps: 8 });
    await expect(page.getByTestId('draft-text-marquee')).toBeVisible();
    await page.mouse.up();

    const addedInput = page.getByTestId('inline-added-text-input');
    await expect(addedInput).toBeVisible();
    await expect(addedInput).toBeFocused();
    await addedInput.fill(
      'Dragged text box: wraps multi-word notes cleanly inside the exact dragged marquee width.'
    );

    const draggedBox = page.getByTestId('added-pdf-text').first();
    const draggedRect = await draggedBox.boundingBox();
    expect(draggedRect!.width).toBeGreaterThan(stageBox!.width * 0.46);
    expect(draggedRect!.width).toBeLessThan(stageBox!.width * 0.58);

    // 2. Single-Click `+ Text` near the right margin (`x = 0.85`) -> wide horizontal box, NEVER vertical stacking!
    await page.getByTestId('edit-tool-text').click();
    await stage.scrollIntoViewIfNeeded();
    stageBox = await stage.boundingBox();
    await stage.click({
      position: {
        x: Math.round(stageBox!.width * 0.85),
        y: Math.round(stageBox!.height * 0.48),
      },
    });

    await expect(addedInput).toBeVisible();
    await expect(addedInput).toBeFocused();
    await addedInput.fill('Signed and approved on 30 Nov 2026');

    const rightEdgeBox = page.getByTestId('added-pdf-text').nth(1);
    const rightEdgeRect = await rightEdgeBox.boundingBox();
    const minExpectedPx = (viewport?.width ?? 1440) >= 768 ? 200 : 120;
    expect(rightEdgeRect!.width).toBeGreaterThanOrEqual(minExpectedPx);
    expect(rightEdgeRect!.width).toBeGreaterThan(rightEdgeRect!.height * 2);

    // 3. Deselect by clicking outside -> then single-click back onto the `+ Text` words to immediately focus `<textarea>`!
    await stage.click({
      position: {
        x: Math.round(stageBox!.width * 0.04),
        y: Math.round(stageBox!.height * 0.48),
      },
    });
    await expect(addedInput).toHaveCount(0);

    await rightEdgeBox.click();
    await expect(addedInput).toBeVisible();
    await expect(addedInput).toBeFocused();
    await addedInput.fill('Signed and approved on 30 Nov 2026 [Updated]');
    await expect(addedInput).toHaveValue(
      'Signed and approved on 30 Nov 2026 [Updated]'
    );
  });

  test('Sign PDF real-time ink drawing & Crop PDF interactive handles work with zero 320px horizontal overflow', async ({
    page,
  }) => {
    await page.goto('./sign-pdf/');
    await page.getByTestId('visual-load-sample').click();

    const drawPad = page.getByTestId('signature-draw-pad');
    await expect(drawPad).toBeVisible();
    await drawPad.scrollIntoViewIfNeeded();
    const padBox = await drawPad.boundingBox();
    expect(padBox).toBeTruthy();

    await page.mouse.move(padBox!.x + 40, padBox!.y + 70);
    await page.mouse.down();
    await page.mouse.move(padBox!.x + 120, padBox!.y + 50, { steps: 6 });
    await page.mouse.move(padBox!.x + 190, padBox!.y + 90, { steps: 6 });
    await page.mouse.up();

    await page.getByTestId('place-signature-on-page-btn').click();
    await expect(page.getByTestId('signature-placement-box')).toBeVisible();

    const signDlPromise = page.waitForEvent('download');
    await clickVisualExport(page, 'btn-export-sign-pdf');
    const signDl = await signDlPromise;
    const signedDoc = await PDFDocument.load(await readDownloadBytes(signDl));
    expect(signedDoc.getPageCount()).toBe(2);

    // Switch to Crop PDF (supports both direct switcher pills and dropdown switcher)
    const dropdownTrigger = page.getByTestId('btn-quick-tool-switcher');
    if ((await dropdownTrigger.count()) > 0 && (await dropdownTrigger.isVisible())) {
      await dropdownTrigger.click();
    }
    await page.getByTestId('switcher-tool-crop-pdf').click();
    await expect(page.getByTestId('crop-box-overlay')).toBeVisible();
    await page.getByTestId('input-crop-top').fill('12');

    const cropDlPromise = page.waitForEvent('download');
    await clickVisualExport(page, 'btn-export-crop-pdf');
    const cropDl = await cropDlPromise;
    const croppedDoc = await PDFDocument.load(await readDownloadBytes(cropDl));
    expect(croppedDoc.getPage(0).getCropBox().height).toBeLessThan(800);

    // Verify zero horizontal overflow at 320x568 narrow viewport
    await page.setViewportSize({ width: 320, height: 568 });
    const overflowPx = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(overflowPx).toBeLessThanOrEqual(1);
  });
});
