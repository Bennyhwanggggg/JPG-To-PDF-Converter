# Offline PWA & Native App Architecture: OpenPDF v3.3

> **Document Status:** Approved (OpenPDF v3.6 — 100% Offline Service Worker, Cross-Platform PWA Installability, OS File Handlers & Standalone UX)  
> **Brand & Live Web App:** **OpenPDF** ([https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/))  
> **Related Docs:** [Web Studio (`WEB_STUDIO.md`)](./WEB_STUDIO.md) · [Agent-First Design (`AGENTIC_DESIGN.md`)](./AGENTIC_DESIGN.md) · [SEO Strategy (`SEO_STRATEGY.md`)](./SEO_STRATEGY.md) · [CLI Reference (`CLI.md`)](./CLI.md) · [Mobile & Responsive UX (`MOBILE_UX.md`)](./MOBILE_UX.md) · [Product Requirements (`PRD.md`)](./PRD.md) · [System Architecture (`ARCHITECTURE.md`)](./ARCHITECTURE.md) · [Competitive Research (`COMPETITIVE_RESEARCH.md`)](./COMPETITIVE_RESEARCH.md) · [Testing Strategy (`TESTING.md`)](./TESTING.md) · [Changelog (`CHANGELOG.md`)](./CHANGELOG.md)

---

## 1. Executive Summary & Offline-First Philosophy

**OpenPDF** ([https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/)) already executes every PDF and image transformation locally in browser memory under its six non-negotiable guarantees:

1. **100% Free Forever** (zero "Pro" tiers or paywalled presets)
2. **Unlimited Files & Pages** (zero daily/hourly task throttles or artificial MB caps)
3. **No Sign-Ups** (zero account walls or email gates)
4. **No Ads** (zero ad networks, pop-ups, or tracking scripts)
5. **No Watermarks Added Behind Your Back**
6. **100% Client-Side In-Browser Processing (Zero Server Uploads)**

In **v3.3**, OpenPDF pairs its zero-upload client-side engines (`pdf-lib`, `pdfjs-dist`, HTML5 `<canvas>`, `jszip`) with a **100% static-GitHub-Pages-compatible Progressive Web App (PWA) & Offline Service Worker architecture**. Once visited or installed to a user's iOS/Android Home Screen, macOS Dock, or Windows Taskbar/Start Menu:

- **Every one of the 17 OpenPDF tools loads and executes with zero internet connection** — on airplanes, trains, restricted corporate/legal networks, courtrooms, or field sites (`merge-pdf`, `split-pdf`, `organise-pdf`, `jpg-to-pdf`, `pdf-to-jpg`, `compress-pdf`, `unlock-pdf`, `pdf-scanner`, `edit-pdf`, `sign-pdf`, `page-numbers`, `watermark-pdf`, `crop-pdf`, `rotate-pdf`, `html-to-pdf`, `redact-pdf`, and `compare-pdf`).
- **Native Desktop & Mobile App Ergonomics:** Launches in a dedicated `standalone` OS window without browser URL/tab clutter, registers OS-level **Open With -> OpenPDF** `file_handlers` (`window.launchQueue.setConsumer`) for `.pdf` and image files, exposes 1-tap Home Screen / Dock `shortcuts`, and provides tailored install flows across Chromium (`beforeinstallprompt`), iOS/iPadOS Mobile Safari (**Add to Home Screen**), and macOS Safari (**Add to Dock**).

---

## 2. Service Worker (`sw.js`) Precache & Runtime Caching Strategy

### 2.1 Why Naive Runtime-Only Service Workers Fail for Client-Side PDF Apps

A naive Service Worker that only caches `/` (`index.html`) or relies solely on lazy runtime `fetch` caching fails as soon as a user goes offline before exercising a PDF tool:

1. **Lazy Hashed Bundles:** Vite splits production JS/CSS into content-hashed files under `/assets/*.js` and `/assets/*.css`.
2. **Off-Main-Thread `pdf.worker` Dependency:** Every PDF preview, thumbnail render, password unlock (`unlock-pdf`), text/regex redaction scan (`redact-pdf`), high-DPI export (`pdf-to-jpg`, `compress-pdf`), and visual/text diff (`compare-pdf`) spawns the bundled **`pdfjs-dist` Web Worker (`assets/pdf.worker.min-*.mjs` / `pdf.worker*.mjs`)**. If `pdf.worker` is not precached during Service Worker `install`, opening a PDF offline fails immediately with a worker script fetch error.
3. **18 Static Entrypoints:** Users and OS shortcuts launch directly into `/`, `/merge-pdf/`, `/edit-pdf/`, `/sign-pdf/`, `/compress-pdf/`, or any of the 17 `/<slug>/` routes (often with query parameters like `?sample=1` or `?level=extreme`).

### 2.2 Build-Time Precache Manifest Injection (`generate-seo-pages.mjs` -> `dist/sw.js`)

OpenPDF keeps a lightweight, dev-safe `web/public/sw.js` source template (so `vite dev` never caches HMR modules aggressively) and rewrites **`web/dist/sw.js`** deterministically at the end of `npm run build` (`web/scripts/generate-seo-pages.mjs`):

```mermaid
flowchart LR
    VITE["vite build<br/>dist/assets/*.js, *.css &amp; pdf.worker*.mjs"] --> SCAN["Post-Build Pre-Render &amp; SW Injector<br/>(generate-seo-pages.mjs)"]
    SEO["18 Pre-Rendered HTML Routes<br/>dist/index.html + 17 dist/&lt;slug&gt;/index.html"] --> SCAN
    ICONS["Static PWA Icons &amp; Manifest<br/>apple-touch-icon.png, icon-192/512/maskable, manifest.webmanifest"] --> SCAN

    SCAN -->|"SHA-256 Content Digest"| CACHE["CACHE_NAME = 'openpdf-v3.3-&lt;shortHash&gt;'"]
    SCAN -->|"Complete Asset &amp; Route List"| SW["dist/sw.js<br/>(PRECACHE_URLS Injected)"]
```

During `npm run build`, the injector recursively walks `web/dist/` and populates `PRECACHE_URLS` with:
- **Root & Fallback Shells:** `/` (`index.html`) and `/404.html`.
- **All 17 Pre-Rendered Tool Routes:** `/merge-pdf/`, `/split-pdf/`, `/organise-pdf/`, `/jpg-to-pdf/`, `/pdf-to-jpg/`, `/compress-pdf/`, `/unlock-pdf/`, `/pdf-scanner/`, `/edit-pdf/`, `/sign-pdf/`, `/page-numbers/`, `/watermark-pdf/`, `/crop-pdf/`, `/rotate-pdf/`, `/html-to-pdf/`, `/redact-pdf/`, and `/compare-pdf/`.
- **All Hashed Client Bundles & Web Worker:** Every file under `/assets/*.js`, `/assets/*.css`, and **`/assets/pdf.worker*.mjs`** (`assets/pdf.worker.min-*.mjs`).
- **PWA Icons, Manifest & Discovery Metadata:** `/manifest.webmanifest`, `/favicon.svg`, `/apple-touch-icon.png`, `/icon-192.png`, `/icon-512.png`, `/icon-maskable-512.png`, `/og-openpdf.svg`, and `/llms.txt`.
- **Deterministic Versioned Cache Key:** Computes a SHA-256 digest across precached build artifacts to emit `CACHE_NAME = "openpdf-v3.3-<shortHash>"`, guaranteeing every production deployment invalidates stale caches cleanly.

### 2.3 Runtime Fetch Strategies, Stale Cache Cleanup & `SKIP_WAITING` Updates

`dist/sw.js` intercepts **same-origin `GET` requests only** (never caching cross-origin URLs and preserving OpenPDF's strict zero-egress architecture):

| Request Class | Matching Rule | Strategy | Offline & Performance Guarantee |
| :--- | :--- | :--- | :--- |
| **Immutable Hashed Bundles & Worker** | `/assets/*.js`, `/assets/*.css`, `/assets/pdf.worker*.mjs`, raster/SVG icons | **Cache-First** (with cache-populate fallback on miss) | Instant sub-millisecond script, stylesheet, and `pdf.worker` loading both online and 100% offline. |
| **HTML Document Navigations** | `request.mode === 'navigate'` (`/`, `/<slug>/`, `/<slug>/?sample=1`) | **Network-First** with instant **Precached Shell Fallback** | Serves fresh pre-rendered HTML when online; falls back immediately offline to the exact precached `/<slug>/` route (normalizing trailing slashes and stripping query strings) and then to cached `/` app shell. |
| **Static Manifest & Agent Docs** | `/manifest.webmanifest`, `/llms.txt`, `/*.md` | **Stale-While-Revalidate / Cache-Fallback** | Fast cached response while refreshing metadata in the background when online. |

#### Lifecycle, Immediate Activation & Live-vs-Local Parity (`SKIP_WAITING` + `updateViaCache: 'none'`)
1. **Immediate Activation on Every Deploy (`install` + `activate`):** On `install`, `sw.js` executes `await cache.addAll(PRECACHE_URLS)` and unconditionally calls `await self.skipWaiting()` (while still honoring `{ type: "SKIP_WAITING" }` messages), followed by `await self.clients.claim()` in `activate` after deleting stale `key !== CACHE_NAME` caches.
2. **Fresh Online HTML & Zero Stale `sw.js` (`updateViaCache: 'none'` + `cache: 'no-cache'`):** `pwa.ts` registers `/sw.js` with `{ updateViaCache: 'none' }` only in production (`import.meta.env.PROD`), triggers `registration.update()` on load, `visibilitychange`, and `online` transitions, and `sw.js` fetches online `navigate` requests with `{ cache: 'no-cache' }` before falling back to precached routes offline. In `import.meta.env.DEV` (`vite dev`), `pwa.ts` automatically unregisters any lingering localhost Service Workers (`unregisterDevServiceWorkers()`) so local development never serves stale production caches.
3. **Zero Pre-Render Flash (`data-seo-prerender`):** `generate-seo-pages.mjs` wraps static crawler/agent markup inside `<div id="root"><div data-seo-prerender style="display:none">...</div></div>` so static crawlers and `Is Agentic` read full semantic HTML while human browsers see an identical zero-flash mount in both production and `vite dev`.

---

## 3. Cross-Platform Installability (`manifest.webmanifest` + Raster PNG Icons)

### 3.1 Why Raster PNG Icons Are Mandatory Alongside `favicon.svg`

While modern desktop browsers render vector `favicon.svg` tabs crisply, **SVG alone fails native PWA installability and Home Screen icon rendering on major operating systems**:

- **Chrome, Edge, Brave & Android (WebAPK):** Require valid raster **`192×192`** (`icon-192.png`) and **`512×512`** (`icon-512.png`) `image/png` entries in `manifest.webmanifest` to pass the browser installability check (`beforeinstallprompt`) and synthesize OS launcher icons and splash screens.
- **Android Adaptive Maskable Icons (`icon-maskable-512.png`):** Android OEM launchers crop icons into circles, squircles, or teardrops. OpenPDF provides a dedicated `512×512` `icon-maskable-512.png` with `"purpose": "maskable"` whose emblem sits safely inside the central **80% maskable safe zone**, kept strictly separate from `"purpose": "any"` entries (avoiding the `"any maskable"` anti-pattern that clips artwork).
- **iOS & iPadOS Mobile Safari (`apple-touch-icon.png`):** WebKit on iOS/iPadOS ignores SVG icons when creating Home Screen apps and requires `<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />` backed by a real **`180×180`** PNG (`\x89PNG\r\n\x1a\n` magic header + `IHDR` `180×180`), paired with `<meta name="apple-mobile-web-app-title" content="OpenPDF" />` and `<meta name="mobile-web-app-capable" content="yes" />`.
- **Zero-Dependency Deterministic PNG Generation:** Icons (`apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`) and Richer Install UI screenshots (`pwa-screenshot-wide.png` `1280×720`, `pwa-screenshot-mobile.png` `390×844`) are generated using Node's built-in `node:zlib` (`deflateSync` + CRC32 `IHDR`/`IDAT`/`IEND` encoder) with zero third-party native image dependencies.

### 3.2 Complete `manifest.webmanifest` Specification (`standalone`, `shortcuts` & `file_handlers`)

OpenPDF serves `manifest.webmanifest` at `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/manifest.webmanifest` (rewritten automatically at build time for `VITE_BASE_PATH=/JPG-To-PDF-Converter/` while staying `/` in local dev) with standalone windowing, `window-controls-overlay` progressive enhancement, 4 jump-list `shortcuts`, and desktop OS `file_handlers`:

```json
{
  "id": "/JPG-To-PDF-Converter/",
  "name": "OpenPDF — Free Offline Client-Side PDF Studio",
  "short_name": "OpenPDF",
  "description": "All 17 PDF tools 100% free, unlimited, offline-ready, and processed locally in your browser with zero server uploads.",
  "start_url": "/JPG-To-PDF-Converter/",
  "scope": "/JPG-To-PDF-Converter/",
  "display": "standalone",
  "display_override": ["window-controls-overlay", "standalone", "minimal-ui"],
  "orientation": "any",
  "background_color": "#0f172a",
  "theme_color": "#4f46e5",
  "categories": ["productivity", "utilities"],
  "icons": [
    {
      "src": "/JPG-To-PDF-Converter/icon-192.png",
      "sizes": "192x192",
      "type": "image/png",
      "purpose": "any"
    },
    {
      "src": "/JPG-To-PDF-Converter/icon-512.png",
      "sizes": "512x512",
      "type": "image/png",
      "purpose": "any"
    },
    {
      "src": "/JPG-To-PDF-Converter/icon-maskable-512.png",
      "sizes": "512x512",
      "type": "image/png",
      "purpose": "maskable"
    },
    {
      "src": "/JPG-To-PDF-Converter/favicon.svg",
      "sizes": "any",
      "type": "image/svg+xml",
      "purpose": "any"
    }
  ],
  "shortcuts": [
    {
      "name": "Merge PDF",
      "short_name": "Merge",
      "description": "Combine multiple PDFs and images offline",
      "url": "/JPG-To-PDF-Converter/merge-pdf/",
      "icons": [{ "src": "/JPG-To-PDF-Converter/icon-192.png", "sizes": "192x192", "type": "image/png" }]
    },
    {
      "name": "Edit PDF",
      "short_name": "Edit",
      "description": "Edit text, annotate, and stamp PDF pages",
      "url": "/JPG-To-PDF-Converter/edit-pdf/",
      "icons": [{ "src": "/JPG-To-PDF-Converter/icon-192.png", "sizes": "192x192", "type": "image/png" }]
    },
    {
      "name": "Sign PDF",
      "short_name": "Sign",
      "description": "Draw, type, or stamp signatures locally",
      "url": "/JPG-To-PDF-Converter/sign-pdf/",
      "icons": [{ "src": "/JPG-To-PDF-Converter/icon-192.png", "sizes": "192x192", "type": "image/png" }]
    },
    {
      "name": "Compress PDF",
      "short_name": "Compress",
      "description": "Shrink PDF file size in browser memory",
      "url": "/JPG-To-PDF-Converter/compress-pdf/",
      "icons": [{ "src": "/JPG-To-PDF-Converter/icon-192.png", "sizes": "192x192", "type": "image/png" }]
    }
  ],
  "file_handlers": [
    {
      "action": "/JPG-To-PDF-Converter/",
      "accept": {
        "application/pdf": [".pdf"],
        "image/jpeg": [".jpg", ".jpeg"],
        "image/png": [".png"],
        "image/webp": [".webp"]
      }
    }
  ]
}
```

### 3.3 Desktop OS `file_handlers` & `window.launchQueue.setConsumer` Integration

When OpenPDF is installed via Chrome or Edge on **macOS, Windows, Linux, or ChromeOS**, the OS registers OpenPDF as a native file handler for `.pdf`, `.jpg`/`.jpeg`, `.png`, and `.webp` files:

1. Users right-click any PDF or image in **macOS Finder** or **Windows Explorer** and choose **Open With -> OpenPDF** (or set OpenPDF as default viewer/editor).
2. The OS launches the standalone OpenPDF window at `action: "/"` and populates `window.launchQueue`.
3. During startup (`web/src/lib/pwa.ts`), OpenPDF registers `window.launchQueue.setConsumer(async (launchParams) => ...)`, converts every `FileSystemFileHandle` in `launchParams.files` into a standard `File` via `await handle.getFile()`, routes `.pdf` files directly into the active PDF workspace (or image files into `jpg-to-pdf`), and renders previews locally with zero network I/O.

---

## 4. Install UX, Safari Guidance & Standalone Polish

### 4.1 Platform-Adaptive Install Experience (`beforeinstallprompt` + Safari Visual Sheet)

Different browser engines expose different PWA installation primitives, so OpenPDF adapts automatically (`web/src/lib/pwa.ts` + `web/src/components/InstallAppModal.tsx`):

| Platform & Browser | Detection & Install Mechanism | User Experience |
| :--- | :--- | :--- |
| **Chrome / Edge / Brave / Android** | Captures `beforeinstallprompt` event (`deferredPrompt`) | Clicking **Install App** immediately triggers the 1-click native OS install dialog (`await deferredPrompt.prompt()`). |
| **iOS / iPadOS Mobile Safari** | Detects iOS/iPadOS WebKit without `beforeinstallprompt` | Opens a concise, accessible **Add to Home Screen** sheet (`1. Tap Share in Safari toolbar` -> `2. Tap "Add to Home Screen"` -> `3. Tap "Add"`). |
| **macOS Safari (Sonoma+)** | Detects macOS Safari desktop user agent | Opens a tailored **Add to Dock** sheet (`File -> Add to Dock...` in the macOS menu bar or Share button -> `Add to Dock`). |
| **Already Installed (`standalone`)** | `matchMedia('(display-mode: standalone)').matches`, `matchMedia('(display-mode: window-controls-overlay)').matches`, or `navigator.standalone === true` | **Automatically hides all Install App CTAs** so the installed app never prompts to install itself. |

### 4.2 Standalone Safe Areas, Dynamic Island & Native Window Polish

To ensure the installed app feels indistinguishable from a native iOS, Android, macOS, or Windows binary ([`MOBILE_UX.md`](./MOBILE_UX.md)):

- **Notch, Dynamic Island & Home Indicator Safe Areas:** Combines `viewport-fit=cover` with `env(safe-area-inset-top)`, `env(safe-area-inset-right)`, `env(safe-area-inset-bottom)`, and `env(safe-area-inset-left)` across sticky headers, sticky bottom action docks, and slide-up bottom sheets so standalone status bars and iPhone Dynamic Islands never overlap interactive buttons.
- **Desktop `window-controls-overlay` Support:** Respects `env(titlebar-area-x)`, `env(titlebar-area-width)`, and `env(titlebar-area-height)` when desktop users enable compact titlebar overlay mode, keeping toolbar controls `user-select: none` and `>= 44×44px` on touch devices while preserving a single-line `<= 56px` mobile header even on `320×568` viewports.
- **Live Offline Ready / Offline Mode Status Badge (`navigator.onLine`):**
  - Listens to `navigator.onLine`, `window` `online`/`offline` events, and `navigator.serviceWorker.ready`.
  - Once precaching completes, displays **Offline Ready** (`All 17 PDF tools cached on this device`) inside the install/app-info sheet.
  - Whenever `navigator.onLine === false`, displays a reassuring, non-blocking **Offline Mode** pill (`Offline Mode • All 17 tools work without internet`) confirming that every loaded or dropped document continues processing 100% locally.

---

## 5. Automated Offline Verification & Host-Network Safety

### 5.1 Critical Host-Network Safety Invariant

> **CRITICAL SAFETY RULE:** Automated tests, developer scripts, and CI jobs **MUST NEVER** disable host Wi-Fi or mutate OS network interfaces (`nmcli`, `ifconfig`, `ip`, `networksetup`, airplane mode, etc.). All offline testing is performed strictly inside isolated Playwright browser contexts via **`await context.setOffline(true)`**.

### 5.2 Multi-Layer Offline & PWA Quality Gates

1. **Repository & Build Validator (`scripts/validate_ci_and_docs.py`):**
   - Verifies `docs/PWA_OFFLINE.md` structure, cross-document links, and technical contracts on every run.
   - `test_built_pwa_artifacts_when_sw_present` (guarded on `(ROOT / "web" / "dist" / "sw.js").exists()` for clean parallel-PR staging, plus unconditional `tempfile` self-tests):
     - Verifies `dist/sw.js` contains hashed `/assets/` bundles, `pdf.worker`, and precached routes for all 17 OpenPDF tool slugs.
     - Verifies `dist/apple-touch-icon.png`, `dist/icon-192.png`, `dist/icon-512.png`, and `dist/icon-maskable-512.png` exist with valid `\x89PNG\r\n\x1a\n` PNG magic bytes and valid `IHDR` dimensions.
     - Verifies `dist/manifest.webmanifest` parses as valid JSON with `display == "standalone"`, `192x192` + `512x512` + `maskable` PNG icons, `shortcuts`, and `file_handlers`.
2. **Vitest Unit & Build Suite (`web/tests/pwaOffline.test.ts`):**
   - Validates PNG binary headers (`IHDR` `180×180`, `192×192`, `512×512`), `manifest.webmanifest` schema, `sw.js` precache manifest completeness, platform install detection, and `launchQueue` file-handle ingestion.
3. **Playwright Real Offline Browser E2E (`web/e2e/pwa-offline.spec.ts`):**
   - Boots the production bundle (`vite preview`), awaits `navigator.serviceWorker.ready` and active `navigator.serviceWorker.controller`, switches the browser context offline via `await context.setOffline(true)`, asserts the **Offline Mode** badge appears, performs cold reloads and navigations to `/merge-pdf/` and `/edit-pdf/` while offline, loads a sample PDF (proving `pdf.worker` executes from Service Worker cache with zero network access), and exports a valid `%PDF-` file offline alongside WebKit Mobile Safari (`390×844` & `320×568`) **Add to Home Screen** modal checks.
