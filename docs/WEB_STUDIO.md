# Interactive Client-Side Web Studio (`web/`)

The **PDF & Image Studio** (`web/`) is a 100% client-side Single-Page Application (SPA) built with **Vite + React 19 + TypeScript + Tailwind CSS v4**, engineered for static deployment to GitHub Pages (`https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/`) as well as offline/local static hosting.

Every byte of every PDF and image is decoded, manipulated, rasterized, and packaged **exclusively inside browser memory** using WebAssembly, Web Workers, and the HTML5 Canvas 2D API — **files never leave the user's device**.

---

## 1. Competitive Product Synthesis & UX Principles

We benchmarked leading commercial PDF/image suites (**iLovePDF**, **Smallpdf**, **PDF24 Tools**, **Sejda PDF**, and **Adobe Acrobat Online**) and distilled their strongest interaction patterns into a single ad-free, paywall-free studio:

| Inspiration Source | Adopted Capability in Web Studio |
| :--- | :--- |
| **iLovePDF** | Hover/focus quick-action overlays on page cards (`Zoom`, `Rotate CCW`, `Rotate CW`, `Duplicate`, `Delete`), natural A–Z / Z–A / Reverse sorting, and a sticky right-hand export configuration sidebar. |
| **Smallpdf** | Instant toggle between **Page View** (rearrange individual pages across different PDFs and images) and **Document View** (drag-and-drop whole files to regroup pages), plus 1-click Blank Page insertion. |
| **PDF24 Tools** | Broad multi-format image ingestion alongside PDFs, explicit `72 / 150 / 300 DPI` rasterization presets, multi-format image export (`PNG`, `JPG`, `WebP`, `BMP`), and strict zero-upload privacy guarantees. |
| **Sejda PDF** | Power-user 1-based page range expressions (`1-3, 5, 8-10`), 4 split modes (`Extract Selected`, `Custom Ranges`, `Every N Pages`, `Burst to ZIP`), configurable page numbering, and diagonal text watermarks. |
| **Adobe Acrobat Online** | Native `<dialog>` high-resolution page inspector lightbox with `50%–250%` zoom and page-by-page navigation, keyboard shortcuts, and seamless system-aware Light / Dark theme switching. |

---

## 2. Frontend Architecture & Module Map

```text
web/
├── index.html                        # FOUC-free color-scheme bootstrap & metadata
├── package.json                      # Exact Node 22 build, typecheck, Vitest & Playwright scripts
├── vite.config.ts                    # Subpath-safe base ('./' or VITE_BASE_PATH) + ES worker bundling
├── vitest.config.ts                  # Non-interactive jsdom unit & component test runner
├── playwright.config.ts              # Chromium E2E suite served at /JPG-To-PDF-Converter/
├── src/
│   ├── App.tsx                       # Unified workspace state, file ingestion, paste & shortcuts
│   ├── index.css                     # Tailwind CSS v4, dark variant, modal scroll containment
│   ├── types/
│   │   ├── studio.ts                 # Strict TypeScript domain models for documents, pages & settings
│   │   └── utif.d.ts                 # Type declarations for UTIF multi-IFD TIFF codec
│   ├── lib/
│   │   ├── pdfWorker.ts              # Local Vite-bundled pdfjs-dist worker initialization (no CDN)
│   │   ├── pdfEngine.ts              # PDF inspection, PDF assembly, PDF->Images, Split & ZIP
│   │   ├── imageCodecs.ts            # Multi-format decode/encode, SVG viewBox, ICO & multi-IFD TIFF
│   │   ├── exif.ts                   # Pure binary JPEG EXIF orientation (1..8) parser & transforms
│   │   ├── bmpCodec.ts               # Pure binary 24-bit Windows BMP encoder & decoder
│   │   ├── pngFallback.ts            # Pure RFC-2083 RGBA PNG encoder for lossless/headless paths
│   │   ├── pageRanges.ts             # 1-based range parser, split group builder & formatter
│   │   ├── workspaceOps.ts           # Immutable reorder, document regrouping, sort & rotation ops
│   │   ├── errors.ts                 # User-friendly PDF/image/encryption/HEIC error translator
│   │   ├── sampleFiles.ts            # 1-click in-browser multi-page PDF + JPG/PNG/WebP generator
│   │   └── download.ts               # Blob download dispatcher & human-readable byte formatting
│   └── components/
│       ├── Header.tsx                # Privacy badge, 4 tool tabs, Sample Files, Add Files & Theme
│       ├── DropZoneHero.tsx          # Empty-state dropzone, clipboard hint & format matrix
│       ├── WorkspaceToolbar.tsx      # Page/Document view switch, batch rotate, sort & blank page
│       ├── PageGrid.tsx              # HTML5 draggable + Alt+Arrow accessible page thumbnail cards
│       ├── DocumentGrid.tsx          # Whole-document reorder cards for Document View
│       ├── SettingsSidebar.tsx       # Mode-aware export controls & live validation
│       ├── LightboxModal.tsx         # Native <dialog> HD page preview inspector
│       ├── RenderedImagesGallery.tsx # Individual image & split chunk download galleries
│       ├── ShortcutsModal.tsx        # Native <dialog> keyboard shortcuts reference
│       └── ToastStack.tsx            # Accessible status & alert toast notifications
├── tests/                            # Vitest unit & React Testing Library component suites
└── e2e/                              # Playwright real-browser E2E test suite
```

---

## 3. GitHub Pages Subpath & Local Worker Bundling

Static sites hosted on GitHub Pages project repositories live under a subpath (`/JPG-To-PDF-Converter/`) rather than domain root (`/`). Two architectural invariants guarantee zero broken asset or worker URLs across both `/JPG-To-PDF-Converter/` and local `./` previews:

1. **Configurable Base Path (`web/vite.config.ts`)**:
   - `base: process.env.VITE_BASE_PATH || './'`
   - Production CI builds run `VITE_BASE_PATH=/JPG-To-PDF-Converter/ npm run build`, rewriting all module scripts, stylesheets, and worker asset URLs under `/JPG-To-PDF-Converter/assets/`.
2. **Bundled Local `pdfjs-dist` Worker (`web/src/lib/pdfWorker.ts`)**:
   - Initialized via `new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString()`.
   - Vite emits `pdf.worker.min-<hash>.mjs` directly into `dist/assets/`. No external `unpkg` or `cdnjs` requests are ever made, preserving offline capability and strict Content-Security-Policy compatibility.

---

## 4. Supported Formats & Codec Behavior

### 4.1 Input Formats (`Organize & Merge` and `Images to PDF`)

| Format | Extensions / Signatures | Client-Side Handling Details |
| :--- | :--- | :--- |
| **PDF** | `.pdf` (`%PDF-`) | Inspected via `pdf-lib` + `pdfjs-dist`. Vector pages are copied losslessly via `PDFDocument.copyPages` during merges, splits, and rotations. |
| **JPEG** | `.jpg`, `.jpeg` (`FF D8 FF`) | Binary EXIF APP1 parser (`exif.ts`) reads tag `0x0112` (orientations `1..8`, little- and big-endian) and normalizes pixel orientation once via `createImageBitmap(..., { imageOrientation: 'none' })` + affine matrix. |
| **PNG** | `.png` (`89 50 4E 47`) | Preserves lossless clarity; semi-transparent RGBA pixels are composited cleanly over the user-selected **Page & Alpha Background** color (`#FFFFFF` default). |
| **WebP** | `.webp` (`RIFF....WEBP`) | Decoded via browser bitmap pipeline with full alpha-channel compositing support. |
| **GIF** | `.gif` (`GIF87a` / `GIF89a`) | Decoded via browser canvas pipeline (renders the primary display frame for animated GIFs; multi-frame GIF extraction is available in the Python CLI). |
| **BMP** | `.bmp` (`BM`) | Decoded via browser bitmap + pure binary 24/32-bit DIB parser (`bmpCodec.ts`). |
| **SVG** | `.svg` (`<svg...`) | Ensures `xmlns="http://www.w3.org/2000/svg"` and derives intrinsic dimensions from `width`/`height` or `viewBox` (upscaling compact vector `viewBox` definitions to crisp high resolution before rasterizing). |
| **AVIF** | `.avif` (`ftypavif`) | Decoded natively via modern browser AV1 image decoder. |
| **TIFF** | `.tif`, `.tiff` (`II*\0`, `MM\0*`) | Decoded via `utif` (`UTIF.decode`). **Multi-page TIFFs extract all IFDs (`ifds[0..N-1]`)**, expanding every TIFF frame into its own independent, sortable, rotatable page card in the workspace. |
| **ICO** | `.ico` (`00 00 01 00`) | Custom binary ICONDIR parser (`extractLargestIcoEntry`) inspects all icon directory entries and extracts the highest-resolution embedded PNG or 24/32-bit DIB bitmap + AND mask. |
| **HEIC / HEIF** | `.heic`, `.heif` (`ftypheic`) | Attempts native browser decoding first (supported on Safari/macOS/iOS). On browsers without native HEVC patent codecs (Chromium/Firefox), surfaces a clear toast guiding users to JPG/PNG or the Python CLI (`pip install pillow-heif && python main.py img2pdf`). |

### 4.2 Output Formats (`PDF to Images`)

- **PNG (`image/png`)**: Lossless rasterization at `72`, `150`, or `300 DPI`.
- **JPG (`image/jpeg`)**: Configurable encoder quality slider (`20%–100%`, default `92%`) with white background flattening.
- **WebP (`image/webp`)**: Modern high-efficiency compression with configurable quality slider.
- **BMP (`image/bmp`)**: Genuine uncompressed **24-bit Windows BMP** (`BM` + `BITMAPINFOHEADER` + 4-byte aligned BGR scanlines) generated via `encodeRgbaToBmp` (`bmpCodec.ts`), avoiding Chromium's silent `canvas.toBlob('image/bmp') -> image/png` fallback bug.

---

## 5. Workspace State Model & Memory Safety

### 5.1 Unified Document & Page State
- `documents: StudioDocument[]` stores immutable file metadata and original `rawBytes` (`Uint8Array`) keyed by `docId`.
- `pages: StudioPageItem[]` stores the ordered sequence of visual page items (`kind: 'pdf-page' | 'image' | 'blank'`), each referencing its parent `docId` and `sourcePageIndex`, plus independent `rotation` (`0 | 90 | 180 | 270`), `selected` flag, and lightweight preview data URL.
- **View Mode Synchronization**:
  - **Page View**: Allows arbitrary cross-document interleaving (e.g., placing a PNG receipt between Page 1 and Page 2 of a PDF contract), HTML5 drag-and-drop (`application/x-studio-card-index`), and `Alt + ArrowLeft / ArrowRight` keyboard reordering.
  - **Document View**: Displays one card per uploaded file (`reorderDocumentsAndPages`) and warns when custom cross-document page interleaving is active.

### 5.2 Worker Lifecycle, Bounded Heap Memory & High-DPI Canvas Safety
- **`PDFDocumentProxy` Cleanup**: Every `pdfjs.getDocument(...)` call in `inspectPdfDocument`, `renderHighResPdfPreview`, and `exportPagesToImages` wraps execution in `try { ... } finally { await pdfJsDoc.destroy(); await loadingTask.destroy(); }`, preventing Web Worker memory accumulation across large multi-file sessions.
- **Zero Persistent Full-Res RGBA Buffers & `URL.revokeObjectURL` Hygiene**: In browsers, `decodeImageFile` never retains uncompressed `width × height × 4` RGBA pixel arrays on `StudioPageItem`, zeros out temporary `<canvas>` backing stores (`canvas.width = 0; canvas.height = 0;`) immediately after encoding, and uses browser-managed `blob:` URLs that are deterministically freed via `revokeUnusedPageBlobUrls` when pages/documents are deleted, cleared, or unmounted (safely keeping Mobile Safari well inside its Jetsam memory budget).
- **`WinAnsi` Watermark & Stamp Sanitization (`sanitizeTextForPdfFont`)**: Before measuring or drawing watermark/page-number strings with `StandardFonts.HelveticaBold` / `Helvetica`, unsupported code points (emojis, symbols like `✓`/`→`, or CJK characters) are transliterated or mapped against `font.getCharacterSet()` so non-ASCII watermarks never trigger `WinAnsi` encoding crashes.
- **High-DPI Canvas Pixel Budget (`clampCanvasViewportScale`)**: Before allocating an `<canvas>` for `300 DPI` exports of oversized architectural/poster PDFs, `clampCanvasViewportScale` bounds scale so `width <= 8,192 px`, `height <= 8,192 px`, and `width * height <= 16,777,216 px` (`4096 × 4096`), preventing silent blank canvases or browser GPU context crashes.

### 5.3 Friendly Error Translation (`errors.ts`)
Mixed batch uploads isolate failures per file so valid files still import while rejected files trigger clear, actionable alert toasts:
- **Password-Protected / Encrypted PDF**: `"<filename> is password-protected. Please unlock or decrypt it before uploading."`
- **Corrupt / Invalid PDF**: `"<filename> appears corrupt or is not a valid PDF file."`
- **Corrupt / Truncated Image**: `"<filename> appears corrupt or is not a valid image file."`
- **Unsupported Browser HEIC/HEIF**: Explains browser codec support and provides the exact `pillow-heif` Python CLI command.

---

## 6. Local Development & Automated Testing

All commands run from `/workspace/web` on **Node.js >= 22**:

```bash
cd web
npm install

# Start interactive local Vite dev server
npm run dev

# Strict TypeScript verification (zero emit)
npm run typecheck

# Single-run Vitest unit & component suite (29 tests across 4 test files)
npm test

# Production static build (defaults to './', or set VITE_BASE_PATH for GitHub Pages)
VITE_BASE_PATH=/JPG-To-PDF-Converter/ npm run build

# End-to-end Chromium Playwright suite against /JPG-To-PDF-Converter/ preview server
CI=true npm run test:e2e
```
