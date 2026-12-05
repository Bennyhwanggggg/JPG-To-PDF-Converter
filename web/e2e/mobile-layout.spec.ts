import fs from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';
import { expect, test, type Page } from '@playwright/test';
import { OPENPDF_TOOL_SLUGS, type OpenPdfToolSlug } from '../src/lib/openpdfCatalog';

// Enforce genuine touch + mobile emulation across BOTH Playwright projects:
// - `chromium-desktop` becomes Mobile Chrome (`chromium`, `isMobile: true, hasTouch: true`)
// - `webkit-mobile-safari` runs Mobile Safari (`webkit`, `isMobile: true, hasTouch: true`)
test.use({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 2,
});

const MOBILE_VIEWPORTS = [
  { label: 'iPhone SE (320x568)', width: 320, height: 568, isLandscape: false },
  { label: 'iPhone 14/15 (390x844)', width: 390, height: 844, isLandscape: false },
  { label: 'Mobile Landscape (844x390)', width: 844, height: 390, isLandscape: true },
] as const;

interface MobileLayoutAuditResult {
  vw: number;
  vh: number;
  headerHeight: number;
  footerCount: number;
  pageOverflowPx: number;
  clippedElements: string[];
  smallFontInputs: string[];
  undersizedPortraitControls: string[];
}

async function assertMobileLayoutInvariants(
  page: Page,
  contextLabel: string,
  options: { checkPortraitTapTargets?: boolean } = {},
) {
  const checkTapTargets = options.checkPortraitTapTargets ?? true;

  const audit: MobileLayoutAuditResult = await page.evaluate((enforceTapTargets) => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const pageOverflowPx =
      Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - vw;

    const isRendered = (el: Element): boolean => {
      if (!(el instanceof HTMLElement || el instanceof SVGElement)) return false;
      if (el.closest('[data-seo-prerender]') || el.closest('.sr-only')) return false;
      let cur: Element | null = el;
      while (cur && cur !== document.body) {
        const style = window.getComputedStyle(cur);
        if (
          style.display === 'none' ||
          style.visibility === 'hidden' ||
          Number(style.opacity) === 0
        ) {
          return false;
        }
        cur = cur.parentElement;
      }
      const r = el.getBoundingClientRect();
      return r.width > 0.5 && r.height > 0.5;
    };

    const describeEl = (el: Element): string => {
      const tid = el.getAttribute('data-testid');
      const aria = el.getAttribute('aria-label');
      const txt = (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 26);
      return `${el.tagName.toLowerCase()}${tid ? `[data-testid="${tid}"]` : ''}${aria ? `[aria="${aria}"]` : ''}${txt ? `("${txt}")` : ''}`;
    };

    const clippedElements: string[] = [];
    for (const el of document.querySelectorAll(
      'header, nav, section, article, button, a[href], input, select, textarea, div[role="toolbar"], div[role="dialog"], [data-testid]',
    )) {
      if (!isRendered(el)) continue;
      const r = el.getBoundingClientRect();
      let inHorizScroll = false;
      let clippedByOverflowHidden = false;
      let p = el.parentElement;
      while (p && p !== document.body) {
        const ps = window.getComputedStyle(p);
        if (ps.overflowX === 'auto' || ps.overflowX === 'scroll') {
          inHorizScroll = true;
          break;
        }
        if (ps.overflowX === 'hidden' || ps.overflowX === 'clip') {
          const pr = p.getBoundingClientRect();
          if (r.right > pr.right + 1.5 || r.left < pr.left - 1.5) {
            clippedByOverflowHidden = true;
          }
        }
        p = p.parentElement;
      }
      if ((!inHorizScroll && (r.right > vw + 1.5 || r.left < -1.5)) || clippedByOverflowHidden) {
        clippedElements.push(
          `${describeEl(el)} [left=${Math.round(r.left)}, right=${Math.round(r.right)}, vw=${vw}]`,
        );
      }
    }

    const smallFontInputs: string[] = [];
    for (const el of document.querySelectorAll(
      'input, select, textarea, [contenteditable="true"], [contenteditable=""]',
    )) {
      if (!isRendered(el)) continue;
      if (el.tagName === 'INPUT') {
        const t = (el.getAttribute('type') || 'text').toLowerCase();
        if (['checkbox', 'radio', 'range', 'color', 'file', 'hidden'].includes(t)) continue;
      }
      const fs = Number.parseFloat(window.getComputedStyle(el).fontSize);
      if (fs < 15.9) {
        smallFontInputs.push(`${describeEl(el)} (${fs}px)`);
      }
    }

    const undersizedPortraitControls: string[] = [];
    if (enforceTapTargets && vh > 450 && vw < 1024) {
      for (const el of document.querySelectorAll(
        'button, a[href], summary, [role="button"], [role="tab"], input[type="color"]',
      )) {
        if (!isRendered(el)) continue;
        if (el instanceof HTMLButtonElement && el.disabled) continue;
        const r = el.getBoundingClientRect();
        if (r.width < 43.5 || r.height < 43.5) {
          undersizedPortraitControls.push(
            `${describeEl(el)} (${Math.round(r.width * 10) / 10}x${Math.round(r.height * 10) / 10}px)`,
          );
        }
      }
    }

    const header = document.querySelector('[data-testid="studio-header"]');
    const headerHeight = header ? Math.round(header.getBoundingClientRect().height) : 0;

    return {
      vw,
      vh,
      headerHeight,
      footerCount: document.querySelectorAll('footer').length,
      pageOverflowPx: Math.round(pageOverflowPx * 10) / 10,
      clippedElements,
      smallFontInputs,
      undersizedPortraitControls,
    };
  }, checkTapTargets);

  expect(audit.footerCount, `${contextLabel}: zero <footer>`).toBe(0);
  expect(audit.headerHeight, `${contextLabel}: single-line mobile header <= 56px`).toBeLessThanOrEqual(
    56,
  );
  expect(
    audit.pageOverflowPx,
    `${contextLabel}: zero horizontal page overflow (scrollWidth <= innerWidth)`,
  ).toBeLessThanOrEqual(1);
  expect(
    audit.clippedElements,
    `${contextLabel}: zero off-screen or overflow-clipped controls`,
  ).toEqual([]);
  expect(
    audit.smallFontInputs,
    `${contextLabel}: all visible mobile inputs/selects/textareas >= 16px`,
  ).toEqual([]);
  if (checkTapTargets) {
    expect(
      audit.undersizedPortraitControls,
      `${contextLabel}: all enabled portrait mobile controls >= 44x44px`,
    ).toEqual([]);
  }
}

async function loadSampleIntoTool(page: Page, slug: OpenPdfToolSlug) {
  if (
    slug === 'merge-pdf' ||
    slug === 'split-pdf' ||
    slug === 'organise-pdf' ||
    slug === 'jpg-to-pdf' ||
    slug === 'pdf-to-jpg'
  ) {
    const sampleBtn = page.getByTestId('load-sample-cta');
    if (await sampleBtn.isVisible()) {
      await sampleBtn.click();
      await expect(page.getByTestId('workspace-page-grid')).toBeVisible();
    }
    return;
  }

  if (
    slug === 'edit-pdf' ||
    slug === 'sign-pdf' ||
    slug === 'crop-pdf' ||
    slug === 'redact-pdf'
  ) {
    const visBtn = page.getByTestId('visual-load-sample');
    if (await visBtn.isVisible()) {
      await visBtn.click();
      await expect(page.getByTestId('visual-page-stage')).toBeVisible();
    }
    return;
  }

  if (slug === 'compress-pdf') {
    const btn = page.getByTestId('compress-load-sample');
    if (await btn.isVisible()) {
      await btn.click();
      await expect(page.getByTestId('compression-stats-card')).toBeVisible();
    }
    return;
  }

  if (slug === 'unlock-pdf') {
    const btn = page.getByTestId('unlock-load-locked-sample');
    if (await btn.isVisible()) {
      await btn.click();
      await expect(page.getByTestId('input-unlock-password')).toBeVisible();
    }
    return;
  }

  if (slug === 'rotate-pdf' || slug === 'page-numbers' || slug === 'watermark-pdf') {
    const btn = page.getByTestId('standalone-load-sample');
    if (await btn.isVisible()) {
      await btn.click();
      await expect(page.locator(`[data-testid^="btn-export-"]`)).toBeVisible();
    }
    return;
  }

  if (slug === 'pdf-scanner') {
    await page.getByTestId('btn-scan-load-sample').click();
    await expect(page.getByTestId('scan-card').first()).toBeVisible();
    return;
  }

  if (slug === 'compare-pdf') {
    await page.getByTestId('btn-compare-load-sample').click();
    await expect(page.getByTestId('compare-results-panel')).toBeVisible();
  }
}

test.describe('[Mobile Layout Regression] Hub, Modals & All 17 Tools Across 320px, 390px & Landscape', () => {
  test('Hub, search, category pills, InstallAppModal, and QuickToolSwitcher uphold mobile layout invariants across 320x568, 390x844, and 844x390', async ({
    page,
  }) => {
    for (const vp of MOBILE_VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('./');
      await expect(page.getByTestId('hub-hero-heading')).toBeVisible();

      const touchCapable = await page.evaluate(
        () =>
          'ontouchstart' in window ||
          navigator.maxTouchPoints > 0 ||
          window.matchMedia('(pointer: coarse)').matches,
      );
      expect(touchCapable).toBe(true);

      await assertMobileLayoutInvariants(page, `${vp.label} Hub`, {
        checkPortraitTapTargets: !vp.isLandscape,
      });

      // Populate search query so Clear Search button renders and verify >= 16px + >= 44x44px + .tap()
      await page.getByTestId('hub-tool-search').fill('pdf');
      await assertMobileLayoutInvariants(page, `${vp.label} Hub search active`, {
        checkPortraitTapTargets: !vp.isLandscape,
      });
      await page.getByLabel('Clear search').tap();

      // Open InstallAppModal via touch tap
      await page.getByTestId('install-app-button').tap();
      await expect(page.getByTestId('install-app-modal')).toBeVisible();
      await assertMobileLayoutInvariants(page, `${vp.label} InstallAppModal`, {
        checkPortraitTapTargets: !vp.isLandscape,
      });
      await page.getByTestId('install-modal-close').tap();

      // Open QuickToolSwitcher on a tool route (ensuring close & All Tools buttons are never clipped at 320px!)
      await page.goto('./merge-pdf/');
      await page.getByTestId('btn-quick-tool-switcher').tap();
      await expect(page.getByTestId('quick-tool-switcher-modal')).toBeVisible();
      await expect(page.getByTestId('btn-close-switcher')).toBeVisible();
      await expect(page.getByTestId('switcher-all-tools')).toBeVisible();
      await assertMobileLayoutInvariants(page, `${vp.label} QuickToolSwitcher`, {
        checkPortraitTapTargets: !vp.isLandscape,
      });
      await page.getByTestId('btn-close-switcher').tap();
      await expect(page.getByTestId('quick-tool-switcher-modal')).toBeHidden();
    }
  });

  test('All 17 OpenPDF tools pass empty + loaded-document mobile layout, >=16px input, dock-padding, and >=44x44px tap-target invariants across 320x568, 390x844 & 844x390', async ({
    page,
  }) => {
    test.setTimeout(180_000);

    for (const vp of MOBILE_VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });

      for (const slug of OPENPDF_TOOL_SLUGS) {
        await page.goto(`./${slug}/`);
        await assertMobileLayoutInvariants(page, `${vp.label} ${slug} (empty)`, {
          checkPortraitTapTargets: !vp.isLandscape,
        });

        await loadSampleIntoTool(page, slug);
        await assertMobileLayoutInvariants(page, `${vp.label} ${slug} (loaded)`, {
          checkPortraitTapTargets: !vp.isLandscape,
        });

        // Verify sticky bottom docks maintain horizontal safe-area padding >= 12px and never sit flush at x=0
        for (const dockId of [
          'mobile-action-dock',
          'visual-mobile-dock',
          'standalone-mobile-dock',
        ]) {
          const dock = page.getByTestId(dockId);
          if (await dock.isVisible()) {
            const pad = await dock.evaluate((el) => {
              const cs = window.getComputedStyle(el);
              return {
                left: Number.parseFloat(cs.paddingLeft),
                right: Number.parseFloat(cs.paddingRight),
              };
            });
            expect(pad.left, `${vp.label} ${slug} ${dockId} paddingLeft`).toBeGreaterThanOrEqual(
              12,
            );
            expect(pad.right, `${vp.label} ${slug} ${dockId} paddingRight`).toBeGreaterThanOrEqual(
              12,
            );
          }
        }

        // Exercise slide-up MobileBottomSheet & LightboxModal on Organise PDF
        if (slug === 'organise-pdf') {
          // Verify card Duplicate, Move, Rotate, Insert Blank & Delete controls are visible without :hover
          await expect(page.getByTestId('page-duplicate-0')).toBeVisible();
          await expect(page.getByTestId('page-rotate-0')).toBeVisible();
          await expect(page.getByTestId('page-delete-0')).toBeVisible();

          await page.getByTestId('mobile-options-trigger').click();
          await expect(page.getByTestId('mobile-options-sheet')).toBeVisible();
          await assertMobileLayoutInvariants(page, `${vp.label} MobileBottomSheet`, {
            checkPortraitTapTargets: !vp.isLandscape,
          });
          await page.getByTestId('mobile-options-close').click();

          await page.getByTestId('page-preview-trigger-0').click();
          await expect(page.getByTestId('lightbox-modal')).toBeVisible();
          await assertMobileLayoutInvariants(page, `${vp.label} LightboxModal`, {
            checkPortraitTapTargets: !vp.isLandscape,
          });
          await page.getByTestId('lightbox-close').click();

          // Reset shared workspace before next grid tool so empty state is audited cleanly too
          await page.getByTestId('clear-workspace-button').click();
        }
      }
    }
  });

  test('Touch pointer gestures, scroll-mode toggles, inline 16px editing, and mobile exports work cleanly across Organise, Edit, Sign, Crop, Redact, Compare & Scanner', async ({
    page,
  }) => {
    test.setTimeout(90_000);

    // 1. Organise PDF: touch pointer drag reorder on dedicated handle (`390x844`)
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('./organise-pdf/?sample=1');
    await expect(page.getByTestId('workspace-page-count')).toContainText('4 Pages');
    const initialFirstName = await page.getByTestId('page-name-0').textContent();
    const initialSecondName = await page.getByTestId('page-name-1').textContent();

    const handle0 = page.getByTestId('page-drag-handle-0');
    const card1 = page.getByTestId('page-card-1');
    const h0Box = await handle0.boundingBox();
    const c1Box = await card1.boundingBox();
    expect(h0Box).not.toBeNull();
    expect(c1Box).not.toBeNull();

    await page.evaluate(
      ({ startX, startY, endX, endY }) => {
        const el = document.querySelector('[data-testid="page-drag-handle-0"]')!;
        el.dispatchEvent(
          new PointerEvent('pointerdown', {
            bubbles: true,
            cancelable: true,
            pointerId: 41,
            pointerType: 'touch',
            clientX: startX,
            clientY: startY,
          }),
        );
        window.dispatchEvent(
          new PointerEvent('pointermove', {
            bubbles: true,
            cancelable: true,
            pointerId: 41,
            pointerType: 'touch',
            clientX: endX,
            clientY: endY,
          }),
        );
        window.dispatchEvent(
          new PointerEvent('pointerup', {
            bubbles: true,
            cancelable: true,
            pointerId: 41,
            pointerType: 'touch',
            clientX: endX,
            clientY: endY,
          }),
        );
      },
      {
        startX: h0Box!.x + h0Box!.width / 2,
        startY: h0Box!.y + h0Box!.height / 2,
        endX: c1Box!.x + c1Box!.width / 2,
        endY: c1Box!.y + c1Box!.height / 2,
      },
    );
    await expect(page.getByTestId('page-name-0')).toHaveText(initialSecondName!);
    await expect(page.getByTestId('page-name-1')).toHaveText(initialFirstName!);

    // 2. Edit PDF on narrow `320x568`: unselected text preserves touch scroll, tap edits >=16px, Done dismisses, Pen mode has 0px overflow
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('./edit-pdf/');
    await page.getByTestId('visual-load-sample').click();
    const firstText = page.getByTestId('existing-pdf-text').first();
    await expect(firstText).toBeVisible();

    const unselectedTouchAction = await firstText.evaluate(
      (el) => window.getComputedStyle(el).touchAction,
    );
    expect(unselectedTouchAction).toBe('manipulation');

    await firstText.tap();
    const inlineInput = page.getByTestId('inline-pdf-text-input');
    await expect(inlineInput).toBeVisible();
    await assertMobileLayoutInvariants(page, '320x568 Edit PDF inline editing');
    await page.getByTestId('contextual-done-btn').tap();
    await expect(inlineInput).toBeHidden();

    // Tapping neighboring image succeeds immediately without multi-row toolbar interception
    const firstImg = page.getByTestId('existing-pdf-image').first();
    await firstImg.scrollIntoViewIfNeeded();
    await firstImg.tap();
    await expect(page.getByTestId('replace-pdf-image-btn')).toBeVisible();
    await assertMobileLayoutInvariants(page, '320x568 Edit PDF image selected');
    await page.getByTestId('contextual-done-btn').tap();

    // Pen mode on 320x568 has zero horizontal overflow
    await page.getByTestId('edit-tool-pen').tap();
    await assertMobileLayoutInvariants(page, '320x568 Edit PDF pen mode');

    // 3. Sign PDF (`390x844`): touch signature stroke + placement + resize + export
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('./sign-pdf/');
    await page.getByTestId('visual-load-sample').click();
    const sigPad = page.getByTestId('signature-draw-pad');
    await expect(sigPad).toBeVisible();
    const padBox = await sigPad.boundingBox();
    expect(padBox).not.toBeNull();

    await page.evaluate(
      ({ x0, y0, x1, y1 }) => {
        const pad = document.querySelector('[data-testid="signature-draw-pad"]')!;
        pad.dispatchEvent(
          new PointerEvent('pointerdown', {
            bubbles: true,
            cancelable: true,
            pointerId: 51,
            pointerType: 'touch',
            clientX: x0,
            clientY: y0,
          }),
        );
        pad.dispatchEvent(
          new PointerEvent('pointermove', {
            bubbles: true,
            cancelable: true,
            pointerId: 51,
            pointerType: 'touch',
            clientX: x1,
            clientY: y1,
          }),
        );
        pad.dispatchEvent(
          new PointerEvent('pointerup', {
            bubbles: true,
            cancelable: true,
            pointerId: 51,
            pointerType: 'touch',
            clientX: x1,
            clientY: y1,
          }),
        );
      },
      {
        x0: padBox!.x + padBox!.width * 0.2,
        y0: padBox!.y + padBox!.height * 0.55,
        x1: padBox!.x + padBox!.width * 0.78,
        y1: padBox!.y + padBox!.height * 0.45,
      },
    );

    await page.getByTestId('place-signature-on-page-btn').tap();
    await expect(page.getByTestId('sig-contextual-bar')).toBeVisible();
    await assertMobileLayoutInvariants(page, '390x844 Sign PDF placed signature');
    await page.getByTestId('sig-done-btn').tap();

    const signDlPromise = page.waitForEvent('download');
    await page.getByTestId('btn-mobile-visual-export').tap();
    const signDl = await signDlPromise;
    const signedBytes = new Uint8Array(await fs.readFile((await signDl.path())!));
    expect((await PDFDocument.load(signedBytes)).getPageCount()).toBe(2);

    // 4. Crop PDF (`320x568`): Reset (0%) unclipped 44x44 handles + Scroll mode toggle
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('./crop-pdf/');
    await page.getByTestId('visual-load-sample').click();
    await page.getByTestId('crop-reset-btn').tap();
    await assertMobileLayoutInvariants(page, '320x568 Crop PDF 0% reset handles');

    await page.getByTestId('crop-mode-scroll').tap();
    const cropScrollTouchAction = await page
      .getByTestId('visual-page-stage')
      .evaluate((el) => window.getComputedStyle(el).touchAction);
    expect(cropScrollTouchAction).toBe('pan-y');
    await page.getByTestId('crop-mode-adjust').tap();

    // 5. Redact PDF (`390x844`): touch marquee draw + Scroll mode toggle
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('./redact-pdf/');
    await page.getByTestId('visual-load-sample').click();
    const redactStage = page.getByTestId('visual-page-stage');
    await redactStage.scrollIntoViewIfNeeded();
    const rBox = await redactStage.boundingBox();
    expect(rBox).not.toBeNull();

    await page.evaluate(
      ({ x0, y0, x1, y1 }) => {
        const st = document.querySelector('[data-testid="visual-page-stage"]')!;
        st.dispatchEvent(
          new PointerEvent('pointerdown', {
            bubbles: true,
            cancelable: true,
            pointerId: 61,
            pointerType: 'touch',
            clientX: x0,
            clientY: y0,
          }),
        );
        st.dispatchEvent(
          new PointerEvent('pointermove', {
            bubbles: true,
            cancelable: true,
            pointerId: 61,
            pointerType: 'touch',
            clientX: x1,
            clientY: y1,
          }),
        );
        st.dispatchEvent(
          new PointerEvent('pointerup', {
            bubbles: true,
            cancelable: true,
            pointerId: 61,
            pointerType: 'touch',
            clientX: x1,
            clientY: y1,
          }),
        );
      },
      {
        x0: rBox!.x + rBox!.width * 0.15,
        y0: rBox!.y + rBox!.height * 0.3,
        x1: rBox!.x + rBox!.width * 0.75,
        y1: rBox!.y + rBox!.height * 0.4,
      },
    );
    await expect(page.getByTestId('redaction-box')).toHaveCount(1);
    await assertMobileLayoutInvariants(page, '390x844 Redact PDF drawn box');

    await page.getByTestId('redact-mode-scroll').tap();
    const redactScrollTouchAction = await redactStage.evaluate(
      (el) => window.getComputedStyle(el).touchAction,
    );
    expect(redactScrollTouchAction).toBe('pan-y');

    // 6. PDF Scanner & Compare PDF (`320x568`)
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('./pdf-scanner/');
    await expect(page.getByTestId('scanner-file-input')).toHaveAttribute('capture', 'environment');
    expect(await page.getByTestId('scanner-gallery-input').getAttribute('capture')).toBeNull();
    await page.getByTestId('btn-scan-load-sample').tap();
    await assertMobileLayoutInvariants(page, '320x568 PDF Scanner card');

    await page.goto('./compare-pdf/');
    await page.getByTestId('btn-compare-load-sample').tap();
    await expect(page.getByTestId('compare-results-panel')).toBeVisible();
    await page.getByTestId('compare-mode-overlay').tap();
    await assertMobileLayoutInvariants(page, '320x568 Compare PDF overlay');
    await page.getByTestId('compare-mode-text').tap();
    await assertMobileLayoutInvariants(page, '320x568 Compare PDF text diff');
  });
});
