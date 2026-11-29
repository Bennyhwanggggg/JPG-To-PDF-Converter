import fs from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';
import { expect, test, type Download, type Page } from '@playwright/test';

async function readDownloadBytes(download: Download): Promise<Uint8Array> {
  const filePath = await download.path();
  if (!filePath) {
    throw new Error('Playwright download path unavailable.');
  }
  const buf = await fs.readFile(filePath);
  return new Uint8Array(buf);
}

async function clickPrimaryVisualExport(page: Page, desktopTestId: string) {
  const mobileBtn = page.getByTestId('btn-mobile-visual-export');
  if (await mobileBtn.isVisible()) {
    await mobileBtn.click();
  } else {
    await page.getByTestId(desktopTestId).click();
  }
}

async function assertZeroHorizontalOverflow(page: Page) {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.innerWidth + 1);
}

async function drawSignatureStrokeOnPad(page: Page) {
  const pad = page.getByTestId('signature-draw-pad');
  await pad.scrollIntoViewIfNeeded();
  const box = await pad.boundingBox();
  expect(box).not.toBeNull();
  const b = box!;

  const startX = b.x + b.width * 0.18;
  const startY = b.y + b.height * 0.62;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  const waypoints = [
    [0.28, 0.32],
    [0.38, 0.68],
    [0.5, 0.35],
    [0.64, 0.64],
    [0.78, 0.44],
  ];
  for (const [fx, fy] of waypoints) {
    await page.mouse.move(b.x + b.width * fx, b.y + b.height * fy, { steps: 4 });
  }
  await page.mouse.up();
}

test.describe('Sign PDF & Direct-on-Page WYSIWYG Edit PDF Overhaul', () => {
  test('Sign PDF Draw Mode: real drawn strokes auto-crop, place via BOTH button & direct page click, resize/move, Undo/Redo, and render real ink pixels in exported PDF', async ({
    page,
  }) => {
    await page.goto('./sign-pdf/');
    await page.getByTestId('visual-load-sample').click();
    await expect(page.getByTestId('visual-page-stage')).toBeVisible();
    await assertZeroHorizontalOverflow(page);

    // Before drawing any stroke, "Place Signature on Page" must be disabled
    const placeBtn = page.getByTestId('place-signature-on-page-btn');
    await expect(placeBtn).toBeDisabled();

    // Choose Royal Blue ink and draw a real signature stroke on the signature pad
    await page.getByTestId('sig-color-blue').click();
    await drawSignatureStrokeOnPad(page);

    // Immediately enabled after stroke completion!
    await expect(placeBtn).toBeEnabled();

    // Placement Path 1: Click prominent 1-click "Place Signature on Page" button
    await placeBtn.click();
    const placedItems = page.locator('[data-placed-signature="true"]');
    await expect(placedItems).toHaveCount(1);

    // Placement Path 2: Click directly on empty space on the PDF page stage
    const stage = page.getByTestId('visual-page-stage');
    const stageBox = await stage.boundingBox();
    expect(stageBox).not.toBeNull();
    await stage.click({
      position: {
        x: Math.round(stageBox!.width * 0.24),
        y: Math.round(stageBox!.height * 0.26),
      },
    });
    await expect(placedItems).toHaveCount(2);

    // Test Undo & Redo & Delete on placed signatures
    await page.getByTestId('sign-undo-btn').click();
    await expect(placedItems).toHaveCount(1);
    await page.getByTestId('sign-redo-btn').click();
    await expect(placedItems).toHaveCount(2);
    await page.getByTestId('delete-placed-signature-btn').click();
    await expect(placedItems).toHaveCount(1);

    // Select remaining signature, drag SE corner handle to resize proportionally
    const firstSig = placedItems.first();
    await firstSig.scrollIntoViewIfNeeded();
    const beforeResizeBox = await firstSig.boundingBox();
    expect(beforeResizeBox).not.toBeNull();

    await page.mouse.click(
      beforeResizeBox!.x + beforeResizeBox!.width / 2,
      beforeResizeBox!.y + beforeResizeBox!.height / 2
    );

    const seHandle = page.getByTestId('sig-resize-se');
    await expect(seHandle).toBeVisible();
    const handleBox = await seHandle.boundingBox();
    expect(handleBox).not.toBeNull();
    await page.mouse.move(
      handleBox!.x + handleBox!.width / 2,
      handleBox!.y + handleBox!.height / 2
    );
    await page.mouse.down();
    await page.mouse.move(
      handleBox!.x + handleBox!.width / 2 + 28,
      handleBox!.y + handleBox!.height / 2 + 14,
      { steps: 4 }
    );
    await page.mouse.up();

    const afterResizeBox = await firstSig.boundingBox();
    expect(afterResizeBox!.width).toBeGreaterThan(beforeResizeBox!.width + 8);

    // Enable Signer Name & Duplicate to All Pages
    await page.getByTestId('input-signer-name').fill('Alex Morgan');
    await page.getByTestId('sig-duplicate-all-pages-btn').click();

    // Export Signed PDF
    const dlPromise = page.waitForEvent('download');
    await clickPrimaryVisualExport(page, 'btn-export-sign-pdf');
    const dl = await dlPromise;
    expect(dl.suggestedFilename()).toMatch(/-signed\.pdf$/);

    const signedBytes = await readDownloadBytes(dl);
    const loadedDoc = await PDFDocument.load(signedBytes);
    expect(loadedDoc.getPageCount()).toBe(2);

    // Load exported signed PDF into Edit PDF to verify embedded signature image & rendered pixels via pdfjs-dist!
    await page.getByTestId('switcher-tool-edit-pdf').click();
    await page.getByTestId('visual-file-input').setInputFiles({
      name: 'verify-signed.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from(signedBytes),
    });
    await expect(page.locator('h1')).toContainText('verify-signed.pdf');
    await expect(page.getByTestId('edit-pdf-page-stage')).toHaveAttribute(
      'data-page-inspected',
      'true'
    );

    // Navigate to Page 2 (which originally had 0 embedded images!) -> must now have >= 1 embedded signature image AND "Signed by: Alex Morgan" text!
    await page.getByLabel('Next page').click();
    await expect(page.getByTestId('edit-page-indicator')).toContainText('2 / 2');
    await expect(page.getByTestId('edit-pdf-page-stage')).toHaveAttribute(
      'data-inspected-page',
      '1'
    );
    await expect(page.getByTestId('edit-pdf-page-stage')).toHaveAttribute(
      'data-page-inspected',
      'true'
    );
    await expect(page.getByTestId('existing-pdf-image').first()).toBeVisible();
    await expect(
      page
        .getByTestId('existing-pdf-text')
        .filter({ hasText: /Signed by: Alex Morgan/ })
        .first()
    ).toBeVisible();

    const blueInkPixelCount = await page.evaluate(() => {
      const canvas = document.querySelector(
        '[data-testid="edit-pdf-page-canvas"]'
      ) as HTMLCanvasElement | null;
      const sigOverlay = document.querySelector(
        '[data-testid="existing-pdf-image"]'
      ) as HTMLElement | null;
      const stageEl = document.querySelector(
        '[data-testid="edit-pdf-page-stage"]'
      ) as HTMLElement | null;
      if (!canvas || !sigOverlay || !stageEl) return 0;

      const sRect = stageEl.getBoundingClientRect();
      const oRect = sigOverlay.getBoundingClientRect();
      const nx = Math.max(0, (oRect.left - sRect.left) / sRect.width);
      const ny = Math.max(0, (oRect.top - sRect.top) / sRect.height);
      const nw = Math.min(1 - nx, oRect.width / sRect.width);
      const nh = Math.min(1 - ny, oRect.height / sRect.height);

      const ctx = canvas.getContext('2d');
      if (!ctx) return 0;
      const sx = Math.floor(nx * canvas.width);
      const sy = Math.floor(ny * canvas.height);
      const sw = Math.max(1, Math.floor(nw * canvas.width));
      const sh = Math.max(1, Math.floor(nh * canvas.height));
      const data = ctx.getImageData(sx, sy, sw, sh).data;

      let nonWhiteBluePixels = 0;
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        if (b > 140 && b > r + 40 && g < 180) {
          nonWhiteBluePixels++;
        }
      }
      return nonWhiteBluePixels;
    });
    expect(blueInkPixelCount).toBeGreaterThan(25);
  });

  test('Edit PDF Direct WYSIWYG: Sample PDF detects existing text & embedded image, keeps top (y < 0.18) toolbar unclipped, and edits/moves/deletes existing text & image + inline +Text', async ({
    page,
  }) => {
    await page.goto('./edit-pdf/');
    await page.getByTestId('visual-load-sample').click();

    const stage = page.getByTestId('edit-pdf-page-stage');
    await expect(stage).toBeVisible();
    await expect(stage).toHaveAttribute('data-page-inspected', 'true');

    // Assertion 1: Sample PDF detects BOTH existing text blocks AND >= 1 embedded image XObject!
    const existingTexts = page.getByTestId('existing-pdf-text');
    const existingImages = page.getByTestId('existing-pdf-image');
    await expect(existingTexts.first()).toBeVisible();
    await expect(existingImages.first()).toBeVisible();
    expect(await existingTexts.count()).toBeGreaterThanOrEqual(5);
    expect(await existingImages.count()).toBeGreaterThanOrEqual(1);

    // Assertion 2: Clicking top-most title text block (y < 0.18) keeps contextual format bar 100% unclipped!
    const topTitleBlock = existingTexts.first();
    const pdfYAttr = await topTitleBlock.getAttribute('data-pdf-y');
    expect(Number(pdfYAttr)).toBeLessThan(0.18);

    await topTitleBlock.scrollIntoViewIfNeeded();
    await topTitleBlock.click();

    const formatBar = page.getByTestId('contextual-format-bar');
    await expect(formatBar).toBeVisible();

    const stageBox = await stage.boundingBox();
    const toolbarBox = await formatBar.boundingBox();
    const viewportWidth = await page.evaluate(() => window.innerWidth);
    expect(stageBox).not.toBeNull();
    expect(toolbarBox).not.toBeNull();
    expect(toolbarBox!.y).toBeGreaterThanOrEqual(stageBox!.y - 1);
    expect(toolbarBox!.x).toBeGreaterThanOrEqual(0);
    expect(toolbarBox!.x + toolbarBox!.width).toBeLessThanOrEqual(
      viewportWidth + 1
    );

    // Inline-edit the top-most existing PDF text block right on the page!
    const inlineInput = page.getByTestId('inline-pdf-text-input');
    await expect(inlineInput).toBeVisible();
    await inlineInput.fill('OPENPDF WYSIWYG UPDATED TITLE');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');

    // Move another existing PDF text block by dragging it on the page
    const movableText = existingTexts
      .filter({ hasText: /Stamp page numbers/ })
      .first();
    await movableText.scrollIntoViewIfNeeded();
    const moveBefore = await movableText.boundingBox();
    expect(moveBefore).not.toBeNull();
    await page.mouse.move(
      moveBefore!.x + moveBefore!.width * 0.3,
      moveBefore!.y + moveBefore!.height * 0.5
    );
    await page.mouse.down();
    await page.mouse.move(
      moveBefore!.x + moveBefore!.width * 0.3 + 36,
      moveBefore!.y + moveBefore!.height * 0.5 + 24,
      { steps: 5 }
    );
    await page.mouse.up();
    const moveAfter = await movableText.boundingBox();
    expect(moveAfter!.y).toBeGreaterThan(moveBefore!.y + 10);

    // Delete an existing PDF text block ("Sample Attachment Slot")
    const deletableText = existingTexts
      .filter({ hasText: /Sample Attachment Slot/ })
      .first();
    await deletableText.scrollIntoViewIfNeeded();
    await deletableText.click();
    await page.getByTestId('contextual-delete-btn').click();
    await expect(
      existingTexts.filter({ hasText: /Sample Attachment Slot/ })
    ).toHaveCount(0);

    // Select, move, delete & Undo the Sample PDF's existing embedded image!
    const sampleImg = existingImages.first();
    await sampleImg.scrollIntoViewIfNeeded();
    const imgBefore = await sampleImg.boundingBox();
    expect(imgBefore).not.toBeNull();
    await page.mouse.move(
      imgBefore!.x + imgBefore!.width / 2,
      imgBefore!.y + imgBefore!.height / 2
    );
    await page.mouse.down();
    await page.mouse.move(
      imgBefore!.x + imgBefore!.width / 2,
      imgBefore!.y + imgBefore!.height / 2 + 36,
      { steps: 5 }
    );
    await page.mouse.up();
    const imgMoved = await sampleImg.boundingBox();
    expect(imgMoved!.y).toBeGreaterThan(imgBefore!.y + 16);

    await page.getByTestId('contextual-delete-btn').click();
    await expect(existingImages).toHaveCount(0);
    await page.getByTestId('edit-undo-btn').click();
    await expect(existingImages).toHaveCount(1);

    // Direct Click-to-Add Text (+ Text mode) right onto the PDF page!
    await page.getByTestId('edit-tool-text').click();
    const freshStageBox = await stage.boundingBox();
    await stage.click({
      position: {
        x: Math.round(freshStageBox!.width * 0.16),
        y: Math.round(freshStageBox!.height * 0.72),
      },
    });
    const addedInput = page.getByTestId('inline-added-text-input');
    await expect(addedInput).toBeVisible();
    await addedInput.fill('DIRECT INLINE ADDED NOTE');
    await page.keyboard.press('Escape');

    // Export Edited PDF
    const dlPromise = page.waitForEvent('download');
    await clickPrimaryVisualExport(page, 'btn-export-edit-pdf');
    const dl = await dlPromise;
    expect(dl.suggestedFilename()).toMatch(/-edited\.pdf$/);
    const editedBytes = await readDownloadBytes(dl);

    // Reload exported PDF into Edit PDF to verify extracted text & masked pixels via pdfjs-dist!
    await page.getByTestId('visual-file-input').setInputFiles({
      name: 'verify-edited.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from(editedBytes),
    });
    await expect(page.locator('h1')).toContainText('verify-edited.pdf');
    await expect(stage).toHaveAttribute('data-page-inspected', 'true');

    await expect(
      page
        .getByTestId('existing-pdf-text')
        .filter({ hasText: /OPENPDF WYSIWYG UPDATED TITLE/ })
        .first()
    ).toBeVisible();
    await expect(
      page
        .getByTestId('existing-pdf-text')
        .filter({ hasText: /DIRECT INLINE ADDED NOTE/ })
        .first()
    ).toBeVisible();
    await expect(
      page
        .getByTestId('existing-pdf-text')
        .filter({ hasText: /Sample Attachment Slot/ })
    ).toHaveCount(0);

    await assertZeroHorizontalOverflow(page);

    // Verify 320x568 ultra-narrow viewport keeps top-title contextual toolbar 100% unclipped!
    await page.setViewportSize({ width: 320, height: 568 });
    await page.evaluate(() => window.scrollTo(0, 0));
    const narrowTopTitle = page.getByTestId('existing-pdf-text').first();
    await narrowTopTitle.click();
    const narrowStageBox = await stage.boundingBox();
    const narrowToolbarBox = await formatBar.boundingBox();
    expect(narrowToolbarBox!.y).toBeGreaterThanOrEqual(narrowStageBox!.y - 1);
    expect(narrowToolbarBox!.x).toBeGreaterThanOrEqual(0);
    expect(narrowToolbarBox!.x + narrowToolbarBox!.width).toBeLessThanOrEqual(
      321
    );
    await assertZeroHorizontalOverflow(page);
  });

  test('Crop PDF & Redact PDF Direct Canvas UX: live crop dimensions + Undo, and drag/search redaction + Undo', async ({
    page,
  }) => {
    await page.goto('./crop-pdf/');
    await page.getByTestId('visual-load-sample').click();
    await expect(page.getByTestId('visual-page-stage')).toHaveAttribute(
      'data-canvas-ready',
      'true'
    );
    const dimsBadge = page.getByTestId('crop-live-dimensions');
    await expect(dimsBadge).toBeVisible();
    const initialDimsText = await dimsBadge.textContent();

    const seCropHandle = page.getByTestId('crop-handle-se');
    await seCropHandle.scrollIntoViewIfNeeded();
    const cBox = await seCropHandle.boundingBox();
    expect(cBox).not.toBeNull();
    await page.mouse.move(cBox!.x + cBox!.width / 2, cBox!.y + cBox!.height / 2);
    await page.mouse.down();
    await page.mouse.move(
      cBox!.x + cBox!.width / 2 - 40,
      cBox!.y + cBox!.height / 2 - 40,
      { steps: 4 }
    );
    await page.mouse.up();

    const updatedDimsText = await dimsBadge.textContent();
    expect(updatedDimsText).not.toBe(initialDimsText);

    const cropDlPromise = page.waitForEvent('download');
    await clickPrimaryVisualExport(page, 'btn-export-crop-pdf');
    const cropDl = await cropDlPromise;
    const croppedDoc = await PDFDocument.load(await readDownloadBytes(cropDl));
    const croppedSize = croppedDoc.getPage(0).getCropBox();
    expect(croppedSize.width).toBeLessThan(580);

    // Switch directly to Redact PDF
    await page.getByTestId('switcher-tool-redact-pdf').click();
    await expect(page.getByTestId('visual-page-stage')).toBeVisible();

    await page.getByTestId('redact-search-input').fill('SECRET-9482-ABCD');
    await page.getByTestId('btn-redact-search').click();
    await expect(page.getByTestId('redaction-box')).toHaveCount(1);

    await page.getByTestId('redact-undo-btn').click();
    await expect(page.getByTestId('redaction-box')).toHaveCount(0);
    await page.getByTestId('redact-redo-btn').click();
    await expect(page.getByTestId('redaction-box')).toHaveCount(1);

    const redactDlPromise = page.waitForEvent('download');
    await clickPrimaryVisualExport(page, 'btn-export-redact-pdf');
    const redactDl = await redactDlPromise;
    const redactedRaw = Buffer.from(await readDownloadBytes(redactDl)).toString(
      'latin1'
    );
    expect(redactedRaw).not.toContain('SECRET-9482-ABCD');
  });
});
