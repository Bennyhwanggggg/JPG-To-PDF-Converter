# Product Requirements Document (PRD): OpenPDF v3.0 & Multi-Format CLI Suite

> **Document Status:** Approved (OpenPDF v3.6 — 17 Client-Side PDF Tools, Direct WYSIWYG Edit & Sign, 100% Offline PWA, Default GitHub Pages & Agent-First Architecture)  
> **Brand & Live Web App:** **OpenPDF** ([https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/))  
> **Repository:** [`Bennyhwanggggg/JPG-To-PDF-Converter`](https://github.com/Bennyhwanggggg/JPG-To-PDF-Converter)  
> **Related Docs:** [Web Studio (`WEB_STUDIO.md`)](./WEB_STUDIO.md) · [Offline PWA (`PWA_OFFLINE.md`)](./PWA_OFFLINE.md) · [Agent-First Design (`AGENTIC_DESIGN.md`)](./AGENTIC_DESIGN.md) · [SEO Strategy (`SEO_STRATEGY.md`)](./SEO_STRATEGY.md) · [CLI Reference (`CLI.md`)](./CLI.md) · [Competitive Research (`COMPETITIVE_RESEARCH.md`)](./COMPETITIVE_RESEARCH.md) · [Mobile & Responsive UX (`MOBILE_UX.md`)](./MOBILE_UX.md) · [Architecture (`ARCHITECTURE.md`)](./ARCHITECTURE.md) · [Testing Strategy (`TESTING.md`)](./TESTING.md) · [Changelog (`CHANGELOG.md`)](./CHANGELOG.md)

---

## 1. Product Vision & Objectives

### 1.1 Vision Statement
Evolve `JPG-To-PDF-Converter` into **OpenPDF** (`https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/`) — the web's most trustworthy, complete **100% client-side, zero-paywall, agent-ready PDF utility suite** paired with a **non-destructive, scriptable Python CLI (`imgpdf` / `jpg2pdf`)**. Whereas commercial platforms (**Smallpdf**, **iLovePDF**, **Adobe Acrobat Online**, **Sejda**, **PDF24**) upload sensitive files to remote servers and paywall high-value workflows like Strong Compression, Unlock, Sign, Redact, OCR, Compare, and Batch processing, **OpenPDF** delivers **17 complete browser-native PDF tools** completely free and offline-capable at `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/`.

### 1.2 The Six Non-Negotiable OpenPDF Brand Guarantees
1. **100% Free Forever:** Every tool, compression tier, signature style, camera filter, redaction mode, and comparison report is free with zero "Pro" subscription gates.
2. **Unlimited Files & Pages:** Zero tasks-per-day or tasks-per-hour throttles, zero arbitrary page-count ceilings, and zero artificial megabyte upload caps (bounded solely by local device memory).
3. **No Sign-Ups:** Zero account creation prompts, email walls, OAuth gates, or trial credit-card traps.
4. **No Ads:** Zero display advertising banners, video interstitials, cookie-consent dark patterns, or third-party ad-tech scripts.
5. **No Watermarks Added Behind Your Back:** OpenPDF never stamps promotional branding onto exported files; watermarks are applied strictly when explicitly configured by the user in `watermark-pdf`.
6. **100% Client-Side In-Browser Processing (Zero Server Uploads):** **Files never leave the user's device.** Every operation — including password decryption (`unlock-pdf`), camera scanning (`pdf-scanner`), permanent bitmap redaction (`redact-pdf`), compression (`compress-pdf`), signing (`sign-pdf`), and diffing (`compare-pdf`) — executes strictly inside browser memory (`ArrayBuffer`, HTML5 `<canvas>`, Web Workers) with **zero document or password network egress**.

---

## 2. Target User Personas

| Persona | Typical Context & Pain Point | Primary Surface | Key Success Metric |
| :--- | :--- | :--- | :--- |
| **1. Privacy-Conscious Everyday & Mobile User ("Alex")** | Scanning IDs, leases, tax receipts, or police checks via phone camera (`pdf-scanner`), unlocking bank statements (`unlock-pdf`), signing forms (`sign-pdf`), or compressing packets (`compress-pdf`) on iPhone `Mobile Safari` or desktop. Refuses to upload personal records or passwords to cloud servers. | **OpenPDF Web** (Mobile Safari & Desktop) | Captures/drops files, enhances or signs via touch, and exports via native iOS **Share / Save to Files** or download in < 20 seconds with zero network uploads. |
| **2. Legal, Finance & Operations Professional ("Priya")** | Redacting SSNs/account numbers permanently (`redact-pdf`), comparing contract revisions (`compare-pdf`), cropping scan margins (`crop-pdf`), and stamping Bates/page numbers (`page-numbers`) + `CONFIDENTIAL` watermarks (`watermark-pdf`) without violating client data-residency rules. | **OpenPDF Web** | Verifies redacted text is unrecoverable from output streams, generates a Comparison Report PDF, and processes unlimited pages with zero cloud exposure. |
| **3. Designer / Content Creator ("Sam")** | Converting mixed `SVG`, `WebP`, `AVIF`, `PNG`, and `TIFF` assets (`jpg-to-pdf`), extracting 300 DPI slides (`pdf-to-jpg`), or turning HTML mockups/invoices into clean PDFs (`html-to-pdf`). | **OpenPDF Web** & **CLI** | Preserves alpha transparency, crisp vector/300-DPI fidelity, and downloads multi-page image exports as a single `.zip`. |
| **4. Developer / Automation Engineer ("Jordan")** | Batch-converting folders of scanned images, `TIFF` faxes, or CI visual-regression screenshots into PDFs, or splitting/merging PDFs inside shell scripts. | **Python CLI** (`imgpdf` / `jpg2pdf` / `python main.py`) | Deterministic exit codes, glob/directory input support, natural filename sorting (`page2.jpg` before `page10.jpg`), and non-destructive I/O. |

---

## 3. Supported Format Matrix

### 3.1 Core Guaranteed Formats (CLI & OpenPDF Web Parity)

Both the Python CLI and **OpenPDF** (`jpg-to-pdf` / `pdf-to-jpg` / unified page tools) support rich multi-format image and PDF workflows:

| Format | Extensions | MIME Types | Image -> PDF (`jpg-to-pdf`) | PDF -> Image (`pdf-to-jpg`) | Format-Specific Handling Requirements |
| :--- | :--- | :--- | :---: | :---: | :--- |
| **JPEG** | `.jpg`, `.jpeg` | `image/jpeg` | Yes (CLI + Web) | **Yes (Default in Web + CLI)** | Respect EXIF orientation tags; fast direct JPEG stream embedding; configurable export quality (`1–100`). |
| **PNG** | `.png` | `image/png` | Yes (CLI + Web) | Yes (Web + CLI) | Lossless; composite `RGBA` / `LA` / palette transparency cleanly onto configurable background color (default `#FFFFFF`). |
| **WebP** | `.webp` | `image/webp` | Yes (CLI + Web) | Yes (Web + CLI) | Decode lossy/lossless + alpha WebP; high-efficiency WebP export from PDF pages. |
| **BMP** | `.bmp` | `image/bmp` | Yes (CLI + Web) | Yes (Web + CLI) | Uncompressed Windows 24-bit/32-bit DIB/BMP decoding and client-side BMP binary encoding for `pdf-to-jpg`. |
| **GIF** | `.gif` | `image/gif` | Yes (CLI + Web) | Yes (CLI) | Static GIFs and multi-frame animated GIFs (first frame or expand frames option in CLI). |
| **TIFF** | `.tif`, `.tiff` | `image/tiff` | Yes (CLI + Web) | Yes (CLI) | Single-page and multi-page TIFF documents (each IFD directory/frame becomes a PDF page). |
| **SVG** | `.svg` | `image/svg+xml` | Yes (CLI + Web) | — | Isolated XSS-safe rasterization at crisp print resolution respecting `viewBox` / intrinsic dimensions. |
| **AVIF** | `.avif` | `image/avif` | Yes (CLI + Web) | Yes (CLI, codec-aware) | Modern AV1 still-image decoding with alpha compositing. |
| **ICO** | `.ico` | `image/x-icon`, `image/vnd.microsoft.icon` | Yes (CLI + Web) | Yes (CLI) | Select highest-resolution embedded icon directory entry and composite alpha cleanly. |
| **HTML** | `.html`, `.htm` | `text/html` | Yes (`html-to-pdf` Web) | — | Sandboxed HTML/CSS live preview and multi-page client-side pagination into downloadable PDF. |
| **PDF** | `.pdf` | `application/pdf` | Source / Merge | Source Format | Full ingestion across all 17 OpenPDF tools and CLI structural/raster commands. |

### 3.2 Extended Formats: HEIC / HEIF (`heic`, `heif`) & CLI Netpbm (`ppm`, `pgm`, `pbm`)

Apple mobile photos frequently arrive as `.heic` / `.heif` (`image/heic`, `image/heif`):
- **Python CLI (`imgpdf`):** Supports `.heic`/`.heif` natively when optional `pillow-heif` is installed (`pip install pillow-heif`), plus Netpbm (`PPM`, `PGM`, `PBM`, `PNM`) via `Pillow`. When `pillow-heif` is absent, the CLI exits with an actionable install command.
- **OpenPDF Web (Browser-Dependent with Native Safari Support & Actionable Fallback):** Because HEVC/HEIC patent codecs are natively enabled on Apple platforms (**Mobile Safari on iOS/iPadOS** and Safari on macOS) and absent in standard desktop Chromium/Firefox builds, `HEIC`/`HEIF` in OpenPDF is **explicitly browser-dependent**. Mobile Safari decodes `.heic` Camera Roll photos directly; whenever decoding fails on Chromium/Firefox, OpenPDF **never crashes silently** — it surfaces a clear, accessible alert explaining browser codec support and recommending either exporting as JPEG/PNG or running the local CLI with `pillow-heif`.

---

## 4. Core Functional Workflows & Requirements (All 17 OpenPDF Tools)

Every tool below is required to operate **100% client-side in the browser** with zero server uploads, full Mobile Safari touch compatibility ([`MOBILE_UX.md`](./MOBILE_UX.md)), programmatic `window.openpdf` + WebMCP agent accessibility ([`AGENTIC_DESIGN.md`](./AGENTIC_DESIGN.md)), and its own pre-rendered SEO landing route `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/<tool-slug>/` ([`SEO_STRATEGY.md`](./SEO_STRATEGY.md)):

### 4.1 Organize, Combine & Convert Tools (Tools 1–5)

#### 1. Merge PDF (`merge-pdf`)
- **Requirements:** Ingest unlimited PDF documents (and optional interleaved images), display file-level and page-level ordering, support drag-and-drop reordering (`PointerEvent` handles + Move Up/Down + keyboard arrows), inline `+ Add Files` without losing state, and lossless structural synthesis via `pdf-lib` (`copyPages`).
- **CLI Parity:** `imgpdf merge` combines PDFs and images (including inline slices `report.pdf:1-3,5`).

#### 2. Split PDF (`split-pdf`)
- **Requirements:** Support 1-based inclusive range expressions (`1`, `1-3`, `1-3, 5, 8-10`), visual page-card click selection, **Extract Selected Range to Single PDF**, **Split Every N Pages**, and **Burst All Pages to Individual PDFs** (bundled into a single `.zip` via `jszip`). Immediate inline validation on out-of-bounds (`0`, `> pageCount`) or malformed (`5-2`, `abc`) ranges.
- **CLI Parity:** `imgpdf split`.

#### 3. Organise PDF (`organise-pdf`)
- **Requirements:** Interactive multi-column thumbnail canvas for page-level **drag-and-drop reorder**, **per-page 90° CW/CCW rotation**, **page duplication**, **blank page insertion**, **page deletion** (with non-blocking **Undo toast**), **swipeable `100dvh` full-screen page preview lightbox**, and bounded **Undo / Redo** (`Cmd/Ctrl+Z`, `Cmd/Ctrl+Shift+Z`).

#### 4. JPG to PDF (`jpg-to-pdf`)
- **Requirements:** Accept **JPG/JPEG and all supported image formats** (`PNG`, `WebP`, `GIF`, `BMP`, `TIFF` single/multi-frame, `SVG`, `AVIF`, `ICO`, and native Safari `HEIC`). Natural filename sorting (`Intl.Collator` numeric) + manual drag reorder. Configurable **Page Size** (`A4`, `Letter`, `Legal`, `Fit / Original`), **Orientation** (`Auto`, `Portrait`, `Landscape`), **Margins** (`None`, `Small` 10mm, `Medium` 20mm, `Large` 30mm, or custom), **RGBA Background Fill** (default `#FFFFFF`), and **JPEG Quality** — strictly preserving aspect ratios (`contain`).
- **CLI Parity:** `imgpdf img2pdf` / `imgpdf convert` / `jpg2pdf`.

#### 5. PDF to JPG (`pdf-to-jpg`)
- **Requirements:** Render single- or multi-page PDFs via `pdfjs-dist` at selectable DPI (`72 DPI` screen, `150 DPI` standard, `300 DPI` print, clamped safely within iOS WebKit's `16.7 MP` canvas limit) to **JPG (default, configurable quality)** plus **PNG**, **WebP**, and **BMP**. Support page-range filtering, individual page download, and 1-click bundled **`.zip` export**.
- **CLI Parity:** `imgpdf pdf2img`.

---

### 4.2 Optimize, Security & Mobile Capture Tools (Tools 6–8)

#### 6. Compress PDF (`compress-pdf`)
- **Requirements:** Provide three transparent, zero-paywall client-side compression presets:
  1. **Lossless (`pdf-lib` Object Streams):** Re-serializes PDF structure with `useObjectStreams: true`, strips redundant metadata/unused objects, and preserves 100% vector text and original image streams.
  2. **Recommended (Balanced):** Rebuilds pages at balanced print/screen DPI (~140–150 DPI) and optimized JPEG quality (~0.72) with `pdf-lib` object streams for substantial size reductions on scan-heavy PDFs.
  3. **Extreme (Maximum Shrink):** Downsamples high-res scans (~96–110 DPI, JPEG quality ~0.50) for strict email/portal attachment caps.
- **UX Feedback:** Must display exact **Before Size**, **After Size**, and **`%` Saved** (and warn clearly or retain smaller output if a tiny pure-vector PDF cannot shrink further under raster re-encoding).

#### 7. Unlock PDF (`unlock-pdf`)
- **Requirements:** **100% client-side** PDF restriction removal and password decryption:
  - Automatically strip **owner permission restrictions** (printing, copying, editing, annotation locks) when no open-password is set.
  - When a PDF requires a **user open-password**, prompt for the password locally in browser memory, decrypt via `pdfjs-dist` (`getDocument({ data, password })`), reconstruct clean unencrypted pages via `pdf-lib`, and export an unlocked `.pdf`.
  - **Privacy Invariant:** Neither the encrypted PDF nor the user's password is ever sent over the network; wrong passwords trigger an inline accessible retry prompt.

#### 8. PDF Scanner from Camera (`pdf-scanner`)
- **Requirements:** Turn any laptop webcam, tablet, or smartphone into an instant multi-page document scanner with zero native app installation:
  - **Live Camera Viewfinder:** `navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } } })` with live preview, multi-shot page tray, and camera flip/stop controls.
  - **Mobile Native Camera Fallback:** Explicit `<input type="file" accept="image/*" capture="environment">` button so iOS Mobile Safari / Android Chrome users can invoke the hardware OS camera with full optical autofocus/flash even if webcam permissions are declined or unavailable.
  - **Enhancement Filters:** Real-time `<canvas>` pixel-pipeline filters per captured page: **Original**, **Magic Color** (auto-contrast stretch + paper background whitening), **Grayscale** (luminance conversion), and **B&W Document** (crisp high-contrast threshold binarization for text legibility).
  - Direct multi-page assembly into an `A4` / `Letter` / `Fit` PDF.

---

### 4.3 Annotate, Sign & Brand Tools (Tools 9–12)

#### 9. Edit PDF (`edit-pdf`)
- **Requirements:** Direct WYSIWYG PDF editor (`https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/edit-pdf/`) over rendered PDF pages supporting both **in-place inspection & editing of existing PDF text and images** and **new annotations**:
  - **Direct In-Place PDF Text & Image Editing:** Automatically extracts existing PDF text runs and embedded images (`pdfPageInspector.ts`), preserving font family (`sans`, `serif`, `mono`), bold/weight (`400`/`600`/`700`), italic, `0.1pt`-precision font size, sampled ink color, paragraph reflow with draggable width handles, two-pass clean background source masking (erasing moved/edited/deleted original elements cleanly), and a floating contextual pill toolbar.
  - **Added Text Boxes** (drag marquee or click placement with customizable `sans`/`serif`/`mono` font family, `0.1pt` size stepper, bold/italic, and hex color),
  - **Freehand Pen & Highlighter** (`PointerEvent` smooth polyline ink and semi-transparent marker strokes),
  - **Shapes, Whiteout & Region Lift** (**Rectangles**, **Ellipses**, **Lines**, opaque **Whiteout** masks, and **Lift Region** cut/move tool),
  - **Image Stamps** (upload `PNG`/`JPG`/`SVG` graphics and position/resize on any page).
- Full per-element selection/duplication/deletion, 40-step Undo/Redo support, and crisp vector/bitmap synthesis via `pdf-lib`.

#### 10. Sign PDF (`sign-pdf`)
- **Requirements:** Frictionless client-side electronic signing (`https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/sign-pdf/`) with three creation modes:
  1. **Draw Signature Pad:** Smooth touch/pen/mouse canvas (`touch-action: none` inside pad) with ink color selector (black, blue, crimson), stroke width presets, **automatic transparent bounding-box cropping**, and **1-click placement onto the active PDF page**.
  2. **Typed Signature:** Live cursive/script and classic serif signature rendering from typed name.
  3. **Uploaded Signature / Stamp:** Import transparent `PNG`/`JPG`/`SVG` signature or company seal.
- **Additional Fields:** Support reusable **Initials**, optional **Signer Name & Date Caption** (`YYYY-MM-DD`), standalone **Date Stamp**, and **Apply to all pages** baked permanently into the exported PDF.

#### 11. Add Page Numbers (`page-numbers`)
- **Requirements:** Stamp vector page numbers via `pdf-lib` with:
  - **6 Anchor Positions:** `Top Left`, `Top Center`, `Top Right`, `Bottom Left`, `Bottom Center`, `Bottom Right`.
  - **Numbering Formats:** **Arabic** (`1`, `2`, `3`), **Roman** (`i, ii, iii` / `I, II, III`), and **`Page X of N`** (`Page 1 of 12` / `1 / 12`).
  - **Controls:** **Skip Cover Page** (omit stamping on page 1), **Custom Start Number** (e.g., start at `1` or `5`), configurable margin offset, **font size**, and **color**.

#### 12. Add Watermark (`watermark-pdf`)
- **Requirements:** Stamp either a **Text Watermark** (`CONFIDENTIAL`, `DRAFT`, `COPY`) or an uploaded **Logo Image Watermark** (`PNG`/`JPG`/`SVG`) with:
  - Configurable **opacity** (`5%–100%`), **rotation angle** (`-90°` to `+90°`, default `-45°` diagonal or `0°`), font size / image scale, and text color.
  - **Placement Modes:** **9-Grid Position Selector** (top/middle/bottom × left/center/right) OR **Tiled Mosaic Repeat** across the entire page surface, applied to all pages or a custom page range.

---

### 4.4 Geometry, Authoring, Redaction & Diffing Tools (Tools 13–17)

#### 13. Crop PDF (`crop-pdf`)
- **Requirements:** Visual **interactive crop-box overlay** with draggable edges/corners over the live page preview synchronized with exact **numeric margin trim inputs** (`Top`, `Right`, `Bottom`, `Left` in `pt` / `mm` / `%`).
- **Scope Selector:** Apply crop bounds to **All Pages**, **Even Pages Only**, **Odd Pages Only**, or **Selected / Current Page(s)** by updating PDF `CropBox` and `MediaBox` geometries cleanly via `pdf-lib`.

#### 14. Rotate PDF (`rotate-pdf`)
- **Requirements:** Lossless `/Rotate` (`90° CW`, `90° CCW`, `180°`) metadata rotation preserving vector quality:
  - Individual per-page rotation buttons on thumbnails, PLUS
  - One-click batch rotation scoped to **All Pages**, **Portrait Pages Only**, **Landscape Pages Only**, **Even Pages**, or **Odd Pages**, with a instant Reset Orientations control.

#### 15. HTML to PDF (`html-to-pdf`)
- **Requirements:** Allow users to **paste raw HTML/CSS markup** or **upload `.html` / `.htm` files**, inspect a **live sandboxed preview** (preventing untrusted script access to the app origin), choose paper size (`A4`, `Letter`), orientation, and margins, and export a **multi-page client-side PDF** without headless server browsers.

#### 16. Redact PDF (`redact-pdf`)
- **Security-Critical Requirements:** Fake redaction (drawing black vector rectangles on top of selectable PDF text) is a severe privacy vulnerability. OpenPDF `redact-pdf` must enforce **irreversible, permanent client-side redaction**:
  1. **Visual Box Redaction:** Draw/resize blackout redaction rectangles anywhere over text, signatures, faces, or barcodes on any page.
  2. **Search-and-Redact (Literal Text & RegExp):** Extract page text items and transformation matrices via `pdfjs-dist` `page.getTextContent()`, match case-insensitive/sensitive literal strings or regular expressions (e.g., emails, phone numbers, ID patterns), preview matched hit counts per page, and convert selected matches into redaction boxes automatically.
  3. **Permanent Bitmap Flattening & Metadata Scrubbing:** On export, every redacted page (or the entire redacted document) is rendered to a high-DPI `<canvas>`, painted over with solid opaque blackout fills (`#000000` or user-selected whiteout `#FFFFFF`), and re-embedded as a **fresh raster bitmap image** inside a brand-new `pdf-lib` `PDFDocument` with **blanked Title/Author/Subject/Keywords/Creator/Producer/XMP metadata**. Zero underlying text tokens, font subsets, or hidden annotation layers from redacted regions survive in the exported PDF bytes.

#### 17. Compare PDF (`compare-pdf`)
- **Requirements:** Load two PDFs (**Document A / Original** and **Document B / Revised**) in browser memory and provide:
  1. **Side-by-Side Synchronized View** & **Visual Pixel-Diff Overlay:** Render corresponding pages onto offscreen canvases, compute pixel-by-pixel RGBA differences, highlight changed visual regions in high-contrast diff tint (e.g., magenta/red), and report per-page changed-pixel percentage.
  2. **Per-Page Text Diff:** Extract text via `pdfjs-dist` `getTextContent()` and display added/removed lines or tokens per page so subtle wording edits are immediately spotted even if layout shifted.
  3. **Downloadable Comparison Report PDF:** Generate and export a standalone summary **Comparison Report PDF** via `pdf-lib` containing document metadata, per-page change status, text-diff summaries, and visual diff snapshots.

---

## 5. Non-Functional & SEO Requirements

| Category | Requirement |
| :--- | :--- |
| **Zero-Upload Privacy** | Zero network requests carrying filenames, document bytes, or passwords; strict CSP compatibility; zero third-party ad/analytics scripts. |
| **Static SEO & Pre-Rendering** | Pre-render `dist/index.html` + all 17 `dist/<tool-slug>/index.html` files (`HTTP 200 OK` on GitHub Pages) with unique `<title>`, `<meta name="description">`, `<link rel="canonical">`, `og:*`, `twitter:*`, JSON-LD (`WebApplication` `price: "0"` + `FAQPage`), semantic landmarks (`<header>`, `<nav>`, `<main>`, `<h1>`, `<section>`), `sitemap.xml`, `robots.txt`, and `manifest.webmanifest` (see [`SEO_STRATEGY.md`](./SEO_STRATEGY.md)). |
| **Error Handling & Resilience** | Corrupt files, zero-byte files, truncated headers, wrong PDF passwords, camera permission denials, invalid regex patterns, and unsupported browser codecs (e.g., `.heic` on Chromium) must display clear, actionable alerts without crashing the UI or losing valid workspace files. |
| **Mobile Safari & Touch UX** | `100dvh`/`svh` dynamic height, `viewport-fit=cover` + `env(safe-area-inset-*)`, `>= 16px` mobile inputs (preventing iOS auto-zoom), `>= 44×44px` touch targets, Pointer-Event drag/draw/crop/sign touch handling, `< lg` sticky bottom dock + bottom-sheet drawer, and native `navigator.share({ files })` (see [`MOBILE_UX.md`](./MOBILE_UX.md)). |
| **Performance & Memory** | Bounded preview thumbnails, iOS WebKit `16.7 MP` (`16,777,216` px) canvas clamping, sequential page export with immediate canvas zeroing, and undo-safe `URL.revokeObjectURL` / `pdfDoc.destroy()` cleanup. |
| **Default GitHub Pages Subpath & Agentic Discovery** | Build cleanly under `VITE_BASE_PATH=/JPG-To-PDF-Converter/` for `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/` with zero `CNAME` or DNS needed (`.nojekyll`, `llms.txt`, `llms-full.txt`, `.md` twins, `.well-known/**`, `agent-tools.json`, `window.openpdf` SDK, WebMCP) while also working cleanly at `/` in local dev/E2E so all 18 HTML entrypoints, web workers (`pdf.worker`), icons, and agent manifests resolve with zero 404s. |
| **100% Offline PWA & Native App Install** | Precache `/`, all 17 `/<tool-slug>/` routes, hashed JS/CSS bundles, and `pdf.worker*.mjs` in `sw.js` (with `SKIP_WAITING` update banner); ship raster PNG icons (`apple-touch-icon.png` `180×180`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`), `manifest.webmanifest` (`display: "standalone"`, `shortcuts`, OS `file_handlers` via `window.launchQueue.setConsumer`), `beforeinstallprompt` 1-click install, tailored iOS/macOS Safari **Add to Home Screen / Add to Dock** sheet, automatic hiding in `standalone` mode, and live **Offline Ready / Offline Mode** status badge (see [`PWA_OFFLINE.md`](./PWA_OFFLINE.md)). |

---

## 6. Explicit Non-Goals for v3.0

To keep OpenPDF 100% free, zero-backend, fast-loading, and maintainable on static GitHub Pages:
- Cloud user accounts, server-side document storage, or multi-user real-time cloud collaboration.
- Server-side Office (`DOCX`/`XLSX`/`PPTX`) LibreOffice conversion backends.
- Hardware HSM / CA-issued X.509 cryptographic PKCS#7 certificate chains (visual/drawn/typed/stamp electronic signatures are supported via `sign-pdf`).
- Bundling 50+ MB offline OCR language models in the initial page load (keeping initial bundle paint instant).
