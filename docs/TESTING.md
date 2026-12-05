# Multi-Layer Testing & Quality Strategy: OpenPDF v3.0 & CLI

> **Document Status:** Approved (OpenPDF v3.6 — 17-Tool Verification, Direct WYSIWYG Edit & Sign, Offline PWA & Service Worker E2E, Agentic SDK, Default GitHub Pages, Permanent Redaction, Static SEO & WebKit CI)  
> **Brand & Live Web App:** **OpenPDF** ([https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/))  
> **Related Docs:** [Agent Guide (`AGENTS.md`)](../AGENTS.md) · [Local Development (`LOCAL_DEVELOPMENT.md`)](./LOCAL_DEVELOPMENT.md) · [User Journeys (`USER_JOURNEYS.md`)](./USER_JOURNEYS.md) · [Web Studio (`WEB_STUDIO.md`)](./WEB_STUDIO.md) · [Offline PWA (`PWA_OFFLINE.md`)](./PWA_OFFLINE.md) · [Agent-First Design (`AGENTIC_DESIGN.md`)](./AGENTIC_DESIGN.md) · [SEO Strategy (`SEO_STRATEGY.md`)](./SEO_STRATEGY.md) · [CLI Reference (`CLI.md`)](./CLI.md) · [Mobile & Responsive UX (`MOBILE_UX.md`)](./MOBILE_UX.md) · [Product Requirements (`PRD.md`)](./PRD.md) · [Architecture (`ARCHITECTURE.md`)](./ARCHITECTURE.md) · [Competitive Research (`COMPETITIVE_RESEARCH.md`)](./COMPETITIVE_RESEARCH.md) · [Changelog (`CHANGELOG.md`)](./CHANGELOG.md)

---

## 1. Testing Philosophy & Pyramid

PDF software fails most dangerously when it loses user content silently, leaks supposedly redacted text, breaks mobile touch workflows, or ships un-indexable `404` SPA routes. **OpenPDF v3.0** enforces a 4-layer automated verification pyramid on every pull request and push:

```text
                  ┌────────────────────────────────────────────────┐
                  │   Layer 4: Playwright Browser E2E Suite        │  Chromium + WebKit Mobile Safari,
                  │   (17 Tools, SEO Routes, Touch UX, Zero-Egress)│  HTTP 200 pre-render & zero uploads
                  ├────────────────────────────────────────────────┤
                  │   Layer 3: OpenPDF Vitest Unit & SEO Suite     │  17 tool engines, permanent redact,
                  │   (pdf-lib, unlock, diff, SEO HTML/JSON-LD)    │  compress savings, sitemap/meta
                  ├────────────────────────────────────────────────┤
                  │   Layer 2: Python pytest Round-Trip Suite      │  Multi-format Image<->PDF matrix, CLI
                  │   (CLI subcommands, non-destructive I/O)       │  exit codes, merge/split/rotate/info
                  ├────────────────────────────────────────────────┤
                  │   Layer 1: CI, SEO Spec & Docs Integrity       │  YAML schemas, OpenPDF 17 slugs,
                  │   (scripts/validate_ci_and_docs.py)            │  live URLs, metadata & Markdown links
                  └────────────────────────────────────────────────┘
```

---

## 2. Layer 1: Workflow, Metadata, SEO Spec & Documentation Integrity (`scripts/validate_ci_and_docs.py`)

Executed via `python3 scripts/validate_ci_and_docs.py -v` (and discoverable via `pytest`), this suite guards repository contracts:

- **GitHub Actions Workflow Schema & Safety:** Parses `ci.yml` and `deploy-pages.yml` cleanly (handling PyYAML 1.1 `on:` -> `True`), verifies `master` + `main` triggers, forbids job-level `hashFiles(...)` expressions, asserts dual-mode GitHub Pages deployment permissions (`contents: write`, `pages: write`, `id-token: write`) + unconditional `gh-pages` orphan branch publishing + `build_type == 'workflow'` guards on `actions/configure-pages@v5`, `actions/upload-pages-artifact@v3`, and `actions/deploy-pages@v4`, and verifies dual-engine `npx playwright install --with-deps chromium webkit`.
- **OpenPDF Brand, Default GitHub Pages (`https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/`), Metadata & 17-Tool Slug Completeness:** Verifies `README.md`, `AGENTS.md`, `pyproject.toml` (`[project.urls]`), `web/package.json` (`homepage` + `VITE_BASE_PATH`-safe `vite.config.ts`), and every `docs/*.md` document **OpenPDF**, its live GitHub Pages URL `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/` (with zero `CNAME`, zero custom-domain regressions, and zero removed agent-guide modal clutter), its core guarantees (100% Free, Unlimited, No Sign-Ups, No Ads, No Watermarks, 100% Client-Side / Zero Server Uploads), and **all 17 canonical tool slugs** (`merge-pdf`, `split-pdf`, `organise-pdf`, `jpg-to-pdf`, `pdf-to-jpg`, `compress-pdf`, `unlock-pdf`, `pdf-scanner`, `edit-pdf`, `sign-pdf`, `page-numbers`, `watermark-pdf`, `crop-pdf`, `rotate-pdf`, `html-to-pdf`, `redact-pdf`, `compare-pdf`).
- **Agentic, Offline PWA, SEO & Mobile Safari Specification Contracts:** Verifies [`docs/PWA_OFFLINE.md`](./PWA_OFFLINE.md) (`sw.js` build-time precache injection including `pdf.worker`, raster PNG icons, `manifest.webmanifest` `standalone` + `shortcuts` + `file_handlers`, `launchQueue`, `beforeinstallprompt`, Safari install sheet, and `test_built_pwa_artifacts_when_sw_present` dist checks), [`docs/AGENTIC_DESIGN.md`](./AGENTIC_DESIGN.md) (`Is Agentic` checks, `llms.txt`, `llms-full.txt`, `openapi.json`, `.md` twins, `.well-known/`, `window.openpdf`, WebMCP, `data-agent-*`, URL deep-links), and [`docs/SEO_STRATEGY.md`](./SEO_STRATEGY.md) (`dist/<tool-slug>/index.html`, `200 OK`, `<title>`, `<meta name="description">`, `rel="canonical"`, `og:*`, `twitter:*`, JSON-LD `WebApplication` with `"price": "0"` + `FAQPage`, `sitemap.xml`, `robots.txt`, `manifest.webmanifest`) alongside [`docs/MOBILE_UX.md`](./MOBILE_UX.md) contracts (`100dvh`, `safe-area-inset`, `>= 16px` inputs, `touch-action: none`, `navigator.share`).
- **Relative Markdown Link Resolution:** Verifies every relative Markdown link across `README.md`, `AGENTS.md`, and `docs/*.md` resolves on disk.

---

## 3. Layer 2: Python CLI `pytest` Suite (`tests/`)

Programmatic temporary-directory fixtures verify the `imgpdf/` + `main.py` Python CLI across:
- **Multi-Format Coverage:** `JPG` (with EXIF orientation), `PNG` (`RGBA` alpha compositing to `#FFFFFF`, `I;16`), `WebP`, `GIF` (static + animated), `BMP`, `TIFF` (single + multi-page IFD), `SVG`, `AVIF`, Netpbm (`PPM`/`PGM`/`PBM`), `HEIC`/`HEIF` (`pillow-heif`), and `ICO` <-> `PDF`.
- **Non-Destructive Input Invariant:** SHA-256 hashes of all input files remain byte-identical before and after execution.
- **Structural & Inspection Commands:** `img2pdf` (`convert`), `pdf2img`, `merge` (including `:1-3` page slices), `split`, `rotate`, `info --json`, `imgpdf`/`jpg2pdf` entrypoints, and clean `CliError` messages on corrupt inputs, out-of-bounds ranges, encrypted PDFs, or missing optional codecs (`pillow-heif`).

---

## 4. Layer 3 & 4: Web Studio Test Suites (`web/` — OpenPDF 17 Tools & Static SEO)

### 4.1 Unit, Engine & Static SEO Build Suite (`Vitest`)

1. **17-Tool Client-Side PDF Engine Tests:**
   - **Merge / Split / Organise / Rotate / Crop (`pdf-lib`):** Exact page counts, sequence preservation, range extraction (`1-3, 5`), `/Rotate` angles, and `CropBox`/`MediaBox` margin trims across all/even/odd/selected scopes.
   - **JPG to PDF & PDF to JPG (+ PNG / WebP / BMP):** Multi-format normalization, `RGBA` compositing, multi-frame `TIFF`, DPI scaling, binary `.bmp` header validity, and `.zip` archive packaging.
   - **Compress PDF (`compress-pdf`):** Verifies `Lossless` (`useObjectStreams: true`), `Recommended`, and `Extreme` presets produce valid PDFs and accurate `beforeBytes`, `afterBytes`, and `% saved` telemetry.
   - **Unlock PDF (`unlock-pdf`):** Verifies local removal of owner restrictions, local password decryption with correct password, and clean error reporting on wrong password — with zero network fetches.
   - **PDF Scanner Filters (`pdf-scanner`):** Verifies deterministic `<canvas>` `ImageData` pixel transforms for `Magic Color`, `Grayscale`, and `B&W Document` thresholding.
   - **Edit PDF, Sign PDF, Page Numbers & Watermark:** Verifies text/pen/highlighter/shape/stamp flattening, drawn/typed/stamp signatures + initials/date placement, 6-position Arabic/Roman/`Page X of N` numbering (with cover-page skip & start number), and 9-grid / tiled mosaic watermarks.
   - **HTML to PDF (`html-to-pdf`):** Verifies XSS-safe sanitization/sandboxing and valid multi-page PDF generation from HTML strings/files.
   - **Redact PDF Security Invariant (`redact-pdf` — CRITICAL):** Creates a synthetic PDF containing a known secret token (e.g., `SECRET-SSN-123-45-6789`) and metadata (`Author: Jane Doe`), runs Search-and-Redact / visual redaction, reloads the exported PDF in `pdfjs-dist`, and **asserts that `getTextContent()` contains zero occurrences of the redacted token, raw PDF byte scanning contains zero occurrences of the secret string, and Title/Author/Subject/Keywords metadata are scrubbed**.
   - **Compare PDF (`compare-pdf`):** Verifies per-page pixel-diff percentage, extracted text additions/removals between Document A and Document B, and valid downloadable **Comparison Report PDF** output.
   - **Corrupt & Unsupported Codec Resilience:** Feeds zero-byte/corrupt `.pdf`/`.jpg` blobs and undecodable `.heic` stubs, verifying accessible error banners (including the CLI `pillow-heif` hint) without crashing the session.

2. **Pre-Rendered Static SEO Artifact Verification (`dist/`):**
   - Asserts `dist/index.html` + **all 17 `dist/<tool-slug>/index.html`** files exist after `npm run build`.
   - Parses all 18 HTML files to assert pairwise-unique `<title>`, `<meta name="description">`, `<link rel="canonical">`, and single `<h1>` tags, complete `og:*` and `twitter:*` tags, crawlable `<header>`, `<nav>`, `<main>`, `<section>`, `<details>` FAQs, and `<a href>` All-Tools links.
   - Parses every `<script type="application/ld+json">` block via `JSON.parse()` to assert valid `WebApplication` (`offers.price === "0"`) and `FAQPage` structured data.
   - Validates `dist/sitemap.xml` (contains all 18 canonical URLs), `dist/robots.txt` (`Sitemap:` directive), and `dist/manifest.webmanifest` (`name` includes `OpenPDF`).

### 4.2 Dual-Engine End-to-End Browser Suite (`Playwright` on Chromium & WebKit Mobile Safari)

- **`chromium` (Desktop Chrome, `1280 × 800`) & `mobile-safari` (`webkit` iPhone `390 × 844`, `320 × 568`, `844 × 390`):**
  1. **Direct Cold Route Navigation (`HTTP 200 OK`):** Navigate directly to `/merge-pdf/`, `/compress-pdf/`, `/redact-pdf/`, `/sign-pdf/`, `/compare-pdf/`, etc., verifying HTTP `200`, matching `<h1>` and `document.title`, `window.openpdf` SDK availability, and instant interactive workspace hydration.
  2. **End-to-End Tool Workflows:** Exercise representative end-to-end journeys across Merge/Organise, JPG<->PDF, Compress (verifying `%` saved badge), Sign/Edit, Permanent Redact, and Compare (downloading Comparison Report PDF).
  3. **Mobile Safari & Mobile Chrome Layout Regression Gate (`web/e2e/mobile-layout.spec.ts` / `npm run test:mobile`):** Executes across both **Mobile Safari (`webkit`)** and **Mobile Chrome (`chromium`)** with `isMobile: true, hasTouch: true` across `320×568` (iPhone SE), `390×844` (iPhone 14/15), and `844×390` (landscape) for the Hub, modals (`InstallAppModal`, `QuickToolSwitcher`, `MobileBottomSheet`, `LightboxModal`), and **all 17 tools in both empty and loaded-document states** — asserting zero horizontal page or container overflow (`scrollWidth <= innerWidth`), zero off-screen/clipped controls, `font-size >= 16px` on all visible inputs/selects/textareas/`[contenteditable]`, `>= 44×44px` portrait touch targets across every enabled button/link/tab/handle, safe-area sticky bottom docks (`>= 12px` horizontal padding), and real `PointerEvent` (`pointerType: 'touch'`) reorder/draw/crop/redact/scroll-toggle gestures.
  4. **Strict Zero-Upload Privacy Guard:** Intercept all `page.on('request', ...)` events across the entire E2E run and assert **zero external network requests** outside `localhost` / `127.0.0.1` during file ingestion, decryption, redaction, preview, and export.
  5. **100% Offline Service Worker & Install UX E2E (`context.setOffline(true)`):** Against the production preview server (`vite preview`), wait for `navigator.serviceWorker.ready` and active controller, toggle **`await context.setOffline(true)`** (never touching host OS network/Wi-Fi interfaces!), verify the **Offline Mode** status badge, reload and navigate across `/merge-pdf/` and `/edit-pdf/` while completely offline, load a sample PDF (proving `pdf.worker` executes from Service Worker precache), export a valid `%PDF-` document offline, and verify the Mobile Safari **Add to Home Screen** install sheet on `390×844` and `320×568`.

---

## 5. GitHub Actions CI Enforcement

### 5.1 CI Execution Configuration (`.github/workflows/ci.yml`)

1. **`python-cli` (`ubuntu-latest`, Python `3.12`):** Runs `python scripts/validate_ci_and_docs.py -v`, `python -m py_compile main.py`, and `pytest -v`.
2. **`web-studio` (`ubuntu-latest`, Node `22`):** Runs `npm ci`, `npm run typecheck`, `npm test`, `npm run test:fuzz`, `VITE_BASE_PATH=/JPG-To-PDF-Converter/ npm run build && test ! -e dist/CNAME` (pre-rendering all 17 SEO + Markdown twin routes with zero `CNAME`), `npx playwright install --with-deps chromium webkit`, `npm run test:e2e`, `npm run test:mobile` (`e2e/mobile-layout.spec.ts`), `npm run test:journeys`, and `npm run test:chaos`.

### 5.2 Local Pre-Push Developer Checklist

```bash
# 1. Validate CI/Pages workflows, OpenPDF 17-slug parity, Agentic/SEO specs & Markdown links
python3 scripts/validate_ci_and_docs.py -v

# 2. Run Python pytest verification
pytest -v

# 3. Run OpenPDF Web lint/typecheck, Vitest, static pre-render build & Chromium + WebKit E2E
cd web
npm ci
npm run lint
npm test
VITE_BASE_PATH=/JPG-To-PDF-Converter/ npm run build
test ! -e dist/CNAME
npx playwright install --with-deps chromium webkit
VITE_BASE_PATH=/JPG-To-PDF-Converter/ CI=true npm run test:e2e
VITE_BASE_PATH=/JPG-To-PDF-Converter/ CI=true npm run test:mobile
```
