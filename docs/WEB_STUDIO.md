# Client-Side Web Studio (`web/`): Offline PWA, Native Install & Mobile Safari UX Architecture

> **Surface:** 100% Offline Progressive Web App & Static Multi-Route SPA (`web/`)  
> **Live Target:** `https://openpdf.bennyhwang.me/`  
> **Related Docs:** [README](../README.md) · [Product Requirements (`PRD.md`)](./PRD.md) · [System Architecture (`ARCHITECTURE.md`)](./ARCHITECTURE.md) · [Agentic Design (`AGENTIC_DESIGN.md`)](./AGENTIC_DESIGN.md) · [SEO Strategy (`SEO_STRATEGY.md`)](./SEO_STRATEGY.md) · [Testing Strategy (`TESTING.md`)](./TESTING.md) · [CLI Reference (`CLI.md`)](./CLI.md) · [Mobile Safari UX (`MOBILE_UX.md`)](./MOBILE_UX.md) · [Offline PWA Architecture (`PWA_OFFLINE.md`)](./PWA_OFFLINE.md)

---

## 1. Architectural Overview & Privacy Guarantee

**OpenPDF** (`web/`) is a zero-backend React 19 + TypeScript + Tailwind CSS v4 + Vite 6 Progressive Web App engineered for **100% offline, on-device execution**. Every PDF or image dropped, selected from an iPhone Camera Roll / Apple Files, or double-clicked via OS file association is decoded, previewed, reordered, rotated, annotated, and synthesized strictly inside browser memory:

- **Zero Network Egress & 100% Offline Execution:** No document bytes, filenames, passwords, or telemetry ever leave the browser sandbox. Both Vite's hashed application bundles and `pdfjs-dist`'s worker (`assets/pdf.worker.min-*.mjs`) are bundled locally and precached on first visit by the Service Worker (`sw.js`), so opening, rendering, editing, merging, splitting, and exporting PDFs works **100% offline** in airplane mode.
- **Two-Tier Memory Pipeline:** Importing files creates lightweight downscaled preview thumbnails (`<= 420px` edge) backed by `ObjectURL` references while holding each source file's compressed `Uint8Array` once per `SourceDocument`. High-resolution rasterization executes sequentially page-by-page only during export, immediately releasing intermediate `<canvas>` backing stores (`canvas.width = 0; canvas.height = 0`).

```text
web/
├── index.html                        # viewport-fit=cover, apple-touch-icon (180x180), manifest link
├── package.json                      # dev, typecheck, test, build (tsc + vite + SEO/SW), preview, test:e2e
├── playwright.config.ts              # chromium-desktop (1440x900) + webkit-mobile-safari (iPhone 14)
├── vite.config.ts                    # VITE_BASE_PATH support + Vitest jsdom config
├── public/
│   ├── manifest.webmanifest          # Native-grade PWA manifest (standalone, shortcuts, file_handlers)
│   ├── sw.js                         # Service Worker template (injected into dist/sw.js at build time)
│   ├── apple-touch-icon.png          # 180x180 opaque RGBA PNG for iOS/iPadOS Safari Home Screen
│   ├── icon-192.png                  # 192x192 RGBA PNG (purpose: "any")
│   ├── icon-512.png                  # 512x512 RGBA PNG (purpose: "any")
│   ├── icon-maskable-512.png         # 512x512 RGBA PNG (purpose: "maskable", 80% safe zone)
│   ├── pwa-screenshot-wide.png       # 1280x720 desktop Richer Install UI screenshot
│   ├── pwa-screenshot-mobile.png     # 390x844 mobile Richer Install UI screenshot
│   ├── favicon.svg                   # Crisp vector brand icon
│   └── og-openpdf.svg                # 1200x630 Open Graph social card
├── scripts/
│   ├── generate-pwa-icons.mjs        # Zero-dependency Node zlib + CRC32 RGBA PNG icon/screenshot writer
│   ├── generate-seo-pages.mjs        # Pre-renders 18 static HTML routes + injects hashed dist/sw.js
│   └── ensure-playwright-browsers.mjs
├── src/
│   ├── App.tsx                       # Single-line <=56px header, Offline pill, SW update toast, launchQueue
│   ├── index.css                     # 100dvh, safe-area + titlebar-area insets, standalone polish
│   ├── components/
│   │   ├── InstallAppModal.tsx       # Platform-aware Install App sheet (iOS Safari, macOS Dock, Chrome/Edge)
│   │   ├── ToolHub.tsx               # Hero dropzone, Load Sample PDF CTA, Offline Ready badge & workflows
│   │   ├── PageGrid.tsx              # 2-col mobile / 3-4-col desktop grid + Pointer-Event touch reorder
│   │   ├── InspectorControls.tsx     # Shared settings form across Desktop sidebar & Mobile bottom sheet
│   │   ├── MobileBottomSheet.tsx     # Swipe- & backdrop-dismissible 82dvh mobile options drawer
│   │   └── LightboxModal.tsx         # Safe-area, landscape-unclipped full-screen preview + touch swipe
│   └── lib/
│       ├── pwa.ts                    # SW lifecycle, offlineReady, updateAvailable, beforeinstallprompt, launchQueue
│       ├── openpdfCatalog.ts         # Canonical 17-tool metadata, URL router, JSON-LD & WinAnsi sanitizer
│       ├── pdfWorker.ts              # Subroute-safe local bundled pdfjs-dist worker (?url)
│       ├── pdfEngine.ts              # pdf-lib + pdfjs-dist + JSZip import/export/split/preview pipeline
│       ├── pdfEditAndSign.ts         # Vector/ink/image annotations & electronic signature stamping
│       ├── pdfCompressUnlockRedact.ts# Compression presets, local PDF decryption & irreversible redaction
│       ├── pdfCropRotateStamp.ts     # Lossless CropBox/Rotate, 6-position page numbers & tiled watermarks
│       ├── pdfScanHtmlCompare.ts     # Camera adaptive B&W/Magic Color filters, HTML->PDF & PDF diff engine
│       ├── imageCodecs.ts            # 9 core formats + HEIC/PDF sniffer, UTIF multi-page TIFF, ICO, SVG
│       ├── bmpCodec.ts               # Pure-TS uncompressed BMP decoder & encoder
│       ├── pngCodec.ts               # Pure-TS RGBA -> PNG encoder & alpha background compositor
│       ├── exif.ts                   # JPEG APP1 EXIF orientation (1..8) parser & transform helper
│       ├── errors.ts                 # Typed error hierarchy (HEIC, Encrypted PDF, Corrupt, Unsupported)
│       ├── pageRanges.ts             # Natural filename sort + 1-based range parser & validator
│       ├── history.ts                # 40-step Undo/Redo stack, UI state pruning & ObjectURL GC
│       ├── touchReorder.ts           # Pure 2D grid pointer-drag hit-testing & rAF edge auto-scroll
│       ├── fileShare.ts              # Native iOS Web Share API (navigator.share) + 60s download cleanup
│       └── sampleFiles.ts            # In-memory 3-file sample generator (2-page PDF + SVG + RGBA PNG)
├── tests/                            # 10 Vitest unit & component suites (51 tests)
└── e2e/
    ├── studio.spec.ts                # Dual-engine Chromium + WebKit Mobile Safari studio E2E suite
    └── pwa-offline.spec.ts           # Real offline SW precache, pdf.worker, multi-route & Install UX E2E
```

---

## 2. 100% Offline PWA Engine, Raster Icons & Native OS Integration

### 2.1 Zero-Dependency Raster PNG Icons & Rich `manifest.webmanifest`
- **Pure Node PNG Generator (`web/scripts/generate-pwa-icons.mjs`):** Uses built-in `node:zlib` (`deflateSync`) + IEEE 802.3 CRC32 `IHDR`/`IDAT`/`IEND` chunk encoding with signed-distance-field anti-aliasing (zero external npm packages) to emit `apple-touch-icon.png` (`180×180` opaque full-bleed for iOS/iPadOS Mobile Safari, which ignores SVG icons), `icon-192.png` (`192×192`), `icon-512.png` (`512×512`), `icon-maskable-512.png` (`512×512` with the OpenPDF emblem padded strictly inside the central 80% Android adaptive safe zone), plus `pwa-screenshot-wide.png` (`1280×720`) and `pwa-screenshot-mobile.png` (`390×844`) for Chrome/Android Richer Install UI.
- **Native-Grade Web App Manifest (`web/public/manifest.webmanifest`):**
  - Declares stable `id: "/"`, `display: "standalone"`, `display_override: ["window-controls-overlay", "standalone", "minimal-ui"]`, `background_color: "#0f172a"`, and `theme_color: "#4f46e5"`.
  - Separates `"purpose": "any"` (`192x192`, `512x512`, `favicon.svg`) and `"purpose": "maskable"` (`512x512`) entries (never combining `"any maskable"` in one entry).
  - Registers **4 OS jump-list `shortcuts`** (`Merge PDF` `/merge-pdf/`, `Edit PDF` `/edit-pdf/`, `Sign PDF` `/sign-pdf/`, `Compress PDF` `/compress-pdf/`) and **`file_handlers`** (`action: "/"` accepting `.pdf`, `.jpg`, `.jpeg`, `.png`, `.webp`).
  - Automatically rewritten with base-aware URLs during `generateSeoPages` when `VITE_BASE_PATH` is set.

### 2.2 Build-Time Hashed Precache Injection (`dist/sw.js`)
During `npm run build`, `web/scripts/generate-seo-pages.mjs` scans `dist/` recursively to collect:
1. Root `/` (`index.html`), `/404.html`, and all **17 `/<slug>/` static tool routes**.
2. Every hashed Vite asset in `dist/assets/**` — critically including **`assets/pdf.worker.min-*.mjs`** so opening, previewing, or rasterizing any PDF works **100% offline**.
3. Brand & discovery assets (`manifest.webmanifest`, `favicon.svg`, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `og-openpdf.svg`, `llms.txt`).

It computes a deterministic SHA-256 content digest `CACHE_NAME = "openpdf-v3.3-<shortHash>"` and emits `dist/sw.js`:
- **`install`:** Precaches `PRECACHE_URLS` via `cache.addAll(PRECACHE_URLS)` and calls `self.skipWaiting()` on fresh first-time install (`!self.registration.active`) while holding subsequent updates in `waiting` until the user clicks **Update** (`{ type: 'SKIP_WAITING' }`).
- **`activate`:** Purges stale caches not matching `CACHE_NAME` and calls `await self.clients.claim()` so open tabs become offline-protected immediately on first visit.
- **`fetch` (same-origin `GET` only):**
  - **Immutable `/assets/*` & icons:** **Cache-First** for sub-millisecond loads offline and online.
  - **HTML Navigations (`request.mode === 'navigate'`):** **Network-First with `2500ms` timeout**, falling back offline to the exact precached `/<slug>/` route (and `/` app shell for arbitrary deep links or query strings like `/compress-pdf/?sample=1`).
  - **Static metadata (`manifest.webmanifest`, `llms.txt`, `sitemap.xml`):** **Stale-While-Revalidate**.

### 2.3 Cross-Platform Install UX, `launchQueue` File Association & Standalone Polish (`pwa.ts` & `InstallAppModal.tsx`)
- **Adaptive Install Trigger:** Header **Install App** button (`data-testid="install-app-button"`) hides automatically when `isStandalone === true` (`display-mode: standalone`, `window-controls-overlay`, or `navigator.standalone === true`). When Chromium's `beforeinstallprompt` is captured, clicking **Install App** immediately invokes the native OS install prompt (`deferredPrompt.prompt()`); on iOS/iPadOS Safari, macOS Safari, and Firefox, it opens `InstallAppModal` with platform-detected step-by-step instructions (**iPhone/iPad Safari:** `Share -> Add to Home Screen`; **macOS Safari:** `File -> Add to Dock...`; **Chrome/Edge:** address-bar install icon) plus live offline cache status.
- **OS File Association (`window.launchQueue`):** `registerLaunchQueueFileConsumer` converts `FileSystemFileHandle` entries into `File` objects and routes them directly into `handleFilesSelected` so double-clicking a `.pdf` or image on macOS/Windows/Linux opens it straight into OpenPDF.
- **Offline Pill & Update Toast:** Displays a non-blocking `"Offline Mode • All 17 tools work without internet"` status pill whenever `navigator.onLine === false`, and a subtle `"New version of OpenPDF ready"` **Update** toast when a new Service Worker version is waiting.

---

## 3. Mobile Safari & Responsive Studio Ergonomics

- **Strictly Single-Line `<= 56px` Header (`320×568` Safe):** `<header data-testid="studio-header">` stays single-line (`49px` at `320×568`, `0px` horizontal overflow) alongside the compact **Install App**, **Undo**, **Redo**, and **Theme** controls, while the 4-column `mode-switcher` sits cleanly underneath with all 4 modes visible at `320px`.
- **Dynamic Viewport, Titlebar & Safe Areas (`web/src/index.css`):** Combines `100dvh`, `env(safe-area-inset-*)`, `env(titlebar-area-height, 0px)`, `overscroll-behavior-y: none` in standalone mode, `>= 16px` mobile form controls (zero WebKit zoom), W3C Pointer-Event `#N` touch drag handles (`touch-action: none`), background `document.body.style.overflow = 'hidden'` scroll locking across the mobile bottom sheet, lightbox modal, and install modal, `40`-step Undo/Redo history with `ObjectURL` GC, native iOS `navigator.share({ files })`, and the `16,777,216` px WebKit canvas clamp.

### 3.1 `Sign PDF` Real-Time Ink Auto-Crop & `Edit PDF` Direct-on-Page WYSIWYG (`VisualCanvasWorkspace.tsx` + `canvas/**` + `pdfPageInspector.ts`)
- **`Sign PDF` (`SignatureModal.tsx` + `SignPdfStudio.tsx`):** Captures real-time quadratic ink strokes (`#0f172a` / `#1d4ed8` / `#be123c`, `touch-action: none`) on a persistent `<canvas>` and immediately auto-crops non-transparent RGBA pixel bounds (`cropRgbaInkBounds` / `exportCroppedSignatureCanvasDataUrl`) on `onPointerUp`, supporting both 1-click **"Place Signature on Page"** and direct tap/click placement anywhere on the PDF page, 4-corner proportional resize, drag-move, Signer Name & Date captions, Duplicate to All Pages, and Undo/Redo.
- **`Edit PDF` (`pdfPageInspector.ts` + `EditPdfStudio.tsx`):** Inspects existing PDF text spans (`page.getTextContent()` + `page.commonObjs` PostScript font descriptors + perimeter background/foreground color sampling + painter's-order deduplication) and embedded image XObjects (`page.getOperatorList()` CTM stack), plus a **`Lift Area`** marquee tool and an embedded raster PNG stamp in **Load Sample PDF**. Top-of-page selections (`y < 0.22`) flip the contextual formatting bar cleanly below the selection (`max-width: calc(100% - 12px)`), and exports enforce strict **3-Pass Z-Order** (`source-mask` -> `source-replacement` -> `user` in creation order).

---

## 4. Verification & Automated Test Coverage

Run all Web Studio and Offline PWA checks locally from `web/`:

```bash
cd web
npm ci
npm run typecheck
npm test
VITE_BASE_PATH=/ npm run build
CI=true npm run test:e2e
```

| Suite | Tooling | Count | Key Invariants Verified |
| :--- | :--- | :---: | :--- |
| **Unit & Component Tests** | `Vitest` + Testing Library (`web/tests/*.test.{ts,tsx}`) | **51 tests** (`10` files) | PNG magic bytes + exact `IHDR` dimensions (`180×180`, `192×192`, `512×512`, `1280×720`, `390×844`), `manifest.webmanifest` (`standalone`, separate `any` & `maskable` icons, 4 `shortcuts`, `file_handlers`), `dist/sw.js` `pdf.worker` + 17-route precache & deterministic SHA-256 `CACHE_NAME`, iOS/iPadOS/macOS/Chromium platform detection, `launchQueue` file handle ingestion, Offline Mode pill, Install modal scroll lock, 17-tool engines, Undo/Redo, and Mobile Safari codecs. |
| **Cross-Browser & Real Offline PWA E2E** | `Playwright` (`chromium-desktop` `1440×900` + `webkit-mobile-safari` `iPhone 14`) | **14 E2E runs** (`4` spec files) | Service Worker activation & `pdf.worker` precaching, browser-scoped `context.setOffline(true)` reload + direct offline navigation to `/merge-pdf/`, `/edit-pdf/`, and `/compress-pdf/?sample=1`, `Is Agentic` static discovery endpoints (`/llms.txt`, `/agent-tools.json`, `/openapi.json`, `/.well-known/ard.json`), `window.openpdf` SDK + WebMCP across 17 tools, `<= 56px` single-line `320×568` header, and Sign/Edit WYSIWYG canvas. |

---

## 5. `Is Agentic` Static Discovery Suite, `window.openpdf` SDK & WebMCP (`agentApi.ts`)

1. **Static Discovery & Pre-Rendered Semantic `#root` (`web/scripts/generate-seo-pages.mjs` & `web/public/`):**
   - Emits `CNAME` (`openpdf.bennyhwang.me`), `.nojekyll`, `/llms.txt`, `/llms-full.txt`, `/llms.md`, `/agents.md`, `/AGENTS.md`, `/pricing.md`, `/index.md` + `/<slug>/index.md` + `/<slug>.md` YAML-frontmatter Markdown twins (`<link rel="alternate" type="text/markdown">`), `/agent-tools.json`, `/openapi.json` (OpenAPI 3.1.0 with RFC 9457 Problem Details), `/.well-known/ard.json`, `/.well-known/ai-catalog.json`, `/.well-known/agent-card.json`, `/.well-known/agent.json`, `/.well-known/ai-plugin.json`, `/.well-known/api-catalog`, `/.well-known/agent-skills/index.json` (verified SHA-256 of `SKILL.md`), `/.well-known/security.txt` (future `Expires:`), AI-welcoming `/robots.txt`, ISO-`<lastmod>` `/sitemap.xml`, `<meta name="is-agentic-site-type" content="app" />`, and rich pre-rendered semantic `<main>`/`<h1>` markup directly inside `<div id="root">`.
2. **Headless Browser SDK & WebMCP (`web/src/lib/agentApi.ts`):**
   - Registers `window.openpdf` (`version`, `listTools()`, `inspectPdf()`, `run(toolSlug, params)` across all 17 tools, `openTool()`, `loadSample()`, `getState()`) and WebMCP (`document.modelContext` / `navigator.modelContext` `registerTool` + `provideContext`).
3. **Deterministic DOM & URL Query Deep-Links (`web/src/lib/urlDeepLinks.ts`, Zero Human UI Clutter):**
   - Supports `?mode=agent`, `?sample=1`, `?level=`, `?dpi=`, `?format=`, `?angle=`, `?position=`, `?watermark=`, `?search=`, and `?ranges=`, paired with `[data-agent-workspace="openpdf"]`, `[data-agent-tool="<slug>"]`, `input[data-agent-input="file"]`, `[data-agent-action="load-sample|export"]`, and `[data-agent-result="export-ready"]` — while keeping `<header>`, `<ToolHub />`, and `<footer>` 100% free of `"Agents"` / `"For AI Agents"` UI buttons for everyday human users.
4. **Real-User UX Polish Across Non-Canvas Tools (`StandaloneToolsWorkspace.tsx`, `PageGrid.tsx`, `ToolHub.tsx`):**
   - **Unlock PDF**: 1-click **Try Locked PDF** (`openpdf` RC4-40 encrypted sample fixture), `<form>` Enter-to-submit decryption, non-flashing local encryption check, `min-w-0` zero-overflow password input on `320×568` WebKit, and friendly **"This PDF is already unlocked"** status feedback when uploading an unencrypted PDF.
   - **Compress PDF**: 1-click live preset size calculation & in-memory caching across **Recommended**, **Extreme**, and **Lossless** presets, with zero duplicate mobile bottom-dock buttons.
   - **Compare PDF**: Page switcher pills (`All Pages`, `Page 1`, `Page 2`, …), **Side-by-Side**, interactive **Overlay Slider** (**Split Wipe** & **Opacity Blend**), and **Text Diff** modes.
   - **Organise, Split, Rotate, Page Numbers & Watermark**: Per-card **Insert Blank Page After** (`+`), color-coded Split range badges, `Reset (0°)` batch rotation pill, cover-page skip (`Start on Page 2`) with live `Cover — Unnumbered` preview, 1-click **Diagonal (-45°)** & **Tiled Mosaic Repeat** watermarks, and automatic `ExportReadyBanner` reset on tool switch.
