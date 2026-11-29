# Product Requirements Document (PRD): Image & PDF Converter Suite v2.1

> **Document Status:** Approved (v2.1 Specification — Mobile & Desktop UX Overhaul)  
> **Repository:** `Bennyhwanggggg/JPG-To-PDF-Converter`  
> **Live Web Studio Target:** `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/`  
> **Related Docs:** [Competitive Research (`COMPETITIVE_RESEARCH.md`)](./COMPETITIVE_RESEARCH.md) · [Mobile & Responsive UX (`MOBILE_UX.md`)](./MOBILE_UX.md) · [Architecture (`ARCHITECTURE.md`)](./ARCHITECTURE.md) · [Testing Strategy (`TESTING.md`)](./TESTING.md) · [Changelog (`CHANGELOG.md`)](./CHANGELOG.md)

---

## 1. Product Vision & Objectives

### 1.1 Vision Statement
Transform `JPG-To-PDF-Converter` from a single-purpose 2019 local `.jpg` script into a **privacy-first, dual-surface open-source document conversion and page-organization suite** — pairing a **100% client-side Static Web Studio** on GitHub Pages with a **non-destructive, scriptable Python CLI (`imgpdf` / `jpg2pdf`)**.

### 1.2 Core Product Principles
1. **Zero-Upload Privacy by Architecture:** In the Web Studio, user files are read, decoded, arranged, stamped, and exported strictly inside browser memory (`ArrayBuffer`, HTML5 Canvas, WebAssembly/JS). Zero document bytes are transmitted over the network.
2. **Non-Destructive Local Execution:** Neither the CLI nor the Web Studio ever mutates, deletes, or overwrites source files in place unless the user explicitly targets an output path.
3. **Unified Page-Level Workspace:** Users can combine multi-format images *and* existing multi-page PDFs in one session, reorder individual pages visually, rotate sideways scans, remove unwanted pages, and stamp page numbers or watermarks in a single pass.
4. **Zero Artificial Paywalls or Task Caps:** Unlimited batch size (bounded only by device RAM), zero hourly task throttles, zero sign-up walls, and zero watermarks unless explicitly added by the user.

---

## 2. Target User Personas

| Persona | Typical Context & Pain Point | Primary Surface | Key Success Metric |
| :--- | :--- | :--- | :--- |
| **1. Privacy-Conscious Everyday & Mobile User ("Alex")** | Photographing IDs, tax receipts, signed leases, and police checks on an iPhone (`Mobile Safari`) or desktop browser into a clean A4 PDF. Refuses to upload sensitive scans to unknown cloud servers or install paywalled mobile apps. | **Web Studio** (Mobile Safari & Desktop) | Selects photos/PDFs from Camera Roll or desktop, reorders via touch drag handles, checks orientation in full-screen preview, and saves via native iOS **Share / Save to Files** or download in < 15 seconds with zero network uploads. |
| **2. Designer / Knowledge Worker ("Sam")** | Exporting slide decks or design PDFs to crisp `PNG`/`WebP` assets, or packaging mixed `SVG`, `WebP`, `AVIF`, and `PNG` mockups into a numbered review deck with a `DRAFT` watermark. | **Web Studio** & **CLI** | Preserves transparency (clean background fill), aspect ratios, and 150–300 DPI sharpness; downloads multi-page image exports as a single `.zip`. |
| **3. Developer / Automation Engineer ("Jordan")** | Batch-converting folders of scanned receipts, `TIFF` faxes, or CI visual-regression screenshots into PDFs, or splitting/merging PDFs inside shell scripts. | **Python CLI** (`imgpdf` / `jpg2pdf` / `python main.py`) | Deterministic exit codes, glob/directory input support, natural filename sorting (`page2.jpg` before `page10.jpg`), and scriptable flags. |

---

## 3. Supported Format Matrix

### 3.1 Core Guaranteed Formats (CLI & Web Studio Parity)

Both the Python CLI and the Static Web Studio support bidirectional conversion across **9 core image formats** and **PDF**:

| Format | Extensions | MIME Types | Image -> PDF Support | PDF -> Image Support | Format-Specific Handling Requirements |
| :--- | :--- | :--- | :---: | :---: | :--- |
| **JPEG** | `.jpg`, `.jpeg` | `image/jpeg` | Yes (CLI + Web) | Yes (CLI + Web) | Respect EXIF orientation tags; direct/fast embedding where applicable; configurable export quality (`1–100`). |
| **PNG** | `.png` | `image/png` | Yes (CLI + Web) | Yes (CLI + Web) | Lossless; composite `RGBA` / `LA` / palette transparency cleanly onto configurable background color (default `#FFFFFF`). |
| **WebP** | `.webp` | `image/webp` | Yes (CLI + Web) | Yes (CLI + Web) | Decode lossy/lossless + alpha WebP; support high-efficiency WebP export from PDF pages. |
| **GIF** | `.gif` | `image/gif` | Yes (CLI + Web) | Yes (CLI) / PNG-WebP-JPG (Web) | Support static GIFs and multi-frame animated GIFs (first frame or expand frames option in CLI). |
| **BMP** | `.bmp` | `image/bmp` | Yes (CLI + Web) | Yes (CLI) | Uncompressed Windows/OS2 bitmap decoding normalized cleanly for PDF embedding. |
| **TIFF** | `.tif`, `.tiff` | `image/tiff` | Yes (CLI + Web) | Yes (CLI) | Support single-page and multi-page TIFF documents (each TIFF directory/frame becomes a PDF page). |
| **SVG** | `.svg` | `image/svg+xml` | Yes (CLI + Web) | — | Render vector graphics at crisp high resolution respecting `viewBox` / intrinsic dimensions before embedding. |
| **AVIF** | `.avif` | `image/avif` | Yes (CLI + Web) | Yes (CLI, codec-aware) | Modern AV1 still-image decoding with alpha compositing. |
| **ICO** | `.ico` | `image/x-icon`, `image/vnd.microsoft.icon` | Yes (CLI + Web) | Yes (CLI) | Select highest-resolution embedded icon directory entry and composite alpha cleanly. |
| **PDF** | `.pdf` | `application/pdf` | Yes (Merge/Organize) | Source Format | Ingest single- and multi-page PDFs for merging, splitting, rotating, stamping, or rasterizing to images. |

### 3.2 Extended Formats: HEIC / HEIF (`heic`, `heif`) & CLI Netpbm (`ppm`, `pgm`, `pbm`)

Apple mobile photos frequently arrive as `.heic` / `.heif` (`image/heic`, `image/heif`):
- **Python CLI (`imgpdf`):** Supports `.heic`/`.heif` natively when the optional `pillow-heif` dependency is installed (`pip install pillow-heif`), plus Netpbm (`PPM`, `PGM`, `PBM`, `PNM`) scientific/scanner bitmaps via `Pillow`. If a user supplies a `.heic`/`.heif` file without `pillow-heif` installed, the CLI exits with a clear, actionable error instructing how to install `pillow-heif`.
- **Web Studio (Browser-Dependent with Native Safari Support & Actionable Fallback):** Because royalty-bearing HEVC/HEIC decoding is natively enabled on Apple platforms (**Mobile Safari on iOS/iPadOS** and Safari on macOS) and absent in standard desktop Chromium/Firefox builds, HEIC/HEIF support in the Web Studio is **explicitly browser-dependent**. Mobile Safari users can select `.heic` camera-roll photos seamlessly; whenever browser decoding fails on Chromium/Firefox, the Web Studio **must never fail silently or crash** — it must surface a clear, user-friendly error banner explaining browser codec limitations and recommending either exporting as JPEG/PNG or using the local CLI with `pillow-heif`.

---

## 4. Core Functional Workflows & Requirements

### Workflow 1: Multi-Format Image -> PDF Conversion
- **Inputs:** One or more image files (or directories in CLI), ordered by natural sort (`natsort` / `Intl.Collator` numeric sort) by default and freely reorderable by the user.
- **Layout Controls:**
  - **Page Size:** `A4` ($210 \times 297\text{ mm}$), `Letter` ($8.5 \times 11\text{ in}$), `Legal` ($8.5 \times 14\text{ in}$), or `Fit / Original` (PDF page matches image pixel dimensions at target DPI).
  - **Orientation:** `Auto` (matches each image's portrait/landscape aspect ratio), `Portrait`, or `Landscape`.
  - **Margins:** Preset (`None` $0\text{ mm}$, `Small` $10\text{ mm}$, `Medium` $20\text{ mm}$, `Large` $30\text{ mm}$) or custom millimeter/point values.
  - **Image Scaling:** Aspect-ratio-preserving containment (`contain` / centered) — **never** stretching or squashing non-A4 images unless explicitly requested.
  - **Background Fill:** Configurable hex fill (default `#FFFFFF`) for letterboxed margin regions and transparent (`RGBA`) pixels.

### Workflow 2: PDF -> Image Extraction & ZIP Packaging
- **Inputs:** Any valid single- or multi-page PDF document.
- **Controls:**
  - **Output Format:** `PNG` (lossless crisp text/diagrams), `JPG` (configurable quality `1–100`), or `WebP` (plus `TIFF`/`BMP` in CLI).
  - **Resolution / Scale:** Preset DPI levels (`72 DPI` screen preview, `150 DPI` standard document, `300 DPI` print/archival quality).
  - **Page Selection:** All pages or specific page-range expressions (e.g., `1-3, 5, 8-10`).
- **Outputs:**
  - Single-page export downloads directly as `<basename>-page-001.<ext>`.
  - Multi-page export in Web Studio offers both individual page downloads and a **one-click bundled `.zip` archive** (`jszip`); CLI writes deterministically named files into an output directory (or `.zip` archive).

### Workflow 3: Unified Merge & Page-Level Drag-and-Drop Organize
- **Color-Coded Empty-State Quick-Start Cards:** When the workspace is empty, scannable color-coded workflow cards (*Images -> PDF*, *Merge & Organize*, *PDF -> Images*, *Split & Extract*, *Watermark & Page Numbers*) pair with a unified dropzone/picker to pre-select defaults without splitting into separate URLs.
- **Mixed-Source Ingestion:** Users can drop multiple PDFs *and* multiple images into the same workspace (and batch-convert subfolders cleanly in the CLI, addressing [Issue #1](https://github.com/Bennyhwanggggg/JPG-To-PDF-Converter/issues/1)). Multi-page PDFs expand into individual page cards alongside image cards.
- **Interactive Page Operations (Web Studio — Desktop & Mobile Safari):**
  - **Pointer-Event Touch & Mouse Reordering:** Drag-and-drop reordering across the responsive thumbnail grid via dedicated `touch-action: none` card drag handles so iOS Mobile Safari reordering works natively without blocking 1-finger vertical scrolling, paired with explicit Move Left/Right buttons and keyboard arrow controls.
  - **Swipeable Full-Screen Page Preview Modal:** Tapping a page opens a `100dvh` high-res lightbox with `Page N of Total` status, horizontal swipe + button + arrow-key navigation, live `90°` rotation, and delete controls.
  - **Per-Page Rotate, Delete & Duplicate:** Live `90° CW` / `90° CCW` rotation (plus bulk "Rotate All"), delete, duplicate, and `+ Add Files` without losing workspace state.
  - **Undo / Redo History & Undo Toasts:** Bounded workspace history (`Cmd/Ctrl+Z`, `Cmd/Ctrl+Shift+Z`, header Undo/Redo buttons) across reorder, rotate, delete, duplicate, and clear actions, plus a non-blocking **Undo toast** after page deletion.
  - **Native Mobile Share Sheet & Blob Download:** On iOS/Android browsers supporting `navigator.canShare({ files })`, surface one-tap **Share / Save to Files** (`navigator.share({ files })` for iCloud Drive, AirDrop, Mail, Books) alongside standard `.pdf` / `.zip` file download.
- **CLI Equivalent:** `imgpdf merge` combines multiple PDFs and/or images (including inline page slices like `report.pdf:1-3,5`) in exact argument order into a single output PDF.

### Workflow 4: PDF Split & Page-Range Extraction
- **Range Syntax:** Human-friendly 1-based inclusive range expressions: `1`, `1-3`, `1-3, 5, 8-10`.
- **Modes:**
  - **Extract Selected Range to Single PDF:** Produces one new PDF containing only the specified pages in requested order.
  - **Burst / Split into Individual Pages or Chunks:** Exports each page (or each range segment) as a separate PDF file (packaged as `.zip` in Web Studio when multiple PDFs are produced).
- **Validation:** Out-of-bounds page numbers (`0`, negative, or `> page_count`) or malformed tokens (`abc`, `5-2`) produce immediate, descriptive validation feedback.

### Workflow 5: Rotate, Page Numbers & Text Watermarks
- **Rotation:** Lossless PDF page rotation (`90°`, `180°`, `270°`) preserving vector text and embedded streams.
- **Page Numbers:**
  - Format templates such as `{n}`, `Page {n}`, `{n} / {total}`, `Page {n} of {total}`.
  - Placement presets (`Bottom Center`, `Bottom Right`, `Bottom Left`, `Top Right`, `Top Center`) with configurable margin offset and font size.
- **Text Watermarks:**
  - Custom text string (e.g., `CONFIDENTIAL`, `DRAFT`, `SAMPLE`).
  - Configurable opacity (`0.05`–`1.0`), font size, color, and placement (`Diagonal 45° Center` or `Horizontal Center`).

---

## 5. Non-Functional Requirements

| Category | Requirement |
| :--- | :--- |
| **Privacy & Security** | Zero network requests carrying file names or document contents in Web Studio; strict Content-Security-Policy compatibility; no analytics trackers inspecting files. |
| **Error Handling & Resilience** | Corrupt files, zero-byte files, truncated headers, password-encrypted PDFs, and unsupported browser codecs (e.g., `.heic` on Chromium) must display clear, actionable error messages without crashing the UI or corrupting sibling files in a batch. |
| **Performance & Memory** | Generate bounded-resolution preview thumbnails in the browser grid and revoke `ObjectURL` / canvas bitmaps on removal so 50+ page sessions remain responsive without exhausting tab memory. |
| **Accessibility (a11y)** | Semantic landmarks, visible focus rings, keyboard page-reordering/rotation controls, ARIA labels on icon buttons, WCAG AA contrast ratios, `>= 44×44px` Apple HIG touch targets, and preserved pinch-to-zoom (`no user-scalable=no`). |
| **Mobile Safari & Responsive UX** | Dynamic viewport sizing (`100dvh`/`svh`), `viewport-fit=cover` + `env(safe-area-inset-*)`, `>= 16px` mobile form typography (preventing iOS Safari auto-zoom on focus), `< lg` sticky bottom dock + slide-up bottom-sheet settings drawer vs. `>= lg` persistent right-hand inspector, and real WebKit (`Mobile Safari`) Playwright E2E verification (see [`MOBILE_UX.md`](./MOBILE_UX.md)). |
| **Static Hosting Portability** | Build cleanly under configurable subpath `VITE_BASE_PATH=/JPG-To-PDF-Converter/` so all assets, web workers (`pdf.worker`), and icons resolve on GitHub Pages without broken root-relative `/assets/...` paths. |

---

## 6. Out of Scope for v2.0

To keep both the Web Studio bundle lean and the CLI dependency footprint fast and portable, the following are explicitly non-goals for v2.0:
- Cloud account sync, server-side file storage, or collaborative multi-user editing.
- Heavy OCR text recognition engines (e.g., bundling 50+ MB Tesseract language packs by default).
- Office document (`DOCX`, `XLSX`, `PPTX`) conversion (which requires server-side LibreOffice).
- Cryptographic X.509 digital certificate signing.
