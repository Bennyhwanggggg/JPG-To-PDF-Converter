# OpenPDF Web Studio (`web/`): Clean Aesthetic, Zero-Footer UX & Offline PWA Architecture

> **Surface:** 100% Client-Side Static Progressive Web Application (`web/`)  
> **Live Domain:** [https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/)  
> **Related Docs:** [README](../README.md) · [Local Development (`LOCAL_DEVELOPMENT.md`)](./LOCAL_DEVELOPMENT.md) · [Offline PWA (`PWA_OFFLINE.md`)](./PWA_OFFLINE.md) · [Agent-First Design (`AGENTIC_DESIGN.md`)](./AGENTIC_DESIGN.md) · [SEO Strategy (`SEO_STRATEGY.md`)](./SEO_STRATEGY.md) · [Mobile & Responsive UX (`MOBILE_UX.md`)](./MOBILE_UX.md) · [Product Requirements (`PRD.md`)](./PRD.md) · [System Architecture (`ARCHITECTURE.md`)](./ARCHITECTURE.md) · [Testing Strategy (`TESTING.md`)](./TESTING.md) · [CLI Reference (`CLI.md`)](./CLI.md)

---

## 1. Architectural Overview & Calm Design Principles

**OpenPDF** ([https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/)) is a zero-backend React 19 + TypeScript + Tailwind CSS v4 + Vite 6 Progressive Web App engineered for **100% local in-browser execution** across all **17 essential PDF and image tools**, styled with **Apple / Linear / Raycast / Craft** restraint:

- **Zero-Footer, Zero-Clutter Visual Hierarchy:** `<footer>` elements, header `Agents` button clutter, bottom marketing walls, and visible FAQ accordions are completely removed from the interactive UI (`document.querySelectorAll('footer').length === 0` across all 18 routes). Structured Schema.org JSON-LD (`WebApplication`, `Organization`, `ItemList`, `BreadcrumbList`, `FAQPage`) and `sr-only` `<div data-seo-prerender>` semantic markup preserve 100% search and `Is Agentic` discoverability without adding visual noise or causing an unstyled flash before React mounts.
- **Refined Light & Obsidian Dark Surfaces:** Uses a subtle radial ambient backdrop (`#f8fafc` in light mode; `#0b0f19` deep obsidian in dark mode), elevated hairline cards (`rounded-2xl`, `border-slate-200/75 dark:border-slate-800/80`), soft duotone category icon squircles, and concise 4–6 word tool descriptions.
- **Ultra-Clean Sticky Glass Header (`App.tsx`):** Single-line `backdrop-blur-xl bg-white/80 dark:bg-[#0b0f19]/80` top bar with the sleek **OpenPDF** home mark, a subtle `/ <Tool Name>` breadcrumb dropdown switcher when inside a tool, and icon-first right-hand controls (`Undo`/`Redo` scoped strictly to history-backed workspaces, compact `Install` trigger when not in standalone mode, and `Light/Dark` theme toggle).
- **Live-vs-Local Parity (`pwa.ts` + `sw.js`):** Registers `/sw.js` with `{ updateViaCache: 'none' }` in production only (`import.meta.env.PROD`), triggers `registration.update()` on load and `visibilitychange`, calls `self.skipWaiting()` unconditionally at the end of `install` and `self.clients.claim()` in `activate`, fetches online HTML navigations with `{ cache: 'no-cache' }` before falling back to precache offline, and automatically unregisters lingering localhost Service Workers during `vite dev` (`import.meta.env.DEV`).

---

## 2. All 17 Free Client-Side OpenPDF Tools

| # | Slug & Live Route | Category | Workspace Surface | Key Capabilities |
| :-: | :--- | :--- | :--- | :--- |
| 1 | [`merge-pdf`](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/merge-pdf/) | Organize | Page Grid Studio | Multi-PDF & image upload, pointer/keyboard reorder, lossless vector `copyPages` merge. |
| 2 | [`split-pdf`](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/split-pdf/) | Organize | Page Grid Studio | Visual selection, Extract Selected (1 PDF), Custom Ranges (`1-2, 3`, ZIP), Every N Pages (ZIP), Burst All Pages (ZIP). |
| 3 | [`organise-pdf`](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/organise-pdf/) | Organize | Page Grid Studio | Touch/mouse drag-reorder, rotate CW/CCW, duplicate, insert blank A4 pages, delete + Undo/Redo (`Cmd/Ctrl+Z` & Undo toast), HD lightbox. |
| 4 | [`jpg-to-pdf`](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/jpg-to-pdf/) | Convert | Page Grid Studio | JPG, PNG, WebP, GIF, BMP, SVG, AVIF, multi-page TIFF, and ICO (+ Safari native HEIC), EXIF orientation `1..8`, A4/Letter/Legal/Fit sizing. |
| 5 | [`pdf-to-jpg`](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/pdf-to-jpg/) | Convert | Page Grid Studio | Exports JPG, PNG, WebP, and 24-bit Windows BMP at `72 / 150 / 300 DPI` with range filtering and 1-click ZIP export. |
| 6 | [`compress-pdf`](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/compress-pdf/) | Optimize | Standalone Card | **Recommended**, **Extreme**, and **Lossless** (`useObjectStreams: true`) presets with live Original vs Compressed size and `%` saved card. |
| 7 | [`unlock-pdf`](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/unlock-pdf/) | Optimize | Standalone Card | Auto-strips owner restrictions with `""`; 1-click **Try Locked PDF** sample; `>= 16px` password field + Show/Hide toggle for open-password PDFs. |
| 8 | [`pdf-scanner`](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/pdf-scanner/) | Convert | Standalone Card | Live `getUserMedia` camera viewfinder (`MediaStreamTrack.stop()` on close), mobile `<input capture="environment">`, Magic Color, Grayscale & B&W filters. |
| 9 | [`edit-pdf`](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/edit-pdf/) | Edit & Sign | Interactive WYSIWYG Studio | **Direct in-place PDF text & image editing** (`sans`/`serif`/`mono`, bold/weight, italic, `0.1pt` size stepper, ink color sampling, paragraph reflow with width handles, clean background source masking, floating contextual pill toolbar) + added text, pen, highlighter, whiteout, shapes, region lift & image stamps. |
| 10 | [`sign-pdf`](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/sign-pdf/) | Edit & Sign | Interactive Studio | Smooth touch/pen pad with **auto-cropped drawn ink & 1-click page placement**, typed cursive/serif signature, uploaded stamp, initials, optional Signer Name & Date caption + `Apply to all pages`. |
| 11 | [`page-numbers`](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/page-numbers/) | Edit & Sign | Standalone Card | 6 header/footer positions, 6 formats (`1`, `Page 1`, `1 / N`, `Page 1 of N`, Roman `i`/`I`), cover-page skip, custom start number. |
| 12 | [`watermark-pdf`](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/watermark-pdf/) | Edit & Sign | Standalone Card | Text or Image/Logo watermark, 9-point placement grid + Tiled Mosaic Repeat, configurable opacity, angle, size, and color. |
| 13 | [`crop-pdf`](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/crop-pdf/) | Organize | Interactive Studio | Interactive crop box overlay + margin trim (`pt`/`mm`/`%`) across `All`, `Even`, `Odd`, or current pages via lossless `CropBox`/`MediaBox`. |
| 14 | [`rotate-pdf`](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/rotate-pdf/) | Organize | Standalone Card | Smart batch pills (**All 90° CW**, **All 90° CCW**, **180°**, **Portrait Only**, **Landscape Only**, **Even**, **Odd**, **Reset**) + lossless output. |
| 15 | [`html-to-pdf`](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/html-to-pdf/) | Convert | Standalone Split | Split HTML editor + XSS-sanitized `<iframe sandbox="">` live preview, **Invoice / Resume / Report** templates, `.html` upload, vector PDF export. |
| 16 | [`redact-pdf`](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/redact-pdf/) | Optimize | Interactive Studio | Search & Redact + 1-click PII regex chips (**Email**, **Phone**, **SSN**, **Card**); bitmap-flattens redacted pages & scrubs metadata. |
| 17 | [`compare-pdf`](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/compare-pdf/) | Edit & Sign | Standalone Diff | Dual **Original PDF (A)** & **Revised PDF (B)** dropzones, similarity `%` badge, interactive Overlay Slider, Visual Diff + Text Diff, and downloadable **Comparison Report PDF**. |

---

## 3. Verification Commands

```bash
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
