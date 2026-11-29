import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

const rawBasePath = process.env.VITE_BASE_PATH || '/';
const normalizedBasePath = rawBasePath.startsWith('/')
  ? rawBasePath.endsWith('/')
    ? rawBasePath
    : `${rawBasePath}/`
  : `/${rawBasePath}/`;
const expectedCanonicalBase = `https://bennyhwanggggg.github.io${normalizedBasePath}`;
const distDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist');

test.describe('Is Agentic Discovery, window.openpdf SDK, WebMCP & URL Deep-Links E2E', () => {
  test('serves Is Agentic static artifacts, default GitHub Pages canonicals, zero CNAME, base-aware manifest/SW, Markdown twins & zero footer', async ({
    request,
  }) => {
    expect(fsSync.existsSync(path.join(distDir, 'CNAME'))).toBe(false);

    const rootRes = await request.get('./');
    expect(rootRes.status()).toBe(200);
    const rootHtml = await rootRes.text();
    expect(rootHtml).toContain('<meta name="is-agentic-site-type" content="app" />');
    expect(rootHtml).toContain(`<link rel="canonical" href="${expectedCanonicalBase}" />`);
    expect(rootHtml).toContain(
      `<link rel="alternate" type="text/markdown" href="${expectedCanonicalBase}index.md"`,
    );
    expect(rootHtml).toContain(`<link rel="manifest" href="${normalizedBasePath}manifest.webmanifest" />`);
    expect(rootHtml).toContain('<div data-seo-prerender style="position:absolute;width:1px;height:1px;');
    expect(rootHtml).not.toContain('style="display:none"');
    expect(rootHtml).toContain('<h1>OpenPDF — 17 Free Client-Side Online PDF Tools</h1>');
    expect(rootHtml).not.toContain('<footer');

    const mergeHtmlRes = await request.get('./merge-pdf/');
    expect(mergeHtmlRes.status()).toBe(200);
    const mergeHtml = await mergeHtmlRes.text();
    expect(mergeHtml).toContain(
      `<link rel="canonical" href="${expectedCanonicalBase}merge-pdf/" />`,
    );
    expect(mergeHtml).toContain(`<link rel="manifest" href="${normalizedBasePath}manifest.webmanifest" />`);
    expect(mergeHtml).toContain('<div data-seo-prerender style="position:absolute;width:1px;height:1px;');
    expect(mergeHtml).not.toContain('style="display:none"');
    expect(mergeHtml).toContain('<h1>Merge PDF — Free Private Browser PDF Tool</h1>');
    expect(mergeHtml).not.toContain('<footer');

    const manifestRes = await request.get('./manifest.webmanifest');
    expect(manifestRes.status()).toBe(200);
    const manifestJson = await manifestRes.json();
    expect(manifestJson.start_url).toBe(normalizedBasePath);
    expect(manifestJson.scope).toBe(normalizedBasePath);
    expect(manifestJson.file_handlers[0].action).toBe(normalizedBasePath);

    const swRes = await request.get('./sw.js');
    expect(swRes.status()).toBe(200);
    const swText = await swRes.text();
    expect(swText).toContain(`const BASE_PATH = ${JSON.stringify(normalizedBasePath)};`);

    const llmsRes = await request.get('./llms.txt');
    expect(llmsRes.status()).toBe(200);
    const llmsTxt = await llmsRes.text();
    expect(llmsTxt).toContain('# OpenPDF');
    expect(llmsTxt).toContain(`${expectedCanonicalBase}merge-pdf/index.md`);
    expect(llmsTxt).toContain(`${expectedCanonicalBase}agent-tools.json`);

    const twinRes = await request.get('./compress-pdf/index.md');
    expect(twinRes.status()).toBe(200);
    const twinMd = await twinRes.text();
    expect(twinMd.startsWith('---\n')).toBe(true);
    expect(twinMd).toContain("window.openpdf.run('compress-pdf'");

    for (const endpoint of [
      './llms-full.txt',
      './index.md',
      './AGENTS.md',
      './pricing.md',
      './agent-tools.json',
      './openapi.json',
      './.well-known/agent-card.json',
      './.well-known/agent.json',
      './.well-known/ai-plugin.json',
      './.well-known/api-catalog',
      './.well-known/ai-catalog.json',
      './.well-known/ard.json',
      './.well-known/agent-skills/index.json',
      './.well-known/agent-skills/openpdf/SKILL.md',
      './.well-known/security.txt',
    ]) {
      const res = await request.get(endpoint);
      expect(res.status(), `Expected 200 OK for ${endpoint}`).toBe(200);
    }
  });

  test('executes window.openpdf.listTools(), inspectPdf(), and run() across 13+ tools + WebMCP in real browser', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const tools: unknown[] = [];
      (window as unknown as Record<string, unknown>).__capturedWebMcpTools = tools;
      Object.defineProperty(navigator, 'modelContext', {
        configurable: true,
        value: {
          registerTool: (tool: unknown) => {
            tools.push(tool);
          },
        },
      });
    });

    await page.goto('./');
    expect(await page.locator('footer').count()).toBe(0);

    const sdkSummary = await page.evaluate(async () => {
      const sdk = window.openpdf!;
      const listed = sdk.listTools();

      const docARes = await sdk.run('html-to-pdf', {
        html: '<h1>Contract Rev A</h1><p>CONFIDENTIAL-SSN-123-45-6789</p><p>Net 30 Days</p>',
      });
      const docBRes = await sdk.run('html-to-pdf', {
        html: '<h1>Contract Rev B</h1><p>Public Summary</p><p>Net 15 Days</p>',
      });
      if (!docARes.ok || !docBRes.ok) {
        throw new Error('html-to-pdf failed in browser');
      }

      const inspected = await sdk.inspectPdf(docARes.bytes);

      const pdfToPng = await sdk.run('pdf-to-jpg', {
        file: docARes.bytes,
        dpi: 150,
        format: 'png',
      });
      if (!pdfToPng.ok) throw new Error('pdf-to-jpg failed');

      const jpgToPdf = await sdk.run('jpg-to-pdf', {
        images: [pdfToPng.bytes],
        pageSize: 'a4',
      });
      const merged = await sdk.run('merge-pdf', {
        files: [docARes.bytes, docBRes.bytes],
      });
      if (!merged.ok) throw new Error('merge-pdf failed');

      const split = await sdk.run('split-pdf', {
        file: merged.bytes,
        ranges: '1',
        mergeRanges: true,
      });
      const compressed = await sdk.run('compress-pdf', {
        file: merged.bytes,
        level: 'extreme',
      });
      const edited = await sdk.run('edit-pdf', {
        file: docARes.bytes,
        annotations: [{ kind: 'text', pageIndex: 0, x: 0.1, y: 0.85, text: 'Agent Approved' }],
      });
      const redacted = await sdk.run('redact-pdf', {
        file: docARes.bytes,
        search: 'CONFIDENTIAL-SSN-123-45-6789',
      });
      if (!redacted.ok) throw new Error('redact-pdf failed');
      const postRedactInspect = await sdk.inspectPdf(redacted.bytes);

      const rotated = await sdk.run('rotate-pdf', {
        file: docARes.bytes,
        angle: 90,
      });
      const numbered = await sdk.run('page-numbers', {
        file: merged.bytes,
        position: 'bottom-center',
        format: 'page-x-of-n',
      });
      const watermarked = await sdk.run('watermark-pdf', {
        file: docARes.bytes,
        text: 'INTERNAL',
        placement: 'diagonal',
      });
      const cropped = await sdk.run('crop-pdf', {
        file: docARes.bytes,
        top: 16,
        right: 16,
        bottom: 16,
        left: 16,
        unit: 'pt',
      });
      const compared = await sdk.run('compare-pdf', {
        fileA: docARes.bytes,
        fileB: docBRes.bytes,
      });

      const webMcpCount = (
        (window as unknown as Record<string, unknown>).__capturedWebMcpTools as unknown[]
      ).length;

      return {
        toolCount: listed.length,
        webMcpCount,
        inspectedPages: inspected.pageCount,
        inspectedText: inspected.pages[0].textBlocks.map((b) => b.text).join(' '),
        postRedactText: postRedactInspect.pages[0].textBlocks.map((b) => b.text).join(' '),
        allOk: [
          pdfToPng.ok,
          jpgToPdf.ok,
          merged.ok,
          split.ok,
          compressed.ok,
          edited.ok,
          redacted.ok,
          rotated.ok,
          numbered.ok,
          watermarked.ok,
          cropped.ok,
          compared.ok,
        ].every(Boolean),
      };
    });

    expect(sdkSummary.toolCount).toBe(17);
    expect(sdkSummary.webMcpCount).toBe(18);
    expect(sdkSummary.inspectedPages).toBe(1);
    expect(sdkSummary.inspectedText).toContain('CONFIDENTIAL-SSN-123-45-6789');
    expect(sdkSummary.postRedactText).not.toContain('CONFIDENTIAL-SSN-123-45-6789');
    expect(sdkSummary.allOk).toBe(true);
  });

  test('supports ?sample=1 URL deep-links, deterministic [data-agent-*] export, and compact single-line 320px header', async ({
    page,
  }) => {
    await page.goto('./compress-pdf/?sample=1&level=extreme');
    await expect(page.locator('[data-agent-workspace="openpdf"]')).toHaveAttribute(
      'data-agent-tool',
      'compress-pdf',
    );
    await expect(page.getByTestId('compress-level-select')).toHaveValue('extreme');
    await expect(page.getByTestId('compress-loaded-filename')).toBeVisible();

    const dlPromise = page.waitForEvent('download');
    await page.locator('[data-agent-action="export"]:visible').first().click();
    const dl = await dlPromise;
    expect(dl.suggestedFilename()).toMatch(/\.pdf$/);
    const outBytes = await fs.readFile((await dl.path())!);
    expect(outBytes.subarray(0, 5).toString('ascii')).toBe('%PDF-');
    await expect(page.locator('[data-agent-result="export-ready"]')).toBeVisible();

    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('./?q=compress');
    await expect(page.getByTestId('tool-card-compress-pdf')).toBeVisible();

    const headerBox = await page.locator('header').first().boundingBox();
    expect(headerBox).not.toBeNull();
    expect(headerBox!.height).toBeGreaterThanOrEqual(48);
    expect(headerBox!.height).toBeLessThanOrEqual(56);

    const overflow320 = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow320).toBeLessThanOrEqual(0);
    expect(await page.locator('footer').count()).toBe(0);

    await page.goto('./?mode=agent');
    await expect(page.getByTestId('agent-mode-view')).toBeVisible();
    await expect(page.getByTestId('agent-mode-view')).toContainText(`${normalizedBasePath}llms.txt`);
  });
});
