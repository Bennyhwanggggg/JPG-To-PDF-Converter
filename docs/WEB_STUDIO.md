# Client-Side Web Studio (`web/`): Mobile Safari & Responsive UX Architecture

> **Surface:** 100% Client-Side Static Single-Page Application (`web/`)  
> **Live Target:** `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/`  
> **Related Docs:** [README](../README.md) · [Product Requirements (`PRD.md`)](./PRD.md) · [System Architecture (`ARCHITECTURE.md`)](./ARCHITECTURE.md) · [Testing Strategy (`TESTING.md`)](./TESTING.md) · [CLI Reference (`CLI.md`)](./CLI.md) · `docs/MOBILE_UX.md`

---

## 1. Architectural Overview & Privacy Guarantee

The **PDF & Image Web Studio** (`web/`) is a zero-backend React 19 + TypeScript + Tailwind CSS v4 + Vite 6 application engineered for **100% on-device execution**. Every file dropped or selected from an iPhone Camera Roll, Apple Files, or desktop folder is decoded, previewed, reordered, rotated, stamped, and synthesized strictly inside browser memory:

- **Zero Network Egress:** No document bytes, filenames, or telemetry ever leave the browser sandbox. The `pdfjs-dist` worker is bundled locally at build time via Vite `?url` asset emission (`import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'`), honoring `VITE_BASE_PATH=/JPG-To-PDF-Converter/` on GitHub Pages with zero external CDN requests.
- **Two-Tier Memory Pipeline:** Importing files creates lightweight downscaled preview thumbnails (`<= 420px` edge) backed by `ObjectURL` references while holding each source file's compressed `Uint8Array` once per `SourceDocument`. High-resolution rasterization executes sequentially page-by-page only during export, immediately releasing intermediate `<canvas>` backing stores (`canvas.width = 0; canvas.height = 0`).

```text
web/
├── index.html                        # viewport-fit=cover, dynamic theme-color, apple-mobile-web-app-capable
├── package.json                      # dev, typecheck, test, build, preview, pretest:e2e, test:e2e
├── playwright.config.ts              # chromium-desktop (1440x900) + webkit-mobile-safari (iPhone 14)
├── vite.config.ts                    # VITE_BASE_PATH subpath support + Vitest jsdom config
├── scripts/
│   └── ensure-playwright-browsers.mjs
├── src/
│   ├── App.tsx                       # Responsive Studio shell, Undo/Redo, scroll lock, sticky mobile dock
│   ├── index.css                     # 100dvh, safe-area insets, >=16px mobile inputs, <=450px landscape rules
│   ├── components/
│   │   ├── ToolHub.tsx               # Smallpdf-inspired empty-state launcher + sample file quickstart
│   │   ├── PageGrid.tsx              # 2-col mobile / 3-4-col desktop grid + Pointer-Event touch reorder
│   │   ├── InspectorControls.tsx     # Shared settings form across Desktop sidebar & Mobile bottom sheet
│   │   ├── MobileBottomSheet.tsx     # Swipe- & backdrop-dismissible 82dvh mobile options drawer
│   │   └── LightboxModal.tsx         # Safe-area, landscape-unclipped full-screen preview + touch swipe
│   └── lib/
│       ├── errors.ts                 # Typed error hierarchy (HEIC, Encrypted PDF, Corrupt, Unsupported)
│       ├── exif.ts                   # JPEG APP1 EXIF orientation (1..8) parser & transform helper
│       ├── bmpCodec.ts               # Pure-TS uncompressed BMP decoder & encoder
│       ├── pngCodec.ts               # Pure-TS RGBA -> PNG encoder & alpha background compositor
│       ├── imageCodecs.ts            # 9 core formats + HEIC/PDF sniffer, UTIF multi-page TIFF, ICO, SVG
│       ├── pdfWorker.ts              # Local bundled pdfjs-dist worker (?url)
│       ├── pdfEngine.ts              # pdf-lib + pdfjs-dist + JSZip import/export/split/preview pipeline
│       ├── pageRanges.ts             # Natural filename sort + 1-based range parser & validator
│       ├── history.ts                # 40-step Undo/Redo stack, UI state pruning & ObjectURL GC
│       ├── touchReorder.ts           # Pure 2D grid pointer-drag hit-testing & rAF edge auto-scroll
│       ├── fileShare.ts              # Native iOS Web Share API (navigator.share) + 60s download cleanup
│       └── sampleFiles.ts            # In-memory 3-file sample generator (PDF + SVG + transparent PNG)
├── tests/                            # 4 Vitest unit & component suites (25 tests)
└── e2e/
    └── studio.spec.ts                # Dual-engine Chromium + WebKit Mobile Safari E2E suite (8 runs)
```

---

## 2. Smallpdf-Inspired Workflow Hub & Desktop/Mobile Ergonomics

### 2.1 Empty-State Hub & Instant Onboarding (`ToolHub.tsx`)
When no pages are loaded, the Studio presents a focused hero dropzone paired with **four color-accented workflow cards** inspired by Smallpdf and iLovePDF:
1. **Organize & Merge** (Indigo): Combine PDFs and images, reorder pages visually, rotate sideways scans, and stamp page numbers or watermarks.
2. **Images to PDF** (Rose): Convert `JPG`, `PNG`, `WebP`, `TIFF` (single & multi-page), `SVG`, `AVIF`, `GIF`, `BMP`, and `ICO` (plus `HEIC` on Safari) into `A4`, `Letter`, `Legal`, or `Fit Original` PDFs.
3. **PDF to Images** (Amber): Rasterize PDF pages at `72`, `150`, or `300 DPI` into `PNG`, `JPG`, or `WebP` (direct file download for 1 page, bundled `.zip` via `JSZip` for multi-page exports).
4. **Split & Extract** (Emerald): Extract custom 1-based page ranges (`1-3, 5`), selected grid cards, fixed `N`-page chunks, or burst every page into individual PDFs.

Tapping **Try with Sample Files** synthesizes a 2-page vector PDF, a landscape SVG diagram, and a transparent RGBA PNG badge in browser memory (`< 30ms`) so users can explore every feature in one tap.

### 2.2 Responsive Breakpoint Split (`< lg` Mobile vs. `>= lg` Desktop)
- **Desktop (`>= 1024px`):** Side-by-side layout pairing the 3–4 column thumbnail canvas with a **persistent right-hand Inspector sidebar** (`360–380px`).
- **Mobile & Portrait Tablet (`< 1024px`):** Gives the **2-column thumbnail grid** 100% of viewport width and vertical space, anchored by a thumb-friendly **Sticky Bottom Action Dock** (`+ Add`, `Options · <Preset>`, and primary `Export PDF` / `Export Images` / `Split PDF` CTA) that opens a swipe- and backdrop-dismissible **Mobile Bottom-Sheet Drawer** (`max-h-[82dvh]`).

---

## 3. Mobile Safari First-Class Engineering

### 3.1 Dynamic Viewport (`dvh`), Safe Areas & Ultra-Narrow / Landscape Fit
- **Viewport Meta (`web/index.html`):** Uses `width=device-width, initial-scale=1, viewport-fit=cover` with dynamic `<meta name="theme-color">` (`#f8fafc` light / `#020617` dark). Never sets `maximum-scale=1` or `user-scalable=no`, preserving full WCAG 1.4.4 pinch-to-zoom accessibility.
- **Dynamic Viewport & Safe Areas (`web/src/index.css`):** Uses `100dvh` (with `100vh` fallback) and `env(safe-area-inset-top/right/bottom/left)` across the sticky header, sticky bottom action dock, bottom sheet, floating Undo toast, and lightbox modal. `.workspace-scroll-clearance` guarantees the bottom row of page cards scrolls completely clear of the sticky dock even in shrunk `390×660` toolbar-expanded viewports.
- **`320×568` Ultra-Narrow Phone Fit:** `"PDF Studio"` uses `whitespace-nowrap`, the 4-tab mode bar uses `grid-cols-4` with concise `< sm` labels (`Organize`, `Img → PDF`, `PDF → Img`, `Split`) so **all 4 modes remain 100% visible simultaneously with zero horizontal tab scrolling** even at `320px`, and the sticky bottom dock uses concise `< sm` CTA labels (`Export PDF`, `Export Images`, `Split PDF`).
- **Short-Height Landscape Chrome (`@media (max-height: 450px)`):** Tightens header, mode bar, bottom dock, and lightbox chrome heights on `844×390` landscape iPhones to maximize vertical space for document thumbnails and previews.

### 3.2 Zero Mobile Safari Auto-Zoom on Form Controls
Every `<input>`, `<select>`, and `<textarea>` renders at `font-size: 16px` (`text-base`, enforced via CSS media rule `< 1024px` and `lg:text-sm` on desktop) so tapping filename, page range, margin, or watermark inputs inside the bottom sheet never triggers forced WebKit viewport zoom.

### 3.3 W3C Pointer-Event Touch Drag-and-Drop (`PageGrid.tsx` & `touchReorder.ts`)
Because iOS Mobile Safari ignores HTML5 `draggable="true"` on touch gestures:
- Each page card renders a dedicated **`#N` grip handle** (`min-h-[40px]`, `.touch-drag-handle`) scoped with `touch-action: none`, `-webkit-user-select: none`, and `-webkit-touch-callout: none`.
- Card thumbnails and whitespace keep default `pan-y` touch behavior so **1-finger vertical momentum scrolling** across multi-row grids never fights card dragging.
- Persistent synchronous `pointerDragRef` listeners compute the live target slot from layout bounding boxes (`computeGridReorderIndex`), render a floating lifted badge + insertion indicator (`Drop → #N`), run a `requestAnimationFrame` edge auto-scroll loop near the sticky header and sticky bottom dock, and cancel cleanly on `pointercancel`, `Escape`, `window` `blur`, or `document` `visibilitychange` (iOS Control Center / App Switcher interruptions).

### 3.4 Background Body Scroll Lock & Resize Hygiene
Whenever `mobileSheetOpen` or `previewPage` (Lightbox) is active, an effect locks `document.body.style.overflow = 'hidden'` and restores the previous `overflow` value on cleanup, preventing iOS touch gestures on modal chrome/backdrops from scrolling the underlying workspace. Resizing the window to `>= 1024px` (`lg`) automatically closes `mobileSheetOpen`.

### 3.5 Landscape-Safe Full-Screen Lightbox Preview (`LightboxModal.tsx`)
- The modal stage uses `min-h-0 flex-1 overflow-hidden flex items-center justify-center` and renders the preview `<img>` with `max-h-full max-w-full object-contain` (with live `0°/90°/180°/270°` rotation baked into the upright preview bitmap via `renderPageHighResPreview`), guaranteeing zero vertical or horizontal clipping on both portrait (`390×844`) and short landscape (`844×390`) iPhones.
- Supports single-finger horizontal swipe navigation between pages (ignoring multi-touch gestures so 2-finger pinch-zoom never flips pages) alongside `>= 44×44px` `Prev`, `Rotate CCW`, `Rotate CW`, `Zoom`, `Delete`, and `Next` controls.

### 3.6 Undo / Redo Stack, UI State Pruning & Memory Cap (`history.ts`)
- **40-Step Bounded History (`MAX_HISTORY_STEPS = 40`, meeting the `>= 25` target in `docs/MOBILE_UX.md`):** Safe on Mobile Safari's tight Jetsam tab memory budget because every `WorkspaceSnapshot` shares immutable `thumbnailUrl` (`blob:`/`data:`) strings and `SourceDocument.bytes` (`Uint8Array`) references structurally rather than cloning pixel buffers.
- **Undo-Safe `ObjectURL` Garbage Collection:** `URL.revokeObjectURL` runs only when a `blob:` URL is no longer referenced anywhere in `past ∪ present ∪ future` (or on unmount), ensuring deleted pages restored via `Cmd/Ctrl+Z`, header Undo, or the floating **Undo** toast retain crisp thumbnails without leaking memory.
- **UI State Reconciliation (`reconcileWorkspaceUiState`):** Both `handleUndo` and `handleRedo` prune `selectedIds` against restored `pages` and clear `previewPageId` if the previewed page no longer exists in the restored snapshot.

### 3.7 Native iOS Share Sheet (`fileShare.ts`) & Canvas Ceiling (`imageCodecs.ts`)
- **Web Share API Level 2:** After export, when `navigator.canShare?.({ files: [file] })` is supported (Mobile Safari on iOS/iPadOS), the **Export Ready** banner surfaces a **Share / Save to Files** button invoking `navigator.share({ files: [file], title })` on a fresh user tap, treating `AbortError` (sheet dismissal) as a clean no-op, alongside **Download Again** (with a `60s` delayed `URL.revokeObjectURL` window for background WebKit blob reads).
- **WebKit `16.7 MP` Canvas Ceiling & `WinAnsi` Font Safety:** `clampDimensionsForWebKitCanvas` caps every rasterized `<canvas>` at `<= 16,777,216` pixels (`4096 × 4096` area equivalent) so `300 DPI` PDF exports and high-megapixel camera photos never hit blank WebKit canvas allocation failures, while `sanitizeTextForPdfFont` transliterates common symbols (`✓`, `→`) and filters unsupported codepoints against `font.getCharacterSet()` before `widthOfTextAtSize` / `drawText` so emojis or CJK watermark strings never crash PDF synthesis.

---

## 4. Verification & Automated Test Coverage

Run all Web Studio checks locally from `web/`:

```bash
cd web
npm ci
npm run typecheck
npm test
VITE_BASE_PATH=/JPG-To-PDF-Converter/ npm run build
CI=true npm run test:e2e
```

| Suite | Tooling | Count | Key Invariants Verified |
| :--- | :--- | :---: | :--- |
| **Unit & Component Tests** | `Vitest` + Testing Library (`web/tests/*.test.{ts,tsx}`) | **25 tests** (`4` files) | Natural filename sort, range parser/validator, `40`-step Undo/Redo + `ObjectURL` retention/eviction, `selectedIds` & `previewPageId` pruning on Undo/Redo, `navigator.share` + `AbortError` handling, 2D pointer reorder math, `blur`/`visibilitychange` drag cancellation, WebKit `16.7 MP` canvas clamp, `WinAnsi` non-ASCII watermark/page-number sanitization, EXIF orientation, `pdf-lib` synthesis/split, HEIC `pillow-heif` hint, encrypted/corrupt file isolation, body scroll lock, and `>=1024px` sheet auto-close. |
| **Cross-Browser Desktop & Mobile Safari E2E** | `Playwright` (`chromium-desktop` `1440×900` + `webkit-mobile-safari` `iPhone 14`) | **8 E2E runs** (`4` specs × `2` engines) | Multi-format PDF synthesis (`%PDF-`), `PDF -> Images` `.zip` (`PK`), range split, toast Undo recovery, corrupt/unsupported alerts, zero external network requests, zero horizontal overflow (`390×844`, `375×667`, `320×568`), all 4 mode tabs visible at `320px`, `>= 16px` mobile inputs, `390×660` shrunk toolbar dock clearance, WebKit pointer drag-and-drop reorder, `844×390` landscape preview modal zero clipping, and `document.body.style.overflow` lock/restore. |
