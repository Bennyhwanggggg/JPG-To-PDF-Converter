# System Architecture: CLI Engine, Static Web Studio & CI/CD

> **Document Status:** Approved (v2.1 Architecture — Mobile Safari & WebKit CI)  
> **Related Docs:** [Competitive Research (`COMPETITIVE_RESEARCH.md`)](./COMPETITIVE_RESEARCH.md) · [Mobile & Responsive UX (`MOBILE_UX.md`)](./MOBILE_UX.md) · [Product Requirements (`PRD.md`)](./PRD.md) · [Testing Strategy (`TESTING.md`)](./TESTING.md) · [Changelog (`CHANGELOG.md`)](./CHANGELOG.md)

---

## 1. High-Level System Overview

`JPG-To-PDF-Converter` v2.0 is architected as a **monorepo with two independent, zero-backend execution surfaces** governed by a unified GitHub Actions quality and deployment pipeline:

1. **Python CLI & Library (`imgpdf/` + `main.py`):** Local command-line toolkit and importable Python package built on `Pillow`, `pypdf`, and `PyMuPDF` (`fitz`), with optional `pillow-heif` support.
2. **Client-Side Web Studio (`web/`):** Static single-page application (Vite + React + TypeScript + Tailwind CSS) powered by `pdf-lib`, `pdfjs-dist`, HTML5 Canvas, and `jszip`, deployed to GitHub Pages at `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/`.
3. **CI/CD & Validation Pipeline (`.github/workflows/` + `scripts/`):** Automated GitHub Actions workflows verifying workflow/doc integrity, Python CLI compilation and `pytest` suites, TypeScript/Vitest/Playwright Web Studio checks, and zero-downtime GitHub Pages publishing.

```mermaid
flowchart TB
    subgraph Repo["Repository: JPG-To-PDF-Converter"]
        direction TB
        CLI["Python CLI Surface<br/>main.py + imgpdf/"]
        WEB["Static Web Studio<br/>web/ (Vite + React + TS)"]
        DOCS["Specification & Verification<br/>docs/ + scripts/validate_ci_and_docs.py"]
        GH["GitHub Actions<br/>.github/workflows/ci.yml & deploy-pages.yml"]
    end

    subgraph LocalExec["Local OS Runtime (Developer / Automation)"]
        PILLOW["Pillow (+ optional pillow-heif)<br/>Raster Decode & Alpha Flatten"]
        PYPDF["pypdf<br/>Structural Merge / Split / Rotate"]
        FITZ["PyMuPDF (fitz)<br/>High-DPI PDF->Img, SVG & Stamping"]
    end

    subgraph BrowserExec["User Browser Sandbox (100% Client-Side)"]
        CANVAS["HTML5 Canvas / Image Decoders<br/>JPG, PNG, WebP, GIF, BMP, TIFF, SVG, AVIF, ICO"]
        PDFLIB["pdf-lib<br/>PDF Synthesis, Page Organize, Rotate & Stamp"]
        PDFJS["pdfjs-dist (Web Worker)<br/>Thumbnails & High-DPI PDF->Image"]
        JSZIP["JSZip<br/>Multi-File ZIP Export"]
    end

    CLI --> PILLOW
    CLI --> PYPDF
    CLI --> FITZ

    GH -->|"VITE_BASE_PATH=/JPG-To-PDF-Converter/"| PAGES["GitHub Pages CDN<br/>bennyhwanggggg.github.io/JPG-To-PDF-Converter/"]
    WEB --> GH
    PAGES -->|"Static HTML/JS/CSS/Worker Assets Only"| BrowserExec
```

---

## 2. Python CLI Architecture (`imgpdf/` & `main.py`)

### 2.1 Package & Entrypoint Layout

The Python codebase replaces the legacy procedural 2019 `main.py` script with a clean, modular package `imgpdf/` while preserving `python main.py` convenience:

```text
JPG-To-PDF-Converter/
├── main.py                     # Thin CLI entrypoint delegating to imgpdf.cli.main()
├── requirements.txt            # Runtime dependencies (Pillow, pypdf, pymupdf, natsort)
├── pyproject.toml              # Package metadata & console_scripts: `imgpdf` and `jpg2pdf`
└── imgpdf/
    ├── __init__.py             # Package version & high-level Python API exports
    ├── cli.py                  # argparse subcommands (`img2pdf`/`convert`, `pdf2img`, `merge`, `split`, `rotate`, `stamp`/`watermark`, `info`)
    ├── image_to_pdf.py         # Multi-format image decoding, EXIF transpose, RGBA->RGB compositing, page geometry & PDF output
    ├── pdf_to_image.py         # PyMuPDF-powered DPI rendering to PNG/JPG/WebP/TIFF/BMP/GIF/ICO/AVIF + optional ZIP packaging
    ├── pdf_ops.py              # Structural PDF merge, range split/extract, rotation, page numbering & text watermarks
    └── utils.py                # Natural sort, 1-based page-range parser (`1-3,5,8`), format sniffing & non-destructive path guards
```

- **Console Entrypoints:** Installing via `pip install -e .` registers both **`imgpdf`** (canonical multi-format CLI) and **`jpg2pdf`** (alias honoring the original project name), while **`python main.py ...`** works directly from a git checkout without editable installation.

### 2.2 Library Responsibility Split

| Library | Responsibility in `imgpdf/` | Why Chosen |
| :--- | :--- | :--- |
| **`Pillow` (`PIL`)** | Raster image decoding (`JPG`, `PNG`, `WebP`, `GIF`, `BMP`, multi-page `TIFF`, `ICO`, `AVIF`), `ImageOps.exif_transpose` for camera rotation tags, and `RGBA`/`P` alpha-channel compositing onto configurable background RGB color. | Universal Python imaging standard; clean in-memory manipulation without touching source files on disk. |
| **`pillow-heif` *(optional)*** | Registers HEIF/HEIC opener with Pillow when installed locally (`try: import pillow_heif`). | Keeps core install lightweight and cross-platform while enabling `.heic`/`.heif` when needed, with clear CLI install hints if absent. |
| **`PyMuPDF` (`fitz`)** | High-speed `PDF -> Image` rasterization at arbitrary DPI (`matrix = fitz.Matrix(dpi/72, dpi/72)`), native vector `SVG` rendering (`fitz.open("svg", ...)`), and vector text overlays for page numbers and rotated diagonal watermarks. | Self-contained wheels across Linux/macOS/Windows; no external Ghostscript or Poppler OS binary installation required. |
| **`pypdf`** | Pure-Python structural PDF operations: lossless `PdfWriter` merging, page-range extraction/splitting, orthogonal `/Rotate` mutations (`90`, `180`, `270`), and document metadata/page-count inspection. | Zero re-encoding degradation on structural PDF page shuffling. |

### 2.3 CLI Data Flow & Non-Destructive Invariant

```mermaid
sequenceDiagram
    participant User as CLI User / Script
    participant CLI as imgpdf/cli.py
    participant Utils as imgpdf/utils.py
    participant ImgMod as imgpdf/image_to_pdf.py
    participant PdfOps as imgpdf/pdf_ops.py

    User->>CLI: imgpdf img2pdf ./scans/*.png -o packet.pdf --page-size a4 --margin 10 --page-numbers
    CLI->>Utils: Expand paths, natural-sort filenames, validate output != inputs
    Utils-->>CLI: Ordered read-only Path list
    CLI->>ImgMod: Decode frames (Pillow / PyMuPDF for SVG), apply EXIF transpose in RAM
    ImgMod->>ImgMod: Flatten RGBA onto #FFFFFF, compute A4 fit box preserving aspect ratio
    ImgMod-->>CLI: Synthesized in-memory / temp PDF bytes
    CLI->>PdfOps: Stamp vector page numbers ("Page 1 of N") if requested
    PdfOps-->>User: Write packet.pdf atomically (0 source files modified)
```

---

## 3. Static Client-Side Web Studio Architecture (`web/`)

### 3.1 Technology Stack

| Layer | Choice | Architectural Rationale |
| :--- | :--- | :--- |
| **Build & Bundler** | **Vite + TypeScript** | Fast HMR, explicit Vite `?url` Web Worker asset bundling (`pdf.worker.min.mjs?url`), and clean `base` path injection via `VITE_BASE_PATH`. |
| **UI & Responsive Shell** | **React + Tailwind CSS (`100dvh` + Safe Areas)** | Declarative Undo/Redo workspace store, Pointer-Event touch drag-and-drop (`touch-action: none` handles), `< lg` sticky bottom dock + slide-up bottom sheet, and `>= lg` persistent inspector (see [`MOBILE_UX.md`](./MOBILE_UX.md)). |
| **PDF Assembly & Stamping** | **`pdf-lib`** | Pure TypeScript/JS engine capable of creating PDFs, copying pages across existing PDFs (`copyPages`), embedding PNG/JPEG streams, rotating pages, and drawing rotated/translucent text watermarks & page numbers entirely in-browser. |
| **PDF Rendering Engine** | **`pdfjs-dist`** | Mozilla PDF.js running via local bundled worker to render crisp PDF page thumbnails for the Organize grid and high-DPI `<canvas>` bitmaps for `PDF -> Image` export. |
| **Image Format Normalization** | **Browser `createImageBitmap` / `<canvas>` + Format Decoders (e.g., TIFF decoder)** | Because `pdf-lib` natively embeds JPEG and PNG streams, `JPG` bytes can be embedded directly (fast path!) while `PNG` (with optional background flatten), `WebP`, `GIF`, `BMP`, `SVG`, `AVIF`, `ICO`, and `TIFF` are normalized via `<canvas>` / pure-JS TIFF frame decoding into lossless PNG (or user-configured JPEG) buffers. |
| **Archive Packaging** | **`jszip`** | Bundles multi-page `PDF -> Image` exports or multi-file `Split PDF` outputs into a single `.zip` Blob download without server zipping. |

### 3.2 Client-Side Data Flow

```mermaid
flowchart LR
    DROP["User File Drop / Picker<br/>(Images + PDFs)"] --> DETECT{"MIME / Magic Byte<br/>Sniffer"}

    DETECT -->|"JPG / PNG / WebP / GIF / BMP / SVG / AVIF / ICO"| IMG_DEC["Canvas / Image Decoder<br/>(+ RGBA Background Composite)"]
    DETECT -->|"Single or Multi-Page TIFF"| TIFF_DEC["Client-Side TIFF Frame Decoder<br/>-> Canvas per IFD Frame"]
    DETECT -->|"PDF Document"| PDF_DEC["pdfjs-dist Thumbnail Renderer<br/>+ Raw ArrayBuffer Retained"]
    DETECT -->|"Unsupported HEIC / Corrupt File"| ERR_UI["Actionable Error Banner<br/>(Never Crashes Batch; Suggests CLI pillow-heif for HEIC)"]

    IMG_DEC --> STORE["Workspace Page Store<br/>Ordered PageItem[]<br/>(id, sourceRef, pageIndex, rotation, thumbUrl)"]
    TIFF_DEC --> STORE
    PDF_DEC --> STORE

    STORE --> GRID["Interactive Organize Grid<br/>Drag-and-Drop Reorder · Rotate 90° · Delete · Range Filter"]

    GRID -->|"Export as PDF"| PDFLIB_OUT["pdf-lib Synthesizer<br/>Layout (A4/Letter/Fit) + Margins + Rotate + Watermark + Page #"]
    GRID -->|"Export PDF -> Images"| RASTER_OUT["pdfjs-dist High-DPI Render (72/150/300 DPI)<br/>canvas.toBlob(png/jpeg/webp)"]

    PDFLIB_OUT --> DL_PDF["Web Share API (`navigator.share({ files })`)<br/>or Delayed-Revoke Blob Download (.pdf / .zip)"]
    RASTER_OUT --> JSZIP_OUT["Single Image or JSZip (.zip)"] --> DL_PDF
```

### 3.3 Mobile Safari, Undo/Redo, Canvas & Security Guardrails

1. **Two-Tier Resolution & WebKit `16.7 MP` Canvas Ceiling:**
   - Rendering 50 full-resolution 4000×3000px canvases simultaneously in the DOM would consume gigabytes of GPU/tab memory — and Mobile Safari enforces a hard `16,777,216`-pixel (`4096 × 4096`) maximum area per `<canvas>`.
   - On file ingestion, the Web Studio generates lightweight downscaled preview thumbnails (`max ~320–400px` edge) stored as `blob:` URLs (`URL.createObjectURL`) while holding only the compact compressed `File` / `ArrayBuffer` reference.
   - Full-resolution decoding (`150`/`300` DPI canvas rendering or `pdf-lib` page embedding) clamps canvas dimensions safely under `16.7 MP` and executes **sequentially page-by-page during export**, immediately releasing intermediate canvas dimensions (`canvas.width = 0; canvas.height = 0`) for garbage collection.
2. **Undo-Safe `ObjectURL` Lifecycle Hygiene:**
   - Workspace mutations (reorder, rotate, delete, duplicate, clear) push lightweight `PageItem[]` snapshots onto a bounded **Undo / Redo history stack** (`Cmd/Ctrl+Z`, `Cmd/Ctrl+Shift+Z`, and non-blocking delete **Undo toast**).
   - Source assets (`thumbUrl`, `previewUrl`, `pdfDoc`) are retained while referenced by any reachable `past`, `present`, or `future` snapshot so clicking **Undo** restores thumbnails instantaneously without dead `blob:` URLs, and are explicitly revoked (`URL.revokeObjectURL` + `pdfDoc.destroy()`) once evicted from all history branches or upon session reset.
3. **Mobile Safari UX & Web Share API (`navigator.share({ files })`):**
   - Uses `viewport-fit=cover`, `100dvh`/`svh` shells, `env(safe-area-inset-*)` padding, `>= 16px` mobile form inputs (preventing WebKit focus auto-zoom), `>= 44×44px` touch targets, Pointer-Event drag handles (`touch-action: none` scoped to `[data-drag-handle]`), a swipeable `100dvh` page preview modal, and native `navigator.canShare` / `navigator.share({ files })` ("Save to Files" / AirDrop) alongside delayed-revocation `<a download>` links (full spec in [`MOBILE_UX.md`](./MOBILE_UX.md)).
4. **SVG Sanitization & Intrinsic Sizing:**
   - `SVG` inputs are rendered via an isolated `<img>` / `Blob('image/svg+xml')` onto an HTML5 `<canvas>` (rather than injecting raw `<svg>` markup into the live DOM), preventing embedded `<script>` execution (XSS) while accurately rasterizing vector paths at target print DPI.
5. **Zero-Egress Guarantee:**
   - All JS chunks, CSS, fonts, and the `pdfjs-dist` worker script are bundled into `web/dist/` at build time — zero CDN script fetches or API uploads occur at runtime.

---

## 4. CI/CD & GitHub Pages Hosting Pipeline

### 4.1 Branch & Staged-Merge Compatibility

Because the repository's historical default branch is `master` while contributors and future migrations may also target `main`, **all workflows trigger on both `master` and `main`**.

Furthermore, because v2.0 is developed across parallel feature PRs (`docs + CI/CD`, `Python CLI`, and `Web Studio`), both workflows are engineered for **graceful staged integration**:
- **Zero job-level `hashFiles()` expressions** (which are invalid/unsupported in GitHub Actions job-level `if:` contexts prior to checkout).
- Step-level repository existence checks (`[ -d "tests" ]`, `[ -f "web/package.json" ]`) ensure CI and Pages deployment pass cleanly at every merge milestone and automatically activate deeper test/build stages the moment sibling PRs land.

### 4.2 Continuous Integration (`.github/workflows/ci.yml`)

| Job | Runner & Runtime | Executed Verification Gates |
| :--- | :--- | :--- |
| **`python-cli`** | `ubuntu-latest`, Python `3.12` (`cache: 'pip'` on `requirements.txt`) | 1. Installs `requirements.txt`, `pytest`, and `pyyaml`.<br/>2. Runs `python scripts/validate_ci_and_docs.py -v` (enforcing workflow YAML schema, Pages permissions/enablement, Markdown link integrity, and doc structure).<br/>3. Compiles `python -m py_compile main.py` (plus `imgpdf/` when present).<br/>4. Runs `pytest -v` whenever `tests/` exists. |
| **`web-studio`** | `ubuntu-latest`, Node `22` | When `web/package.json` is present:<br/>1. `npm ci`<br/>2. `npm run typecheck`<br/>3. `npm test` (Vitest unit/component suite)<br/>4. `VITE_BASE_PATH=/JPG-To-PDF-Converter/ npm run build`<br/>5. `npx playwright install --with-deps chromium webkit` + `CI=true npm run test:e2e` (verifying both Desktop Chromium and Mobile Safari WebKit when `test:e2e` is configured). |

### 4.3 Continuous Deployment to GitHub Pages (`.github/workflows/deploy-pages.yml`)

```mermaid
sequenceDiagram
    participant Git as Push to master/main (or workflow_dispatch)
    participant Build as Job: build (ubuntu-latest)
    participant PagesAPI as actions/configure-pages@v5 (enablement: true)
    participant Artifact as actions/upload-pages-artifact@v3
    participant Deploy as Job: deploy (actions/deploy-pages@v4)

    Git->>Build: Trigger workflow (concurrency group: "pages")
    Build->>PagesAPI: Auto-enable GitHub Pages if has_pages == false
    alt web/package.json exists
        Build->>Build: npm ci && VITE_BASE_PATH=/JPG-To-PDF-Converter/ npm run build
        Build->>Build: Copy web/dist/index.html -> web/dist/404.html + .nojekyll
    else Pre-Web-Studio merge fallback
        Build->>Build: Render semantic HTML landing page from README.md -> web/dist/index.html & 404.html
    end
    Build->>Artifact: Upload web/dist tarball
    Artifact-->>Deploy: Pass pages artifact
    Deploy->>Deploy: Publish via OIDC (id-token: write, pages: write)
```

- **First-Deploy Auto-Enablement:** `actions/configure-pages@v5` is configured with `enablement: true` so the repository automatically provisions GitHub Pages via GitHub Actions on first merge without manual Settings clicks.
- **Base Path & SPA Fallback:** Passing `VITE_BASE_PATH=/JPG-To-PDF-Converter/` prefixes all Vite asset URLs correctly under `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/`, and duplicating `index.html` to `404.html` prevents 404 errors on deep links or client refreshes.
