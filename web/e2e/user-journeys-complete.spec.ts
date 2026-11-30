import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import { expect, test, type Download, type Page } from '@playwright/test';
import { OPENPDF_TOOL_SLUGS } from '../src/lib/openpdfCatalog';
import { encodeRgbaToJpegBytes } from '../src/lib/pdfCompressUnlockRedact';
import { extractEditablePageElements } from '../src/lib/pdfPageInspector';
import { encodeRgbaToPng } from '../src/lib/pngCodec';
import { buildSampleLockedPdfBytes } from '../src/lib/sampleFiles';

const rawBasePath = process.env.VITE_BASE_PATH || '/';
const normalizedBasePath = rawBasePath.startsWith('/')
  ? rawBasePath.endsWith('/')
    ? rawBasePath
    : `${rawBasePath}/`
  : `/${rawBasePath}/`;
const distDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist');

const PDF_MAGIC = '%PDF-';
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG_MAGIC = [0xff, 0xd8, 0xff];
const ZIP_MAGIC = [0x50, 0x4b, 0x03, 0x04];

interface JourneyTelemetry {
  pageErrors: string[];
  consoleErrors: string[];
  failedAssetRequests: string[];
  externalEgressUrls: string[];
  setExpectingOffline: (offline: boolean) => void;
  assertClean: () => Promise<void>;
}

function attachJourneyGuards(page: Page): JourneyTelemetry {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  const failedAssetRequests: string[] = [];
  const externalEgressUrls: string[] = [];
  let expectingOffline = false;

  page.on('pageerror', (err) => {
    pageErrors.push(err.stack || err.message);
  });

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });

  page.on('request', (req) => {
    const url = req.url();
    if (url.startsWith('data:') || url.startsWith('blob:') || url.startsWith('about:')) {
      return;
    }
    try {
      const parsed = new URL(url);
      if (parsed.hostname !== '127.0.0.1' && parsed.hostname !== 'localhost') {
        externalEgressUrls.push(url);
      }
    } catch {
      externalEgressUrls.push(url);
    }
  });

  page.on('requestfailed', (req) => {
    const url = req.url();
    if (url.startsWith('blob:') || url.startsWith('data:') || url.startsWith('about:')) {
      return;
    }
    const errText = req.failure()?.errorText ?? '';
    if (/ERR_ABORTED|cancelled|canceled|NS_BINDING_ABORTED/i.test(errText)) {
      return;
    }
    if (expectingOffline && (url.endsWith('/sw.js') || /internet_disconnected|offline/i.test(errText))) {
      return;
    }
    failedAssetRequests.push(`${req.method()} ${url} (${errText})`);
  });

  page.on('response', (res) => {
    const url = res.url();
    if (url.startsWith('blob:') || url.startsWith('data:')) return;
    if (res.status() >= 400) {
      failedAssetRequests.push(`HTTP ${res.status()} ${url}`);
    }
  });

  return {
    pageErrors,
    consoleErrors,
    failedAssetRequests,
    externalEgressUrls,
    setExpectingOffline: (offline: boolean) => {
      expectingOffline = offline;
    },
    assertClean: async () => {
      expect(await page.locator('footer').count(), 'Calm UI invariant: zero <footer> elements').toBe(0);
      await expect(
        page.locator('[data-agent-action="open-agent-guide"]'),
        'Calm UI invariant: zero visible Agents buttons',
      ).toHaveCount(0);
      expect(pageErrors, 'Expected 0 pageerror events').toEqual([]);
      expect(consoleErrors, 'Expected 0 console.error messages').toEqual([]);
      expect(failedAssetRequests, 'Expected 0 failed asset requests').toEqual([]);
      expect(externalEgressUrls, 'Expected 0 external network egress requests').toEqual([]);
    },
  };
}

async function readDownloadBytes(download: Download): Promise<Uint8Array> {
  const filePath = await download.path();
  if (!filePath) {
    throw new Error('Playwright download path unavailable');
  }
  return new Uint8Array(await fs.readFile(filePath));
}

function assertPdfMagicHeader(bytes: Uint8Array): void {
  expect(bytes.byteLength).toBeGreaterThan(100);
  const header = Buffer.from(bytes.subarray(0, 5)).toString('ascii');
  expect(header).toBe(PDF_MAGIC);
}

function assertStartsWithBytes(bytes: Uint8Array, prefix: number[], label: string): void {
  expect(bytes.byteLength, `${label} byte length`).toBeGreaterThan(prefix.length + 8);
  expect(Array.from(bytes.subarray(0, prefix.length)), `${label} magic bytes`).toEqual(prefix);
}

async function extractPdfTextsPerPage(pdfBytes: Uint8Array): Promise<string[]> {
  const loadingTask = pdfjsLib.getDocument({
    data: pdfBytes.slice(),
    isEvalSupported: false,
    disableFontFace: true,
    verbosity: pdfjsLib.VerbosityLevel.ERRORS,
  });
  const doc = await loadingTask.promise;
  try {
    const pages: string[] = [];
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      try {
        const tc = await page.getTextContent();
        const pageStr = tc.items
          .map((item) => ('str' in item ? item.str : ''))
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim();
        pages.push(pageStr);
      } finally {
        page.cleanup();
      }
    }
    return pages;
  } finally {
    await doc.destroy();
  }
}

async function createCustomPdfBuffer(options: {
  pages: Array<{
    heading: string;
    body?: string;
    secretLine?: string;
    landscape?: boolean;
    embedBadge?: boolean;
  }>;
  title?: string;
  author?: string;
}): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const regular = await doc.embedFont(StandardFonts.Helvetica);

  if (options.title) doc.setTitle(options.title);
  if (options.author) doc.setAuthor(options.author);

  const badgeRgba = new Uint8Array(96 * 64 * 4);
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 96; x++) {
      const idx = (y * 96 + x) * 4;
      badgeRgba[idx] = (x * 3) & 0xff;
      badgeRgba[idx + 1] = (y * 4) & 0xff;
      badgeRgba[idx + 2] = 180;
      badgeRgba[idx + 3] = 255;
    }
  }
  const badgePng = encodeRgbaToPng(96, 64, badgeRgba);

  for (const spec of options.pages) {
    const w = spec.landscape ? 841.89 : 595.28;
    const h = spec.landscape ? 595.28 : 841.89;
    const p = doc.addPage([w, h]);
    p.drawRectangle({ x: 0, y: 0, width: w, height: h, color: rgb(1, 1, 1) });
    p.drawText(spec.heading, {
      x: 48,
      y: h - 64,
      size: 18,
      font: bold,
      color: rgb(0.08, 0.14, 0.28),
    });
    if (spec.body) {
      p.drawText(spec.body, {
        x: 48,
        y: h - 104,
        size: 12,
        font: regular,
        color: rgb(0.18, 0.22, 0.3),
      });
    }
    if (spec.secretLine) {
      // Positioned deterministically at visual y ~= 0.50 (middle band) for manual redaction box testing
      p.drawText(spec.secretLine, {
        x: 48,
        y: h * 0.5,
        size: 14,
        font: bold,
        color: rgb(0.75, 0.1, 0.1),
      });
    }
    if (spec.embedBadge) {
      const embedded = await doc.embedPng(badgePng);
      p.drawImage(embedded, { x: w - 180, y: h - 160, width: 120, height: 80 });
    }
  }

  return Buffer.from(await doc.save({ useObjectStreams: false }));
}

function createSyntheticPngBuffer(width = 160, height = 120, tint: [number, number, number] = [37, 99, 235]): Buffer {
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const border = x < 6 || x >= width - 6 || y < 6 || y >= height - 6;
      rgba[idx] = border ? 15 : tint[0];
      rgba[idx + 1] = border ? 23 : tint[1];
      rgba[idx + 2] = border ? 42 : tint[2];
      rgba[idx + 3] = 255;
    }
  }
  return Buffer.from(encodeRgbaToPng(width, height, rgba));
}

function createSyntheticJpegBuffer(width = 180, height = 130): Buffer {
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      rgba[idx] = Math.min(255, 40 + Math.round((x / width) * 180));
      rgba[idx] = Math.min(255, rgba[idx]);
      rgba[idx + 1] = Math.min(255, 80 + Math.round((y / height) * 140));
      rgba[idx + 2] = 160;
      rgba[idx + 3] = 255;
    }
  }
  return Buffer.from(encodeRgbaToJpegBytes(rgba, width, height, 0.9));
}

async function createMultiFontShowcasePdfBuffer(): Promise<Buffer> {
  const pdfDoc = await PDFDocument.create();
  const timesBold = await pdfDoc.embedFont(StandardFonts.TimesRomanBold);
  const timesRoman = await pdfDoc.embedFont(StandardFonts.TimesRoman);
  const timesItalic = await pdfDoc.embedFont(StandardFonts.TimesRomanItalic);
  const helvBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const helvRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const courier = await pdfDoc.embedFont(StandardFonts.Courier);

  const page1 = pdfDoc.addPage([595.28, 841.89]);
  page1.drawRectangle({ x: 0, y: 0, width: 595.28, height: 841.89, color: rgb(1, 1, 1) });
  page1.drawText('Executive Verification & Architecture Packet', {
    x: 48,
    y: 756,
    size: 20,
    font: timesBold,
    color: rgb(30 / 255, 58 / 255, 138 / 255),
  });
  page1.drawText('Full Name:', {
    x: 48,
    y: 698,
    size: 11,
    font: helvBold,
    color: rgb(17 / 255, 24 / 255, 39 / 255),
  });
  page1.drawText('Christopher Alexander', {
    x: 118,
    y: 698,
    size: 11,
    font: helvRegular,
    color: rgb(17 / 255, 24 / 255, 39 / 255),
  });

  const stampPng = createSyntheticPngBuffer(140, 84, [20, 184, 166]);
  const embeddedStamp = await pdfDoc.embedPng(stampPng);
  page1.drawImage(embeddedStamp, { x: 396, y: 636, width: 148, height: 84 });

  const bodyFontSize = 11.5;
  const bodyStep = bodyFontSize * 1.38;
  const paragraphLines = [
    'This document certifies that all architectural specifications, client-side cryptographic',
    'controls, and local browser rendering pipelines have been thoroughly audited for strict',
    'zero-upload privacy compliance across modern desktop and mobile browser engines',
    'prior to production release approval by the designated engineering committee.',
  ];
  paragraphLines.forEach((line, idx) => {
    page1.drawText(line, {
      x: 48,
      y: 586 - idx * bodyStep,
      size: bodyFontSize,
      font: timesRoman,
      color: rgb(31 / 255, 41 / 255, 55 / 255),
    });
  });

  page1.drawText('Note: Amendments to this record must retain consistent typography.', {
    x: 48,
    y: 488,
    size: 10,
    font: timesItalic,
    color: rgb(71 / 255, 85 / 255, 105 / 255),
  });
  page1.drawText('REF-CODE: OPDF-2026-9042-AU', {
    x: 48,
    y: 454,
    size: 10,
    font: courier,
    color: rgb(15 / 255, 118 / 255, 110 / 255),
  });

  const page2 = pdfDoc.addPage([595.28, 841.89]);
  page2.drawRectangle({ x: 0, y: 0, width: 595.28, height: 841.89, color: rgb(1, 1, 1) });
  page2.drawText('Schedule B — Release Sign-Off & Attestation', {
    x: 48,
    y: 756,
    size: 18,
    font: timesBold,
    color: rgb(30 / 255, 58 / 255, 138 / 255),
  });

  return Buffer.from(await pdfDoc.save({ useObjectStreams: true }));
}

function isMobileViewport(page: Page): boolean {
  return (page.viewportSize()?.width ?? 1440) < 1024;
}

async function withGridInspector(
  page: Page,
  configureFn: (prefix: 'desktop' | 'mobile') => Promise<void>,
): Promise<void> {
  if (isMobileViewport(page)) {
    await page.getByTestId('mobile-options-trigger').click();
    await expect(page.getByTestId('mobile-options-sheet')).toBeVisible();
    await configureFn('mobile');
    await page.getByTestId('mobile-options-close').click();
    await expect(page.getByTestId('mobile-options-sheet')).toBeHidden();
  } else {
    await expect(page.getByTestId('desktop-inspector')).toBeVisible();
    await configureFn('desktop');
  }
}

async function exportFromGridStudio(page: Page): Promise<Download> {
  const dlPromise = page.waitForEvent('download');
  if (isMobileViewport(page)) {
    await page.getByTestId('mobile-export-button').click();
  } else {
    await page.getByTestId('desktop-export-button').click();
  }
  return dlPromise;
}

async function exportFromStandaloneTool(page: Page, desktopTestId: string): Promise<Download> {
  const dlPromise = page.waitForEvent('download');
  const mobileDockBtn = page.getByTestId('btn-mobile-standalone-export');
  if (await mobileDockBtn.isVisible()) {
    await mobileDockBtn.click();
  } else {
    await page.getByTestId(desktopTestId).click();
  }
  return dlPromise;
}

async function exportFromVisualStudio(page: Page, desktopTestId: string): Promise<Download> {
  const dlPromise = page.waitForEvent('download');
  const mobileBtn = page.getByTestId('btn-mobile-visual-export');
  if (await mobileBtn.isVisible()) {
    await mobileBtn.click();
  } else {
    await page.getByTestId(desktopTestId).click();
  }
  return dlPromise;
}

test.describe('[Complete User Journeys] 1. Hub, Navigation, Deep-Linking, Theme, Install & 404 Recovery', () => {
  test('Hub landing, base-path parity, category filters, live search (exact/partial/empty/reset), theme persistence, Install modal (Escape/X/backdrop), and WebMCP + window.openpdf SDK', async ({
    page,
    request,
  }) => {
    const guards = attachJourneyGuards(page);

    await page.addInitScript(() => {
      const registered: string[] = [];
      (window as unknown as Record<string, unknown>).__journeyWebMcpNames = registered;
      Object.defineProperty(navigator, 'modelContext', {
        configurable: true,
        value: {
          registerTool: (tool: { name: string }) => {
            registered.push(tool.name);
          },
        },
      });
    });

    const landingRes = await request.get('./');
    expect(landingRes.status()).toBe(200);
    expect(fsSync.existsSync(path.join(distDir, 'CNAME'))).toBe(false);

    await page.goto('./');
    await expect(page.getByTestId('hub-hero-heading')).toHaveText(
      'All your PDF tools, right in your browser.',
    );
    await expect(page.getByTestId('hub-tools-grid').locator('a')).toHaveCount(
      OPENPDF_TOOL_SLUGS.length,
    );

    // Verify base path awareness (works on both `/` and `/JPG-To-PDF-Converter/`)
    const currentPathname = new URL(page.url()).pathname;
    expect(currentPathname).toBe(normalizedBasePath);

    // Verify window.openpdf SDK & navigator.modelContext WebMCP availability
    const agentCheck = await page.evaluate(() => {
      const sdk = window.openpdf;
      const mcpNames = ((window as unknown as Record<string, unknown>).__journeyWebMcpNames ??
        []) as string[];
      return {
        hasSdk: Boolean(sdk),
        version: sdk?.version ?? '',
        toolCount: sdk?.listTools().length ?? 0,
        state: sdk?.getState(),
        mcpCount: mcpNames.length,
        hasInspectMcp: mcpNames.includes('openpdf_inspect_pdf'),
      };
    });
    expect(agentCheck.hasSdk).toBe(true);
    expect(agentCheck.toolCount).toBe(17);
    expect(agentCheck.state?.activeTool).toBeNull();
    expect(agentCheck.mcpCount).toBe(18);
    expect(agentCheck.hasInspectMcp).toBe(true);

    // Category filtering across all 4 categories + reset to All
    const categoryCounts: Array<{ id: string; minCount: number; expectedSlug: string }> = [
      { id: 'organize', minCount: 4, expectedSlug: 'merge-pdf' },
      { id: 'convert', minCount: 4, expectedSlug: 'jpg-to-pdf' },
      { id: 'edit-sign', minCount: 4, expectedSlug: 'edit-pdf' },
      { id: 'optimize-security', minCount: 3, expectedSlug: 'redact-pdf' },
    ];
    let sumCategories = 0;
    for (const cat of categoryCounts) {
      await page.getByTestId(`category-pill-${cat.id}`).click();
      await expect(page.getByTestId(`tool-card-${cat.expectedSlug}`)).toBeVisible();
      const count = await page.getByTestId('hub-tools-grid').locator('a').count();
      expect(count).toBeGreaterThanOrEqual(cat.minCount);
      sumCategories += count;
    }
    expect(sumCategories).toBe(17);
    await page.getByTestId('category-pill-all').click();
    await expect(page.getByTestId('hub-tools-grid').locator('a')).toHaveCount(17);

    // Live search: exact, partial, clear button, zero-match empty state + "Show all tools" reset
    const searchInput = page.getByTestId('hub-tool-search');
    await searchInput.fill('Watermark PDF');
    await expect(page.getByTestId('tool-card-watermark-pdf')).toBeVisible();
    await expect(page.getByTestId('hub-tools-grid').locator('a')).toHaveCount(1);

    await page.getByRole('button', { name: 'Clear search' }).click();
    await expect(searchInput).toHaveValue('');
    await expect(page.getByTestId('hub-tools-grid').locator('a')).toHaveCount(17);

    await searchInput.fill('sign');
    await expect(page.getByTestId('tool-card-sign-pdf')).toBeVisible();

    await searchInput.fill('zzzz-no-such-pdf-tool-999');
    await expect(page.getByText(/No tools matched/i)).toBeVisible();
    await expect(page.getByTestId('hub-tools-grid')).toHaveCount(0);

    await page.getByRole('button', { name: 'Show all tools' }).click();
    await expect(searchInput).toHaveValue('');
    await expect(page.getByTestId('hub-tools-grid').locator('a')).toHaveCount(17);

    // Light / Dark theme toggle + persistence across full page reload
    const initialIsDark = await page.evaluate(() =>
      document.documentElement.classList.contains('dark'),
    );
    await page.getByTestId('theme-toggle').click();
    const toggledTheme = initialIsDark ? 'light' : 'dark';
    await expect
      .poll(() => page.evaluate(() => document.documentElement.dataset.theme))
      .toBe(toggledTheme);
    expect(await page.evaluate(() => window.localStorage.getItem('openpdf-theme'))).toBe(
      toggledTheme,
    );

    await page.reload();
    await expect(page.getByTestId('hub-hero-heading')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe(toggledTheme);

    // Toggle back to clean light theme
    if (toggledTheme === 'dark') {
      await page.getByTestId('theme-toggle').click();
      await expect
        .poll(() => page.evaluate(() => document.documentElement.dataset.theme))
        .toBe('light');
    }

    // Install App modal: open -> platform tabs -> Escape close -> X button close -> backdrop close
    await page.getByTestId('install-app-button').click();
    const installModal = page.getByTestId('install-app-modal');
    await expect(installModal).toBeVisible();
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('hidden');

    await page.getByTestId('install-tab-ios').click();
    await expect(page.getByTestId('install-instructions-ios')).toContainText('Add to Home Screen');
    await page.getByTestId('install-tab-macos').click();
    await expect(page.getByTestId('install-instructions-macos')).toContainText('Add to Dock');
    await page.getByTestId('install-tab-desktop').click();
    await expect(page.getByTestId('install-instructions-desktop')).toBeVisible();

    // 1. Dismiss with Escape
    await page.keyboard.press('Escape');
    await expect(installModal).toBeHidden();
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('');

    // 2. Dismiss with Close button
    await page.getByTestId('install-app-button').click();
    await expect(installModal).toBeVisible();
    await page.getByTestId('install-modal-close').click();
    await expect(installModal).toBeHidden();

    // 3. Dismiss by clicking backdrop outside modal card (top-left corner is outside both centered desktop & bottom mobile sheets)
    await page.getByTestId('install-app-button').click();
    await expect(installModal).toBeVisible();
    await installModal.click({ position: { x: 8, y: 8 } });
    await expect(installModal).toBeHidden();

    await guards.assertClean();
  });

  test('Direct deep-links, ?sample=1 auto-loading across tool families, OpenPDF / <Tool> breadcrumb, Back/Forward history, and 404.html unknown-route recovery', async ({
    page,
    request,
  }) => {
    const guards = attachJourneyGuards(page);

    // 1. Direct deep-link entry to /organise-pdf/ -> Quick Tool Switcher -> Breadcrumb return -> Back/Forward
    const directRes = await page.goto('./organise-pdf/');
    expect(directRes?.status()).toBe(200);
    await expect(page.getByTestId('hero-tool-heading')).toHaveText('Organise PDF');
    await expect(page.getByTestId('btn-quick-tool-switcher')).toBeVisible();

    await page.getByTestId('btn-quick-tool-switcher').click();
    await expect(page.getByTestId('quick-tool-switcher-modal')).toBeVisible();
    await page.getByTestId('switcher-tool-watermark-pdf').click();
    await expect(page).toHaveURL(/\/watermark-pdf\/$/);
    await expect(page.getByTestId('hero-tool-heading')).toHaveText('Add Watermark');

    // Return to Hub via OpenPDF breadcrumb mark
    await page.getByTestId('brand-home-link').click();
    await expect(page.getByTestId('hub-hero-heading')).toBeVisible();

    // Browser Back & Forward navigation
    await page.goBack();
    await expect(page).toHaveURL(/\/watermark-pdf\/$/);
    await expect(page.getByTestId('hero-tool-heading')).toHaveText('Add Watermark');
    await page.goBack();
    await expect(page).toHaveURL(/\/organise-pdf\/$/);
    await page.goForward();
    await expect(page).toHaveURL(/\/watermark-pdf\/$/);
    await page.goForward();
    await expect(page.getByTestId('hub-hero-heading')).toBeVisible();

    // 2. ?sample=1 deep-link auto-loading across Grid, Standalone (Compress, Scanner, Compare), and Visual Canvas (Redact)
    await page.goto('./merge-pdf/?sample=1');
    await expect(page.getByTestId('workspace-page-count')).toContainText('4 Pages');
    await expect(page.locator('[data-agent-action="export"]:visible').first()).toBeVisible();

    await page.goto('./pdf-scanner/?sample=1&filter=bw-document');
    await expect(page.getByTestId('scan-card')).toHaveCount(1);
    await expect(page.locator('[data-agent-action="export"]:visible').first()).toBeVisible();

    await page.goto('./compare-pdf/?sample=1');
    await expect(page.getByTestId('compare-results-panel')).toBeVisible();
    await expect(page.locator('[data-agent-action="export"]:visible').first()).toBeVisible();

    await page.goto('./redact-pdf/?sample=1&search=contact@openpdf.example');
    await expect(page.getByTestId('visual-page-stage')).toBeVisible();
    await expect(page.getByTestId('redaction-box').first()).toBeVisible();

    // 3. 404.html & unknown-route recovery
    const raw404Res = await request.get('./404.html');
    expect(raw404Res.status()).toBe(200);
    const raw404Html = await raw404Res.text();
    expect(raw404Html).toContain('404 — Page or PDF Tool Route Not Found');
    expect(raw404Html).toContain('noindex, follow');
    expect(raw404Html).not.toContain('<footer');

    await page.goto('./404.html');
    await expect(page.getByTestId('hub-hero-heading')).toBeVisible();
    await expect(page.getByTestId('hub-tools-grid').locator('a')).toHaveCount(17);

    await page.goto('./unknown-nonexistent-pdf-route/');
    await expect(page.getByTestId('hub-hero-heading')).toBeVisible();
    await page.getByTestId('tool-card-merge-pdf').click();
    await expect(page).toHaveURL(/\/merge-pdf\/$/);

    await guards.assertClean();
  });
});

test.describe('[Complete User Journeys] 2A. Page Grid & Conversion Tools (Merge, Organise, Split, JPG->PDF, PDF->JPG)', () => {
  test('Merge PDF & Organise PDF: multi-file upload, reorder, rotate, blank insert, delete, Lightbox, Undo/Redo, and byte-verified PDF output', async ({
    page,
  }) => {
    const guards = attachJourneyGuards(page);

    const docA = await createCustomPdfBuffer({
      pages: [
        { heading: 'MERGE DOC A PAGE 1', body: 'First source packet body.' },
        { heading: 'MERGE DOC A PAGE 2', body: 'Second page of packet A.' },
      ],
    });
    const docB = await createCustomPdfBuffer({
      pages: [{ heading: 'MERGE DOC B PAGE 1', body: 'Appended appendix packet B.' }],
    });
    const pngImg = createSyntheticPngBuffer(160, 120, [16, 185, 129]);

    // --- TOOL 1: MERGE PDF ---
    await page.goto('./merge-pdf/');
    await page.getByTestId('studio-file-input').setInputFiles([
      { name: '01-packet-a.pdf', mimeType: 'application/pdf', buffer: docA },
      { name: '02-packet-b.pdf', mimeType: 'application/pdf', buffer: docB },
      { name: '03-cover-graphic.png', mimeType: 'image/png', buffer: pngImg },
    ]);
    await expect(page.getByTestId('workspace-page-count')).toContainText('4 Pages');

    await withGridInspector(page, async (prefix) => {
      await page.getByTestId(`${prefix}-output-name`).fill('journey-merged-bundle');
      const details = page
        .locator(prefix === 'mobile' ? '[data-testid="mobile-options-sheet"]' : '[data-testid="desktop-inspector"]')
        .locator('details');
      await details.locator('summary').click();
      await page.locator(`#${prefix}-meta-title`).fill('Merged Journey Specification');
      await page.locator(`#${prefix}-meta-author`).fill('OpenPDF QA');
    });

    const mergeDl = await exportFromGridStudio(page);
    expect(mergeDl.suggestedFilename()).toBe('journey-merged-bundle.pdf');
    const mergedBytes = await readDownloadBytes(mergeDl);
    assertPdfMagicHeader(mergedBytes);

    const mergedPdf = await PDFDocument.load(mergedBytes);
    expect(mergedPdf.getPageCount()).toBe(4);
    expect(mergedPdf.getTitle()).toBe('Merged Journey Specification');
    expect(mergedPdf.getAuthor()).toBe('OpenPDF QA');

    const mergedTexts = await extractPdfTextsPerPage(mergedBytes);
    expect(mergedTexts[0]).toContain('MERGE DOC A PAGE 1');
    expect(mergedTexts[1]).toContain('MERGE DOC A PAGE 2');
    expect(mergedTexts[2]).toContain('MERGE DOC B PAGE 1');

    // --- TOOL 2: ORGANISE PDF ---
    const orgSource = await createCustomPdfBuffer({
      pages: [
        { heading: 'ORG PAGE ALPHA' },
        { heading: 'ORG PAGE BETA' },
        { heading: 'ORG PAGE GAMMA' },
      ],
    });

    await page.goto('./organise-pdf/');
    await page.getByTestId('studio-file-input').setInputFiles([
      { name: 'organise-three.pdf', mimeType: 'application/pdf', buffer: orgSource },
    ]);
    await expect(page.getByTestId('workspace-page-count')).toContainText('3 Pages');

    // Reorder Page 2 (BETA) before Page 1 (ALPHA)
    await page.getByTestId('page-move-left-1').click();

    // Rotate new Page 1 (BETA) 90° clockwise
    await page.getByTestId('page-rotate-0').click();
    await expect(page.getByTestId('page-rotation-badge-0')).toHaveText('90°');

    // Open Lightbox preview on Page 1 & close with Escape
    await page.getByTestId('page-preview-trigger-0').click();
    await expect(page.getByTestId('lightbox-modal')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('lightbox-modal')).toBeHidden();

    // Insert blank page after Page 2, then delete original Page 3 (GAMMA, now at index 3)
    await page.getByTestId('btn-insert-blank-after').nth(1).click();
    await expect(page.getByTestId('workspace-page-count')).toContainText('4 Pages');

    await page.getByTestId('page-delete-3').click();
    await expect(page.getByTestId('workspace-page-count')).toContainText('3 Pages');

    // Exercise Undo (Ctrl+Z / undo-button) -> restores deleted GAMMA page -> Redo -> re-deletes GAMMA
    await page.keyboard.press('Control+z');
    await expect(page.getByTestId('workspace-page-count')).toContainText('4 Pages');
    await page.keyboard.press('Control+Shift+Z');
    await expect(page.getByTestId('workspace-page-count')).toContainText('3 Pages');

    await withGridInspector(page, async (prefix) => {
      await page.getByTestId(`${prefix}-output-name`).fill('journey-organised-packet');
      await page.getByTestId(`${prefix}-page-size`).selectOption('fit');
      await page.getByTestId(`${prefix}-margin-none`).click();
    });

    const orgDl = await exportFromGridStudio(page);
    expect(orgDl.suggestedFilename()).toBe('journey-organised-packet.pdf');
    const orgBytes = await readDownloadBytes(orgDl);
    assertPdfMagicHeader(orgBytes);

    const orgPdf = await PDFDocument.load(orgBytes);
    expect(orgPdf.getPageCount()).toBe(3);
    expect(orgPdf.getPage(0).getRotation().angle).toBe(90);

    const orgTexts = await extractPdfTextsPerPage(orgBytes);
    expect(orgTexts[0]).toContain('ORG PAGE BETA');
    expect(orgTexts[1]).toContain('ORG PAGE ALPHA');
    expect(orgTexts[2]).toBe('');
    expect(orgTexts.join(' ')).not.toContain('ORG PAGE GAMMA');

    await guards.assertClean();
  });

  test('Split PDF, JPG to PDF, and PDF to JPG: custom ranges, burst ZIP, PNG+JPEG->Letter PDF, and PNG/JPG ZIP magic byte verification', async ({
    page,
  }) => {
    const guards = attachJourneyGuards(page);

    const fourPagePdf = await createCustomPdfBuffer({
      pages: [
        { heading: 'SPLIT PART ONE' },
        { heading: 'SPLIT PART TWO' },
        { heading: 'SPLIT PART THREE' },
        { heading: 'SPLIT PART FOUR' },
      ],
    });

    // --- TOOL 3: SPLIT PDF (Merged Range PDF + Burst ZIP) ---
    await page.goto('./split-pdf/');
    await page.getByTestId('studio-file-input').setInputFiles([
      { name: 'four-part.pdf', mimeType: 'application/pdf', buffer: fourPagePdf },
    ]);
    await expect(page.getByTestId('workspace-page-count')).toContainText('4 Pages');

    await withGridInspector(page, async (prefix) => {
      await page.getByTestId(`${prefix}-output-name`).fill('journey-split');
      await page.getByTestId(`${prefix}-split-range`).fill('2-3');
    });

    const splitMergedDl = await exportFromGridStudio(page);
    const splitMergedBytes = await readDownloadBytes(splitMergedDl);
    assertPdfMagicHeader(splitMergedBytes);
    const splitMergedDoc = await PDFDocument.load(splitMergedBytes);
    expect(splitMergedDoc.getPageCount()).toBe(2);
    const splitTexts = await extractPdfTextsPerPage(splitMergedBytes);
    expect(splitTexts[0]).toContain('SPLIT PART TWO');
    expect(splitTexts[1]).toContain('SPLIT PART THREE');

    // Switch Split strategy to Burst All Pages -> verify ZIP of 4 single-page PDFs
    await withGridInspector(page, async (prefix) => {
      await page.getByTestId(`${prefix}-split-strategy-burst`).click();
    });

    const burstDl = await exportFromGridStudio(page);
    expect(burstDl.suggestedFilename()).toMatch(/\.zip$/);
    const burstZipBytes = await readDownloadBytes(burstDl);
    assertStartsWithBytes(burstZipBytes, ZIP_MAGIC, 'Split Burst ZIP');

    const parsedBurstZip = await JSZip.loadAsync(burstZipBytes);
    const pdfEntryNames = Object.keys(parsedBurstZip.files).filter((n) => n.endsWith('.pdf'));
    expect(pdfEntryNames).toHaveLength(4);
    const firstBurstEntry = await parsedBurstZip.files[pdfEntryNames.sort()[0]].async('uint8array');
    assertPdfMagicHeader(firstBurstEntry);
    expect((await PDFDocument.load(firstBurstEntry)).getPageCount()).toBe(1);

    // --- TOOL 4: JPG TO PDF (Real JPEG + PNG -> US Letter PDF) ---
    await page.getByTestId('clear-workspace-button').click();
    await page.goto('./jpg-to-pdf/');
    const jpgFixture = createSyntheticJpegBuffer(220, 160);
    const pngFixture = createSyntheticPngBuffer(180, 240, [220, 38, 38]);

    await page.getByTestId('studio-file-input').setInputFiles([
      { name: 'photo-01.jpg', mimeType: 'image/jpeg', buffer: jpgFixture },
      { name: 'diagram-02.png', mimeType: 'image/png', buffer: pngFixture },
    ]);
    await expect(page.getByTestId('workspace-page-count')).toContainText('2 Pages');

    // Undo & Redo image import
    await page.getByTestId('undo-button').click();
    await expect(page.getByTestId('empty-dropzone')).toBeVisible();
    await page.getByTestId('redo-button').click();
    await expect(page.getByTestId('workspace-page-count')).toContainText('2 Pages');

    await withGridInspector(page, async (prefix) => {
      await page.getByTestId(`${prefix}-output-name`).fill('journey-images-letter');
      await page.getByTestId(`${prefix}-page-size`).selectOption('letter');
      await page.getByTestId(`${prefix}-orientation`).selectOption('portrait');
      await page.getByTestId(`${prefix}-margin-small`).click();
    });

    const img2PdfDl = await exportFromGridStudio(page);
    expect(img2PdfDl.suggestedFilename()).toBe('journey-images-letter.pdf');
    const img2PdfBytes = await readDownloadBytes(img2PdfDl);
    assertPdfMagicHeader(img2PdfBytes);
    const imgPdfDoc = await PDFDocument.load(img2PdfBytes);
    expect(imgPdfDoc.getPageCount()).toBe(2);
    const letterSize = imgPdfDoc.getPage(0).getSize();
    expect(letterSize.width).toBeCloseTo(612, 1);
    expect(letterSize.height).toBeCloseTo(792, 1);

    // --- TOOL 5: PDF TO JPG (Single-page PNG + Multi-page JPEG ZIP) ---
    await page.getByTestId('clear-workspace-button').click();
    await page.goto('./pdf-to-jpg/');
    const twoPagePdf = await createCustomPdfBuffer({
      pages: [{ heading: 'RENDER IMAGE ONE' }, { heading: 'RENDER IMAGE TWO' }],
    });
    await page.getByTestId('studio-file-input').setInputFiles([
      { name: 'render-source.pdf', mimeType: 'application/pdf', buffer: twoPagePdf },
    ]);
    await expect(page.getByTestId('workspace-page-count')).toContainText('2 Pages');

    // 5A: Single-page PNG export via page filter "1"
    await withGridInspector(page, async (prefix) => {
      await page.getByTestId(`${prefix}-output-name`).fill('single-render');
      await page.getByTestId(`${prefix}-img-format-png`).click();
      await page.getByTestId(`${prefix}-dpi-150`).click();
      await page.getByTestId(`${prefix}-img-range`).fill('1');
    });

    const singlePngDl = await exportFromGridStudio(page);
    expect(singlePngDl.suggestedFilename()).toMatch(/\.png$/);
    const singlePngBytes = await readDownloadBytes(singlePngDl);
    assertStartsWithBytes(singlePngBytes, PNG_MAGIC, 'Single exported PNG');

    // 5B: All-pages JPEG ZIP export at 300 DPI
    await withGridInspector(page, async (prefix) => {
      await page.getByTestId(`${prefix}-output-name`).fill('all-pages-hd');
      await page.getByTestId(`${prefix}-img-format-jpeg`).click();
      await page.getByTestId(`${prefix}-dpi-300`).click();
      await page.getByTestId(`${prefix}-img-range`).fill('');
    });

    const jpgZipDl = await exportFromGridStudio(page);
    expect(jpgZipDl.suggestedFilename()).toMatch(/\.zip$/);
    const jpgZipBytes = await readDownloadBytes(jpgZipDl);
    assertStartsWithBytes(jpgZipBytes, ZIP_MAGIC, 'Multi-page JPEG ZIP');

    const imgZip = await JSZip.loadAsync(jpgZipBytes);
    const jpgFiles = Object.keys(imgZip.files).filter((f) => /\.(?:jpg|jpeg)$/i.test(f));
    expect(jpgFiles).toHaveLength(2);
    for (const jf of jpgFiles) {
      const jfBytes = await imgZip.files[jf].async('uint8array');
      assertStartsWithBytes(jfBytes, JPEG_MAGIC, `JPEG entry ${jf}`);
    }

    await guards.assertClean();
  });
});

test.describe('[Complete User Journeys] 2B. Standalone Specialized Tools (Compress, Unlock, Scanner, Page Numbers, Watermark, Rotate, HTML->PDF, Compare)', () => {
  test('Compress PDF, Unlock PDF (wrong password + RC4 decryption), PDF Scanner, Page Numbers, Watermark (text + logo), Rotate PDF, HTML to PDF, and Compare PDF', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const guards = attachJourneyGuards(page);

    const richSourcePdf = await createCustomPdfBuffer({
      pages: [
        { heading: 'STANDALONE SOURCE PAGE 1', body: 'Cover page content.', embedBadge: true },
        { heading: 'STANDALONE SOURCE PAGE 2', body: 'Body page content.', landscape: true },
        { heading: 'STANDALONE SOURCE PAGE 3', body: 'Closing appendix page.' },
      ],
    });

    // --- TOOL 6: COMPRESS PDF ---
    await page.goto('./compress-pdf/');
    await page.getByTestId('standalone-pdf-input').setInputFiles({
      name: 'heavy-packet.pdf',
      mimeType: 'application/pdf',
      buffer: richSourcePdf,
    });
    await expect(page.getByTestId('compress-loaded-filename')).toContainText('heavy-packet.pdf');
    await expect(page.getByTestId('compression-stats-card')).toBeVisible();

    await page.getByTestId('compress-preset-lossless').click();
    await expect(page.getByTestId('compression-stats-card')).toContainText('Compressed (lossless)');
    await page.getByTestId('compress-preset-extreme').click();
    await expect(page.getByTestId('compression-stats-card')).toContainText('Compressed (extreme)');

    const compDlPromise = page.waitForEvent('download');
    await page.getByTestId('btn-run-compress').click();
    const compBytes = await readDownloadBytes(await compDlPromise);
    assertPdfMagicHeader(compBytes);
    expect((await PDFDocument.load(compBytes)).getPageCount()).toBe(3);

    // --- TOOL 7: UNLOCK PDF (Real RC4-40 Encrypted Fixture) ---
    const encryptedBytes = buildSampleLockedPdfBytes('vault2026');
    await page.goto('./unlock-pdf/');
    await page.getByTestId('standalone-pdf-input').setInputFiles({
      name: 'encrypted-board-deck.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from(encryptedBytes),
    });
    const pwdInput = page.getByTestId('input-unlock-password');
    await expect(pwdInput).toBeVisible();

    // Wrong password shows accessible error without crashing
    await pwdInput.fill('wrong-secret');
    await page.getByTestId('btn-run-unlock').click();
    await expect(page.getByTestId('unlock-error-msg')).toContainText(/incorrect/i);

    // Toggle password visibility & unlock with correct password
    await page.getByTestId('btn-toggle-password-visibility').click();
    await expect(pwdInput).toHaveAttribute('type', 'text');
    await pwdInput.fill('vault2026');

    const unlockDlPromise = page.waitForEvent('download');
    await page.getByTestId('btn-run-unlock').click();
    const unlockDl = await unlockDlPromise;
    expect(unlockDl.suggestedFilename()).toBe('encrypted-board-deck-unlocked.pdf');
    await expect(page.getByTestId('unlock-decrypted-banner')).toBeVisible();

    const unlockedBytes = await readDownloadBytes(unlockDl);
    assertPdfMagicHeader(unlockedBytes);
    const unlockedDoc = await PDFDocument.load(unlockedBytes);
    expect(unlockedDoc.isEncrypted).toBe(false);
    expect(unlockedDoc.getPageCount()).toBe(1);
    // Decrypted RC4 pages reconstruct at 200 DPI into a clean unencrypted PDF XObject
    const unlockedInspected = await extractEditablePageElements(unlockedBytes, 0, {
      includeFullPageScans: true,
    });
    expect(unlockedInspected.imageItems.length).toBeGreaterThanOrEqual(1);

    // --- TOOL 8: PDF SCANNER (Upload Photo + Sample Scan + Filter + Rotate + Export) ---
    await page.goto('./pdf-scanner/');
    const cameraJpg = createSyntheticJpegBuffer(240, 320);
    await page.getByTestId('scanner-file-input').setInputFiles({
      name: 'receipt-photo.jpg',
      mimeType: 'image/jpeg',
      buffer: cameraJpg,
    });
    await expect(page.getByTestId('scan-card')).toHaveCount(1);
    await page.getByTestId('btn-scan-load-sample').click();
    await expect(page.getByTestId('scan-card')).toHaveCount(2);

    await page.getByTestId('scan-filter-bw-document').first().click();
    await page.getByTestId('btn-rotate-scan').first().click();

    const scanDl = await exportFromStandaloneTool(page, 'btn-export-scanned-pdf');
    const scanPdfBytes = await readDownloadBytes(scanDl);
    assertPdfMagicHeader(scanPdfBytes);
    const scanDoc = await PDFDocument.load(scanPdfBytes);
    expect(scanDoc.getPageCount()).toBe(2);
    expect(scanDoc.getPage(0).getRotation().angle).toBe(90);

    // --- TOOL 9: PAGE NUMBERS (Skip Cover Page 1, Stamp "Page 1 of 2" on Page 2 & "Page 2 of 2" on Page 3) ---
    await page.goto('./page-numbers/');
    await page.getByTestId('standalone-pdf-input').setInputFiles({
      name: 'three-page-report.pdf',
      mimeType: 'application/pdf',
      buffer: richSourcePdf,
    });
    await page.getByTestId('pagenum-pos-bottom-right').click();
    await page.getByTestId('select-pagenum-format').selectOption('page-x-of-n');
    await page.getByTestId('input-pagenum-start').fill('2');
    await expect(page.getByTestId('pagenum-skipped-badge')).toHaveCount(1);

    const pnDlPromise = page.waitForEvent('download');
    await page.getByTestId('btn-export-page-numbers').click();
    const pnBytes = await readDownloadBytes(await pnDlPromise);
    assertPdfMagicHeader(pnBytes);
    const pnTexts = await extractPdfTextsPerPage(pnBytes);
    expect(pnTexts).toHaveLength(3);
    expect(pnTexts[0]).not.toContain('Page 1 of 2');
    expect(pnTexts[1]).toContain('Page 1 of 2');
    expect(pnTexts[2]).toContain('Page 2 of 2');

    // --- TOOL 10: WATERMARK PDF (Tiled Text Watermark + Logo Image Watermark) ---
    await page.goto('./watermark-pdf/');
    await page.getByTestId('standalone-pdf-input').setInputFiles({
      name: 'contract-draft.pdf',
      mimeType: 'application/pdf',
      buffer: richSourcePdf,
    });
    await page.getByTestId('input-watermark-text').fill('INTERNAL AUDIT COPY');
    await page.getByTestId('watermark-pos-tiled').click();

    const wmTextDlPromise = page.waitForEvent('download');
    await page.getByTestId('btn-export-watermark-pdf').click();
    const wmTextBytes = await readDownloadBytes(await wmTextDlPromise);
    assertPdfMagicHeader(wmTextBytes);
    const wmTexts = await extractPdfTextsPerPage(wmTextBytes);
    expect(wmTexts[0]).toContain('INTERNAL AUDIT COPY');
    expect(wmTexts[2]).toContain('INTERNAL AUDIT COPY');

    // Switch to Image / Logo watermark mode and verify PNG stamp export
    await page.getByTestId('watermark-kind-image').click();
    await page.getByTestId('watermark-logo-input').setInputFiles({
      name: 'brand-seal.png',
      mimeType: 'image/png',
      buffer: createSyntheticPngBuffer(80, 80, [79, 70, 229]),
    });
    await page.getByTestId('watermark-pos-center').click();
    const wmImgDlPromise = page.waitForEvent('download');
    await page.getByTestId('btn-export-watermark-pdf').click();
    const wmImgBytes = await readDownloadBytes(await wmImgDlPromise);
    assertPdfMagicHeader(wmImgBytes);
    expect((await PDFDocument.load(wmImgBytes)).getPageCount()).toBe(3);

    // --- TOOL 11: ROTATE PDF (Batch Pills + Reset + 180° Verification) ---
    await page.goto('./rotate-pdf/');
    await page.getByTestId('standalone-pdf-input').setInputFiles({
      name: 'orientation-test.pdf',
      mimeType: 'application/pdf',
      buffer: richSourcePdf,
    });
    await page.getByTestId('pill-rotate-even').click();
    await page.getByTestId('pill-rotate-reset').click();
    await page.getByTestId('pill-rotate-180').click();

    const rotDlPromise = page.waitForEvent('download');
    await page.getByTestId('btn-export-rotate-pdf').click();
    const rotBytes = await readDownloadBytes(await rotDlPromise);
    assertPdfMagicHeader(rotBytes);
    const rotDoc = await PDFDocument.load(rotBytes);
    expect(rotDoc.getPageCount()).toBe(3);
    for (let i = 0; i < 3; i++) {
      expect(rotDoc.getPage(i).getRotation().angle).toBe(180);
    }

    // --- TOOL 12: HTML TO PDF (Templates + XSS Sanitization + Landscape Letter Vector Export) ---
    await page.goto('./html-to-pdf/');
    await page.getByTestId('html-template-resume').click();
    await page.getByTestId('html-template-invoice').click();

    const customHtml = [
      '<!doctype html><html><body>',
      '<h1>Architecture Sign-Off #2026-99</h1>',
      '<script>window.__xssExecuted = true;</script>',
      '<p>Approved Budget: $19,450.00 AUD</p>',
      '</body></html>',
    ].join('\n');
    await page.getByTestId('textarea-html-source').fill(customHtml);

    if (isMobileViewport(page)) {
      await page.getByTestId('html-tab-preview').click();
    }
    const previewIframe = page.getByTestId('html-preview-iframe');
    await expect(previewIframe).toBeVisible();
    const srcDoc = await previewIframe.getAttribute('srcdoc');
    expect(srcDoc).toContain('Architecture Sign-Off #2026-99');
    expect(srcDoc).not.toContain('<script>');

    await page.getByLabel('HTML PDF page size').selectOption('letter');
    await page.getByLabel('HTML PDF orientation').selectOption('landscape');

    const htmlDl = await exportFromStandaloneTool(page, 'btn-export-html-pdf');
    const htmlPdfBytes = await readDownloadBytes(htmlDl);
    assertPdfMagicHeader(htmlPdfBytes);
    const htmlPdfDoc = await PDFDocument.load(htmlPdfBytes);
    expect(htmlPdfDoc.getPageCount()).toBeGreaterThanOrEqual(1);
    const htmlPageSize = htmlPdfDoc.getPage(0).getSize();
    expect(htmlPageSize.width).toBeCloseTo(792, 1);
    expect(htmlPageSize.height).toBeCloseTo(612, 1);
    const htmlTexts = await extractPdfTextsPerPage(htmlPdfBytes);
    expect(htmlTexts[0]).toContain('Architecture Sign-Off #2026-99');
    expect(htmlTexts[0]).toContain('$19,450.00 AUD');

    // --- TOOL 13: COMPARE PDF (Two 2-Page PDFs -> Visual, Overlay Slider, Text Diff, Page Switching & Report PDF) ---
    const cmpDocA = await createCustomPdfBuffer({
      pages: [
        { heading: 'MSA CLAUSE PACKET', body: 'Fee Schedule: $8,200 AUD Net 14 Days.' },
        { heading: 'UNCHANGED SCHEDULE B', body: 'Identical security exhibit.' },
      ],
    });
    const cmpDocB = await createCustomPdfBuffer({
      pages: [
        { heading: 'MSA CLAUSE PACKET', body: 'Fee Schedule: $12,900 AUD Net 30 Days.' },
        { heading: 'UNCHANGED SCHEDULE B', body: 'Identical security exhibit.' },
      ],
    });

    await page.goto('./compare-pdf/');
    await page.getByTestId('compare-input-a').setInputFiles({
      name: 'msa-v1.pdf',
      mimeType: 'application/pdf',
      buffer: cmpDocA,
    });
    await page.getByTestId('compare-input-b').setInputFiles({
      name: 'msa-v2.pdf',
      mimeType: 'application/pdf',
      buffer: cmpDocB,
    });

    await expect(page.getByTestId('compare-results-panel')).toBeVisible();
    await expect(page.getByTestId('compare-results-panel')).toContainText('1 of 2 page(s) changed');

    // Overlay Slider mode
    await page.getByTestId('compare-mode-overlay').click();
    await expect(page.getByTestId('compare-overlay-stage').first()).toBeVisible();
    await page.getByTestId('compare-overlay-slider').fill('30');
    await page.getByRole('button', { name: 'Opacity Blend' }).click();

    // Text Diff mode + Page pills (Page 1 changed, Page 2 identical, All Pages)
    await page.getByTestId('compare-mode-text').click();
    await page.getByTestId('compare-page-pill-1').click();
    await expect(page.getByTestId('compare-page-card-1')).toContainText('$8,200 AUD');
    await expect(page.getByTestId('compare-page-card-1')).toContainText('$12,900 AUD');
    await expect(page.getByTestId('compare-page-card-2')).toHaveCount(0);

    await page.getByTestId('compare-page-pill-2').click();
    await expect(page.getByTestId('compare-page-card-2')).toContainText(
      'No text additions or deletions detected on Page 2',
    );
    await page.getByTestId('compare-page-pill-all').click();
    await expect(page.getByTestId('compare-page-card-1')).toBeVisible();
    await expect(page.getByTestId('compare-page-card-2')).toBeVisible();

    const cmpReportDl = await exportFromStandaloneTool(page, 'btn-export-comparison-report');
    const cmpReportBytes = await readDownloadBytes(cmpReportDl);
    assertPdfMagicHeader(cmpReportBytes);
    const cmpReportTexts = await extractPdfTextsPerPage(cmpReportBytes);
    expect(cmpReportTexts.join(' ')).toContain('msa-v1.pdf');
    expect(cmpReportTexts.join(' ')).toContain('msa-v2.pdf');

    await guards.assertClean();
  });
});

test.describe('[Complete User Journeys] 2C. Deep Interactive Canvas Studios (Edit PDF, Sign PDF, Redact PDF, Crop PDF)', () => {
  test('Edit PDF: inline text edit, font family/bold/italic/0.1pt size/color, paragraph width-resize reflow, +Text click & marquee, image add/move/resize, delete, Undo/Redo, page switch & byte verification', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const guards = attachJourneyGuards(page);

    const showcaseBuffer = await createMultiFontShowcasePdfBuffer();
    await page.goto('./edit-pdf/');
    await page.getByTestId('visual-file-input').setInputFiles({
      name: 'multi-page-showcase.pdf',
      mimeType: 'application/pdf',
      buffer: showcaseBuffer,
    });

    await expect(page.getByTestId('edit-pdf-toolbar')).toBeVisible();
    await expect(page.getByTestId('edit-page-indicator')).toHaveText('1 / 2');
    const existingTexts = page.getByTestId('existing-pdf-text');
    await expect(existingTexts.first()).toBeVisible();

    const itemsMeta = await existingTexts.evaluateAll((els) =>
      els.map((el, idx) => ({
        idx,
        isParagraph: el.getAttribute('data-is-paragraph') === 'true',
        fontFamily: el.getAttribute('data-font-family'),
        pdfY: Number(el.getAttribute('data-pdf-y') || '0'),
      })),
    );

    // 1. Click top heading -> inline edit -> font family (sans -> mono -> serif), bold, italic, color
    const headingIdx = itemsMeta.findIndex((m) => m.pdfY < 0.16);
    expect(headingIdx).toBeGreaterThanOrEqual(0);
    await existingTexts.nth(headingIdx).scrollIntoViewIfNeeded();
    await existingTexts.nth(headingIdx).click();

    const inlineEditor = page.getByTestId('inline-pdf-text-input');
    await expect(inlineEditor).toBeVisible();
    await inlineEditor.fill('Updated Charter Heading 2026');

    await page.getByTestId('contextual-font-sans').click();
    await expect(page.getByTestId('contextual-font-sans')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('contextual-font-mono').click();
    await expect(page.getByTestId('contextual-font-mono')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('contextual-italic-btn').click();
    await expect(page.getByTestId('contextual-italic-btn')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('contextual-bold-btn').click();
    await page.getByTestId('contextual-bold-btn').click(); // back to bold=true
    await page.getByTestId('contextual-color-input').fill('#dc2626');
    await page.keyboard.press('Escape');

    // 2. Select 4-line 11.5pt body paragraph -> test 0.1pt stepper (11.5pt -> 12.5pt -> 11.5pt) + width-resize reflow!
    const paragraphIdx = itemsMeta.findIndex((m) => m.isParagraph);
    expect(paragraphIdx).toBeGreaterThanOrEqual(0);
    const paragraphEl = existingTexts.nth(paragraphIdx);
    await paragraphEl.scrollIntoViewIfNeeded();
    await paragraphEl.click();
    await expect(page.getByTestId('contextual-font-size')).toHaveText('11.5pt');
    await page.getByTestId('contextual-size-increase').click();
    await expect(page.getByTestId('contextual-font-size')).toHaveText('12.5pt');
    await page.getByTestId('contextual-size-decrease').click();
    await expect(page.getByTestId('contextual-font-size')).toHaveText('11.5pt');

    // Exit inline editing to Select state while keeping paragraph selected for width handle drag
    await inlineEditor.press('Escape');
    await paragraphEl.scrollIntoViewIfNeeded();
    // Select paragraph without moving, then drag right width handle (`text-resize-e`) inward to reflow lines
    await paragraphEl.click();
    const resizeHandle = page.getByTestId('text-resize-e');
    await expect(resizeHandle).toBeVisible();
    const beforeParaBox = await paragraphEl.boundingBox();
    const handleBox = await resizeHandle.boundingBox();
    expect(beforeParaBox).not.toBeNull();
    expect(handleBox).not.toBeNull();

    await page.mouse.move(handleBox!.x + handleBox!.width / 2, handleBox!.y + handleBox!.height / 2);
    await page.mouse.down();
    await page.mouse.move(
      handleBox!.x - beforeParaBox!.width * 0.25,
      handleBox!.y + handleBox!.height / 2,
      { steps: 6 },
    );
    await page.mouse.up();

    const afterParaBox = await paragraphEl.boundingBox();
    expect(afterParaBox!.width).toBeLessThan(beforeParaBox!.width * 0.85);
    await page.keyboard.press('Escape');

    // 3. + Text: single-click creation & marquee drag creation
    const stage = page.getByTestId('edit-pdf-page-stage');
    await page.getByTestId('edit-tool-text').click();
    await stage.scrollIntoViewIfNeeded();
    const stageBox1 = await stage.boundingBox();
    await stage.click({
      position: { x: stageBox1!.width * 0.14, y: stageBox1!.height * 0.62 },
    });
    const addedInput = page.getByTestId('inline-added-text-input');
    await expect(addedInput).toBeVisible();
    await addedInput.fill('Single Click Reviewer Note');
    await page.keyboard.press('Escape');

    await page.getByTestId('edit-tool-text').click();
    await stage.scrollIntoViewIfNeeded();
    const stageBox2 = await stage.boundingBox();
    await page.mouse.move(
      stageBox2!.x + stageBox2!.width * 0.14,
      stageBox2!.y + stageBox2!.height * 0.7,
    );
    await page.mouse.down();
    await page.mouse.move(
      stageBox2!.x + stageBox2!.width * 0.58,
      stageBox2!.y + stageBox2!.height * 0.76,
      { steps: 6 },
    );
    await page.mouse.up();
    await expect(addedInput).toBeVisible();
    await addedInput.fill('Temporary Box To Delete');
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('added-pdf-text')).toHaveCount(2);

    // 4. Delete 2nd added text box -> Undo (Ctrl/Meta+Z) -> Redo (Ctrl/Meta+Shift+Z)
    await page.getByTestId('added-pdf-text').nth(1).scrollIntoViewIfNeeded();
    await page.getByTestId('added-pdf-text').nth(1).click();
    await page.keyboard.press('Escape'); // close inline editor
    await page.getByTestId('added-pdf-text').nth(1).focus();
    // Select via contextual bar delete button: click item then click contextual-delete-btn
    await page.getByTestId('added-pdf-text').nth(1).click();
    await page.getByTestId('contextual-delete-btn').click();
    await expect(page.getByTestId('added-pdf-text')).toHaveCount(1);

    // Keyboard Undo (Ctrl+Z) & Redo (Meta+Shift+Z)
    await page.keyboard.press('Control+z');
    await expect(page.getByTestId('added-pdf-text')).toHaveCount(2);
    await page.keyboard.press('Meta+Shift+Z');
    await expect(page.getByTestId('added-pdf-text')).toHaveCount(1);

    // 5. Add Image -> Move & Resize on Page 1
    const stampPng = createSyntheticPngBuffer(120, 90, [14, 116, 144]);
    await page.getByTestId('edit-add-image-input').setInputFiles({
      name: 'approval-stamp.png',
      mimeType: 'image/png',
      buffer: stampPng,
    });
    const addedImg = page.getByTestId('added-pdf-image');
    await expect(addedImg).toBeVisible();
    await addedImg.scrollIntoViewIfNeeded();
    const imgBefore = await addedImg.boundingBox();
    expect(imgBefore).not.toBeNull();

    // Drag image slightly right/down
    await page.mouse.move(imgBefore!.x + imgBefore!.width / 2, imgBefore!.y + imgBefore!.height / 2);
    await page.mouse.down();
    await page.mouse.move(
      imgBefore!.x + imgBefore!.width / 2 + 28,
      imgBefore!.y + imgBefore!.height / 2 + 20,
      { steps: 5 },
    );
    await page.mouse.up();

    // Resize image via SE corner handle
    const imgResizeSe = page.getByTestId('added-img-resize-se');
    await imgResizeSe.scrollIntoViewIfNeeded();
    const seBox = await imgResizeSe.boundingBox();
    await page.mouse.move(seBox!.x + seBox!.width / 2, seBox!.y + seBox!.height / 2);
    await page.mouse.down();
    await page.mouse.move(seBox!.x - 24, seBox!.y - 18, { steps: 5 });
    await page.mouse.up();

    // 6. Switch to Page 2 -> Add Text -> Switch back to Page 1 -> Export Edited PDF
    await page.getByRole('button', { name: 'Next page' }).click();
    await expect(page.getByTestId('edit-page-indicator')).toHaveText('2 / 2');

    await page.getByTestId('edit-tool-text').click();
    await stage.scrollIntoViewIfNeeded();
    const p2Box = await stage.boundingBox();
    await stage.click({
      position: { x: p2Box!.width * 0.2, y: p2Box!.height * 0.45 },
    });
    await expect(addedInput).toBeVisible();
    await addedInput.fill('Page Two Final Attestation');
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'Previous page' }).click();
    await expect(page.getByTestId('edit-page-indicator')).toHaveText('1 / 2');

    const editDl = await exportFromVisualStudio(page, 'btn-export-edit-pdf');
    expect(editDl.suggestedFilename()).toBe('multi-page-showcase-edited.pdf');
    const editedBytes = await readDownloadBytes(editDl);
    assertPdfMagicHeader(editedBytes);

    const inspectedP0 = await extractEditablePageElements(editedBytes, 0);
    const inspectedP1 = await extractEditablePageElements(editedBytes, 1);

    const p0AllText = inspectedP0.textItems.map((t) => t.text).join(' ');
    expect(p0AllText).toContain('Updated Charter Heading 2026');
    expect(p0AllText).toContain('Single Click Reviewer Note');
    expect(p0AllText).not.toContain('Temporary Box To Delete');
    expect(inspectedP0.imageItems.length).toBeGreaterThanOrEqual(2);

    const updatedHeading = inspectedP0.textItems.find((t) =>
      t.text.includes('Updated Charter Heading 2026'),
    );
    expect(updatedHeading?.fontFamily).toBe('mono');
    expect(updatedHeading?.italic).toBe(true);
    expect(updatedHeading?.textColor).toBe('#dc2626');

    const p1AllText = inspectedP1.textItems.map((t) => t.text).join(' ');
    expect(p1AllText).toContain('Page Two Final Attestation');

    await guards.assertClean();
  });

  test('Sign PDF: Draw (auto-crop, Clear & redraw), Type (+ Initials), Upload image signature, 1-click Place, drag & resize, Date/Signer caption, Undo/Redo & export verification', async ({
    page,
  }) => {
    const guards = attachJourneyGuards(page);

    const contractPdf = await createCustomPdfBuffer({
      pages: [
        { heading: 'SIGNING AGREEMENT PAGE 1', body: 'Sign below to execute.' },
        { heading: 'SIGNING AGREEMENT PAGE 2', body: 'Witness schedule.' },
      ],
    });

    await page.goto('./sign-pdf/');
    await page.getByTestId('visual-file-input').setInputFiles({
      name: 'executive-agreement.pdf',
      mimeType: 'application/pdf',
      buffer: contractPdf,
    });
    await expect(page.getByTestId('sign-page-indicator')).toHaveText('1 / 2');

    const pad = page.getByTestId('signature-draw-pad');
    const placeBtn = page.getByTestId('place-signature-on-page-btn');
    await expect(placeBtn).toBeDisabled();

    // 1. Draw stroke -> Place button enables -> Clear pad -> Place button disables -> Redraw in Blue ink
    await pad.scrollIntoViewIfNeeded();
    const padBox = await pad.boundingBox();
    expect(padBox).not.toBeNull();

    const drawWaveOnPad = async () => {
      await pad.scrollIntoViewIfNeeded();
      const b = (await pad.boundingBox())!;
      await page.mouse.move(b.x + b.width * 0.18, b.y + b.height * 0.55);
      await page.mouse.down();
      await page.mouse.move(b.x + b.width * 0.46, b.y + b.height * 0.3, { steps: 5 });
      await page.mouse.move(b.x + b.width * 0.78, b.y + b.height * 0.62, { steps: 5 });
      await page.mouse.up();
    };

    await drawWaveOnPad();
    await expect(placeBtn).toBeEnabled();

    await page.getByTestId('sig-clear-canvas-btn').click();
    await expect(placeBtn).toBeDisabled();

    await page.getByTestId('sig-color-blue').click();
    await drawWaveOnPad();
    await expect(placeBtn).toBeEnabled();

    // Configure Signer Name & Date caption + 1-click Place on Page
    await page.getByTestId('input-signer-name').fill('Dr. Evelyn Reed');
    await page.getByTestId('input-signer-date').fill('2026-11-30');
    await placeBtn.click();

    const placedBoxes = page.locator(
      '[data-testid="signature-placement-box"][data-placed-signature="true"]',
    );
    await expect(placedBoxes).toHaveCount(1);

    // Drag & Resize placed signature on the page stage
    const firstSig = placedBoxes.first();
    await firstSig.scrollIntoViewIfNeeded();
    const sigBoxBefore = await firstSig.boundingBox();
    await page.mouse.move(
      sigBoxBefore!.x + sigBoxBefore!.width / 2,
      sigBoxBefore!.y + sigBoxBefore!.height / 2,
    );
    await page.mouse.down();
    await page.mouse.move(
      sigBoxBefore!.x + sigBoxBefore!.width / 2 - 30,
      sigBoxBefore!.y + sigBoxBefore!.height / 2 - 20,
      { steps: 5 },
    );
    await page.mouse.up();

    const sigResizeSe = page.getByTestId('sig-resize-se');
    await sigResizeSe.scrollIntoViewIfNeeded();
    const seBox = await sigResizeSe.boundingBox();
    await page.mouse.move(seBox!.x + seBox!.width / 2, seBox!.y + seBox!.height / 2);
    await page.mouse.down();
    await page.mouse.move(seBox!.x + 22, seBox!.y + 12, { steps: 4 });
    await page.mouse.up();

    // 2. Type signature + Initials conversion + Place on Page
    await page.getByTestId('sig-tab-type').click();
    const typedInput = page.getByTestId('input-typed-signature');
    await typedInput.fill('Evelyn Reed');
    await page.getByRole('button', { name: 'Initials' }).click();
    await expect(typedInput).toHaveValue('ER');
    await placeBtn.click();
    await expect(placedBoxes).toHaveCount(2);

    // 3. Upload image signature + Place on Page
    await page.getByTestId('sig-tab-upload').click();
    await page.getByTestId('sig-upload-input').setInputFiles({
      name: 'wet-ink-sig.png',
      mimeType: 'image/png',
      buffer: createSyntheticPngBuffer(180, 70, [30, 58, 138]),
    });
    await expect(placeBtn).toBeEnabled();
    await placeBtn.click();
    await expect(placedBoxes).toHaveCount(3);

    // 4. Add Date stamp -> Undo & Redo
    await page.getByTestId('place-date-stamp-btn').click();
    await expect(placedBoxes).toHaveCount(4);

    await page.getByTestId('sign-undo-btn').click();
    await expect(placedBoxes).toHaveCount(3);
    await page.getByTestId('sign-redo-btn').click();
    await expect(placedBoxes).toHaveCount(4);

    const signDl = await exportFromVisualStudio(page, 'btn-export-sign-pdf');
    expect(signDl.suggestedFilename()).toBe('executive-agreement-signed.pdf');
    const signedBytes = await readDownloadBytes(signDl);
    assertPdfMagicHeader(signedBytes);

    const signedDoc = await PDFDocument.load(signedBytes);
    expect(signedDoc.getPageCount()).toBe(2);
    const inspectedSignedP0 = await extractEditablePageElements(signedBytes, 0);
    expect(inspectedSignedP0.imageItems.length).toBeGreaterThanOrEqual(4);
    const signedTexts = await extractPdfTextsPerPage(signedBytes);
    expect(signedTexts[0]).toContain('Dr. Evelyn Reed');
    expect(signedTexts[0]).toContain('2026-11-30');

    await guards.assertClean();
  });

  test('Redact PDF & Crop PDF: manual marquee + PII redaction destroys underlying PDF text stream & metadata; Crop presets/handles produce exact CropBox dimensions', async ({
    page,
  }) => {
    const guards = attachJourneyGuards(page);

    // --- TOOL 16: REDACT PDF (Prove Genuine Stream Destruction, Not Cover-Up!) ---
    const sensitivePdf = await createCustomPdfBuffer({
      pages: [
        {
          heading: 'CLASSIFIED AUDIT RECORD',
          body: 'Primary Contact: director@classified.example',
          secretLine: 'NUCLEAR-CLEARANCE-CODE-7741-OMEGA',
        },
        {
          heading: 'PUBLIC SUMMARY PAGE 2',
          body: 'Unredacted public appendix remains intact.',
        },
      ],
      title: 'Sensitive Secret Title',
      author: 'Classified Author Name',
    });

    await page.goto('./redact-pdf/');
    await page.getByTestId('visual-file-input').setInputFiles({
      name: 'classified-audit.pdf',
      mimeType: 'application/pdf',
      buffer: sensitivePdf,
    });

    const stage = page.getByTestId('visual-page-stage');
    await expect(stage).toBeVisible();

    // 1. Mark Email PII via 1-click PII chip
    await page.getByTestId('btn-pii-email').click();
    await expect(page.getByTestId('redaction-box')).toHaveCount(1);

    // 2. Draw manual redaction marquee box directly over secretLine (at visual y ~= 0.44..0.56)
    await stage.scrollIntoViewIfNeeded();
    const stageBox = await stage.boundingBox();
    expect(stageBox).not.toBeNull();
    await page.mouse.move(
      stageBox!.x + stageBox!.width * 0.04,
      stageBox!.y + stageBox!.height * 0.44,
    );
    await page.mouse.down();
    await page.mouse.move(
      stageBox!.x + stageBox!.width * 0.92,
      stageBox!.y + stageBox!.height * 0.56,
      { steps: 6 },
    );
    await page.mouse.up();
    await expect(page.getByTestId('redaction-box')).toHaveCount(2);

    // Exercise Undo & Redo on redactions
    await page.getByTestId('redact-undo-btn').click();
    await expect(page.getByTestId('redaction-box')).toHaveCount(1);
    await page.getByTestId('redact-redo-btn').click();
    await expect(page.getByTestId('redaction-box')).toHaveCount(2);

    const redactDl = await exportFromVisualStudio(page, 'btn-export-redact-pdf');
    expect(redactDl.suggestedFilename()).toBe('classified-audit-redacted.pdf');
    const redactedBytes = await readDownloadBytes(redactDl);
    assertPdfMagicHeader(redactedBytes);

    // Verify via pdfjs-dist getTextContent() AND raw byte scan AND metadata scrub!
    const postRedactTexts = await extractPdfTextsPerPage(redactedBytes);
    expect(postRedactTexts).toHaveLength(2);
    expect(postRedactTexts[0]).not.toContain('NUCLEAR-CLEARANCE-CODE-7741-OMEGA');
    expect(postRedactTexts[0]).not.toContain('director@classified.example');
    // Unredacted Page 2 stays vector-searchable!
    expect(postRedactTexts[1]).toContain('PUBLIC SUMMARY PAGE 2');

    const rawLatin1 = Buffer.from(redactedBytes).toString('latin1');
    expect(rawLatin1).not.toContain('NUCLEAR-CLEARANCE-CODE-7741-OMEGA');
    expect(rawLatin1).not.toContain('director@classified.example');
    expect(rawLatin1).not.toContain('Classified Author Name');

    const redactedDoc = await PDFDocument.load(redactedBytes);
    expect(redactedDoc.getAuthor() ?? '').toBe('');
    expect(redactedDoc.getTitle() ?? '').toBe('');

    // --- TOOL 17: CROP PDF (Presets + Handle Drag + Numeric Inputs + Undo/Redo + Verified CropBox) ---
    const cropSource = await createCustomPdfBuffer({
      pages: [
        { heading: 'CROP TARGET PAGE 1' },
        { heading: 'CROP TARGET PAGE 2' },
      ],
    });

    await page.goto('./crop-pdf/');
    await page.getByTestId('visual-file-input').setInputFiles({
      name: 'a4-margins.pdf',
      mimeType: 'application/pdf',
      buffer: cropSource,
    });
    await expect(page.getByTestId('crop-box-overlay')).toBeVisible();

    // Preset 10% Trim -> Drag SE handle -> Set exact numeric margins (Top 15%, Right 10%, Bottom 15%, Left 10%)
    await page.getByTestId('crop-preset-10').click();
    await expect(page.getByTestId('input-crop-top')).toHaveValue('10');

    const cropSe = page.getByTestId('crop-handle-se');
    await cropSe.scrollIntoViewIfNeeded();
    const cropSeBox = await cropSe.boundingBox();
    await page.mouse.move(
      cropSeBox!.x + cropSeBox!.width / 2,
      cropSeBox!.y + cropSeBox!.height / 2,
    );
    await page.mouse.down();
    await page.mouse.move(cropSeBox!.x - 20, cropSeBox!.y - 25, { steps: 5 });
    await page.mouse.up();

    await page.getByTestId('input-crop-top').fill('15');
    await page.getByTestId('input-crop-bottom').fill('15');
    await page.getByTestId('input-crop-left').fill('10');
    await page.getByTestId('input-crop-right').fill('10');

    // Undo & Redo crop margin change
    await page.getByTestId('crop-undo-btn').click();
    await page.getByTestId('crop-redo-btn').click();
    await expect(page.getByTestId('input-crop-right')).toHaveValue('10');

    const cropDl = await exportFromVisualStudio(page, 'btn-export-crop-pdf');
    expect(cropDl.suggestedFilename()).toBe('a4-margins-cropped.pdf');
    const croppedBytes = await readDownloadBytes(cropDl);
    assertPdfMagicHeader(croppedBytes);

    const croppedDoc = await PDFDocument.load(croppedBytes);
    expect(croppedDoc.getPageCount()).toBe(2);
    const cropBox0 = croppedDoc.getPage(0).getCropBox();
    // Original A4: 595.28 x 841.89 pt -> 80% width (476.22pt), 70% height (589.32pt)
    expect(cropBox0.width).toBeCloseTo(595.28 * 0.8, 0);
    expect(cropBox0.height).toBeCloseTo(841.89 * 0.7, 0);

    await guards.assertClean();
  });
});

test.describe('[Complete User Journeys] 3. Mobile Safari (390x844 & 320x568) & Offline PWA (context.setOffline(true)) Journeys', () => {
  test('Mobile 390x844 & 320x568 journeys: sticky bottom dock, slide-up Options sheet, touch canvas, zero horizontal overflow & >=16px mobile inputs', async ({
    page,
  }) => {
    const guards = attachJourneyGuards(page);

    for (const vp of [
      { width: 390, height: 844, label: 'iPhone 14 (390x844)' },
      { width: 320, height: 568, label: 'iPhone SE (320x568)' },
    ]) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('./');

      const headerBox = await page.getByTestId('studio-header').boundingBox();
      expect(headerBox, `${vp.label} header box`).not.toBeNull();
      expect(headerBox!.height, `${vp.label} single-line header <= 56px`).toBeLessThanOrEqual(56);

      const hubOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(hubOverflow, `${vp.label} Hub zero horizontal overflow`).toBeLessThanOrEqual(0);

      // Verify mobile search input font-size >= 16px (prevents iOS Safari auto-zoom)
      const searchFontPx = await page
        .getByTestId('hub-tool-search')
        .evaluate((el) => Number.parseFloat(window.getComputedStyle(el).fontSize));
      expect(searchFontPx, `${vp.label} search input >= 16px`).toBeGreaterThanOrEqual(16);

      // Load sample into Grid Studio -> sticky mobile-action-dock + slide-up mobile-options-sheet -> export
      await page.goto('./merge-pdf/');
      await page.getByTestId('load-sample-cta').click();
      await expect(page.getByTestId('workspace-page-count')).toContainText('4 Pages');
      await expect(page.getByTestId('mobile-action-dock')).toBeVisible();

      await page.getByTestId('mobile-options-trigger').click();
      await expect(page.getByTestId('mobile-options-sheet')).toBeVisible();

      const sheetInputFontPx = await page
        .getByTestId('mobile-output-name')
        .evaluate((el) => Number.parseFloat(window.getComputedStyle(el).fontSize));
      expect(sheetInputFontPx, `${vp.label} sheet input >= 16px`).toBeGreaterThanOrEqual(16);

      await page.getByTestId('mobile-output-name').fill(`mobile-${vp.width}`);
      await page.getByTestId('mobile-watermark-input').fill('MOBILE');
      await page.getByTestId('mobile-options-close').click();
      await expect(page.getByTestId('mobile-options-sheet')).toBeHidden();

      const gridOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(gridOverflow, `${vp.label} Grid zero horizontal overflow`).toBeLessThanOrEqual(0);

      const mobDlPromise = page.waitForEvent('download');
      await page.getByTestId('mobile-export-button').click();
      const mobDl = await mobDlPromise;
      expect(mobDl.suggestedFilename()).toBe(`mobile-${vp.width}.pdf`);
      assertPdfMagicHeader(await readDownloadBytes(mobDl));

      // Clear workspace for next viewport iteration
      await page.getByTestId('clear-workspace-button').click();
    }

    // Mobile 320x568 Visual Studio (`sign-pdf`) + Standalone (`html-to-pdf`) sticky dock export & zero overflow
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('./sign-pdf/');
    await page.getByTestId('visual-load-sample').click();
    await expect(page.getByTestId('visual-mobile-dock')).toBeVisible();
    const signOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(signOverflow).toBeLessThanOrEqual(0);

    const mobSignDl = await exportFromVisualStudio(page, 'btn-export-sign-pdf');
    assertPdfMagicHeader(await readDownloadBytes(mobSignDl));

    await page.goto('./html-to-pdf/');
    await expect(page.getByTestId('standalone-mobile-dock')).toBeVisible();
    await page.getByTestId('html-tab-preview').click();
    await expect(page.getByTestId('html-preview-iframe')).toBeVisible();
    const htmlOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(htmlOverflow).toBeLessThanOrEqual(0);

    const mobHtmlDl = await exportFromStandaloneTool(page, 'btn-export-html-pdf');
    assertPdfMagicHeader(await readDownloadBytes(mobHtmlDl));

    await guards.assertClean();
  });

  test('100% Offline PWA journey via context.setOffline(true): Service Worker precache reload, offline image->PDF conversion, and offline Edit PDF export', async ({
    page,
    context,
    browserName,
  }) => {
    test.skip(
      browserName !== 'chromium',
      'Playwright context.setOffline(true) + Service Worker navigation interception is supported in Chromium',
    );

    const guards = attachJourneyGuards(page);

    await page.goto('./');
    await expect(page.getByTestId('brand-title')).toHaveText('OpenPDF');

    // Wait for Service Worker activation & precache completion while online
    const swReady = await page.evaluate(async () => {
      if (!('serviceWorker' in navigator)) return false;
      await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller) {
        await new Promise<void>((resolve) => {
          navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), {
            once: true,
          });
        });
      }
      return Boolean(navigator.serviceWorker.controller);
    });
    expect(swReady).toBe(true);

    try {
      // Strictly browser-scoped offline toggle — NEVER touch host OS network/Wi-Fi!
      guards.setExpectingOffline(true);
      await context.setOffline(true);

      await expect(page.getByTestId('offline-mode-pill')).toContainText(
        'Offline Mode • All 17 tools work without internet',
      );

      // 1. Full offline cold reload on Hub
      await page.reload({ waitUntil: 'domcontentloaded' });
      await expect(page.getByTestId('hub-hero-heading')).toBeVisible();
      await expect(page.getByTestId('offline-mode-pill')).toBeVisible();

      // 2. Navigate offline to /jpg-to-pdf/ and convert real PNG + JPEG -> PDF 100% offline
      await page.goto('./jpg-to-pdf/', { waitUntil: 'domcontentloaded' });
      await expect(page.getByTestId('offline-mode-pill')).toBeVisible();
      await page.getByTestId('studio-file-input').setInputFiles([
        {
          name: 'offline-photo.jpg',
          mimeType: 'image/jpeg',
          buffer: createSyntheticJpegBuffer(150, 120),
        },
        {
          name: 'offline-badge.png',
          mimeType: 'image/png',
          buffer: createSyntheticPngBuffer(140, 140),
        },
      ]);
      await expect(page.getByTestId('workspace-page-count')).toContainText('2 Pages');

      const offlineImgPdfDl = await exportFromGridStudio(page);
      const offlineImgPdfBytes = await readDownloadBytes(offlineImgPdfDl);
      assertPdfMagicHeader(offlineImgPdfBytes);
      expect((await PDFDocument.load(offlineImgPdfBytes)).getPageCount()).toBe(2);

      // 3. Navigate offline to /edit-pdf/ (proving pdf.worker executes from SW precache!), edit text inline & export
      await page.goto('./edit-pdf/', { waitUntil: 'domcontentloaded' });
      await page.getByTestId('visual-load-sample').click();
      await expect(page.getByTestId('existing-pdf-text').first()).toBeVisible();
      await page.getByTestId('existing-pdf-text').first().click();
      await page.getByTestId('inline-pdf-text-input').fill('Offline Edited PDF Heading');
      await page.keyboard.press('Escape');

      const offlineEditDl = await exportFromVisualStudio(page, 'btn-export-edit-pdf');
      const offlineEditedBytes = await readDownloadBytes(offlineEditDl);
      assertPdfMagicHeader(offlineEditedBytes);
      const offlineTexts = await extractPdfTextsPerPage(offlineEditedBytes);
      expect(offlineTexts[0]).toContain('Offline Edited PDF Heading');
    } finally {
      await context.setOffline(false);
      guards.setExpectingOffline(false);
    }

    await expect(page.getByTestId('offline-mode-pill')).toBeHidden();
    await guards.assertClean();
  });
});
