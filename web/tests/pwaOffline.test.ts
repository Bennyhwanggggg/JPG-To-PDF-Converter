import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { OPENPDF_TOOL_SLUGS } from '../src/lib/openpdfCatalog';
import { encodeRgbaToPng } from '../src/lib/pngCodec';
import {
  SERVICE_WORKER_REGISTER_OPTIONS,
  detectInstallPlatform,
  detectStandaloneMode,
  extractFilesFromLaunchParams,
  registerLaunchQueueFileConsumer,
  resolveServiceWorkerUrl,
  unregisterDevServiceWorkers,
  type LaunchQueueLike,
} from '../src/lib/pwa';

interface SeoAndPwaGeneratorModule {
  generateSeoPages: (
    distDir: string,
    siteOrigin?: string,
    basePath?: string,
  ) => {
    distDir: string;
    swPath: string;
    cacheName: string;
    precacheUrls: string[];
    toolCount: number;
  };
}

async function loadGenerator(): Promise<SeoAndPwaGeneratorModule> {
  const specifier = '../scripts/generate-seo-pages.mjs';
  return (await import(/* @vite-ignore */ specifier)) as SeoAndPwaGeneratorModule;
}

function parsePngHeader(pngBytes: Buffer): {
  validSignature: boolean;
  chunkType: string;
  width: number;
  height: number;
  bitDepth: number;
  colorType: number;
} {
  const expectedSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const validSignature =
    pngBytes.length >= 33 && pngBytes.subarray(0, 8).equals(expectedSig);
  const chunkType = pngBytes.subarray(12, 16).toString('ascii');
  const width = pngBytes.readUInt32BE(16);
  const height = pngBytes.readUInt32BE(20);
  const bitDepth = pngBytes[24];
  const colorType = pngBytes[25];
  return { validSignature, chunkType, width, height, bitDepth, colorType };
}

describe('OpenPDF PWA Offline Engine, Immediate SW Sync, Hidden SEO Pre-Render & Zero-Footer UX', () => {
  const tmpDirs: string[] = [];

  afterEach(() => {
    while (tmpDirs.length > 0) {
      fs.rmSync(tmpDirs.pop()!, { recursive: true, force: true });
    }
  });

  it('ships genuine RGBA PNG raster icons & install screenshots with exact IHDR dimensions', () => {
    const publicDir = path.resolve(__dirname, '../public');
    const expectedPngs = [
      { file: 'apple-touch-icon.png', width: 180, height: 180 },
      { file: 'icon-192.png', width: 192, height: 192 },
      { file: 'icon-512.png', width: 512, height: 512 },
      { file: 'icon-maskable-512.png', width: 512, height: 512 },
      { file: 'pwa-screenshot-wide.png', width: 1280, height: 720 },
      { file: 'pwa-screenshot-mobile.png', width: 390, height: 844 },
    ];

    for (const item of expectedPngs) {
      const fullPath = path.join(publicDir, item.file);
      expect(fs.existsSync(fullPath)).toBe(true);
      const buf = fs.readFileSync(fullPath);
      expect(buf.length).toBeGreaterThan(1000);

      const header = parsePngHeader(buf);
      expect(header.validSignature).toBe(true);
      expect(header.chunkType).toBe('IHDR');
      expect(header.width).toBe(item.width);
      expect(header.height).toBe(item.height);
      expect(header.bitDepth).toBe(8);
      expect(header.colorType).toBe(6);

      const iendType = buf.subarray(buf.length - 8, buf.length - 4).toString('ascii');
      expect(iendType).toBe('IEND');
    }
  });

  it('validates manifest.webmanifest native-grade schema, separate any/maskable icons, shortcuts & file_handlers', () => {
    const manifestPath = path.resolve(__dirname, '../public/manifest.webmanifest');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

    expect(manifest.id).toBe('/');
    expect(manifest.name).toBe('OpenPDF — Free Offline Client-Side PDF Studio');
    expect(manifest.short_name).toBe('OpenPDF');
    expect(manifest.display).toBe('standalone');
    expect(manifest.display_override).toEqual([
      'window-controls-overlay',
      'standalone',
      'minimal-ui',
    ]);

    for (const icon of manifest.icons) {
      expect(['any', 'maskable']).toContain(icon.purpose);
      expect(icon.purpose).not.toContain(' ');
    }
    expect(manifest.shortcuts).toHaveLength(4);
    expect(manifest.file_handlers[0].accept['application/pdf']).toContain('.pdf');
  });

  it('injects unconditional skipWaiting, clients.claim, { cache: "no-cache" } navigate fetch, hidden data-seo-prerender & zero footer', async () => {
    const { generateSeoPages } = await loadGenerator();
    const tmpDist = fs.mkdtempSync(path.join(os.tmpdir(), 'openpdf-pwa-dist-'));
    tmpDirs.push(tmpDist);

    fs.mkdirSync(path.join(tmpDist, 'assets'), { recursive: true });
    fs.writeFileSync(
      path.join(tmpDist, 'index.html'),
      '<!doctype html><html lang="en"><head><meta charset="UTF-8"><title>OpenPDF</title></head><body><div id="root"></div></body></html>',
      'utf8',
    );
    fs.writeFileSync(path.join(tmpDist, 'assets', 'index-hash123.js'), 'console.log("app");');
    fs.writeFileSync(path.join(tmpDist, 'assets', 'index-hash123.css'), 'body{margin:0}');
    fs.writeFileSync(
      path.join(tmpDist, 'assets', 'pdf.worker.min-xyz987.mjs'),
      'export const worker = true;',
    );

    const publicDir = path.resolve(__dirname, '../public');
    for (const asset of [
      'manifest.webmanifest',
      'favicon.svg',
      'apple-touch-icon.png',
      'icon-192.png',
      'icon-512.png',
      'icon-maskable-512.png',
      'og-openpdf.svg',
    ]) {
      fs.copyFileSync(path.join(publicDir, asset), path.join(tmpDist, asset));
    }

    const firstBuild = generateSeoPages(
      tmpDist,
      'https://bennyhwanggggg.github.io',
      '/JPG-To-PDF-Converter/',
    );
    expect(firstBuild.cacheName).toMatch(/^openpdf-v3\.3-[0-9a-f]{10}$/);
    expect(fs.existsSync(firstBuild.swPath)).toBe(true);
    expect(fs.existsSync(path.join(tmpDist, 'CNAME'))).toBe(false);

    const swSource = fs.readFileSync(firstBuild.swPath, 'utf8');
    expect(swSource).toContain(`const CACHE_NAME = "${firstBuild.cacheName}";`);
    expect(swSource).toContain('const BASE_PATH = "/JPG-To-PDF-Converter/";');
    expect(swSource).toContain('"/JPG-To-PDF-Converter/assets/pdf.worker.min-xyz987.mjs"');
    expect(swSource).toContain('await self.skipWaiting();');
    expect(swSource).not.toContain('if (!self.registration.active)');
    expect(swSource).toContain('await self.clients.claim();');
    expect(swSource).toContain("cache: 'no-cache'");

    const rewrittenManifest = JSON.parse(
      fs.readFileSync(path.join(tmpDist, 'manifest.webmanifest'), 'utf8'),
    );
    expect(rewrittenManifest.id).toBe('/JPG-To-PDF-Converter/');
    expect(rewrittenManifest.start_url).toBe('/JPG-To-PDF-Converter/');
    expect(rewrittenManifest.scope).toBe('/JPG-To-PDF-Converter/');
    expect(rewrittenManifest.file_handlers[0].action).toBe('/JPG-To-PDF-Converter/');
    expect(rewrittenManifest.icons[0].src).toBe('/JPG-To-PDF-Converter/icon-192.png');
    expect(rewrittenManifest.shortcuts[0].url).toBe('/JPG-To-PDF-Converter/merge-pdf/');

    const rootHtml = fs.readFileSync(path.join(tmpDist, 'index.html'), 'utf8');
    expect(rootHtml).toContain('<div data-seo-prerender style="position:absolute;width:1px;height:1px;');
    expect(rootHtml).not.toContain('style="display:none"');
    expect(rootHtml).not.toContain('<footer');

    for (const slug of OPENPDF_TOOL_SLUGS) {
      expect(firstBuild.precacheUrls).toContain(`/JPG-To-PDF-Converter/${slug}/`);
      const routeHtml = fs.readFileSync(path.join(tmpDist, slug, 'index.html'), 'utf8');
      expect(routeHtml).toContain('<div data-seo-prerender style="position:absolute;width:1px;height:1px;');
      expect(routeHtml).not.toContain('style="display:none"');
      expect(routeHtml).not.toContain('<footer');
    }

    fs.writeFileSync(
      path.join(tmpDist, 'assets', 'pdf.worker.min-xyz987.mjs'),
      'export const worker = "v2";',
    );
    const secondBuild = generateSeoPages(
      tmpDist,
      'https://bennyhwanggggg.github.io',
      '/JPG-To-PDF-Converter/',
    );
    expect(secondBuild.cacheName).not.toBe(firstBuild.cacheName);
    const secondManifest = JSON.parse(
      fs.readFileSync(path.join(tmpDist, 'manifest.webmanifest'), 'utf8'),
    );
    expect(secondManifest.icons[0].src).toBe('/JPG-To-PDF-Converter/icon-192.png');
    expect(secondManifest.shortcuts[0].url).toBe('/JPG-To-PDF-Converter/merge-pdf/');
  });

  it('enforces updateViaCache: "none" in production and unregisters lingering Service Workers in vite dev', async () => {
    expect(SERVICE_WORKER_REGISTER_OPTIONS).toEqual({ updateViaCache: 'none' });
    expect(resolveServiceWorkerUrl('/')).toBe('/sw.js');
    expect(resolveServiceWorkerUrl('/JPG-To-PDF-Converter/')).toBe(
      '/JPG-To-PDF-Converter/sw.js',
    );
    expect(
      detectInstallPlatform(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Version/17.5 Mobile/15E148 Safari/604.1',
        5,
        'Apple Computer, Inc.',
      ),
    ).toBe('ios-safari');
    expect(
      detectStandaloneMode(
        { matchMedia: (q: string) => ({ matches: q === '(display-mode: standalone)' }) } as unknown as Window,
        {} as Navigator,
      ),
    ).toBe(true);

    const unregisterSpy = vi.fn(async () => true);
    const deleteCacheSpy = vi.fn(async () => true);
    const count = await unregisterDevServiceWorkers(
      {
        serviceWorker: {
          getRegistrations: async () => [{ unregister: unregisterSpy }],
        } as unknown as ServiceWorkerContainer,
      },
      {
        keys: async () => ['openpdf-v3.3-oldhash', 'unrelated-cache'],
        delete: deleteCacheSpy,
      } as unknown as CacheStorage,
    );
    expect(count).toBe(1);
    expect(unregisterSpy).toHaveBeenCalledTimes(1);
    expect(deleteCacheSpy).toHaveBeenCalledTimes(1);
    expect(deleteCacheSpy).toHaveBeenCalledWith('openpdf-v3.3-oldhash');
  });

  it('converts OS launchQueue FileSystemFileHandles into File objects cleanly', async () => {
    const pngBytes = encodeRgbaToPng(12, 12, new Uint8Array(12 * 12 * 4).fill(200));
    const sampleFile = new File([pngBytes.slice()], 'launched-from-finder.png', {
      type: 'image/png',
    });

    const extracted = await extractFilesFromLaunchParams({
      files: [
        { name: 'launched-from-finder.png', getFile: async () => sampleFile },
        {
          name: 'revoked.pdf',
          getFile: async () => {
            throw new Error('Permission denied');
          },
        },
      ],
    });
    expect(extracted).toHaveLength(1);

    let capturedConsumer:
      | ((params: { files: Array<{ getFile: () => Promise<File> }> }) => Promise<void>)
      | null = null;
    const mockWin = {
      launchQueue: {
        setConsumer: (fn) => {
          capturedConsumer = fn as typeof capturedConsumer;
        },
      } satisfies LaunchQueueLike,
    } as unknown as Window;

    const onFilesSpy = vi.fn();
    expect(registerLaunchQueueFileConsumer(onFilesSpy, mockWin)).toBe(true);
    await capturedConsumer!({ files: [{ getFile: async () => sampleFile }] });
    expect(onFilesSpy).toHaveBeenCalledTimes(1);
  });

  it('renders zero <footer> elements, displays Offline Mode pill on offline event, and locks body scroll in InstallAppModal', async () => {
    const { container } = render(React.createElement(App));
    expect(container.querySelectorAll('footer').length).toBe(0);
    expect(screen.queryByTestId('offline-mode-pill')).not.toBeInTheDocument();

    Object.defineProperty(window.navigator, 'onLine', {
      configurable: true,
      get: () => false,
    });
    fireEvent(window, new Event('offline'));

    await waitFor(() => {
      expect(screen.getByTestId('offline-mode-pill')).toHaveTextContent(
        'Offline Mode • All 17 tools work without internet',
      );
    });

    fireEvent.click(screen.getByTestId('install-app-button'));
    expect(screen.getByTestId('install-app-modal')).toBeInTheDocument();
    expect(screen.getByTestId('install-modal-offline-status')).toHaveTextContent(
      /Working Offline/i,
    );
    expect(document.body.style.overflow).toBe('hidden');

    fireEvent.click(screen.getByTestId('install-tab-ios'));
    expect(screen.getByTestId('install-instructions-ios')).toHaveTextContent(
      /Add to Home Screen/i,
    );

    fireEvent.click(screen.getByTestId('install-modal-close'));
    expect(screen.queryByTestId('install-app-modal')).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe('');

    Object.defineProperty(window.navigator, 'onLine', {
      configurable: true,
      get: () => true,
    });
    fireEvent(window, new Event('online'));
    await waitFor(() => {
      expect(screen.queryByTestId('offline-mode-pill')).not.toBeInTheDocument();
    });
  });
});
