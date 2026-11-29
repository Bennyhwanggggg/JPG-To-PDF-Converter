import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  OPENPDF_AGENT_SDK_VERSION,
  bytesToBase64,
  createOpenPdfAgentSdk,
  registerOpenPdfOnWindowAndWebMcp,
} from '../src/lib/agentApi';
import { encodeRgbaToBmp } from '../src/lib/bmpCodec';
import { OPENPDF_TOOL_SLUGS } from '../src/lib/openpdfCatalog';
import { findTextRedactionMatches } from '../src/lib/pdfCompressUnlockRedact';
import { encodeRgbaToPng } from '../src/lib/pngCodec';
import { parseUrlDeepLinkParams } from '../src/lib/urlDeepLinks';

async function buildSamplePdfBytes(
  pagesText: string[] = [
    'OPENPDF AGENT TEST — PAGE 1\nCONFIDENTIAL TOKEN: SECRET-9921',
    'OPENPDF AGENT TEST — PAGE 2\nPayment Terms: Net 30 Days',
  ],
  embedSamplePng = false,
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  let embeddedImg: Awaited<ReturnType<typeof doc.embedPng>> | null = null;
  if (embedSamplePng) {
    const rgba = new Uint8Array(24 * 24 * 4).fill(200);
    const pngBytes = encodeRgbaToPng(24, 24, rgba);
    embeddedImg = await doc.embedPng(pngBytes);
  }

  for (let i = 0; i < pagesText.length; i++) {
    const page = doc.addPage([595.28, 841.89]);
    const lines = pagesText[i].split('\n');
    lines.forEach((line, idx) => {
      page.drawText(line, {
        x: 48,
        y: 770 - idx * 26,
        size: idx === 0 ? 16 : 12,
        font: idx === 0 ? bold : font,
        color: rgb(0.1, 0.12, 0.18),
      });
    });
    if (embeddedImg && i === 0) {
      page.drawImage(embeddedImg, {
        x: 48,
        y: 620,
        width: 96,
        height: 96,
      });
    }
  }

  return doc.save();
}

describe('window.openpdf Headless Agent SDK, WebMCP, Deep-Links & Is Agentic Discovery Artifacts', () => {
  const tmpDirs: string[] = [];

  afterEach(() => {
    while (tmpDirs.length > 0) {
      fs.rmSync(tmpDirs.pop()!, { recursive: true, force: true });
    }
    delete (window as unknown as Record<string, unknown>).__OPENPDF_WEBMCP_REGISTERED__;
    delete (navigator as unknown as Record<string, unknown>).modelContext;
    delete (document as unknown as Record<string, unknown>).modelContext;
  });

  it('exposes listTools() with all 17 OpenPDF tools, JSON Schemas, MIME types, and examples', () => {
    const sdk = createOpenPdfAgentSdk();
    expect(sdk.version).toBe(OPENPDF_AGENT_SDK_VERSION);

    const tools = sdk.listTools();
    expect(tools).toHaveLength(17);
    expect(tools.map((t) => t.slug)).toEqual(OPENPDF_TOOL_SLUGS);

    for (const entry of tools) {
      expect(entry.webMcpName).toBe(`openpdf_${entry.slug.replace(/-/g, '_')}`);
      expect(entry.acceptedMimeTypes.length).toBeGreaterThan(0);
      expect(entry.urlDeepLinkParams.length).toBeGreaterThan(0);
      expect((entry.inputSchema as { type: string }).type).toBe('object');
      expect((entry.outputSchema as { type: string }).type).toBe('object');
      expect(entry.example).toContain(`window.openpdf.run('${entry.slug}'`);
    }
  });

  it('inspects PDF text blocks and embedded image bounding boxes across binary, base64, and data URL inputs', async () => {
    const sdk = createOpenPdfAgentSdk();
    const pdfBytes = await buildSamplePdfBytes(
      ['INVOICE #4021\nTotal Due: $1,250.00', 'Appendix Page Two'],
      true,
    );

    const inspected = await sdk.inspectPdf(pdfBytes);
    expect(inspected.pageCount).toBe(2);
    expect(inspected.pages[0].pageNumber).toBe(1);
    expect(inspected.pages[0].widthPt).toBeCloseTo(595.28, 1);
    expect(inspected.pages[0].heightPt).toBeCloseTo(841.89, 1);

    const joinedPage1Text = inspected.pages[0].textBlocks.map((b) => b.text).join(' ');
    expect(joinedPage1Text).toContain('INVOICE #4021');
    expect(joinedPage1Text).toContain('Total Due: $1,250.00');
    expect(inspected.pages[0].images.length).toBeGreaterThanOrEqual(1);
    expect(inspected.pages[0].images[0].width).toBeCloseTo(96, 0);
    expect(inspected.pages[0].images[0].height).toBeCloseTo(96, 0);

    const b64 = bytesToBase64(pdfBytes);
    const fromDataUrl = await sdk.inspectPdf(`data:application/pdf;base64,${b64}`);
    expect(fromDataUrl.pageCount).toBe(2);
  });

  it('executes all 17 client-side PDF tools in memory via window.openpdf.run(...) and returns structured errors on invalid inputs', async () => {
    const sdk = createOpenPdfAgentSdk();
    const pdfA = await buildSamplePdfBytes([
      'Baseline Clause 1\nCONFIDENTIAL-TOKEN-777',
      'Second Page Content',
    ]);
    const pdfB = await buildSamplePdfBytes([
      'Baseline Clause 1\nUpdated Net 15 Terms',
      'Second Page Content',
    ]);
    const bmpImg = encodeRgbaToBmp(24, 24, new Uint8Array(24 * 24 * 4).fill(210));
    const pngImg = encodeRgbaToPng(24, 24, new Uint8Array(24 * 24 * 4).fill(180));

    // 1. merge-pdf
    const merged = await sdk.run('merge-pdf', { files: [pdfA, pdfB], outputName: 'merged-out' });
    expect(merged.ok).toBe(true);
    if (merged.ok) {
      expect(merged.filename).toBe('merged-out.pdf');
      expect((await PDFDocument.load(merged.bytes)).getPageCount()).toBe(4);
    }

    // 2. split-pdf
    const splitSingle = await sdk.run('split-pdf', { file: pdfA, ranges: '2', mergeRanges: true });
    expect(splitSingle.ok).toBe(true);
    if (splitSingle.ok) {
      expect(splitSingle.mimeType).toBe('application/pdf');
      expect((await PDFDocument.load(splitSingle.bytes)).getPageCount()).toBe(1);
    }
    const splitBurst = await sdk.run('split-pdf', { file: pdfA, strategy: 'burst' });
    expect(splitBurst.ok).toBe(true);
    if (splitBurst.ok) {
      expect(splitBurst.mimeType).toBe('application/zip');
      expect(splitBurst.bytes[0]).toBe(0x50);
      expect(splitBurst.bytes[1]).toBe(0x4b);
    }

    // 3. organise-pdf
    const organised = await sdk.run('organise-pdf', {
      file: pdfA,
      pageOrder: [2, 1, 2],
    });
    expect(organised.ok).toBe(true);
    if (organised.ok) {
      expect((await PDFDocument.load(organised.bytes)).getPageCount()).toBe(3);
    }

    // 4. jpg-to-pdf
    const imgPdf = await sdk.run('jpg-to-pdf', { images: [pngImg, bmpImg], pageSize: 'a4' });
    expect(imgPdf.ok).toBe(true);
    if (imgPdf.ok) {
      expect((await PDFDocument.load(imgPdf.bytes)).getPageCount()).toBe(2);
    }

    // 5. pdf-to-jpg
    const pdfToPng = await sdk.run('pdf-to-jpg', {
      file: pdfA,
      dpi: 150,
      format: 'png',
      ranges: '1',
    });
    expect(pdfToPng.ok).toBe(true);
    if (pdfToPng.ok) {
      expect(pdfToPng.mimeType).toBe('image/png');
      expect(pdfToPng.bytes[0]).toBe(0x89);
      expect(pdfToPng.bytes[1]).toBe(0x50);
    }
    const pdfToBmp = await sdk.run('pdf-to-jpg', {
      file: pdfA,
      dpi: 72,
      format: 'bmp',
      ranges: '1',
    });
    expect(pdfToBmp.ok).toBe(true);
    if (pdfToBmp.ok) {
      expect(pdfToBmp.mimeType).toBe('image/bmp');
      expect(pdfToBmp.bytes[0]).toBe(0x42);
      expect(pdfToBmp.bytes[1]).toBe(0x4d);
    }

    // 6. compress-pdf
    const compressed = await sdk.run('compress-pdf', { file: pdfA, level: 'lossless' });
    expect(compressed.ok).toBe(true);

    // 7. unlock-pdf
    const unlocked = await sdk.run('unlock-pdf', { file: pdfA });
    expect(unlocked.ok).toBe(true);

    // 8. pdf-scanner
    const scanned = await sdk.run('pdf-scanner', { images: [bmpImg], filter: 'bw-document' });
    expect(scanned.ok).toBe(true);

    // 9. edit-pdf
    const edited = await sdk.run('edit-pdf', {
      file: pdfA,
      replacements: [{ find: 'Baseline Clause 1', replace: 'Amended Clause 1' }],
      annotations: [{ kind: 'text', pageIndex: 0, x: 0.1, y: 0.2, text: 'Reviewed' }],
    });
    expect(edited.ok).toBe(true);

    // 10. sign-pdf
    const signed = await sdk.run('sign-pdf', {
      file: pdfA,
      signerName: 'Jane Doe',
      dateText: '2026-11-29',
      applyToAllPages: true,
    });
    expect(signed.ok).toBe(true);

    // 11. page-numbers
    const numbered = await sdk.run('page-numbers', {
      file: pdfA,
      position: 'bottom-right',
      format: 'page-x-of-n',
    });
    expect(numbered.ok).toBe(true);

    // 12. watermark-pdf
    const watermarked = await sdk.run('watermark-pdf', {
      file: pdfA,
      text: 'DRAFT COPY',
      placement: 'tile',
    });
    expect(watermarked.ok).toBe(true);

    // 13. crop-pdf
    const cropped = await sdk.run('crop-pdf', {
      file: pdfA,
      top: 18,
      right: 18,
      bottom: 18,
      left: 18,
      unit: 'pt',
    });
    expect(cropped.ok).toBe(true);

    // 14. rotate-pdf
    const rotated = await sdk.run('rotate-pdf', { file: pdfA, angle: 90, target: 'all' });
    expect(rotated.ok).toBe(true);
    if (rotated.ok) {
      const loadedRot = await PDFDocument.load(rotated.bytes);
      expect(loadedRot.getPage(0).getRotation().angle).toBe(90);
    }

    // 15. html-to-pdf
    const htmlPdf = await sdk.run('html-to-pdf', {
      html: '<h1>Agent Invoice</h1><p>Status: Paid</p><table><tr><th>Item</th><th>Qty</th></tr><tr><td>SDK</td><td>1</td></tr></table>',
    });
    expect(htmlPdf.ok).toBe(true);

    // 16. redact-pdf — SECURITY GATE: redacted secret must return 0 matches after redaction!
    const beforeMatches = await findTextRedactionMatches(pdfA, 'CONFIDENTIAL-TOKEN-777');
    expect(beforeMatches.length).toBe(1);
    const redacted = await sdk.run('redact-pdf', {
      file: pdfA,
      search: 'CONFIDENTIAL-TOKEN-777',
    });
    expect(redacted.ok).toBe(true);
    if (redacted.ok) {
      const afterMatches = await findTextRedactionMatches(redacted.bytes, 'CONFIDENTIAL-TOKEN-777');
      expect(afterMatches).toEqual([]);
      const rawAscii = new TextDecoder('latin1').decode(redacted.bytes);
      expect(rawAscii).not.toContain('CONFIDENTIAL-TOKEN-777');
    }

    // 17. compare-pdf
    const compared = await sdk.run('compare-pdf', { fileA: pdfA, fileB: pdfB });
    expect(compared.ok).toBe(true);
    if (compared.ok) {
      expect(compared.details.identical).toBe(false);
      expect(Number(compared.details.changedPagesCount)).toBe(1);
    }

    // Structured error handling
    const unknownTool = await sdk.run('nonexistent-tool', {});
    expect(unknownTool.ok).toBe(false);
    if (!unknownTool.ok) {
      expect(unknownTool.code).toBe('UNKNOWN_TOOL');
    }
  });

  it('registers WebMCP tools on navigator.modelContext (registerTool and provideContext fallback)', async () => {
    const registered: Array<{
      name: string;
      execute: (p: Record<string, unknown>) => Promise<unknown>;
    }> = [];
    const registerToolSpy = vi.fn((tool) => {
      registered.push(tool);
    });

    Object.defineProperty(navigator, 'modelContext', {
      configurable: true,
      value: { registerTool: registerToolSpy },
    });

    registerOpenPdfOnWindowAndWebMcp();
    expect(registerToolSpy).toHaveBeenCalledTimes(18);
    expect(registered.map((t) => t.name)).toContain('openpdf_inspect_pdf');
    expect(registered.map((t) => t.name)).toContain('openpdf_compress_pdf');

    const samplePdf = await buildSamplePdfBytes(['WebMCP Execution Check']);
    const compressTool = registered.find((t) => t.name === 'openpdf_compress_pdf')!;
    const mcpResult = (await compressTool.execute({
      file: bytesToBase64(samplePdf),
      level: 'lossless',
    })) as { structuredContent: { ok: boolean; filename: string } };
    expect(mcpResult.structuredContent.ok).toBe(true);
    expect(mcpResult.structuredContent.filename).toBe('compressed.pdf');

    delete (window as unknown as Record<string, unknown>).__OPENPDF_WEBMCP_REGISTERED__;
    const provideContextSpy = vi.fn();
    Object.defineProperty(navigator, 'modelContext', {
      configurable: true,
      value: { provideContext: provideContextSpy },
    });
    registerOpenPdfOnWindowAndWebMcp();
    expect(provideContextSpy).toHaveBeenCalledTimes(1);
  });

  it('parses URL deep-link query parameters cleanly across tools including ?mode=agent', () => {
    const parsed = parseUrlDeepLinkParams(
      '?sample=1&mode=agent&level=extreme&dpi=300&format=png&angle=180&position=bottom-right&watermark=DRAFT&search=OpenPDF&ranges=1-3',
    );
    expect(parsed).toMatchObject({
      sample: true,
      agentMode: true,
      level: 'extreme',
      dpi: 300,
      imageFormat: 'png',
      angle: 180,
      pageNumberPosition: 'bottom-right',
      watermarkText: 'DRAFT',
      searchQuery: 'OpenPDF',
      ranges: '1-3',
    });
  });

  it('emits every Is Agentic static discovery artifact (including .well-known/ard.json), Markdown twin, SHA-256 skill index, and semantic #root HTML', async () => {
    const specifier = '../scripts/generate-seo-pages.mjs';
    const { generateSeoPages } = (await import(/* @vite-ignore */ specifier)) as {
      generateSeoPages: (dir: string) => { distDir: string };
    };

    const tmpDist = fs.mkdtempSync(path.join(os.tmpdir(), 'openpdf-agentic-dist-'));
    tmpDirs.push(tmpDist);
    fs.writeFileSync(
      path.join(tmpDist, 'index.html'),
      '<!doctype html><html lang="en"><head><title>App</title></head><body><div id="root"></div><script type="module" src="/assets/index.js"></script></body></html>',
      'utf8',
    );

    generateSeoPages(tmpDist);

    expect(fs.existsSync(path.join(tmpDist, 'CNAME'))).toBe(false);

    const requiredFiles = [
      '.nojekyll',
      'llms.txt',
      'llms-full.txt',
      'llms.md',
      'agents.md',
      'AGENTS.md',
      'pricing.md',
      'index.md',
      'agent-tools.json',
      'openapi.json',
      'robots.txt',
      'sitemap.xml',
      'sw.js',
      '.well-known/llms.txt',
      '.well-known/ard.json',
      '.well-known/ai-catalog.json',
      '.well-known/agent-card.json',
      '.well-known/agent.json',
      '.well-known/ai-plugin.json',
      '.well-known/api-catalog',
      '.well-known/agent-skills/index.json',
      '.well-known/agent-skills/openpdf/SKILL.md',
      '.well-known/security.txt',
      'docs/index.html',
      'docs/index.md',
      'developers/index.html',
      'about/index.html',
      'privacy/index.html',
      'contact/index.html',
    ];
    for (const rel of requiredFiles) {
      expect(fs.existsSync(path.join(tmpDist, rel)), `Missing ${rel}`).toBe(true);
    }

    const skillBytes = fs.readFileSync(
      path.join(tmpDist, '.well-known/agent-skills/openpdf/SKILL.md'),
    );
    const expectedSha =
      'sha256:' + crypto.createHash('sha256').update(skillBytes).digest('hex');
    const skillsIndex = JSON.parse(
      fs.readFileSync(path.join(tmpDist, '.well-known/agent-skills/index.json'), 'utf8'),
    );
    expect(skillsIndex.$schema).toBe('https://schemas.agentskills.io/discovery/0.2.0/schema.json');
    expect(skillsIndex.skills[0].digest).toBe(expectedSha);

    const ardCatalog = JSON.parse(
      fs.readFileSync(path.join(tmpDist, '.well-known/ard.json'), 'utf8'),
    );
    expect(ardCatalog.specVersion).toBe('1.0');
    expect(ardCatalog.entries.length).toBeGreaterThanOrEqual(3);

    const mdFiles = ['index.md', ...OPENPDF_TOOL_SLUGS.map((s) => `${s}/index.md`)];
    for (const mdRel of mdFiles) {
      const md = fs.readFileSync(path.join(tmpDist, mdRel), 'utf8');
      expect(md.startsWith('---\n'), `${mdRel} missing YAML frontmatter`).toBe(true);
      const fenceCount = (md.match(/^```/gm) ?? []).length;
      expect(fenceCount % 2, `Unbalanced code fences in ${mdRel}`).toBe(0);
    }

    for (const htmlRel of ['index.html', ...OPENPDF_TOOL_SLUGS.map((s) => `${s}/index.html`)]) {
      const html = fs.readFileSync(path.join(tmpDist, htmlRel), 'utf8');
      const rootInnerMatch = html.match(
        /<!-- OPENPDF_PRERENDER_START -->([\s\S]*?)<!-- OPENPDF_PRERENDER_END -->/,
      );
      expect(rootInnerMatch, `${htmlRel} missing pre-rendered #root HTML`).not.toBeNull();
      const plainText = rootInnerMatch![1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      expect(plainText.length).toBeGreaterThan(600);
      expect(rootInnerMatch![1]).toContain('<main');
      expect(rootInnerMatch![1]).toContain('<h1>');
    }
  });
});
