import fs from 'node:fs/promises';
import { expect, test, type Download, type Page } from '@playwright/test';
import { extractEditablePageElements } from '../src/lib/pdfPageInspector';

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

test.describe('Edit PDF High-Fidelity Font/Style Matching & Clean Studio UX', () => {
  test('matches original Serif, Bold Label + Regular Value, 11.5pt/1.38 Paragraph, Italic Note & Monospace Code in DOM and exported PDF', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('./edit-pdf/');
    await page.getByTestId('visual-load-sample').click();

    await expect(page.getByTestId('edit-pdf-toolbar')).toBeVisible();
    await expect(page.getByTestId('existing-pdf-text').first()).toBeVisible();
    await assertZeroHorizontalOverflow(page);

    // Ensure technical debug badges were removed for clean studio aesthetics
    await expect(page.locator('[data-testid="toggle-highlight-editable"]')).toHaveCount(0);
    await expect(page.locator('[data-testid="detected-elements-badge"]')).toHaveCount(0);

    // Inspect extracted DOM item metadata across all 5 regions
    const itemsMeta = await page
      .getByTestId('existing-pdf-text')
      .evaluateAll((els) =>
        els.map((el, idx) => ({
          idx,
          fontFamily: el.getAttribute('data-font-family'),
          bold: el.getAttribute('data-font-bold'),
          italic: el.getAttribute('data-font-italic'),
          pdfY: Number(el.getAttribute('data-pdf-y') || '0'),
        }))
      );
    expect(itemsMeta.length).toBeGreaterThanOrEqual(8);

    // Helper to locate an existing text block by clicking/inspecting or matching extracted order:
    // Region 1: Heading (top-most serif bold item at y < 0.16)
    const headingIdx = itemsMeta.findIndex(
      (m) => m.fontFamily === 'serif' && m.bold === 'true' && m.pdfY < 0.16
    );
    expect(headingIdx).toBeGreaterThanOrEqual(0);

    const existingItems = page.getByTestId('existing-pdf-text');

    // 1. Click Bold Navy Serif Heading -> verify unclipped contextual format bar & exact style
    await existingItems.nth(headingIdx).scrollIntoViewIfNeeded();
    await existingItems.nth(headingIdx).click();

    const textarea = page.getByTestId('inline-pdf-text-input');
    await expect(textarea).toBeVisible();
    await expect(textarea).toHaveValue(/Executive Verification/);

    const formatBar = page.getByTestId('contextual-format-bar');
    await expect(formatBar).toBeVisible();
    await expect(page.getByTestId('contextual-font-serif')).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await expect(page.getByTestId('contextual-bold-btn')).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await expect(page.getByTestId('contextual-font-size')).toHaveText('20pt');
    await expect(page.getByTestId('contextual-color-input')).toHaveValue('#1e3a8a');

    // Contextual bar for top-of-page heading must flip below so it is never clipped above stage
    const stageBox = await page.getByTestId('edit-pdf-page-stage').boundingBox();
    const barBox = await formatBar.boundingBox();
    expect(stageBox).not.toBeNull();
    expect(barBox).not.toBeNull();
    expect(barBox!.y).toBeGreaterThanOrEqual(stageBox!.y);

    await textarea.fill('Executive Verification & Release Charter');
    await page.keyboard.press('Escape');

    // 2. Form Row: find Regular sans value right after Bold sans "Full Name:" label
    const firstBoldSansIdx = itemsMeta.findIndex(
      (m) => m.fontFamily === 'sans' && m.bold === 'true'
    );
    expect(firstBoldSansIdx).toBeGreaterThanOrEqual(0);
    const fullNameValueIdx = itemsMeta.findIndex(
      (m, i) =>
        i > firstBoldSansIdx &&
        m.fontFamily === 'sans' &&
        m.bold === 'false' &&
        Math.abs(m.pdfY - itemsMeta[firstBoldSansIdx].pdfY) < 0.01
    );
    expect(fullNameValueIdx).toBeGreaterThan(firstBoldSansIdx);

    await existingItems.nth(fullNameValueIdx).scrollIntoViewIfNeeded();
    await existingItems.nth(fullNameValueIdx).click();
    await expect(textarea).toHaveValue('Christopher Alexander');
    await expect(page.getByTestId('contextual-font-sans')).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await expect(page.getByTestId('contextual-bold-btn')).toHaveAttribute(
      'aria-pressed',
      'false'
    );
    await expect(page.getByTestId('contextual-font-size')).toHaveText('11pt');
    await expect(page.getByTestId('contextual-color-input')).toHaveValue('#111827');

    await textarea.fill('Eleanor Vance');
    await expect(page.getByTestId('live-source-mask').first()).toBeVisible();
    await page.keyboard.press('Escape');

    // 3. 4-Line Serif Body Paragraph (11.5pt, 1.38 leading, #1f2937)
    const bodyIdx = itemsMeta.findIndex(
      (m) => m.fontFamily === 'serif' && m.bold === 'false' && m.italic === 'false'
    );
    expect(bodyIdx).toBeGreaterThanOrEqual(0);

    await existingItems.nth(bodyIdx).scrollIntoViewIfNeeded();
    await existingItems.nth(bodyIdx).click();
    const origBodyVal = await textarea.inputValue();
    expect(origBodyVal).toContain('architectural specifications');
    await expect(page.getByTestId('contextual-font-serif')).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await expect(page.getByTestId('contextual-font-size')).toHaveText('11.5pt');
    await expect(page.getByTestId('contextual-color-input')).toHaveValue('#1f2937');

    // Verify computed DOM font-family & line-height ratio on the paragraph editor
    const bodyCss = await textarea.evaluate((el) => {
      const cs = window.getComputedStyle(el);
      const fs = Number.parseFloat(cs.fontSize);
      const lh = Number.parseFloat(cs.lineHeight);
      return {
        fontFamily: cs.fontFamily,
        inlineFontSize: el.style.fontSize,
        inlineLineHeight: el.style.lineHeight,
        computedRatio: lh / Math.max(1, fs),
      };
    });
    expect(bodyCss.fontFamily.toLowerCase()).toContain('times');
    expect(Number.parseFloat(bodyCss.inlineLineHeight)).toBeCloseTo(1.38, 2);

    await textarea.fill(
      origBodyVal.replace(
        'thoroughly audited for strict',
        'carefully verified for complete'
      )
    );
    await page.keyboard.press('Escape');

    // 4. Italic Note (serif, italic, 10pt, #475569)
    const italicIdx = itemsMeta.findIndex(
      (m) => m.fontFamily === 'serif' && m.italic === 'true'
    );
    expect(italicIdx).toBeGreaterThanOrEqual(0);

    await existingItems.nth(italicIdx).scrollIntoViewIfNeeded();
    await existingItems.nth(italicIdx).click();
    await expect(textarea).toHaveValue(/Note: Amendments/);
    await expect(page.getByTestId('contextual-italic-btn')).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await expect(page.getByTestId('contextual-color-input')).toHaveValue('#475569');
    const italicStyle = await textarea.evaluate(
      (el) => window.getComputedStyle(el).fontStyle
    );
    expect(italicStyle).toBe('italic');

    await textarea.fill(
      'Note: Updated records keep exact italic serif styling and slate ink.'
    );
    await page.keyboard.press('Escape');

    // 5. Monospace Reference ID (mono, 10pt, #0f766e)
    const monoIdx = itemsMeta.findIndex((m) => m.fontFamily === 'mono');
    expect(monoIdx).toBeGreaterThanOrEqual(0);

    await existingItems.nth(monoIdx).scrollIntoViewIfNeeded();
    await existingItems.nth(monoIdx).click();
    await expect(textarea).toHaveValue(/REF-CODE:/);
    await expect(page.getByTestId('contextual-font-mono')).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await expect(page.getByTestId('contextual-color-input')).toHaveValue('#0f766e');
    const monoFontCss = await textarea.evaluate(
      (el) => window.getComputedStyle(el).fontFamily
    );
    expect(monoFontCss.toLowerCase()).toContain('courier');

    await textarea.fill('REF-CODE: OPDF-2026-7788-OK');
    await page.keyboard.press('Escape');

    // Export Edited PDF and inspect exported PDF fonts, sizes, leading & ink colors!
    const dlPromise = page.waitForEvent('download');
    await clickPrimaryVisualExport(page, 'btn-export-edit-pdf');
    const download = await dlPromise;
    expect(download.suggestedFilename()).toMatch(/-edited\.pdf$/);

    const exportedBytes = await readDownloadBytes(download);
    const reInspected = await extractEditablePageElements(exportedBytes, 0);

    const expHeading = reInspected.textItems.find((t) =>
      t.text.includes('Release Charter')
    );
    expect(expHeading).toBeDefined();
    expect(expHeading!.fontFamily).toBe('serif');
    expect(expHeading!.bold).toBe(true);
    expect(expHeading!.textColor).toBe('#1e3a8a');

    const expLabel = reInspected.textItems.find((t) => t.text.trim() === 'Full Name:');
    const expVal = reInspected.textItems.find((t) => t.text.trim() === 'Eleanor Vance');
    expect(expLabel).toBeDefined();
    expect(expLabel!.bold).toBe(true);
    expect(expVal).toBeDefined();
    expect(expVal!.bold).toBe(false);
    expect(expVal!.fontFamily).toBe('sans');
    expect(expVal!.textColor).toBe('#111827');

    const expBody = reInspected.textItems.find((t) =>
      t.text.includes('carefully verified for complete')
    );
    expect(expBody).toBeDefined();
    expect(expBody!.fontFamily).toBe('serif');
    expect(expBody!.fontSizePt).toBe(11.5);
    expect(expBody!.lineHeight).toBeCloseTo(1.38, 2);
    expect(expBody!.textColor).toBe('#1f2937');

    const expItalic = reInspected.textItems.find((t) =>
      t.text.includes('keep exact italic serif')
    );
    expect(expItalic).toBeDefined();
    expect(expItalic!.fontFamily).toBe('serif');
    expect(expItalic!.italic).toBe(true);
    expect(expItalic!.textColor).toBe('#475569');

    const expMono = reInspected.textItems.find((t) =>
      t.text.includes('OPDF-2026-7788-OK')
    );
    expect(expMono).toBeDefined();
    expect(expMono!.fontFamily).toBe('mono');
    expect(expMono!.textColor).toBe('#0f766e');

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('+ Text click-and-drag marquee creation, right-edge wide single-click, and 1-click re-editing', async ({
    page,
  }) => {
    await page.goto('./edit-pdf/');
    await page.getByTestId('visual-load-sample').click();
    await expect(page.getByTestId('edit-pdf-page-stage')).toBeVisible();

    const stage = page.getByTestId('edit-pdf-page-stage');
    await stage.scrollIntoViewIfNeeded();
    const box = await stage.boundingBox();
    expect(box).not.toBeNull();

    // 1. Click-and-drag marquee text box creation within visible upper-mid stage
    await page.getByTestId('edit-tool-text').click();
    await stage.scrollIntoViewIfNeeded();
    const dragBox = await stage.boundingBox();
    expect(dragBox).not.toBeNull();
    const startX = dragBox!.x + dragBox!.width * 0.12;
    const startY = dragBox!.y + dragBox!.height * 0.42;
    const endX = dragBox!.x + dragBox!.width * 0.56;
    const endY = dragBox!.y + dragBox!.height * 0.47;

    await page.mouse.move(startX, startY);
    await page.mouse.down();
    await page.mouse.move(endX, endY, { steps: 6 });
    await page.mouse.up();

    const addedInput = page.getByTestId('inline-added-text-input');
    await expect(addedInput).toBeVisible();
    await addedInput.fill('Dragged Marquee Annotation Box');
    await page.keyboard.press('Escape');

    const firstAdded = page.getByTestId('added-pdf-text').first();
    const firstBox = await firstAdded.boundingBox();
    expect(firstBox).not.toBeNull();
    expect(firstBox!.width).toBeGreaterThan(dragBox!.width * 0.35);

    // 2. Single-click near right edge (x = 0.86) must clamp horizontally instead of collapsing 1-char wide
    await page.getByTestId('edit-tool-text').click();
    const preClickBox = await stage.boundingBox();
    await stage.click({
      position: {
        x: preClickBox!.width * 0.86,
        y: preClickBox!.height * 0.36,
      },
    });

    await expect(addedInput).toBeVisible();
    await addedInput.fill('Right-Edge Wide Text');
    await page.keyboard.press('Escape');
    // Click blank top-left margin to deselect
    await stage.click({ position: { x: 8, y: 8 } });

    const secondAdded = page.getByTestId('added-pdf-text').nth(1);
    await secondAdded.scrollIntoViewIfNeeded();
    const refreshedBox = await stage.boundingBox();
    const secondBox = await secondAdded.boundingBox();
    expect(secondBox).not.toBeNull();
    expect(secondBox!.width).toBeGreaterThan(refreshedBox!.width * 0.3);

    // 3. Single-click directly back onto the added text body to re-enter inline edit mode!
    await secondAdded.click();
    await expect(addedInput).toBeVisible();
    await expect(addedInput).toHaveValue('Right-Edge Wide Text');
  });

  test('Sign PDF: real-time ink drawing, 1-click placement, and multi-page signature export', async ({
    page,
  }) => {
    await page.goto('./sign-pdf/');
    await page.getByTestId('visual-load-sample').click();
    await expect(page.getByTestId('signature-draw-pad')).toBeVisible();
    await expect(page.getByTestId('sign-page-indicator')).toHaveText('1 / 2');

    // Wait for layout stabilization after workspace sync before reading canvas coordinates
    await page.waitForTimeout(200);
    const pad = page.getByTestId('signature-draw-pad');
    await pad.scrollIntoViewIfNeeded();
    const padBox = await pad.boundingBox();
    expect(padBox).not.toBeNull();

    // Draw signature stroke across the pad
    await page.mouse.move(padBox!.x + padBox!.width * 0.2, padBox!.y + padBox!.height * 0.55);
    await page.mouse.down();
    await page.mouse.move(padBox!.x + padBox!.width * 0.45, padBox!.y + padBox!.height * 0.35, {
      steps: 5,
    });
    await page.mouse.move(padBox!.x + padBox!.width * 0.75, padBox!.y + padBox!.height * 0.6, {
      steps: 5,
    });
    await page.mouse.up();

    await page.getByTestId('checkbox-sign-all-pages').check();
    await page.getByTestId('place-signature-on-page-btn').click();

    await expect(
      page.locator('[data-testid="signature-placement-box"][data-placed-signature="true"]')
    ).toBeVisible();

    const dlPromise = page.waitForEvent('download');
    await clickPrimaryVisualExport(page, 'btn-export-sign-pdf');
    const dl = await dlPromise;
    expect(dl.suggestedFilename()).toMatch(/-signed\.pdf$/);

    const signedBytes = await readDownloadBytes(dl);
    const p0 = await extractEditablePageElements(signedBytes, 0);
    const p1 = await extractEditablePageElements(signedBytes, 1);
    expect(p0.imageItems.length).toBeGreaterThanOrEqual(2); // original badge + signature
    expect(p1.imageItems.length).toBeGreaterThanOrEqual(1); // signature on page 2
  });
});
