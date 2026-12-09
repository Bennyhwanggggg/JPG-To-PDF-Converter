# System Architecture: OpenPDF 17-Tool Client-Side Suite, Pre-Renderer, CLI & CI/CD

> **Document Status:** Approved (OpenPDF v3.6 Architecture — 17 Browser Tools + Direct WYSIWYG Edit & Sign + 100% Offline PWA + Default GitHub Pages + Agentic SDK + Static Pre-Rendering + CLI)  
> **Brand & Live Web App:** **OpenPDF** ([https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/))  
> **Related Docs:** [Tech Stack (`TECH_STACK.md`)](./TECH_STACK.md) · [Local Development (`LOCAL_DEVELOPMENT.md`)](./LOCAL_DEVELOPMENT.md) · [Web Studio (`WEB_STUDIO.md`)](./WEB_STUDIO.md) · [Offline PWA (`PWA_OFFLINE.md`)](./PWA_OFFLINE.md) · [Agent-First Design (`AGENTIC_DESIGN.md`)](./AGENTIC_DESIGN.md) · [SEO Strategy (`SEO_STRATEGY.md`)](./SEO_STRATEGY.md) · [CLI Reference (`CLI.md`)](./CLI.md) · [Product Requirements (`PRD.md`)](./PRD.md) · [Competitive Research (`COMPETITIVE_RESEARCH.md`)](./COMPETITIVE_RESEARCH.md) · [Mobile & Responsive UX (`MOBILE_UX.md`)](./MOBILE_UX.md) · [Testing Strategy (`TESTING.md`)](./TESTING.md) · [Changelog (`CHANGELOG.md`)](./CHANGELOG.md)

---

## 1. High-Level System Overview

`JPG-To-PDF-Converter` v3.6 is architected as a **zero-backend monorepo** delivering two complementary local-execution surfaces governed by an automated GitHub Actions verification and zero-DNS/no-CNAME default GitHub Pages publishing pipeline:

1. **OpenPDF Static Web Suite & Offline PWA (`web/`):** A 100% client-side, installable Progressive Web App (Vite + React + TypeScript + Tailwind CSS + build-time Service Worker `sw.js` precacher + OS `file_handlers` `launchQueue` + `window.openpdf` JS SDK + WebMCP + post-build static route & Markdown twin pre-renderer) hosting **17 dedicated PDF tools** at `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/`. All processing executes locally in the user's browser (`pdf-lib`, `pdfjs-dist` Web Worker, HTML5 `<canvas>`, `MediaDevices.getUserMedia`, `jszip`) and works **100% offline** after first visit — **zero server uploads, zero sign-ups, zero ads, zero watermarks, unlimited files & pages, 100% free forever**.
2. **Python CLI & Library (`imgpdf/` + `main.py`):** Local command-line toolkit and importable Python package built on `Pillow`, `pypdf`, and `PyMuPDF` (`fitz`), with optional `pillow-heif` support.
3. **CI/CD, SEO Pre-Render & Validation Pipeline (`.github/workflows/` + `scripts/`):** Automated GitHub Actions workflows validating YAML workflows, documentation/SEO specs, Python CLI `pytest` suites, TypeScript/Vitest/Playwright (`chromium` + `webkit` Mobile Safari) checks, and 18-route pre-rendered GitHub Pages artifacts.

```mermaid
flowchart TB
    subgraph Repo["Repository: JPG-To-PDF-Converter"]
        direction TB
        CLI["Python CLI Surface<br/>main.py + imgpdf/"]
        WEB["OpenPDF Web Suite (17 Tools)<br/>web/ (Vite + React + TS + Static Pre-Renderer)"]
        DOCS["Specs & Validator<br/>docs/ + scripts/validate_ci_and_docs.py"]
        GH["GitHub Actions<br/>.github/workflows/ci.yml & deploy-pages.yml"]
    end

    subgraph LocalExec["Local OS Runtime (Developer / Automation)"]
        PILLOW["Pillow (+ optional pillow-heif)<br/>Raster Decode & Alpha Flatten"]
        PYPDF["pypdf<br/>Structural Merge / Split / Rotate"]
        FITZ["PyMuPDF (fitz)<br/>High-DPI PDF->Img, SVG & Stamping"]
    end

    subgraph BrowserExec["User Browser Sandbox (100% Client-Side · Zero Server Uploads)"]
        CANVAS["HTML5 Canvas + Camera + Image Decoders<br/>Enhancement Filters, BMP/TIFF/SVG, Pixel Diff"]
        PDFLIB["pdf-lib<br/>Merge, Split, Compress (Object Streams), Edit, Sign, Crop, Stamp"]
        PDFJS["pdfjs-dist (Bundled Web Worker)<br/>Thumbnails, Password Decrypt, Text/Regex Search, Rasterize"]
        JSZIP["JSZip<br/>Multi-File PDF/Image ZIP Packaging"]
    end

    CLI --> PILLOW
    CLI --> PYPDF
    CLI --> FITZ

    WEB --> GH
    GH -->|"VITE_BASE_PATH=/JPG-To-PDF-Converter/<br/>+ 18 HTML Routes + llms.txt + .well-known/ (no CNAME)"| PAGES["Default GitHub Pages CDN<br/>https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/"]
    PAGES -->|"Static HTML (200 OK) + .md Twins + JS/CSS/Worker<br/>+ sitemap.xml / robots.txt / agent-tools.json"| BrowserExec
```

### 1.1 Tech Stack at a Glance

> **Complete Deep-Dive Reference:** See **[Tech Stack & Runtime Architecture Guide (`docs/TECH_STACK.md`)](./TECH_STACK.md)** for exact dependency versions, runtime pins, custom SVG & Mermaid pipeline diagrams ([`./assets/tech-stack-layers.svg`](./assets/tech-stack-layers.svg), [`./assets/client-pdf-pipeline.svg`](./assets/client-pdf-pipeline.svg), [`./assets/testing-cicd-pipeline.svg`](./assets/testing-cicd-pipeline.svg)), and the full 17-tool vector vs. raster vs. hybrid decision matrix.

![OpenPDF Full-Stack Technology & Execution Architecture](./assets/tech-stack-layers.svg)

| Layer | Core Stack & Pins | Boundary & Role |
| :--- | :--- | :--- |
| **Web Studio UI & Build** | `React ^19.0.0`, `TypeScript ^5.7.3`, `Vite ^6.2.0`, `Tailwind CSS ^4.0.9`, `lucide-react ^0.475.0` (Node `22`) | Calm zero-footer SPA, 18 static HTML + `.md` routes, `< lg` safe-area docks & `>= lg` inspector |
| **Client PDF & Image Engines** | `pdf-lib ^1.17.1`, `pdfjs-dist ^4.10.38` (`pdf.worker`), `utif ^3.1.0`, `jszip ^3.10.1`, `<canvas>`, pure-TS codecs | 100% in-memory vector mutations, WYSIWYG edit/sign, local RC4/AES unlock, permanent bitmap redaction |
| **Offline PWA & Agent Surface** | `sw.js` (SHA-256 precache), `manifest.webmanifest`, `launchQueue`, `window.openpdf`, WebMCP, `llms.txt`, `openapi.json` | 100% offline execution, OS **Open With**, iOS Share Sheet, and 1-call headless agent invocation |
| **Python CLI & Library** | `Python >=3.10` (pin `3.12`), PEP 723 (`uv run main.py`), `Pillow >=10.3.0`, `pypdf >=4.2.0`, `PyMuPDF >=1.24,<2.0`, `pillow-heif >=0.16.0` | Stdlib-only fast CLI + non-destructive local `img2pdf`, `pdf2img`, `merge`, `split`, `rotate`, `info --json` |
| **DX, Quality & Hosting** | Root `run-web.mjs` / `start.sh` / `Makefile`, `pytest >=8.0`, `Vitest ^5.1.2`, `Playwright ^1.51.0` (`chromium` + `webkit`), GitHub Pages OIDC | 1-command startup, seeded PRNG fuzzing, 458-state mobile regression gate, and zero-`CNAME` static CDN |

---

## 2. Python CLI Architecture (`imgpdf/` & `main.py`)

### 2.1 Package & Entrypoint Layout

The Python codebase replaces the legacy procedural 2019 `main.py` script with a modular package `imgpdf/` while preserving `python main.py` convenience:

```text
JPG-To-PDF-Converter/
├── main.py                     # Thin CLI entrypoint delegating to imgpdf.cli.entrypoint()
├── requirements.txt            # Pure-wheel dependencies (Pillow, pypdf, pymupdf, pillow-heif, pytest)
├── pyproject.toml              # PEP 621 metadata, live URLs & console_scripts: `imgpdf` and `jpg2pdf`
└── imgpdf/
    ├── __init__.py             # Package version & high-level Python API exports
    ├── __main__.py             # `python -m imgpdf` runner
    ├── cli.py                  # argparse subcommands (`img2pdf`/`convert`, `pdf2img`, `merge`, `split`, `rotate`, `info`)
    ├── formats.py              # Extension registry, HEIF/AVIF opener registration & SVG/PDF detection
    ├── image_to_pdf.py         # Multi-format image decoding, EXIF transpose, RGBA->RGB compositing, page geometry & PDF output
    ├── pdf_to_image.py         # PyMuPDF-powered DPI rendering to PNG/JPG/WebP/TIFF/BMP/GIF/ICO/PPM/AVIF/HEIC
    ├── pdf_ops.py              # Mixed PDF+Image `merge` (with `:1-3` slices), `split`, `rotate`, and `info` (`--json`)
    └── utils.py                # Natural sort, 1-based page-range parser (`1-3,5,8`), margin/color parsers & `CliError` guards
```

- **Console Entrypoints:** Installing via `pip install -e .` registers both **`imgpdf`** and **`jpg2pdf`**, while **`python main.py ...`** and **`python -m imgpdf ...`** run directly from a checkout (see [`CLI.md`](./CLI.md)).
- **Library Split:** **`Pillow`** handles raster decoding, EXIF orientation, and `RGBA` compositing (extended by **`pillow-heif`** for `.heic`/`.heif`); **`PyMuPDF` (`fitz`)** handles high-DPI `PDF -> Image` rasterization, vector `SVG` rendering, and document inspection; **`pypdf`** handles lossless structural merge/split/rotate operations. All CLI operations strictly preserve input files untouched on disk.

---

## 3. Static Client-Side Web Studio Architecture (`web/` — OpenPDF v3.0)

### 3.1 Core Browser Runtime Stack

| Layer | Choice | Architectural Role in OpenPDF |
| :--- | :--- | :--- |
| **Build, Bundler & Pre-Renderer** | **Vite + TypeScript + Post-Build Static Pre-Render Script** | Bundles client code + local `?url` `pdf.worker.min.mjs`, and emits `dist/index.html` + 17 `dist/<tool-slug>/index.html` pages + `sitemap.xml`, `robots.txt`, and `manifest.webmanifest`. |
| **UI, Router & Calm Responsive Shell** | **React 19 + Tailwind CSS v4 (`100dvh` + Safe Areas)** | Clean path-based router (`/<tool-slug>/` on `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/`), single-line `OpenPDF / <Tool>` sticky glass header with searchable switcher, Light & Obsidian Dark themes, zero `<footer>` and zero visible `Agents` button clutter (`sr-only` `[data-seo-prerender]` for crawlers), Undo/Redo history store, Pointer-Event drag/draw/crop/signature handlers, `< lg` sticky bottom dock + slide-up bottom sheet, and `>= lg` persistent inspector ([`WEB_STUDIO.md`](./WEB_STUDIO.md), [`MOBILE_UX.md`](./MOBILE_UX.md)). |
| **PDF Synthesis & Structural Engine** | **`pdf-lib`** | Lossless `copyPages`, `useObjectStreams` compression, `CropBox`/`MediaBox` geometry updates, `/Rotate` mutations, vector shapes/text/ink flattening, signature/watermark/page-number stamping, metadata scrubbing, and Comparison Report PDF synthesis. |
| **PDF Parsing, Decryption & Raster Engine** | **`pdfjs-dist` (Bundled Web Worker)** | Off-main-thread PDF parsing, client-side owner/user password decryption (`unlock-pdf`), `page.getTextContent()` coordinate extraction (`redact-pdf` regex search & `compare-pdf` text diff), and high-DPI `<canvas>` rendering. |
| **Canvas, Camera & Codec Pipeline** | **HTML5 `<canvas>` + `getUserMedia` + TIFF/BMP Codecs** | Multi-format image normalization (`JPG`, `PNG`, `WebP`, `GIF`, `BMP`, `TIFF`, `SVG`, `AVIF`, `ICO`), client-side `.bmp` encoder (`pdf-to-jpg`), camera document filters (`Magic Color`, `Grayscale`, `B&W`), permanent redaction bitmap flattening, and RGBA pixel-diff overlays. |
| **Archive Packaging** | **`jszip`** | Bundles multi-page image exports (`pdf-to-jpg`) and multi-document splits (`split-pdf`) into a single `.zip` Blob without server round-trips. |
| **Offline PWA & OS Integration** | **Service Worker (`sw.js`) + `manifest.webmanifest` + `launchQueue`** | Build-time precache manifest covering `/`, all 17 `/<slug>/` routes, hashed `/assets/*.js` & `*.css`, and `pdf.worker*.mjs`; raster PNG icons (`180`/`192`/`512`/maskable); `standalone` windowing, 4 Dock/Home Screen `shortcuts`, and desktop `file_handlers` ([`PWA_OFFLINE.md`](./PWA_OFFLINE.md)). |

---

### 3.2 Client-Side Execution Architecture Across All 17 OpenPDF Tools

Every one of the 17 tools runs inside a deterministic, zero-egress browser pipeline:

| # | Tool (`<tool-slug>`) | Client-Side Engine & Data Flow | Key Correctness & Security Invariants |
| :-: | :--- | :--- | :--- |
| **1** | **Merge PDF** (`merge-pdf`) | Loads `ArrayBuffer`s into `pdf-lib` `PDFDocument.load()`, copies ordered page indices via `outDoc.copyPages(srcDoc, indices)` (and embeds interleaved images), saves `Uint8Array`. | Preserves original vector streams, hyperlinks/content, and exact page dimensions without re-rasterizing. |
| **2** | **Split PDF** (`split-pdf`) | Parses 1-based range tokens (`1-3, 5, 8-10`) or burst chunks; builds 1 `PDFDocument` (extract mode) or $N$ `PDFDocument`s packaged into `JSZip` (burst/chunk mode). | Rejects out-of-bounds/inverted ranges immediately before allocating output buffers. |
| **3** | **Organise PDF** (`organise-pdf`) | `pdfjs-dist` generates bounded thumbnails (`~360px` max edge); workspace store tracks `PageItem[]` (`sourceId`, `pageIndex`, `rotation`, `isBlank`) with 40-step Undo/Redo; `pdf-lib` materializes final page order. | Undo-safe `ObjectURL` ref-counting prevents broken thumbnails on `Undo` and frees blobs on eviction. |
| **4** | **JPG to PDF** (`jpg-to-pdf`) | Embeds `JPEG` streams directly (`embedJpg`) when un-composited; normalizes `PNG`, `WebP`, `GIF`, `BMP`, multi-IFD `TIFF`, isolated `SVG`, `AVIF`, `ICO` (+ Safari `HEIC`) via `<canvas>` onto `#FFFFFF` (or custom hex) and centers inside `A4`/`Letter`/`Legal`/`Fit` margins. | Strictly preserves aspect ratios (`contain`); `SVG` rasterizes via isolated `Blob` `<img>` (zero DOM `<script>` execution). |
| **5** | **PDF to JPG** (`pdf-to-jpg`) | `pdfjs-dist` renders selected pages at `dpi / 72` scale (clamped to `<= 16,777,216` px) onto `<canvas>`; exports **JPG** (`image/jpeg`), **PNG** (`image/png`), **WebP** (`image/webp`), or binary **24-bit BMP** (`image/bmp` DIB header + pixel buffer); bundles multi-page outputs via `JSZip`. | Resets `canvas.width = 0; canvas.height = 0` after each page so 50+ page 300-DPI exports never exhaust mobile RAM. |
| **6** | **Compress PDF** (`compress-pdf`) | **Lossless:** `pdf-lib` clean re-save with `{ useObjectStreams: true }`, stripping unused objects & XMP bloat. **Recommended / Extreme:** `pdfjs-dist` renders pages at target DPI (`~144` / `~96` DPI) -> `canvas.toBlob('image/jpeg', q)` (`0.72` / `0.50`) -> fresh `pdf-lib` doc with `useObjectStreams: true`. Computes `beforeBytes`, `afterBytes`, and `% saved`. | Never silently inflates file size: surfaces exact byte delta and lets user pick optimal preset before downloading. |
| **7** | **Unlock PDF** (`unlock-pdf`) | Opens encrypted bytes via `pdfjs-dist` `getDocument({ data, password })` in local Web Worker. For owner-locked PDFs, opens with empty password; for user-locked PDFs, decrypts locally using user-supplied password, renders/reconstructs clean unencrypted pages in a fresh `pdf-lib` document. | **Zero network calls:** passwords and decrypted streams exist solely in transient browser memory. |
| **8** | **PDF Scanner** (`pdf-scanner`) | Acquires live video via `navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } } })` + mobile `<input type="file" accept="image/*" capture="environment">`. Applies per-pixel `<canvas>` `ImageData` LUT/threshold filters (**Magic Color** contrast/white-point stretch, **Grayscale** $0.299R + 0.587G + 0.114B$, **B&W Document** adaptive/configurable threshold), then compiles into PDF via `pdf-lib`. | Stops all `MediaStreamTrack`s (`track.stop()`) immediately on unmount/close so camera LED turns off cleanly. |
| **9** | **Edit PDF** (`edit-pdf`) | Direct WYSIWYG inspector (`pdfPageInspector.ts` + `EditPdfStudio.tsx`) extracting existing PDF text blocks & embedded images alongside normalized (`[0..1]`) added text, freehand pen, highlighter, whiteout, shapes, region lift, and image stamps. Supports `sans`/`serif`/`mono` font families, weight (`400`/`600`/`700`), italic, `0.1pt` size control, ink color sampling, paragraph reflow with width handles, two-pass `source-mask` clean background masking, and a floating contextual pill toolbar, exported via `pdf-lib`. | Two-pass `source-mask` + normalized PDF point coordinates guarantee modified/moved text & images cleanly mask original glyphs with zero ghosting across mobile (`390px`) and desktop (`1280px`). |
| **10** | **Sign PDF** (`sign-pdf`) | Captures smooth `PointerEvent` strokes on `<canvas>` signature pad with automatic transparent bounding-box cropping (`exportCroppedSignatureCanvasDataUrl`) and 1-click page placement, renders typed cursive/serif glyphs onto transparent `<canvas>`, or decodes uploaded stamp image -> PNG bytes (`embedPng`), plus **Initials**, optional **Signer Name & Date** caption, and **Apply to all pages** flattened via `pdf-lib`. | Scopes `touch-action: none` to signature pad and draggable signature handles so iOS touch signing never scrolls the background page. |
| **11** | **Add Page Numbers** (`page-numbers`) | Computes anchor coordinates across **6 positions** (`top-left/center/right`, `bottom-left/center/right`), formats Arabic (`1`), Roman (`i` / `I`), or `Page X of N` strings respecting **skip cover page** and **start number**, and stamps embedded `StandardFonts` text via `pdf-lib`. | Accurately measures string width (`font.widthOfTextAtSize`) so centered and right-aligned numbers never clip margins. |
| **12** | **Add Watermark** (`watermark-pdf`) | Embeds custom text (`StandardFonts`) or logo image (`PNG`/`JPG`/`SVG`->`PNG`), applies `opacity`, `degrees(angle)`, and draws either at a **9-grid anchor** or nested loop **tiled mosaic** across target pages via `pdf-lib`. | Clips cleanly to page bounds with configurable opacity (`0.05–1.0`) so underlying text remains readable. |
| **13** | **Crop PDF** (`crop-pdf`) | Interactive normalized crop rectangle overlay + numeric `top/right/bottom/left` margin inputs; computes trimmed PDF box `[x, y, width, height]` in PDF points and calls `page.setCropBox(...)` & `page.setMediaBox(...)` across **all / even / odd / selected** pages. | Clamps minimum crop width/height (`>= 18 pt`) so invalid negative or zero-area boxes can never corrupt the PDF. |
| **14** | **Rotate PDF** (`rotate-pdf`) | Inspects page dimensions (`width` vs `height`) and page parity (`even` / `odd`); updates `(currentAngle + delta) % 360` via `page.setRotation(degrees(...))` in `pdf-lib` per page or in batch (**all / portrait / landscape / even / odd**). | 100% lossless dictionary update — zero image recompression. |
| **15** | **HTML to PDF** (`html-to-pdf`) | Sanitizes/renders pasted or uploaded HTML inside an isolated sandboxed container (`sandbox=""` iframe / sanitized offscreen DOM -> SVG `foreignObject` / `<canvas>` raster slices), paginates slices cleanly across multi-page `A4` / `Letter` dimensions, and embeds pages via `pdf-lib`. | Blocks active `<script>` execution and external resource exfiltration so untrusted HTML snippets are safe to preview and export. |
| **16** | **Redact PDF** (`redact-pdf`) | Combines manual normalized blackout boxes with **Search-and-Redact** literal/RegExp matching against `pdfjs-dist` `page.getTextContent()` (`transform` + `width`/`height` mapped to viewport bounds). On export, **rasterizes every redacted page onto `<canvas>`**, paints opaque blackout rects directly into the pixel buffer, embeds ONLY the flattened bitmap into a brand-new `pdf-lib` `PDFDocument`, and **clears all document metadata** (`setTitle('')`, `setAuthor('')`, `setSubject('')`, `setKeywords([])`, `setCreator('OpenPDF')`, `setProducer('OpenPDF')`). | **True irreversible redaction:** original text operators (`Tj`/`TJ`), hidden fonts, annotations, and metadata from redacted pages are physically absent from the output file. |
| **17** | **Compare PDF** (`compare-pdf`) | Opens Document A & B in `pdfjs-dist` in parallel: (1) renders matched page pairs to equal-scaled canvases and computes per-pixel `|dR| + |dG| + |dB| > threshold` diff mask + `%` changed pixels; (2) extracts `getTextContent()` strings per page and computes line/word additions & removals; (3) synthesizes a downloadable multi-page **Comparison Report PDF** via `pdf-lib`. | Handles unequal page counts gracefully (marking extra trailing pages in Doc A or Doc B as added/removed). |

---

### 3.3 Permanent Redaction Security Pipeline (`redact-pdf`)

Because redaction is security-critical, OpenPDF enforces a strict **Raster-Flatten + Fresh-Container** architecture rather than PDF overlay annotations:

```mermaid
sequenceDiagram
    participant User as User Browser
    participant PDFJS as pdfjs-dist Worker
    participant Canvas as Isolated Offscreen/DOM Canvas
    participant NewPDF as Fresh pdf-lib PDFDocument

    User->>PDFJS: Load sensitive.pdf (local ArrayBuffer)
    PDFJS-->>User: Render page previews + getTextContent() bounding boxes
    User->>User: Draw visual boxes + run Regex Search-and-Redact (e.g. /\b\d{3}-\d{2}-\d{4}\b/g)
    User->>PDFJS: Trigger Redact & Export (high-DPI page render)
    PDFJS->>Canvas: Paint page pixels onto Canvas
    Canvas->>Canvas: Paint solid opaque #000000 rects over all redaction coordinates
    Canvas-->>NewPDF: Export flat PNG/JPEG bitmap ONLY (zero text streams!)
    NewPDF->>NewPDF: Scrub Title, Author, Subject, Keywords, Producer & XMP metadata
    NewPDF-->>User: Download redacted.pdf (0 recoverable underlying characters)
```

---

### 3.4 Static Route Pre-Rendering & SEO Build Pipeline

As specified in [`SEO_STRATEGY.md`](./SEO_STRATEGY.md), OpenPDF eliminates the GitHub Pages SPA `404.html` indexing failure by pre-rendering static HTML entrypoints during `npm run build`:

1. **Single Source of Truth Tool Registry (`web/src/data/tools.ts` / SEO config):** Defines every one of the 17 tool slugs (`merge-pdf` through `compare-pdf`), human titles, meta descriptions, `<h1>` headings, step-by-step instructions, tool-specific FAQs, and Schema.org `WebApplication` + `FAQPage` metadata.
2. **Post-Build Pre-Render Step:** Immediately after `vite build` emits hashed bundles under `VITE_BASE_PATH=/JPG-To-PDF-Converter/` for `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/` (with zero `CNAME` required), a Node build script generates:
   - `web/dist/index.html` (OpenPDF All-Tools Hub) and `web/dist/.nojekyll` (ensuring zero `dist/CNAME`)
   - `web/dist/<tool-slug>/index.html` for **all 17 tools** (each returning **HTTP `200 OK`** on GitHub Pages with unique `<title>`, `<meta name="description">`, `<link rel="canonical">`, `og:*`, `twitter:*`, JSON-LD `WebApplication` `price: "0"` + `FAQPage`, and crawlable semantic `<header>`, `<nav>`, `<main>`, `<h1>`, `<section>`, `<details>` FAQs, and `<a href>` All-Tools links)
   - `web/dist/llms.txt`, `web/dist/llms-full.txt`, `web/dist/index.md` + 17 `web/dist/<tool-slug>.md` Markdown twins, `web/dist/.well-known/**` manifests, and `web/dist/agent-tools.json` (see [`AGENTIC_DESIGN.md`](./AGENTIC_DESIGN.md))
   - `web/dist/sitemap.xml` (canonical `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/` URLs with `<lastmod>`), `web/dist/robots.txt`, `web/dist/manifest.webmanifest` (`display: "standalone"`, raster PNG icons, `shortcuts`, `file_handlers`), `web/dist/.nojekyll`, and `web/dist/404.html` (fallback for unknown URLs only)
   - `web/dist/sw.js` injected with deterministic content-hashed `CACHE_NAME = "openpdf-v3.3-<shortHash>"` and `PRECACHE_URLS` covering `/`, all 17 `/<tool-slug>/` routes, hashed `/assets/*.js` & `*.css`, and `pdf.worker*.mjs` so all 17 tools operate 100% offline (see [`PWA_OFFLINE.md`](./PWA_OFFLINE.md)).

---

## 4. CI/CD & GitHub Pages Hosting Pipeline

### 4.1 Dual-Branch & Staged-Merge Compatibility

All workflows trigger on both **`master` and `main`**, use **zero job-level `hashFiles()` expressions**, and guard optional directories (`tests/`, `web/package.json`) at step level so parallel PRs validate and merge cleanly.

### 4.2 Continuous Integration (`.github/workflows/ci.yml`)

| Job | Runner & Runtime | Executed Verification Gates |
| :--- | :--- | :--- |
| **`python-cli`** | `ubuntu-latest`, Python `3.12` (`cache: 'pip'` on `requirements.txt`) | 1. Runs `python scripts/validate_ci_and_docs.py -v` (enforcing workflow YAML schema, dual-mode Pages permissions & workflow guards, `AGENTIC_DESIGN.md`, `SEO_STRATEGY.md` & `MOBILE_UX.md` specs, OpenPDF brand + all 17 tool slugs, `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/` canonicals, and Markdown link resolution).<br/>2. Compiles `python -m py_compile main.py` (plus `imgpdf/` when present).<br/>3. Runs `pytest -v` whenever `tests/` exists. |
| **`web-studio`** | `ubuntu-latest`, Node `22` | When `web/package.json` is present:<br/>1. `npm ci`<br/>2. `npm run typecheck`<br/>3. `npm test` (Vitest unit, 17-tool engine, `window.openpdf` SDK & SEO pre-render assertions)<br/>4. `VITE_BASE_PATH=/JPG-To-PDF-Converter/ npm run build && test ! -e dist/CNAME`<br/>5. `npx playwright install --with-deps chromium webkit` + `VITE_BASE_PATH=/JPG-To-PDF-Converter/ CI=true npm run test:e2e` (Desktop Chromium + Mobile Safari WebKit). |

### 4.3 Automatic Live Deployment to GitHub Pages (`.github/workflows/deploy-pages.yml`)

- **Live Production Site:** [https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/) (`has_pages: true`, `build_type: "workflow"`, HTTPS enforced, zero `CNAME`).
- **Triggers & Permissions:** Runs automatically on every `push` to `branches: [master, main]` and manual `workflow_dispatch` with `permissions: contents: write, pages: write, id-token: write`.
- **Step A — Unconditional `gh-pages` Branch Publishing (`contents: write`):** Builds `web/dist` strictly with `VITE_BASE_PATH=/JPG-To-PDF-Converter/` for `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/` with zero `CNAME` or DNS needed (preserving `index.html`, all 17 pre-rendered `dist/<tool-slug>/index.html` directories, `.nojekyll`, `.well-known/**`, `llms.txt`, `llms-full.txt`, `openapi.json`, `agent-tools.json`, `sitemap.xml`, `robots.txt`, `manifest.webmanifest`, `sw.js`, and `404.html`), verifies `test -f web/dist/index.html && test -f web/dist/.nojekyll && test ! -e web/dist/CNAME`, and force-pushes `web/dist` as a clean orphan commit to `refs/heads/gh-pages` via `GITHUB_TOKEN` (`rm -rf web/dist/.git` afterward).
- **Step B — GitHub Actions Pages OIDC Deployment (`build_type == "workflow"`):** Queries `gh api "repos/${GITHUB_REPOSITORY}/pages" --jq '.build_type'` (with `"none"` fallback if `has_pages` were ever disabled) and runs `actions/configure-pages@v5`, `actions/upload-pages-artifact@v3`, and `actions/deploy-pages@v4` whenever `build_type == "workflow"`, publishing directly to `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/` without `HttpError: Resource not accessible by integration`.
