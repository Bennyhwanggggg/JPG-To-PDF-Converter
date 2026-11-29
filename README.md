# OpenPDF (v3.3) — Free, Offline-Ready 17-Tool Client-Side PDF Suite & Multi-Format CLI

**OpenPDF** ([https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/)) is a complete, privacy-first open-source PDF and image utility suite — combining **17 full-featured client-side browser PDF tools** hosted statically on default GitHub Pages at `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/` (with zero DNS or `CNAME` configuration required), **100% Offline PWA & Native Desktop/Mobile App installation (`sw.js` + OS `file_handlers`)**, an **Agent-First browser SDK (`window.openpdf` + WebMCP + `llms.txt`)**, and a **fast, non-destructive Python CLI (`imgpdf` / `jpg2pdf`)**.

### The OpenPDF Core Guarantees
- **100% Free Forever:** Every tool and every preset (including Extreme Compression, Unlock, Sign, Permanent Redact, Camera Scanner, and Compare) is completely free — zero "Pro" tiers or locked features.
- **Unlimited Files & Pages:** Zero daily or hourly task throttles, zero file-count caps, and zero artificial megabyte paywalls (bounded only by your device's browser memory).
- **No Sign-Ups:** Never asks for an account, email address, OAuth login, or trial credit card.
- **No Ads:** Clean, distraction-free workspace with zero display ad networks, pop-ups, or tracking scripts.
- **No Watermarks Added Behind Your Back:** Exported documents are 100% clean — watermarks only appear when you explicitly add your own in `Add Watermark` (`watermark-pdf`).
- **100% Client-Side In-Browser Processing (Zero Server Uploads):** **Your files never leave your device.** Every byte of decoding, decryption, camera enhancement, annotation, signature stamping, permanent bitmap redaction, compression, and PDF/ZIP export runs locally in browser RAM (`ArrayBuffer`, HTML5 `<canvas>`, `pdf-lib`, `pdfjs-dist`, `jszip`).

---

## All 17 Free Client-Side OpenPDF Tools

Every tool is accessible directly from the unified **OpenPDF** workspace and has its own pre-rendered, bookmarkable, SEO-indexed static URL under `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/<tool-slug>/` (plus Markdown twin `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/<tool-slug>.md`):

| # | Tool | Route Slug | Client-Side Capabilities (100% In-Browser · Zero Uploads) |
| :-: | :--- | :--- | :--- |
| **1** | **Merge PDF** | `merge-pdf` | Combine unlimited PDFs and images in exact visual order with drag-and-drop page interleaving. |
| **2** | **Split PDF** | `split-pdf` | Extract custom page ranges (`1-3, 5, 8-10`), split into chunks, or burst every page into a `.zip`. |
| **3** | **Organise PDF** | `organise-pdf` | Reorder pages via Pointer-Event touch/mouse handles, duplicate, insert blank pages, rotate, and delete with `Undo`/`Redo`. |
| **4** | **JPG to PDF** | `jpg-to-pdf` | Convert `JPG`/`JPEG` plus all image formats (`PNG`, `WebP`, `GIF`, `BMP`, `TIFF`, `SVG`, `AVIF`, `ICO`, Safari `HEIC`) to `A4`/`Letter`/`Legal`/`Fit` PDFs. |
| **5** | **PDF to JPG** | `pdf-to-jpg` | Rasterize PDF pages at `72`/`150`/`300` DPI to **JPG** (default), **PNG**, **WebP**, or **BMP** — single file or `.zip`. |
| **6** | **Compress PDF** | `compress-pdf` | **Extreme**, **Recommended**, and **Lossless** `pdf-lib` object-stream presets showing live **before/after byte size & `%` saved**. |
| **7** | **Unlock PDF** | `unlock-pdf` | 100% client-side removal of owner print/copy/edit restrictions & local password decryption via `pdfjs-dist` + `pdf-lib`. |
| **8** | **PDF Scanner** | `pdf-scanner` | Live `getUserMedia` camera capture + mobile `<input capture="environment">` + **Magic Color**, **Grayscale**, and **B&W Document** threshold enhancement filters. |
| **9** | **Edit PDF** | `edit-pdf` | Interactive page canvas with **text boxes**, **freehand pen**, **highlighter**, **rectangles**, **ellipses**, **lines**, and **image stamps**. |
| **10** | **Sign PDF** | `sign-pdf` | Draw on touch/pen signature pad, generate **typed cursive/serif** signatures, or upload a stamp + **initials & date stamp** placed visually on any page. |
| **11** | **Add Page Numbers** | `page-numbers` | **6 anchor positions**, **Arabic / Roman / `Page X of N`** formats, **skip cover page**, **custom start number**, font size & color. |
| **12** | **Add Watermark** | `watermark-pdf` | Custom **text or logo image** watermark with configurable **opacity**, **angle**, and **9-grid** or **tiled mosaic repeat**. |
| **13** | **Crop PDF** | `crop-pdf` | Interactive visual **crop box overlay** + **numeric margin trim** applied to **all / even / odd / selected** pages via `CropBox` / `MediaBox`. |
| **14** | **Rotate PDF** | `rotate-pdf` | Lossless `90°`/`180°` per-page rotation or batch **all / portrait / landscape / even / odd** rotation. |
| **15** | **HTML to PDF** | `html-to-pdf` | Paste or upload HTML/CSS with sandboxed **live preview**, multi-page client-side layout, and PDF export. |
| **16** | **Redact PDF** | `redact-pdf` | Visual redaction boxes + **Search-and-Redact** text/regex matching via `getTextContent()`, **permanently flattening** redacted pages onto fresh bitmaps with scrubbed metadata so redacted text can never be recovered. |
| **17** | **Compare PDF** | `compare-pdf` | **Side-by-side** & **pixel-diff** visual overlay + **per-page text diff** + downloadable **Comparison Report PDF**. |

---

## Key Capabilities

| Capability | OpenPDF Web Suite (`web/`) | Python CLI (`imgpdf/` & `main.py`) |
| :--- | :--- | :--- |
| **Privacy & Execution** | **100% Client-Side** in browser memory — zero server uploads, zero ads, zero sign-ups | **100% Local OS** execution — strictly read-only on source files |
| **Image -> PDF (`jpg-to-pdf`)** | `JPG`, `PNG`, `WebP`, `GIF`, `BMP`, `TIFF`, `SVG`, `AVIF`, `ICO` (+ native Safari `HEIC`) -> `PDF` | `JPG`, `PNG`, `WebP`, `GIF`, `BMP`, `TIFF`, `SVG`, `AVIF`, `ICO`, Netpbm (`PPM`/`PGM`/`PBM`) (+ optional `HEIC`/`HEIF`) -> `PDF` |
| **PDF -> Image (`pdf-to-jpg`)** | High-DPI (`72` / `150` / `300` DPI) export to `JPG` (default), `PNG`, `WebP`, `BMP` + `.zip` | High-DPI export to `PNG`, `JPG`, `WebP`, `TIFF`, `BMP`, `GIF`, `ICO`, `AVIF` + folder/ZIP |
| **Document Lifecycle** | All **17 PDF tools** (Merge, Split, Organise, Compress, Unlock, Scanner, Edit, Sign, Page Numbers, Watermark, Crop, Rotate, HTML->PDF, Permanent Redact, Compare) | Scriptable `img2pdf`/`convert`, `pdf2img`, `merge`, `split`, `rotate`, `watermark`/`stamp`, and `info` commands |
| **Mobile Safari & Desktop UX** | `100dvh` responsive workspace, `< lg` sticky bottom dock + slide-up bottom sheet, `>= lg` inspector, `Undo`/`Redo`, & native iOS Share Sheet (`Save to Files` / `AirDrop`) | Batch folder/subfolder globbing, deterministic exit codes & natural filename sorting |
| **Offline PWA & Native App Install** | **100% Offline Service Worker (`sw.js`)** precaching all 17 routes + `pdf.worker`, `standalone` window, raster PNG icons (`180`/`192`/`512`/maskable), OS `file_handlers` (`launchQueue`), Dock/Home Screen `shortcuts`, `beforeinstallprompt` & Safari **Add to Home Screen / Add to Dock** sheet ([`docs/PWA_OFFLINE.md`](docs/PWA_OFFLINE.md)) | Zero network dependency — runs 100% offline in any local terminal or CI runner |
| **SEO, Agentic & Static Delivery** | Pre-rendered `dist/<tool-slug>/index.html` (`HTTP 200 OK`), `llms.txt` / `llms-full.txt`, `.md` twins, `.well-known/` manifests, `window.openpdf` JS SDK, WebMCP, JSON-LD, `sitemap.xml` & `robots.txt` at `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/` | Zero-dependency GitHub Actions CI & dual-mode `gh-pages` + OIDC GitHub Pages auto-deploy (`VITE_BASE_PATH=/JPG-To-PDF-Converter/`, no `CNAME`) |

> **Note on `HEIC` / `HEIF` Support:**  
> Because HEVC/HEIC patent codecs are only enabled natively in select browsers (such as Mobile Safari on iOS/iPadOS and Safari on macOS) and omitted in standard desktop Chromium/Firefox builds, **`HEIC`/`HEIF` decoding in OpenPDF is browser-dependent**. When a browser cannot decode a `.heic`/`.heif` file natively, OpenPDF displays a clear fallback message recommending either exporting as JPG/PNG or running the local Python CLI with optional `pillow-heif` (`pip install pillow-heif`).

---

## Quickstart

### 1. Use OpenPDF Instantly in Your Browser, Install as an Offline App, or Run via AI Agent

Open **[https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/)** — pick any of the **17 free PDF tools** (or drop images and PDFs directly onto the hub), process everything locally in your browser with zero uploads, and download or share via your device's native Share Sheet. Click **Install App** (or Safari **Add to Home Screen / Add to Dock**) to install OpenPDF as a **100% offline standalone app** with OS `.pdf`/image file-handler support (see [`docs/PWA_OFFLINE.md`](docs/PWA_OFFLINE.md)). AI agents can discover tools via **[https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/llms.txt](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/llms.txt)** and execute 1-call workflows via `window.openpdf.run(...)` or WebMCP (see [`docs/AGENTIC_DESIGN.md`](docs/AGENTIC_DESIGN.md)).

### 2. Python CLI (`imgpdf` / `jpg2pdf` / `python main.py`)

Requires **Python 3.10+** (tested in CI on **Python 3.12**).

```bash
# Clone and install dependencies in a virtual environment
git clone https://github.com/Bennyhwanggggg/JPG-To-PDF-Converter.git
cd JPG-To-PDF-Converter
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

# Optional: install editable package for `imgpdf` and `jpg2pdf` console commands
pip install -e .

# Optional: enable local HEIC/HEIF support in the CLI
pip install pillow-heif
```

Common CLI workflows (invocable via `imgpdf`, `jpg2pdf`, or `python main.py`):

```bash
# Inspect available commands and flags
python main.py --help

# Convert mixed images into an A4 PDF with margins and page numbers
imgpdf img2pdf ./scans/*.jpg ./diagrams/*.png ./logo.svg -o packet.pdf --page-size a4 --margin 10

# Render PDF pages to 300 DPI PNG images
imgpdf pdf2img packet.pdf -o ./exported_pages/ --format png --dpi 300

# Merge existing PDFs and images, or split specific page ranges
imgpdf merge cover.png report.pdf appendix.pdf -o full-report.pdf
imgpdf split full-report.pdf --pages "1-3,5" -o summary.pdf
```

*(See [`docs/CLI.md`](docs/CLI.md) for the complete flag-by-flag CLI reference.)*

### 3. Local OpenPDF Web Development (`web/`)

Requires **Node.js 20+** (tested in CI on **Node.js 22**).

```bash
cd web
npm ci

# Start local Vite dev server
npm run dev

# Run typecheck, unit tests (Vitest), pre-rendered GitHub Pages subpath build, and Playwright E2E (Chromium + WebKit Mobile Safari)
npm run typecheck
npm test
VITE_BASE_PATH=/JPG-To-PDF-Converter/ npm run build
npx playwright install --with-deps chromium webkit
VITE_BASE_PATH=/JPG-To-PDF-Converter/ CI=true npm run test:e2e
```

*(See [`docs/WEB_STUDIO.md`](docs/WEB_STUDIO.md) for component architecture and browser testing details.)*

---

## Repository Structure

```text
JPG-To-PDF-Converter/
├── main.py                              # Python CLI entrypoint
├── imgpdf/                              # Modular Python conversion & PDF operations package
│   ├── __init__.py
│   ├── cli.py                           # CLI parser & command dispatch (`imgpdf` / `jpg2pdf`)
│   ├── image_to_pdf.py                  # Multi-format Image -> PDF layout & alpha compositing
│   ├── pdf_to_image.py                  # High-DPI PDF -> Image rendering & ZIP export
│   ├── pdf_ops.py                       # Merge, split, rotate, page numbers & watermarks
│   └── utils.py                         # Natural sorting, range parsing & path validation
├── web/                                 # OpenPDF: 17 client-side PDF tools + static pre-renderer
├── scripts/
│   └── validate_ci_and_docs.py          # Automated YAML workflow, SEO spec, 17-slug & Markdown validator
├── docs/                                # Product, agentic design, SEO, mobile UX, architecture & QA docs
└── .github/workflows/
    ├── ci.yml                           # Multi-layer CI (docs/YAML, Python CLI, OpenPDF Web + E2E)
    └── deploy-pages.yml                 # Dual-mode GitHub Pages auto-deploy (`gh-pages` branch + OIDC workflow, no CNAME/DNS)
```

> **GitHub Pages Dual-Mode Auto-Deployment Note:** On every push to `master` or `main` (and `workflow_dispatch`), `.github/workflows/deploy-pages.yml` builds `web/dist` (`VITE_BASE_PATH=/JPG-To-PDF-Converter/`, `.nojekyll`, `404.html`, 18 pre-rendered HTML routes, zero `CNAME`) and **always** force-pushes a clean orphan commit to the `gh-pages` branch using `contents: write` — finishing green even when repository `has_pages` is `false` (avoiding `actions/configure-pages@v5` `HttpError: Resource not accessible by integration`). In addition, if **Settings -> Pages -> Source** is set to **GitHub Actions** (`build_type == "workflow"`), the workflow automatically runs `actions/configure-pages@v5`, `actions/upload-pages-artifact@v3`, and `actions/deploy-pages@v4`. If GitHub Pages has never been enabled on the repository (`has_pages: false`), enabling **Settings -> Pages** once (either **Deploy from a branch -> `gh-pages` / `/ (root)`** or **GitHub Actions**) immediately serves `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/`.

---

## Documentation Index

- **[Offline PWA & Native App Architecture (`docs/PWA_OFFLINE.md`)](docs/PWA_OFFLINE.md)** — Build-time Service Worker (`sw.js`) precache injection covering all 17 routes + `pdf.worker*.mjs`, Cache-First / Network-First runtime strategies, `SKIP_WAITING` updates, raster PNG icons (`apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`), `manifest.webmanifest` `shortcuts` & OS `file_handlers` (`launchQueue`), `beforeinstallprompt`, and iOS/macOS Safari install UX.
- **[Agent-First & `Is Agentic` Architecture (`docs/AGENTIC_DESIGN.md`)](docs/AGENTIC_DESIGN.md)** — Complete `Is Agentic` (`is-agentic.com`) signal matrix, `llms.txt` / `llms-full.txt`, `.md` Markdown twins, `.well-known/` manifests, `agent-tools.json`, `window.openpdf` global JS SDK, WebMCP registration, `data-agent-*` DOM contract, URL deep-linking, and `imgpdf` CLI parity.
- **[SEO & Static Pre-Rendering Strategy (`docs/SEO_STRATEGY.md`)](docs/SEO_STRATEGY.md)** — Build-time `dist/<tool-slug>/index.html` pre-rendering (`HTTP 200 OK` across all 17 tools at `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/<tool-slug>/`), semantic HTML5 landmarks, Open Graph / Twitter Cards, `WebApplication` + `FAQPage` JSON-LD, `sitemap.xml`, `robots.txt`, `manifest.webmanifest`, and Core Web Vitals.
- **[Competitive Research (`docs/COMPETITIVE_RESEARCH.md`)](docs/COMPETITIVE_RESEARCH.md)** — 17-tool feature, privacy, paywall, and mobile/desktop UX teardown of Smallpdf, iLovePDF, PDF24, Sejda, Adobe Acrobat Online, PDFCandy, and CLI ecosystems (`img2pdf`, `PyMuPDF`, `pypdf`, `qpdf`).
- **[Product Requirements (`docs/PRD.md`)](docs/PRD.md)** — OpenPDF v3.3 brand guarantees, user personas, 9-format + PDF matrix, HEIC fallback policy, offline PWA installability, and complete product specifications for all 17 client-side PDF tools.
- **[System Architecture (`docs/ARCHITECTURE.md`)](docs/ARCHITECTURE.md)** — Client-side browser engines for all 17 OpenPDF tools (`pdf-lib`, `pdfjs-dist`, camera enhancement, permanent bitmap redaction, pixel/text diffing), static route pre-rendering, offline Service Worker precaching, Python `imgpdf/` architecture, and GitHub Pages pipeline.
- **[Mobile Safari & Responsive UX (`docs/MOBILE_UX.md`)](docs/MOBILE_UX.md)** — Deep-dive Mobile Safari & responsive web specification (`100dvh`/`svh`, `safe-area-inset`, standalone Home Screen / Dynamic Island polish, `>= 16px` inputs, Pointer-Event drag-and-drop, touch signature/camera/crop ergonomics, `>= 44×44px` touch targets, Undo/Redo, and `navigator.share({ files })`).
- **[Testing & QA Strategy (`docs/TESTING.md`)](docs/TESTING.md)** — 4-layer verification pyramid (`validate_ci_and_docs.py`, `pytest`, `Vitest`, dual-engine `Playwright` Chromium + WebKit Mobile Safari E2E, `context.setOffline(true)` offline PWA verification, pre-rendered SEO route checks, permanent redaction assertions, and zero-upload network guards).
- **[Changelog (`docs/CHANGELOG.md`)](docs/CHANGELOG.md)** — Complete release history from `[1.0.0] - 2019-12-17` through `[2.0.0]`, `[2.1.0]`, `[3.0.0]`, `[3.1.0]`, `[3.3.0]`, `[3.5.0]`, `[3.6.0]`, and **OpenPDF `[3.6.1]`**.
- **CI/CD & Validation:** [`.github/workflows/ci.yml`](.github/workflows/ci.yml) · [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml) · [`scripts/validate_ci_and_docs.py`](scripts/validate_ci_and_docs.py)
