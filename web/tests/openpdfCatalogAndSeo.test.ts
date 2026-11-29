import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { afterEach, describe, expect, it } from 'vitest';
import {
  OPENPDF_DEFAULT_BASE_PATH,
  OPENPDF_SITE_ORIGIN,
  OPENPDF_TOOLS,
  OPENPDF_TOOL_SLUGS,
  buildBaseAssetPath,
  buildFaqJsonLd,
  buildSoftwareApplicationJsonLd,
  buildToolPath,
  getToolMeta,
  resolveToolSlugFromUrl,
  toWinAnsiSafe,
} from '../src/lib/openpdfCatalog';
interface SeoGeneratorModule {
  SEO_TOOL_CATALOG: Array<{ slug: string }>;
  DEFAULT_SITE_ORIGIN: string;
  resolveDefaultSiteOrigin: (basePath?: string) => string;
  rewriteRelativeSubdirAssetUrls: (html: string) => string;
  generateSeoPages: (
    distDir: string,
    siteOrigin?: string,
    basePath?: string,
  ) => {
    distDir: string;
    toolCount: number;
    generatedToolPages: string[];
  };
}

async function loadSeoGenerator(): Promise<SeoGeneratorModule> {
  const specifier = '../scripts/generate-seo-pages.mjs';
  return (await import(/* @vite-ignore */ specifier)) as SeoGeneratorModule;
}

describe('openpdfCatalog — 17-tool canonical metadata, URL routing & WinAnsi sanitizer', () => {
  const tmpDirs: string[] = [];

  afterEach(() => {
    while (tmpDirs.length > 0) {
      const dir = tmpDirs.pop()!;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('defines all 17 canonical OpenPDF tools with unique metadata, categories, and FAQs', async () => {
    const { SEO_TOOL_CATALOG } = await loadSeoGenerator();
    expect(OPENPDF_TOOLS).toHaveLength(17);
    expect(OPENPDF_TOOL_SLUGS).toEqual([
      'merge-pdf',
      'split-pdf',
      'organise-pdf',
      'jpg-to-pdf',
      'pdf-to-jpg',
      'compress-pdf',
      'unlock-pdf',
      'pdf-scanner',
      'edit-pdf',
      'sign-pdf',
      'page-numbers',
      'watermark-pdf',
      'crop-pdf',
      'rotate-pdf',
      'html-to-pdf',
      'redact-pdf',
      'compare-pdf',
    ]);

    const titles = new Set<string>();
    const descriptions = new Set<string>();

    for (const tool of OPENPDF_TOOLS) {
      expect(tool.id).toBe(tool.slug);
      expect(['organize', 'convert', 'edit-sign', 'optimize-security']).toContain(tool.category);
      expect(tool.accent).toMatch(/^#[0-9a-fA-F]{6}$/);
      expect(tool.seoTitle.length).toBeGreaterThan(20);
      expect(tool.seoDescription.length).toBeGreaterThan(40);
      expect(tool.keywords.length).toBeGreaterThanOrEqual(3);
      expect(tool.accept.length).toBeGreaterThan(5);
      expect(tool.faqs.length).toBeGreaterThanOrEqual(2);
      titles.add(tool.seoTitle);
      descriptions.add(tool.seoDescription);
    }

    expect(titles.size).toBe(17);
    expect(descriptions.size).toBe(17);
    expect(SEO_TOOL_CATALOG.map((t: { slug: string }) => t.slug)).toEqual(OPENPDF_TOOL_SLUGS);
  });

  it('builds and resolves static SEO routes and ?tool= query params accurately', () => {
    expect(buildToolPath('merge-pdf')).toBe('/merge-pdf/');
    expect(buildToolPath(null)).toBe('/');
    expect(buildToolPath('merge-pdf', '/JPG-To-PDF-Converter/')).toBe(
      '/JPG-To-PDF-Converter/merge-pdf/',
    );
    expect(buildToolPath('redact-pdf', '/')).toBe('/redact-pdf/');

    expect(
      resolveToolSlugFromUrl('/JPG-To-PDF-Converter/compress-pdf/', '', '/JPG-To-PDF-Converter/'),
    ).toBe('compress-pdf');
    expect(
      resolveToolSlugFromUrl(
        '/JPG-To-PDF-Converter/watermark-pdf/index.html',
        '',
        '/JPG-To-PDF-Converter/',
      ),
    ).toBe('watermark-pdf');
    expect(
      resolveToolSlugFromUrl('/JPG-To-PDF-Converter/', '?tool=html-to-pdf', '/JPG-To-PDF-Converter/'),
    ).toBe('html-to-pdf');
    expect(
      resolveToolSlugFromUrl('/JPG-To-PDF-Converter/', '?tool=organize-pdf', '/JPG-To-PDF-Converter/'),
    ).toBe('organise-pdf');
    expect(buildBaseAssetPath('llms.txt', '/JPG-To-PDF-Converter/')).toBe(
      '/JPG-To-PDF-Converter/llms.txt',
    );
    expect(buildBaseAssetPath('/JPG-To-PDF-Converter/llms.txt', '/JPG-To-PDF-Converter/')).toBe(
      '/JPG-To-PDF-Converter/llms.txt',
    );
    expect(buildBaseAssetPath('/llms.txt', '/')).toBe('/llms.txt');
    expect(resolveToolSlugFromUrl('/JPG-To-PDF-Converter/', '', '/JPG-To-PDF-Converter/')).toBeNull();
    expect(resolveToolSlugFromUrl('/JPG-To-PDF-Converter', '', '/JPG-To-PDF-Converter/')).toBeNull();
    expect(resolveToolSlugFromUrl('/unknown-route/', '', '/')).toBeNull();
  });

  it('generates valid WebApplication and FAQPage Schema.org JSON-LD objects', () => {
    const mergeTool = getToolMeta('merge-pdf')!;
    const appJsonLd = buildSoftwareApplicationJsonLd(
      mergeTool,
      OPENPDF_SITE_ORIGIN,
      OPENPDF_DEFAULT_BASE_PATH,
    );
    expect(appJsonLd['@type']).toBe('WebApplication');
    expect(appJsonLd.url).toBe('https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/merge-pdf/');
    expect((appJsonLd.offers as { price: string }).price).toBe('0');

    const faqJsonLd = buildFaqJsonLd(mergeTool.faqs);
    expect(faqJsonLd['@type']).toBe('FAQPage');
    expect((faqJsonLd.mainEntity as unknown[]).length).toBe(mergeTool.faqs.length);
  });

  it('sanitizes arbitrary Unicode strings safely for pdf-lib StandardFonts (toWinAnsiSafe)', async () => {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);

    const tricky = 'Approved ✅ → Section 1 • Café — 東京 2026 🚀\nLine 2\tTabbed “Quote”';
    const safe = toWinAnsiSafe(tricky, font);

    expect(safe).toContain('Approved [OK] -> Section 1 * Café -');
    expect(safe).toContain('"Quote"');
    expect(() => font.widthOfTextAtSize(safe, 12)).not.toThrow();
    expect(() => font.encodeText(safe)).not.toThrow();
  });

  it('ships valid SVG brand assets and PWA manifest.webmanifest in web/public/', () => {
    const publicDir = path.resolve(__dirname, '../public');
    const favicon = fs.readFileSync(path.join(publicDir, 'favicon.svg'), 'utf8');
    const ogSvg = fs.readFileSync(path.join(publicDir, 'og-openpdf.svg'), 'utf8');
    const manifest = JSON.parse(
      fs.readFileSync(path.join(publicDir, 'manifest.webmanifest'), 'utf8'),
    );

    expect(favicon).toContain('<svg');
    expect(ogSvg).toContain('width="1200"');
    expect(ogSvg).toContain('height="630"');
    expect(ogSvg).toContain('OpenPDF');
    expect(manifest.name).toBe('OpenPDF — Free Offline Client-Side PDF Studio');
    expect(manifest.short_name).toBe('OpenPDF');
    expect(manifest.display).toBe('standalone');
    expect(manifest.icons.some((ic: { purpose: string }) => ic.purpose === 'any')).toBe(true);
    expect(manifest.icons.some((ic: { purpose: string }) => ic.purpose === 'maskable')).toBe(true);
    expect(
      manifest.icons.every((ic: { purpose: string }) => !ic.purpose.includes(' ')),
    ).toBe(true);
  });

  it('enriches root index.html + 404.html and generates 17 static SEO routes, sitemap.xml, and robots.txt', async () => {
    const { generateSeoPages } = await loadSeoGenerator();
    const tmpDist = fs.mkdtempSync(path.join(os.tmpdir(), 'openpdf-seo-test-'));
    tmpDirs.push(tmpDist);

    fs.writeFileSync(
      path.join(tmpDist, 'index.html'),
      `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>Placeholder</title>
    <script type="module" crossorigin src="./assets/index-abc123.js"></script>
    <link rel="stylesheet" crossorigin href="./assets/index-abc123.css" />
  </head>
  <body>
    <div id="root"></div>
  </body>
</html>`,
      'utf8',
    );

    const summary = generateSeoPages(
      tmpDist,
      'https://bennyhwanggggg.github.io',
      '/JPG-To-PDF-Converter/',
    );
    expect(summary.toolCount).toBe(17);

    // Verify enriched root dist/index.html + agent-friendly dist/404.html + zero CNAME
    const rootHtml = fs.readFileSync(path.join(tmpDist, 'index.html'), 'utf8');
    const fourOhFourHtml = fs.readFileSync(path.join(tmpDist, '404.html'), 'utf8');
    expect(fourOhFourHtml).toContain('404 — Page or PDF Tool Route Not Found');
    expect(fourOhFourHtml).toContain('src="/JPG-To-PDF-Converter/assets/index-abc123.js"');
    expect(fs.existsSync(path.join(tmpDist, '.nojekyll'))).toBe(true);
    expect(fs.existsSync(path.join(tmpDist, 'CNAME'))).toBe(false);

    // Root asset paths must use /JPG-To-PDF-Converter/ and never ../assets/
    expect(rootHtml).toContain('src="/JPG-To-PDF-Converter/assets/index-abc123.js"');
    expect(rootHtml).toContain('href="/JPG-To-PDF-Converter/manifest.webmanifest"');
    expect(rootHtml).not.toContain('../assets/index-abc123.js');
    expect(rootHtml).toContain(
      '<title>OpenPDF — Free Online PDF Tools • No Limits, No Sign-Up, 100% Private</title>',
    );
    expect(rootHtml).toContain('viewport-fit=cover');
    expect(rootHtml).toContain(
      '<link rel="canonical" href="https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/" />',
    );

    // Root JSON-LD must parse cleanly and include WebApplication (price "0") + FAQPage
    const rootLdMatch = rootHtml.match(
      /<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/,
    );
    expect(rootLdMatch).not.toBeNull();
    const rootLd = JSON.parse(rootLdMatch![1]);
    expect(rootLd['@context']).toBe('https://schema.org');
    const rootTypes = rootLd['@graph'].map((n: { '@type': string }) => n['@type']);
    expect(rootTypes).toContain('WebApplication');
    expect(rootTypes).toContain('FAQPage');
    const rootApp = rootLd['@graph'].find((n: { '@type': string }) => n['@type'] === 'WebApplication');
    expect(rootApp.offers.price).toBe('0');

    // Root <div id="root"> must include crawlable <a href> links to all 17 tools under /JPG-To-PDF-Converter/
    for (const slug of OPENPDF_TOOL_SLUGS) {
      expect(rootHtml).toContain(`href="/JPG-To-PDF-Converter/${slug}/"`);
    }

    // Verify all 17 <slug>/index.html pages
    for (const slug of OPENPDF_TOOL_SLUGS) {
      const pagePath = path.join(tmpDist, slug, 'index.html');
      expect(fs.existsSync(pagePath)).toBe(true);
      const html = fs.readFileSync(pagePath, 'utf8');
      expect(html).toContain('src="/JPG-To-PDF-Converter/assets/index-abc123.js"');
      expect(html).toContain('href="/JPG-To-PDF-Converter/manifest.webmanifest"');
      expect(html).toContain(
        `<link rel="canonical" href="https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/${slug}/" />`,
      );
      expect(html).toContain(`window.__OPENPDF_INITIAL_TOOL__ = "${slug}";`);
      const ldMatch = html.match(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/);
      expect(ldMatch).not.toBeNull();
      const parsed = JSON.parse(ldMatch![1]);
      const types = parsed['@graph'].map((n: { '@type': string }) => n['@type']);
      expect(types).toContain('WebApplication');
      expect(types).toContain('FAQPage');
      expect(types).toContain('BreadcrumbList');
    }

    // Verify sitemap.xml, robots.txt, openapi.json, agent-tools.json & .well-known/*
    const sitemap = fs.readFileSync(path.join(tmpDist, 'sitemap.xml'), 'utf8');
    expect(sitemap).toContain('<loc>https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/</loc>');
    for (const slug of OPENPDF_TOOL_SLUGS) {
      expect(sitemap).toContain(
        `<loc>https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/${slug}/</loc>`,
      );
    }
    const urlCount = (sitemap.match(/<url>/g) ?? []).length;
    expect(urlCount).toBe(18);

    const robots = fs.readFileSync(path.join(tmpDist, 'robots.txt'), 'utf8');
    expect(robots).toContain('Allow: /');
    expect(robots).toContain(
      'Sitemap: https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/sitemap.xml',
    );

    const openApi = JSON.parse(fs.readFileSync(path.join(tmpDist, 'openapi.json'), 'utf8'));
    expect(openApi.servers[0].url).toBe('https://bennyhwanggggg.github.io/JPG-To-PDF-Converter');

    const agentTools = JSON.parse(fs.readFileSync(path.join(tmpDist, 'agent-tools.json'), 'utf8'));
    expect(agentTools.siteUrl).toBe('https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/');

    // Also verify VITE_BASE_PATH=/ local root mode works cleanly
    const rootModeDist = fs.mkdtempSync(path.join(os.tmpdir(), 'openpdf-seo-root-'));
    tmpDirs.push(rootModeDist);
    fs.writeFileSync(
      path.join(rootModeDist, 'index.html'),
      '<!doctype html><html><head><title>App</title><script type="module" src="/assets/index-abc123.js"></script></head><body><div id="root"></div></body></html>',
    );
    generateSeoPages(rootModeDist, 'https://bennyhwanggggg.github.io', '/');
    expect(fs.existsSync(path.join(rootModeDist, 'CNAME'))).toBe(false);
    expect(fs.readFileSync(path.join(rootModeDist, 'index.html'), 'utf8')).toContain(
      'href="/manifest.webmanifest"',
    );

    // Also test CLI execution of scripts/generate-seo-pages.mjs directly
    const cliDist = fs.mkdtempSync(path.join(os.tmpdir(), 'openpdf-seo-cli-'));
    tmpDirs.push(cliDist);
    fs.writeFileSync(
      path.join(cliDist, 'index.html'),
      '<!doctype html><html><head><title>App</title></head><body><div id="root"></div></body></html>',
    );
    const scriptPath = path.resolve(__dirname, '../scripts/generate-seo-pages.mjs');
    execFileSync(process.execPath, [
      scriptPath,
      cliDist,
      'https://bennyhwanggggg.github.io',
      '/JPG-To-PDF-Converter/',
    ]);
    expect(fs.existsSync(path.join(cliDist, 'merge-pdf', 'index.html'))).toBe(true);
    expect(fs.existsSync(path.join(cliDist, 'sitemap.xml'))).toBe(true);
    expect(fs.existsSync(path.join(cliDist, 'CNAME'))).toBe(false);
  });

  it('rewrites manifest.webmanifest on subdir routes and resolves default GitHub Pages site origin cleanly', async () => {
    const {
      DEFAULT_SITE_ORIGIN,
      resolveDefaultSiteOrigin,
      rewriteRelativeSubdirAssetUrls,
    } = await loadSeoGenerator();

    expect(DEFAULT_SITE_ORIGIN).toBe('https://bennyhwanggggg.github.io');
    expect(resolveDefaultSiteOrigin('/')).toBe('https://bennyhwanggggg.github.io');
    expect(resolveDefaultSiteOrigin('/JPG-To-PDF-Converter/')).toBe(
      'https://bennyhwanggggg.github.io',
    );

    const rewritten = rewriteRelativeSubdirAssetUrls(
      '<link rel="manifest" href="./manifest.webmanifest" /><script src="./assets/app.js"></script>',
    );
    expect(rewritten).toContain('href="../manifest.webmanifest"');
    expect(rewritten).not.toContain('href="./manifest.webmanifest"');
  });
});
