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
  detectInstallPlatform,
  detectStandaloneMode,
  extractFilesFromLaunchParams,
  registerLaunchQueueFileConsumer,
  resolveServiceWorkerUrl,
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

describe('OpenPDF PWA Offline Engine, Raster PNG Icons, Manifest & Native UX', () => {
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
    expect(manifest.start_url).toBe('/');
    expect(manifest.scope).toBe('/');
    expect(manifest.display).toBe('standalone');
    expect(manifest.display_override).toEqual([
      'window-controls-overlay',
      'standalone',
      'minimal-ui',
    ]);
    expect(manifest.background_color).toBe('#0f172a');
    expect(manifest.theme_color).toBe('#4f46e5');
    expect(manifest.orientation).toBe('any');
    expect(manifest.categories).toEqual(['productivity', 'utilities']);

    for (const icon of manifest.icons) {
      expect(['any', 'maskable']).toContain(icon.purpose);
      expect(icon.purpose).not.toContain(' ');
    }
    expect(manifest.icons).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ src: '/icon-192.png', sizes: '192x192', purpose: 'any' }),
        expect.objectContaining({ src: '/icon-512.png', sizes: '512x512', purpose: 'any' }),
        expect.objectContaining({ src: '/favicon.svg', sizes: 'any', purpose: 'any' }),
        expect.objectContaining({
          src: '/icon-maskable-512.png',
          sizes: '512x512',
          purpose: 'maskable',
        }),
      ]),
    );

    expect(manifest.shortcuts).toHaveLength(4);
    expect(manifest.shortcuts.map((s: { url: string }) => s.url)).toEqual([
      '/merge-pdf/',
      '/edit-pdf/',
      '/sign-pdf/',
      '/compress-pdf/',
    ]);
    for (const shortcut of manifest.shortcuts) {
      expect(shortcut.icons[0]).toMatchObject({
        src: '/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
      });
    }

    expect(manifest.file_handlers).toEqual([
      {
        action: '/',
        accept: {
          'application/pdf': ['.pdf'],
          'image/jpeg': ['.jpg', '.jpeg'],
          'image/png': ['.png'],
          'image/webp': ['.webp'],
        },
      },
    ]);
  });

  it('injects hashed pdf.worker bundle, all 17 tool routes, apple-touch-icon, and deterministic CACHE_NAME into dist/sw.js', async () => {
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
    fs.writeFileSync(path.join(tmpDist, 'llms.txt'), '# OpenPDF\nhttps://openpdf.bennyhwang.me/\n', 'utf8');

    const firstBuild = generateSeoPages(tmpDist, 'https://openpdf.bennyhwang.me', '/');
    expect(firstBuild.cacheName).toMatch(/^openpdf-v3\.3-[0-9a-f]{10}$/);
    expect(fs.existsSync(firstBuild.swPath)).toBe(true);

    const swSource = fs.readFileSync(firstBuild.swPath, 'utf8');
    expect(swSource).toContain(`const CACHE_NAME = "${firstBuild.cacheName}";`);
    expect(swSource).toContain('"/assets/pdf.worker.min-xyz987.mjs"');
    expect(swSource).toContain('"/apple-touch-icon.png"');
    expect(swSource).toContain('"/icon-192.png"');
    expect(swSource).toContain('"/icon-512.png"');
    expect(swSource).toContain('"/icon-maskable-512.png"');
    expect(swSource).toContain('"/llms.txt"');

    for (const slug of OPENPDF_TOOL_SLUGS) {
      expect(firstBuild.precacheUrls).toContain(`/${slug}/`);
      const routeHtml = fs.readFileSync(path.join(tmpDist, slug, 'index.html'), 'utf8');
      expect(routeHtml).toContain('<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />');
      expect(routeHtml).toContain('<meta name="apple-mobile-web-app-title" content="OpenPDF" />');
      expect(routeHtml).toContain('<meta name="mobile-web-app-capable" content="yes" />');
    }

    fs.writeFileSync(
      path.join(tmpDist, 'assets', 'pdf.worker.min-xyz987.mjs'),
      'export const worker = "v2";',
    );
    const secondBuild = generateSeoPages(tmpDist, 'https://openpdf.bennyhwang.me', '/');
    expect(secondBuild.cacheName).not.toBe(firstBuild.cacheName);
  });

  it('detects iOS Safari, iPadOS desktop-UA, macOS Safari, Chromium, standalone mode, and SW URLs accurately', () => {
    expect(
      detectInstallPlatform(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
        5,
        'Apple Computer, Inc.',
      ),
    ).toBe('ios-safari');

    expect(
      detectInstallPlatform(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
        5,
        'Apple Computer, Inc.',
      ),
    ).toBe('ios-safari');

    expect(
      detectInstallPlatform(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
        0,
        'Apple Computer, Inc.',
      ),
    ).toBe('macos-safari');

    expect(
      detectInstallPlatform(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
        0,
        'Google Inc.',
      ),
    ).toBe('chromium');

    expect(
      detectInstallPlatform(
        'Mozilla/5.0 (X11; Linux x86_64; rv:131.0) Gecko/20100101 Firefox/131.0',
        0,
        '',
      ),
    ).toBe('other');

    expect(resolveServiceWorkerUrl('/')).toBe('/sw.js');
    expect(resolveServiceWorkerUrl('./')).toBe('/sw.js');
    expect(resolveServiceWorkerUrl('/JPG-To-PDF-Converter/')).toBe(
      '/JPG-To-PDF-Converter/sw.js',
    );

    const mockStandaloneWin = {
      matchMedia: (q: string) => ({ matches: q === '(display-mode: standalone)' }),
    } as unknown as Window;
    expect(detectStandaloneMode(mockStandaloneWin, {} as Navigator)).toBe(true);

    const mockIosStandaloneNav = { standalone: true } as unknown as Navigator;
    const mockBrowserWin = {
      matchMedia: () => ({ matches: false }),
    } as unknown as Window;
    expect(detectStandaloneMode(mockBrowserWin, mockIosStandaloneNav)).toBe(true);
    expect(detectStandaloneMode(mockBrowserWin, {} as Navigator)).toBe(false);
  });

  it('converts OS launchQueue FileSystemFileHandles into File objects and ingests them cleanly', async () => {
    const pngBytes = encodeRgbaToPng(12, 12, new Uint8Array(12 * 12 * 4).fill(200));
    const sampleFile = new File([pngBytes.slice()], 'launched-from-finder.png', {
      type: 'image/png',
    });

    const extracted = await extractFilesFromLaunchParams({
      files: [
        {
          name: 'launched-from-finder.png',
          getFile: async () => sampleFile,
        },
        {
          name: 'revoked.pdf',
          getFile: async () => {
            throw new Error('Permission denied');
          },
        },
      ],
    });
    expect(extracted).toHaveLength(1);
    expect(extracted[0].name).toBe('launched-from-finder.png');

    let capturedConsumer: ((params: { files: Array<{ getFile: () => Promise<File> }> }) => Promise<void>) | null =
      null;
    const mockWin = {
      launchQueue: {
        setConsumer: (fn) => {
          capturedConsumer = fn as typeof capturedConsumer;
        },
      } satisfies LaunchQueueLike,
    } as unknown as Window;

    const onFilesSpy = vi.fn();
    expect(registerLaunchQueueFileConsumer(onFilesSpy, mockWin)).toBe(true);
    expect(capturedConsumer).not.toBeNull();

    await capturedConsumer!({
      files: [{ getFile: async () => sampleFile }],
    });
    expect(onFilesSpy).toHaveBeenCalledTimes(1);
    expect(onFilesSpy.mock.calls[0][0][0].name).toBe('launched-from-finder.png');
  });

  it('displays Offline Mode pill on offline event and opens Install App modal with body scroll lock', async () => {
    render(React.createElement(App));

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
