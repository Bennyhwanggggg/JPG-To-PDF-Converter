# OpenPDF — Free, Offline-Ready 17-Tool Client-Side PDF Suite & Multi-Format CLI

[![Live Web App — OpenPDF](https://img.shields.io/badge/Launch_Live_App-OpenPDF_Web_Studio-0f172a?style=for-the-badge)](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/)
[![100% Client-Side](https://img.shields.io/badge/Privacy-100%25_Client--Side_%C2%B7_Zero_Uploads-059669?style=for-the-badge)](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/privacy/)
[![Offline PWA](https://img.shields.io/badge/Offline_PWA-Installable_App-4f46e5?style=for-the-badge)](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/)
[![CI](https://img.shields.io/github/actions/workflow/status/Bennyhwanggggg/JPG-To-PDF-Converter/ci.yml?branch=master&style=for-the-badge&label=CI)](https://github.com/Bennyhwanggggg/JPG-To-PDF-Converter/actions/workflows/ci.yml)

> **Use OpenPDF Live in Your Browser (No Sign-Up · Zero Uploads · Works Offline):**  
> **[https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/)**  
> **Quick-Launch Tools:** [Edit PDF](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/edit-pdf/) · [Sign PDF](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/sign-pdf/) · [Merge PDF](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/merge-pdf/) · [JPG to PDF](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/jpg-to-pdf/) · [Compress PDF](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/compress-pdf/) · [Redact PDF](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/redact-pdf/) · [Split PDF](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/split-pdf/) · [Compare PDF](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/compare-pdf/)

**OpenPDF** ([https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/)) is a complete, privacy-first open-source PDF and image utility suite — combining **17 full-featured client-side browser PDF tools** hosted statically on GitHub Pages at `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/` (with zero DNS or `CNAME` configuration required), **direct WYSIWYG PDF text/image editing & electronic signing**, **100% Offline PWA & Native Desktop/Mobile App installation (`sw.js` + OS `file_handlers`)**, a **Headless Browser Agent SDK (`window.openpdf` + WebMCP + `llms.txt`)**, and a **fast, non-destructive Python CLI (`imgpdf` / `jpg2pdf`)**.

### The OpenPDF Core Guarantees
- **100% Free Forever:** Every tool and every preset (including Extreme Compression, Unlock, Direct WYSIWYG Edit, Sign, Permanent Redact, Camera Scanner, and Compare) is completely free — zero "Pro" tiers or locked features.
- **Unlimited Files & Pages:** Zero daily or hourly task throttles, zero file-count caps, and zero artificial megabyte paywalls (bounded only by your device's browser memory).
- **No Sign-Ups:** Never asks for an account, email address, OAuth login, or trial credit card.
- **No Ads:** Calm, distraction-free workspace with zero display ad networks, pop-ups, footer walls, or tracking scripts.
- **No Watermarks Added Behind Your Back:** Exported documents are 100% clean — watermarks only appear when you explicitly add your own in `Add Watermark` (`watermark-pdf`).
- **100% Client-Side In-Browser Processing (Zero Server Uploads):** **Your files never leave your device.** Every byte of decoding, decryption, camera enhancement, in-place text/image editing, signature placement, permanent bitmap redaction, compression, and PDF/ZIP export runs locally in browser RAM (`ArrayBuffer`, HTML5 `<canvas>`, `pdf-lib`, `pdfjs-dist`, `jszip`).

---

## All 17 Free Client-Side OpenPDF Tools

Every tool launches instantly inside the calm **OpenPDF** workspace (`OpenPDF / <Tool>` breadcrumb switcher, Light & Obsidian Dark themes, zero footer clutter) and has its own pre-rendered, bookmarkable, SEO-indexed static URL at `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/<tool-slug>/` (plus Markdown twin `<tool-slug>.md`):

| # | Tool (Live Link) | Route Slug | Client-Side Capabilities (100% In-Browser · Zero Uploads) |
| :-: | :--- | :--- | :--- |
| **1** | **[Merge PDF](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/merge-pdf/)** | `merge-pdf` | Combine unlimited PDFs and images in exact visual order with drag-and-drop page interleaving. |
| **2** | **[Split PDF](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/split-pdf/)** | `split-pdf` | Extract custom page ranges (`1-3, 5, 8-10`) with color-coded range badges, split every `N` pages, or burst every page into a `.zip`. |
| **3** | **[Organise PDF](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/organise-pdf/)** | `organise-pdf` | Reorder pages via Pointer-Event touch/mouse handles, duplicate, insert blank A4 pages, rotate, and delete with `Undo`/`Redo` & lightbox preview. |
| **4** | **[JPG to PDF](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/jpg-to-pdf/)** | `jpg-to-pdf` | Convert `JPG`/`JPEG` plus `PNG`, `WebP`, `GIF`, `BMP`, multi-page `TIFF`, `SVG`, `AVIF`, `ICO` (+ Safari `HEIC`) with EXIF auto-orient to `A4`/`Letter`/`Legal`/`Fit` PDFs. |
| **5** | **[PDF to JPG](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/pdf-to-jpg/)** | `pdf-to-jpg` | Rasterize PDF pages at `72`/`150`/`300` DPI to **JPG** (default), **PNG**, **WebP**, or **24-bit BMP** — single file or `.zip`. |
| **6** | **[Compress PDF](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/compress-pdf/)** | `compress-pdf` | **Extreme**, **Recommended**, and **Lossless** (`useObjectStreams: true`) presets with live **before/after byte size & `%` saved**. |
| **7** | **[Unlock PDF](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/unlock-pdf/)** | `unlock-pdf` | 100% client-side removal of owner print/copy/edit restrictions & local open-password decryption (`pdfjs-dist` + `pdf-lib`) + 1-click **Try Locked PDF** sample. |
| **8** | **[PDF Scanner](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/pdf-scanner/)** | `pdf-scanner` | Live `getUserMedia` camera capture + mobile `<input capture="environment">` + **Magic Color**, **Grayscale**, and **B&W Document** enhancement filters. |
| **9** | **[Edit PDF](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/edit-pdf/)** | `edit-pdf` | **Direct WYSIWYG in-place PDF text & image editor**: edit existing text blocks (`sans`/`serif`/`mono` font family, bold/weight, italic, `0.1pt` size stepper, ink color sampling, paragraph reflow with width handles, clean background source masking, floating contextual pill toolbar) plus added text, pen, highlighter, whiteout, shapes, region lift & image stamps. |
| **10** | **[Sign PDF](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/sign-pdf/)** | `sign-pdf` | Smooth touch/pen signature pad with **auto-cropped drawn ink & 1-click page placement**, **typed cursive/serif** signatures, uploaded stamps, initials, optional signer/date caption & **Apply to all pages**. |
| **11** | **[Add Page Numbers](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/page-numbers/)** | `page-numbers` | **6 header/footer positions**, **Arabic / Roman / `Page X of N`** formats, **skip cover page**, **custom start number**, font size & color. |
| **12** | **[Add Watermark](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/watermark-pdf/)** | `watermark-pdf` | Custom **text or logo image** watermark with configurable **opacity**, **angle**, and **9-grid** or **tiled mosaic repeat**. |
| **13** | **[Crop PDF](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/crop-pdf/)** | `crop-pdf` | Interactive visual **crop box overlay** + **numeric margin trim** (`pt`/`mm`/`%`) applied losslessly across **all / even / odd / selected** pages via `CropBox` / `MediaBox`. |
| **14** | **[Rotate PDF](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/rotate-pdf/)** | `rotate-pdf` | Lossless `90°`/`180°` per-page rotation or smart batch pills (**all / portrait / landscape / even / odd / reset**). |
| **15** | **[HTML to PDF](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/html-to-pdf/)** | `html-to-pdf` | Split HTML/CSS editor + sandboxed `<iframe sandbox="">` **live preview**, built-in templates (**Invoice / Resume / Report**), and multi-page client-side PDF export. |
| **16** | **[Redact PDF](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/redact-pdf/)** | `redact-pdf` | Visual blackout boxes + **Search & 1-click PII Regex Redact** (`Email`, `Phone`, `SSN`, `Card`) via `getTextContent()`, **permanently flattening** redacted pages onto fresh bitmaps with scrubbed metadata. |
| **17** | **[Compare PDF](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/compare-pdf/)** | `compare-pdf` | **Side-by-side**, interactive **overlay slider** & **pixel-diff** view + **per-page text diff** + downloadable **Comparison Report PDF**. |

---

## Key Capabilities

| Capability | OpenPDF Web Studio (`web/`) — [Live App](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/) | Python CLI (`imgpdf/` & `main.py`) |
| :--- | :--- | :--- |
| **Privacy & Execution** | **100% Client-Side** in browser memory — zero server uploads, zero ads, zero sign-ups | **100% Local OS** execution — strictly read-only on source files |
| **Calm UI & Visual Design** | Single-line glass `OpenPDF / <Tool>` breadcrumb header, searchable tool switcher, Light & Obsidian Dark themes, **zero page footer**, **zero visible `Agents` button clutter** | Clean, deterministic stdout summaries and `error: <msg>` stderr diagnostics (zero raw tracebacks) |
| **Direct WYSIWYG Edit & Sign** | In-place PDF text/image inspection (`sans`/`serif`/`mono`, weight, italic, `0.1pt` size, ink color sampling, paragraph width-handle reflow, clean source masking, floating pill toolbar) & auto-cropped 1-click signature placement | Structural PDF + image operations for local batch scripting |
| **Image <-> PDF (`jpg-to-pdf` / `pdf-to-jpg`)** | `JPG`, `PNG`, `WebP`, `GIF`, `BMP`, `TIFF`, `SVG`, `AVIF`, `ICO` (+ native Safari `HEIC`) -> `PDF`; `PDF` -> `JPG`/`PNG`/`WebP`/`BMP` (`72`/`150`/`300` DPI + `.zip`) | `JPG`, `PNG`, `WebP`, `GIF`, `BMP`, `TIFF`, `SVG`, `AVIF`, `ICO`, Netpbm (`PPM`/`PGM`/`PBM`), `HEIC`/`HEIF` (`pillow-heif`) <-> `PDF` (`1–2400` DPI) |
| **Document Lifecycle** | All **17 PDF tools** (Merge, Split, Organise, Compress, Unlock, Scanner, Edit, Sign, Page Numbers, Watermark, Crop, Rotate, HTML->PDF, Permanent Redact, Compare) | Scriptable `img2pdf` (`convert` / `images-to-pdf`), `pdf2img` (`pdf-to-images`), `merge` (with `file.pdf:1-3` slices), `split`, `rotate`, and `info --json` |
| **Mobile Safari & Responsive UX** | `100dvh` workspace, `>= 16px` zero-zoom inputs, Pointer-Event touch drag-and-drop, `< lg` sticky bottom dock + slide-up sheet, `>= lg` inspector, `Undo`/`Redo`, & native iOS Share Sheet (`Save to Files` / `AirDrop`) | Batch folder/subfolder globbing, natural filename sorting (`--sort natural`), and deterministic exit codes |
| **Offline PWA & Native App Install** | **100% Offline Service Worker (`sw.js`)** precaching all 17 routes + `pdf.worker` with immediate `skipWaiting()` update sync, `standalone` window, raster PNG icons (`180`/`192`/`512`/maskable), OS `file_handlers` (`launchQueue`), `shortcuts` & Safari **Add to Home Screen / Add to Dock** sheet ([`docs/PWA_OFFLINE.md`](docs/PWA_OFFLINE.md)) | Zero network dependency — runs 100% offline in any local terminal or CI runner |
| **Headless Agent Readiness & SEO** | `window.openpdf` JS SDK, WebMCP (`navigator.modelContext`), `llms.txt`, `llms-full.txt`, `openapi.json`, `agent-tools.json`, `.well-known/*`, `.md` twins, pre-rendered `dist/<tool-slug>/index.html` (`HTTP 200 OK`), JSON-LD, `sitemap.xml` & `robots.txt` ([`docs/AGENTIC_DESIGN.md`](docs/AGENTIC_DESIGN.md), [`docs/SEO_STRATEGY.md`](docs/SEO_STRATEGY.md)) | Structured `imgpdf info <files> --json` inspection + deterministic CLI automation ([`docs/CLI.md`](docs/CLI.md)) |

> **Note on `HEIC` / `HEIF` Support:**  
> Because HEVC/HEIC patent codecs are only enabled natively in select browsers (such as Mobile Safari on iOS/iPadOS and Safari on macOS) and omitted in standard desktop Chromium/Firefox builds, **`HEIC`/`HEIF` decoding in OpenPDF Web is browser-dependent**. When a browser cannot decode a `.heic`/`.heif` file natively, OpenPDF displays a clear fallback message recommending either exporting as JPG/PNG or running the local Python CLI (`pip install pillow-heif`, included in `requirements.txt` and `pyproject.toml`).

---

## Tech Stack at a Glance

> **Full Reference & Architectural Diagrams:** See **[`docs/TECH_STACK.md`](docs/TECH_STACK.md)** for the complete layer-by-layer specification, version constraints, Mermaid routing/sequence diagrams, and 17-tool vector vs. raster engine breakdown.

![OpenPDF Full-Stack Technology & Execution Architecture](docs/assets/tech-stack-layers.svg)

| Layer | Technologies & Pins | Execution Boundary |
| :--- | :--- | :--- |
| **Web UI & Static Build (`web/`)** | `React ^19.0.0`, `TypeScript ^5.7.3`, `Vite ^6.2.0`, `Tailwind CSS ^4.0.9`, `lucide-react ^0.475.0`, `generate-seo-pages.mjs` (Node `22`) | Static ES2022 bundle + 18 pre-rendered `HTTP 200` routes |
| **In-Browser PDF & Raster Engines** | `pdf-lib ^1.17.1`, `pdfjs-dist ^4.10.38` (`pdf.worker.min.mjs`), `utif ^3.1.0`, `jszip ^3.10.1`, HTML5 `<canvas>`, pure-TS BMP/PNG/JPEG/EXIF codecs | **100% Client-Side Browser RAM** (zero server uploads) |
| **Offline PWA & Agent SDK** | `sw.js` SHA-256 precacher, `manifest.webmanifest`, `launchQueue`, Web Share API, `window.openpdf`, WebMCP (`modelContext`), `llms.txt`, `openapi.json`, `.well-known/*` | Offline Service Worker + Headless Browser / Agent Context |
| **Python CLI & Library (`imgpdf/`)** | `Python >=3.10` (pin `3.12`), PEP 723 (`uv run main.py`), stdlib `argparse` fast path, `Pillow >=10.3.0`, `pypdf >=4.2.0`, `PyMuPDF >=1.24,<2.0`, `pillow-heif >=0.16.0` | **100% Local OS Process** (read-only on source files) |
| **DX, Fuzzing, E2E & Hosting** | Root `package.json` + `scripts/run-web.mjs` + `start.sh` + `Makefile`, `pytest >=8.0.0`, `Vitest ^3.0.7`, `Playwright ^1.51.0` (`chromium` + `webkit`), GitHub Actions + GitHub Pages OIDC | Local Shell -> `ubuntu-latest` CI -> GitHub Pages Fastly CDN |

---

## Quickstart

### 1. Clone & Run Locally in One Command (Zero `.env` · Zero Backend)

```bash
git clone https://github.com/Bennyhwanggggg/JPG-To-PDF-Converter.git
cd JPG-To-PDF-Converter

# Launch OpenPDF Web Studio in 1 command (auto-installs web/node_modules on first run -> http://localhost:5173/)
npm start          # or: ./start.sh  |  make dev  |  npm run dev

# Or preview the full pre-rendered offline PWA production build (auto-builds web/dist if missing -> http://127.0.0.1:4173/)
npm run preview    # or: ./start.sh preview  |  make preview

# Or run the companion Python CLI in 1 command (auto-bootstraps .venv or delegates to `uv run main.py`)
./start.sh cli --help
./start.sh cli img2pdf ./scans/*.jpg -o packet.pdf --page-size a4
```

*(Requires **Node.js 20+** [pinned to `22` in `.nvmrc` / `.node-version`] for Web Studio and **Python 3.10+** [pinned to `3.12` in `.python-version`] for the CLI — zero `.env` files, API keys, or external services needed. See [`docs/LOCAL_DEVELOPMENT.md`](docs/LOCAL_DEVELOPMENT.md) for full details.)*

### 2. Launch OpenPDF in Your Browser or Install as an Offline PWA

1. **Open the Live Web Studio:** Visit **[https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/)** — or jump straight into [Edit PDF](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/edit-pdf/), [Sign PDF](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/sign-pdf/), [Merge PDF](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/merge-pdf/), [JPG to PDF](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/jpg-to-pdf/), or [Redact PDF](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/redact-pdf/).
2. **Install for 100% Offline Use:** Click **Install** in the top header (or use Safari **Share -> Add to Home Screen** on iOS/iPadOS / **File -> Add to Dock** on macOS). OpenPDF's Service Worker ([`sw.js`](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/sw.js)) precaches all 17 tool routes, hashed JS/CSS bundles, and the `pdfjs-dist` Web Worker (`pdf.worker`) so every tool runs completely offline with OS `.pdf`/image **Open With** file-handler support (see [`docs/PWA_OFFLINE.md`](docs/PWA_OFFLINE.md)).
3. **Automate Headlessly with AI Agents (Zero UI Clutter):**
   - **Discovery:** [`llms.txt`](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/llms.txt) · [`llms-full.txt`](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/llms-full.txt) · [`AGENTS.md`](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/AGENTS.md) · [`agent-tools.json`](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/agent-tools.json) · [`openapi.json`](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/openapi.json) · [`/.well-known/agent-skills/index.json`](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/.well-known/agent-skills/index.json) · [`/.well-known/ard.json`](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/.well-known/ard.json) · [`/.well-known/agent-card.json`](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/.well-known/agent-card.json)
   - **In-Browser Execution:** Call `await window.openpdf.inspectPdf(pdfBytes)` or `await window.openpdf.run('compress-pdf', { file: pdfBytes, level: 'extreme' })`, invoke WebMCP tools (`navigator.modelContext` / `document.modelContext`), or deep-link via `?sample=1` / `?mode=agent` (see [`docs/AGENTIC_DESIGN.md`](docs/AGENTIC_DESIGN.md) and [`AGENTS.md`](AGENTS.md)).

### 3. Python CLI (`imgpdf` / `jpg2pdf` / `python main.py`)

Requires **Python 3.10+** (pinned to **Python 3.12** in `.python-version` and CI). Run directly in one command via `./start.sh cli ...` (or `uv run main.py ...` when `uv` is installed), or set up an editable `.venv` manually:

```bash
# One-command CLI execution from repo root (auto-creates .venv and installs -e . on first run)
./start.sh cli --help

# Or manual virtual environment setup (includes Pillow, pypdf, pymupdf, pillow-heif)
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
pip install -e .
```

Common CLI workflows (invocable via `imgpdf`, `jpg2pdf`, `python -m imgpdf`, or `python main.py`):

```bash
# Inspect available subcommands (`img2pdf`/`convert`, `pdf2img`, `merge`, `split`, `rotate`, `info`)
imgpdf --help

# Convert mixed images (including SVG, RGBA PNG, EXIF JPG, multi-page TIFF, HEIC) into an A4 PDF
imgpdf img2pdf ./scans/*.jpg ./diagrams/*.png ./logo.svg -o packet.pdf --page-size a4 --margin 10mm --sort natural

# Render PDF pages to 300 DPI PNG images
imgpdf pdf2img packet.pdf -o ./exported_pages/ --format png --dpi 300

# Merge PDFs (with inline page slices) and images, split page ranges, rotate, or inspect JSON metadata
imgpdf merge cover.png packet.pdf:1-2 appendix.pdf -o full-report.pdf
imgpdf split full-report.pdf --pages "1-3,5" -o summary.pdf
imgpdf rotate summary.pdf 90 --pages "2" -o summary-rotated.pdf
imgpdf info full-report.pdf --json
```

*(See [`docs/CLI.md`](docs/CLI.md) for the complete flag-by-flag CLI reference.)*

### 4. Local OpenPDF Web Development (`web/` or Repo Root)

Requires **Node.js 20+** (pinned to **Node.js 22** in `.nvmrc` / `.node-version` and CI). Run directly from the repository root (`npm start`, `npm run preview`, `npm test`, `npm run lint`), or inside `web/`:

```bash
# From repo root (1 command — auto-bootstraps web/node_modules when absent)
npm start

# Or directly inside web/ for full CI verification
cd web
npm ci

# Start local Vite dev server (VITE_BASE_PATH defaults to `/`)
npm run dev

# Run lint/typecheck, unit tests (Vitest), GitHub Pages subpath build, and Playwright E2E (Chromium + WebKit Mobile Safari)
npm run lint
npm test
VITE_BASE_PATH=/JPG-To-PDF-Converter/ npm run build
test ! -e dist/CNAME
npx playwright install --with-deps chromium webkit
VITE_BASE_PATH=/JPG-To-PDF-Converter/ CI=true npm run test:e2e
```

*(See [`docs/WEB_STUDIO.md`](docs/WEB_STUDIO.md) and [`docs/TESTING.md`](docs/TESTING.md) for component architecture and browser testing details. Offline PWA E2E tests strictly use Playwright's `context.setOffline(true)` and never modify host network settings.)*

---

## CI/CD & Automatic GitHub Pages Deployment

- **Continuous Integration ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)):** Runs on every push and pull request targeting `master` or `main`:
  1. **Python CLI & Docs Validation (`python-cli`, Python 3.12):** Executes `python scripts/validate_ci_and_docs.py -v`, `py_compile`, and the 72-test `pytest` suite.
  2. **OpenPDF Web Studio (`web-studio`, Node 22):** Executes `npm run typecheck`, `Vitest` unit/engine tests, `VITE_BASE_PATH=/JPG-To-PDF-Converter/ npm run build` (`test ! -e dist/CNAME`), and dual-engine Playwright E2E across **Desktop Chromium** and **Mobile Safari WebKit**.
- **Automatic Live Deployment ([`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml)):** Every merge to `master`/`main` (plus manual `workflow_dispatch`) automatically builds `web/dist` with `VITE_BASE_PATH=/JPG-To-PDF-Converter/` (18 pre-rendered HTML routes, `.nojekyll`, `sw.js`, `manifest.webmanifest`, `llms.txt`, `openapi.json`, `.well-known/**`, zero `CNAME`), publishes an orphan snapshot to [`gh-pages`](https://github.com/Bennyhwanggggg/JPG-To-PDF-Converter/tree/gh-pages), and deploys via OIDC `actions/deploy-pages@v4` directly to **[https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/)**.

---

## Repository Structure

```text
JPG-To-PDF-Converter/
├── AGENTS.md                            # Coding & browser agent guide and safety invariants
├── package.json                         # Zero-dependency root 1-command launcher (`npm start`, `npm run preview`, `npm test`)
├── start.sh                             # POSIX 1-command launcher (`./start.sh`, `./start.sh preview`, `./start.sh cli`)
├── Makefile                             # Root targets (`make dev`, `make preview`, `make build`, `make cli`, `make test`, `make lint`)
├── .nvmrc / .node-version / .python-version # Toolchain version pins (Node 22, Python 3.12)
├── main.py                              # Direct Python CLI entrypoint
├── pyproject.toml                       # PEP 621 package metadata, live URLs & `imgpdf`/`jpg2pdf` scripts
├── imgpdf/                              # Modular Python conversion & PDF operations package
│   ├── __init__.py                      # Public Python API exports
│   ├── __main__.py                      # `python -m imgpdf` entrypoint
│   ├── cli.py                           # CLI parser (`img2pdf`, `pdf2img`, `merge`, `split`, `rotate`, `info`)
│   ├── formats.py                       # Format detection, SVG reader & HEIF/AVIF plugin registration
│   ├── image_to_pdf.py                  # Multi-format Image -> PDF layout, EXIF & RGBA compositing
│   ├── pdf_to_image.py                  # High-DPI PDF -> Image rendering via PyMuPDF
│   ├── pdf_ops.py                       # Mixed PDF+Image merge, split/extract, rotate & `info --json`
│   └── utils.py                         # Natural sorting, range/margin/color parsing & `CliError` guards
├── web/                                 # OpenPDF Web Studio: 17 client-side PDF tools + offline PWA + SDK
├── scripts/
│   ├── run-web.mjs                      # Auto-bootstraps `web/node_modules` & forwards root `npm` scripts
│   └── validate_ci_and_docs.py          # Automated YAML workflow, live URL, 17-slug, SVG/Mermaid, PWA/SEO & link validator
├── docs/                                # Tech Stack, Architecture, Local Dev, Web Studio, CLI, PWA, Agentic, SEO, Mobile UX & QA specs
│   └── assets/                          # Self-contained architectural SVG diagrams (`tech-stack-layers.svg`, `client-pdf-pipeline.svg`, `testing-cicd-pipeline.svg`)
└── .github/workflows/
    ├── ci.yml                           # Multi-layer CI (Docs/YAML, Python CLI, OpenPDF Web + Chromium/WebKit E2E)
    └── deploy-pages.yml                 # Automatic GitHub Pages deployment to bennyhwanggggg.github.io/JPG-To-PDF-Converter/
```

---

## Documentation Index

- **[Live OpenPDF Web App](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/)** — Instant zero-upload access to all 17 browser PDF & image tools.
- **[Tech Stack & Runtime Architecture (`docs/TECH_STACK.md`)](docs/TECH_STACK.md)** — Complete high-level to deep-dive tech stack guide with custom SVG & Mermaid architecture diagrams, exact version constraints, and 17-tool engine mappings.
- **[One-Command Local Development (`docs/LOCAL_DEVELOPMENT.md`)](docs/LOCAL_DEVELOPMENT.md)** — Zero-dependency root launcher (`npm start`, `./start.sh`, `Makefile`), `prepreview` build guard, runtime pins, and zero-`.env` setup.
- **[Agent & Contributor Guide (`AGENTS.md`)](AGENTS.md)** — Repository overview, headless agent SDK/WebMCP entrypoints, hard safety rules, and verification commands.
- **[Web Studio UI & UX Architecture (`docs/WEB_STUDIO.md`)](docs/WEB_STUDIO.md)** — Calm zero-footer aesthetic, `OpenPDF / <Tool>` sticky glass header, WYSIWYG `Edit PDF` & `Sign PDF` studios, and live Service Worker sync.
- **[Offline PWA & Native App Architecture (`docs/PWA_OFFLINE.md`)](docs/PWA_OFFLINE.md)** — Build-time `sw.js` precache injection covering all 17 routes + `pdf.worker*.mjs`, immediate `skipWaiting()` updates, raster PNG icons, `manifest.webmanifest` `shortcuts` & OS `file_handlers` (`launchQueue`), and Safari install UX.
- **[Agent-First & `Is Agentic` Architecture (`docs/AGENTIC_DESIGN.md`)](docs/AGENTIC_DESIGN.md)** — Complete `Is Agentic` signal matrix, `llms.txt` / `llms-full.txt`, `openapi.json`, `agent-tools.json`, `.md` twins, `.well-known/` manifests, `window.openpdf` JS SDK, WebMCP, and `data-agent-*` DOM contract.
- **[Python CLI Reference (`docs/CLI.md`)](docs/CLI.md)** — Complete subcommand and flag reference for `imgpdf` / `jpg2pdf` (`img2pdf`, `pdf2img`, `merge`, `split`, `rotate`, `info --json`).
- **[SEO & Static Pre-Rendering Strategy (`docs/SEO_STRATEGY.md`)](docs/SEO_STRATEGY.md)** — Build-time `dist/<tool-slug>/index.html` pre-rendering (`HTTP 200 OK` across all 17 tools at `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/<tool-slug>/`), `sr-only` `[data-seo-prerender]` landmarks, Open Graph / Twitter Cards, `WebApplication` + `FAQPage` JSON-LD, `sitemap.xml`, and `robots.txt`.
- **[Mobile Safari & Responsive UX (`docs/MOBILE_UX.md`)](docs/MOBILE_UX.md)** — Deep-dive Mobile Safari & responsive specification (`100dvh`/`svh`, `safe-area-inset`, `>= 16px` zero-zoom inputs, Pointer-Event drag-and-drop, touch signature/camera/crop ergonomics, Undo/Redo, and `navigator.share({ files })`).
- **[Product Requirements (`docs/PRD.md`)](docs/PRD.md)** — OpenPDF brand guarantees, user personas, multi-format matrix, HEIC fallback policy, offline PWA installability, and requirements for all 17 client-side PDF tools.
- **[System Architecture (`docs/ARCHITECTURE.md`)](docs/ARCHITECTURE.md)** — Client-side browser engines (`pdf-lib`, `pdfjs-dist`, WYSIWYG PDF inspector/editor, camera filters, permanent bitmap redaction, pixel/text diffing), static route pre-rendering, Python `imgpdf/` package, and GitHub Pages pipeline.
- **[Competitive Research (`docs/COMPETITIVE_RESEARCH.md`)](docs/COMPETITIVE_RESEARCH.md)** — 17-tool feature, privacy, paywall, and mobile/desktop UX teardown of Smallpdf, iLovePDF, PDF24, Sejda, Adobe Acrobat Online, PDFCandy, and CLI ecosystems.
- **[Testing & QA Strategy (`docs/TESTING.md`)](docs/TESTING.md)** — 4-layer verification pyramid (`validate_ci_and_docs.py`, `pytest`, `Vitest`, dual-engine `Playwright` Chromium + WebKit Mobile Safari E2E, `context.setOffline(true)` offline PWA verification, and zero-upload network guards).
- **[Complete User Journeys (`docs/USER_JOURNEYS.md`)](docs/USER_JOURNEYS.md)** — Byte-verified end-to-end Playwright journeys (`web/e2e/user-journeys-complete.spec.ts`) across Hub, navigation, all 17 PDF tools, interactive WYSIWYG canvases, Mobile Safari (`390×844` & `320×568`), and `context.setOffline(true)` Offline PWA.
- **[Changelog (`docs/CHANGELOG.md`)](docs/CHANGELOG.md)** — Release history from `[1.0.0] - 2019-12-17` through **OpenPDF `[3.6.3]`**.
- **CI/CD & Validation:** [`.github/workflows/ci.yml`](.github/workflows/ci.yml) · [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml) · [`scripts/validate_ci_and_docs.py`](scripts/validate_ci_and_docs.py)
