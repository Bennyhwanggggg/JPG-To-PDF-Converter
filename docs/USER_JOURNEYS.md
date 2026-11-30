# Complete End-to-End User Journeys & Output Integrity Verification

> **Suite Location:** [`web/e2e/user-journeys-complete.spec.ts`](../web/e2e/user-journeys-complete.spec.ts) (`npm run test:journeys`)  
> **Live Web App (GitHub Pages):** [https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/)  
> **Related Docs:** [README (`README.md`)](../README.md) · [Agent Guide (`AGENTS.md`)](../AGENTS.md) · [Testing Strategy (`TESTING.md`)](./TESTING.md) · [Web Studio (`WEB_STUDIO.md`)](./WEB_STUDIO.md) · [Offline PWA (`PWA_OFFLINE.md`)](./PWA_OFFLINE.md) · [Agent-First Design (`AGENTIC_DESIGN.md`)](./AGENTIC_DESIGN.md) · [SEO Strategy (`SEO_STRATEGY.md`)](./SEO_STRATEGY.md) · [Mobile Safari UX (`MOBILE_UX.md`)](./MOBILE_UX.md) · [Architecture (`ARCHITECTURE.md`)](./ARCHITECTURE.md) · [Changelog (`CHANGELOG.md`)](./CHANGELOG.md)

---

## 1. Journey Testing Philosophy & Zero-Crash Invariants

Superficial click-only browser tests miss silent PDF corruption, leaked redacted text streams, cross-workspace keyboard listener collisions, and mobile viewport regressions. [`web/e2e/user-journeys-complete.spec.ts`](../web/e2e/user-journeys-complete.spec.ts) drives complete real-user journeys across **OpenPDF** ([https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/)) on both **Desktop Chromium (`1440×900`)** and **Mobile Safari WebKit (`390×844` & `320×568`)**, verifying **actual exported binary bytes** alongside strict runtime invariants on every test:

1. **Zero Runtime Errors & Failed Assets (`attachJourneyGuards`):**
   - `0` uncaught `pageerror` exceptions.
   - `0` `console.error` messages.
   - `0` failed static asset requests (`requestfailed` / HTTP `>= 400`).
   - `0` external network egress requests outside `127.0.0.1` / `localhost` (`100% Client-Side In-Browser Processing`, `Zero Server Uploads`).
2. **Calm UI Invariants:**
   - `document.querySelectorAll('footer').length === 0` across the Home Hub, `404.html`, and all 17 tool routes.
   - `0` visible `Agents` buttons (`[data-agent-action="open-agent-guide"]`).
   - Zero `CNAME` file in `web/public/` or `web/dist/` (`VITE_BASE_PATH=/JPG-To-PDF-Converter/` and `VITE_BASE_PATH=/` dual compatibility).
3. **Host-Network Safety Rule:**
   - Offline Progressive Web App journeys **never** disable host Wi-Fi or touch OS network interfaces; all offline transitions strictly use Playwright's browser-context-scoped `await context.setOffline(true)` inside `try / finally` blocks.

---

## 2. Hub, Navigation, Deep-Linking, Theme, Install & 404 Recovery Journeys

| Flow Area | User Journey Steps Exercised | Verified Assertions |
| :--- | :--- | :--- |
| **Hub & Base-Path Parity** | Cold load `./` under both `/JPG-To-PDF-Converter/` and `/` base paths. | `200 OK`, all 17 tool cards rendered, `window.openpdf.listTools().length === 17`, `navigator.modelContext` WebMCP registers all 18 tools (`openpdf_inspect_pdf` + 17 tool runners). |
| **Category Pills & Live Search** | Filter across `Organize`, `Convert`, `Edit & Sign`, `Optimize`, and `All`; search exact (`Watermark PDF`), partial (`sign`), clear `X`, and zero-match (`zzzz-no-such-pdf-tool-999`). | Category card counts sum to `17`; zero-match renders empty-state recovery card and `Show all tools` restores all 17 cards. |
| **Theme Toggle & Persistence** | Toggle Light/Dark mode via `theme-toggle`, verify `document.documentElement.dataset.theme` & `localStorage['openpdf-theme']`, reload page. | Theme class and `localStorage` preference persist cleanly across full browser reload. |
| **Install App Modal** | Open `install-app-button`, switch `iPhone / iPad`, `macOS Safari`, and `Chrome / Edge` tabs, dismiss via `Escape`, close `X` button, and outside backdrop click. | Body scroll locks (`overflow: hidden`) while open and unlocks (`overflow: ''`) on all three dismissal paths. |
| **Deep-Links, Breadcrumb & History** | Cold-enter `/organise-pdf/`, switch to `/watermark-pdf/` via Quick Tool Switcher, return via `OpenPDF` breadcrumb, run `page.goBack()` / `page.goForward()`. | URL, heading (`Organise PDF` <-> `Add Watermark`), and Hub state stay synchronized across `pushState` and `popstate`. |
| **`?sample=1` Preset Auto-Loading** | Deep-link into `/merge-pdf/?sample=1`, `/pdf-scanner/?sample=1&filter=bw-document`, `/compare-pdf/?sample=1`, and `/redact-pdf/?sample=1&search=contact@openpdf.example`. | Sample documents, scan photos, comparison pairs, and search redaction boxes auto-populate with visible `[data-agent-action="export"]` controls ready on both desktop and mobile. |
| **`404.html` Unknown-Route Recovery** | Fetch & visit `/404.html` and `/unknown-nonexistent-pdf-route/`. | Pre-rendered `404.html` serves `noindex, follow` discovery links with zero `<footer>`, and client hydration recovers cleanly to the interactive 17-tool Hub. |

---

## 3. All-17-Tools Functional Journey & Byte-Verification Matrix

Every single one of the **17 canonical OpenPDF tools** is driven end-to-end (`Upload / Sample -> Configure -> Interact -> Undo/Redo -> Export -> Inspect Bytes`):

| # | Tool Slug & Live Route | Interactive Workflow Driven in Playwright | Output Byte & Structural Verification |
| :-: | :--- | :--- | :--- |
| 1 | [`merge-pdf`](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/merge-pdf/) | Upload 2 multi-page PDFs + synthetic PNG graphic, set filename + PDF Title & Author metadata, export. | `%PDF-` magic header, `PDFDocument.load()` `pageCount === 4`, Title/Author metadata match, `pdfjs-dist` text order verified. |
| 2 | [`organise-pdf`](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/organise-pdf/) | Upload 3-page PDF (`ALPHA`, `BETA`, `GAMMA`), reorder Page 2 -> Page 1, rotate `90°`, open/close Lightbox, insert blank A4 page, delete Page 3, `Ctrl+Z` Undo & `Ctrl+Shift+Z` Redo, export. | `%PDF-` header, `pageCount === 3`, `getPage(0).getRotation().angle === 90`, `BETA` on p.1, `ALPHA` on p.2, blank p.3, `GAMMA` absent. |
| 3 | [`split-pdf`](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/split-pdf/) | Upload 4-page PDF; export custom range `2-3` as merged PDF, then switch to `Burst All Pages` and export `.zip`. | Range PDF has `%PDF-`, `2` pages (`PART TWO`, `PART THREE`); Burst archive has `PK\x03\x04` ZIP magic bytes containing `4` valid single-page `%PDF-` files via `JSZip`. |
| 4 | [`jpg-to-pdf`](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/jpg-to-pdf/) | Upload synthetic JPEG + PNG fixtures, exercise Undo/Redo on import, select `US Letter` portrait + `10mm` margin, export. | `%PDF-` header, `pageCount === 2`, exact US Letter MediaBox (`612 × 792 pt`). |
| 5 | [`pdf-to-jpg`](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/pdf-to-jpg/) | Upload 2-page PDF; export Page `1` at `150 DPI` PNG, then export all pages at `300 DPI` JPG ZIP. | Single PNG starts with `\x89PNG\r\n\x1a\n`; multi-page ZIP starts with `PK\x03\x04` and unpacks `2` `.jpg` entries starting with `\xFF\xD8\xFF`. |
| 6 | [`compress-pdf`](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/compress-pdf/) | Upload 3-page PDF with embedded raster image, toggle `Lossless` and `Extreme` presets, verify live stats card, export. | `%PDF-` header, `PDFDocument.load()` `pageCount === 3`, live compressed byte telemetry verified. |
| 7 | [`unlock-pdf`](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/unlock-pdf/) | Upload real RC4-40 encrypted PDF (`vault2026`), test wrong password error, toggle password visibility, decrypt & export. | Accessible error on wrong password; unlocked output has `%PDF-`, `isEncrypted === false`, `pageCount === 1`, and embedded 200 DPI decrypted page image. |
| 8 | [`pdf-scanner`](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/pdf-scanner/) | Upload JPEG photo + load sample scan, apply `B&W Document` filter, rotate scan `90°`, export A4 PDF. | `%PDF-` header, `pageCount === 2`, Page 1 rotation `90°`. |
| 9 | [`page-numbers`](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/page-numbers/) | Upload 3-page PDF, select `bottom-right` + `Page 1 of N` + `Start on Page = 2` (skip cover), export. | `%PDF-` header, `pdfjs-dist` confirms Page 1 unnumbered, Page 2 has `Page 1 of 2`, Page 3 has `Page 2 of 2`. |
| 10 | [`watermark-pdf`](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/watermark-pdf/) | Stamp tiled text watermark (`INTERNAL AUDIT COPY`), export; switch to `Image / Logo` tab, upload PNG seal, export. | Both exports produce valid 3-page `%PDF-` files; text watermark verified in `pdfjs-dist` content stream across pages. |
| 11 | [`rotate-pdf`](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/rotate-pdf/) | Upload mixed Portrait/Landscape 3-page PDF, toggle `Even Pages`, `Reset (0°)`, then `180°`, export. | `%PDF-` header, all 3 pages have `getRotation().angle === 180`. |
| 12 | [`html-to-pdf`](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/html-to-pdf/) | Switch templates, enter custom HTML containing `<script>` tag, verify `<iframe sandbox="">` strips script, select `Letter` + `Landscape`, export. | `%PDF-` header, landscape Letter dimensions (`792 × 612 pt`), `pdfjs-dist` extracts rendered heading & currency text. |
| 13 | [`compare-pdf`](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/compare-pdf/) | Upload two 2-page PDFs (`$8,200` vs `$12,900` on p.1, identical p.2), switch `Side-by-Side`, `Overlay Slider` (`Opacity Blend`), `Text Diff`, and page pills, export report. | Diff badges report `1 of 2 page(s) changed`; exported Comparison Report PDF has `%PDF-` and embeds both filenames & summary. |
| 14 | [`edit-pdf`](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/edit-pdf/) | Load 2-page Multi-Font Showcase PDF -> inline text edit -> `sans`/`mono`/`serif`, bold, italic, `0.1pt` size stepper (`11.5pt` <-> `12.5pt`), `#dc2626` color -> drag `text-resize-e` handle to reflow paragraph -> `+ Text` single-click & marquee -> add/move/resize PNG image -> delete item -> `Ctrl+Z` Undo & `Meta+Shift+Z` Redo -> edit Page 2 -> export. | `%PDF-` header; `extractEditablePageElements` proves edited `mono` italic `#dc2626` heading, single-click note, Page 2 attestation, added image XObject, and absence of deleted box. |
| 15 | [`sign-pdf`](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/sign-pdf/) | Draw ink stroke on pad (verify auto-crop enables `Place on Page`, Clear disables, redraw in Blue ink), place, drag & resize (`sig-resize-se`); Type signature + `Initials` (`ER`); Upload PNG signature; add `Date` stamp + Signer/Date caption; Undo/Redo; export. | `%PDF-` header, `2` pages, `>= 4` embedded signature/stamp XObjects on Page 1 plus `Dr. Evelyn Reed` & `2026-11-30` caption text. |
| 16 | [`redact-pdf`](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/redact-pdf/) | Upload 2-page PDF with secret token (`NUCLEAR-CLEARANCE-CODE-7741-OMEGA`), email PII, and Title/Author metadata; click `+ Email` chip + draw manual redaction marquee; Undo/Redo; export. | `pdfjs-dist` `getTextContent()` AND raw Latin-1 byte scan confirm **zero** occurrences of secret token, email, or Author/Title metadata on Page 1 while unredacted Page 2 remains vector-searchable. |
| 17 | [`crop-pdf`](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/crop-pdf/) | Upload A4 PDF, apply `10% Trim` preset, drag `crop-handle-se`, set `Top/Bottom 15%` & `Left/Right 10%`, Undo/Redo, export. | `%PDF-` header, `getCropBox()` dimensions equal `476.22 × 589.32 pt` (`80% × 70%` of A4). |

---

## 4. Mobile Safari (`390×844` & `320×568`) & Offline PWA (`context.setOffline(true)`) Journeys

1. **Mobile Safari Ergonomics (`390×844` iPhone 14 & `320×568` iPhone SE):**
   - Verifies single-line sticky glass header (`height <= 56px`), strict zero horizontal overflow (`scrollWidth <= innerWidth`), and `>= 16px` computed font sizes on inputs to prevent iOS Safari auto-zoom.
   - Exercises the sticky `mobile-action-dock`, slide-up `mobile-options-sheet` drawer, `sign-pdf` `visual-mobile-dock`, and `html-to-pdf` `Code`/`Preview` mobile tab switcher + `standalone-mobile-dock` export.
2. **100% Offline Service Worker Journey (`context.setOffline(true)`):**
   - Waits for `navigator.serviceWorker.ready` and active `sw.js` controller on the production preview build (`VITE_BASE_PATH=/JPG-To-PDF-Converter/`).
   - Enables `await context.setOffline(true)` (never touching host Wi-Fi/OS interfaces), verifies the `Offline Mode` banner, performs a cold `page.reload()`, navigates offline to `/jpg-to-pdf/` (converts JPEG + PNG -> `%PDF-`) and `/edit-pdf/` (proving `pdf.worker` runs from Service Worker precache, edits text inline, and exports `%PDF-`), then restores `await context.setOffline(false)`.

---

## 5. Bugs Uncovered & Fixed via User Journey Verification

Building and executing `web/e2e/user-journeys-complete.spec.ts` uncovered and resolved four real user-facing bugs:

1. **Blank Page Insertion Export Failure (`web/src/App.tsx`, `web/src/lib/pdfEngine.ts`):**
   - *Symptom:* Clicking `+` (`Insert blank page after`) in `Organise PDF` / `Merge PDF` and exporting in default `A4` mode failed with `"Can't embed page with missing Contents"` because `pdf-lib`'s `outPdf.embedPage(srcPage)` throws when a `/Page` has no `/Contents` stream.
   - *Fix:* `handleInsertBlankAfter` in `App.tsx` now draws an explicit white A4 rectangle so generated blank pages carry a valid `/Contents` stream, and `exportWorkspaceToPdf` in `pdfEngine.ts` safely guards `Boolean(srcPage.node.Contents())` so external PDFs containing streamless blank pages also export cleanly (backed by a new Vitest regression test in `web/tests/codecsAndPdfEngine.test.ts`).
2. **Cross-Workspace `Ctrl/Cmd+Z` Undo Collision (`web/src/App.tsx`):**
   - *Symptom:* Pressing `Ctrl+Z` / `Cmd+Z` inside `Edit PDF`, `Sign PDF`, `Redact PDF`, or `Crop PDF` simultaneously fired `App.tsx`'s global Page Grid `keydown` Undo listener in the background (`"Undid: Added 2 pages"`), mutating shared document state while the user was undoing canvas annotations.
   - *Fix:* Scoped `App.tsx`'s global `keydown` Undo/Redo listener strictly to `gridShortcutsActive` (`showGridStudio`).
3. **`?sample=1` & URL Deep-Link Presets on Standalone/Canvas Tools (`web/src/components/StandaloneToolsWorkspace.tsx`, `web/src/components/canvas/RedactPdfStudio.tsx`, `web/src/components/canvas/CropPdfStudio.tsx`, `web/src/App.tsx`):**
   - *Symptom:* Navigating directly to `/pdf-scanner/?sample=1` or `/compare-pdf/?sample=1` left workspaces empty instead of auto-loading sample inputs, and URL query presets (`?filter=`, `?search=`, `?margin=`, `?angle=`, `?position=`, `?format=`, `?watermark=`) were not initialized on mount.
   - *Fix:* Wired `parseUrlDeepLinkParams(window.location.search)` initialization across `StandaloneToolsWorkspace`, `RedactPdfStudio`, and `CropPdfStudio`, with automatic sample scan and comparison-pair loading for `?sample=1`.
4. **Missing `data-agent-action="export"` on Mobile Standalone Sticky Dock (`web/src/components/StandaloneToolsWorkspace.tsx`):**
   - *Symptom:* On `< 1024px` viewports (`390×844` and `320×568`), `pdf-scanner`, `html-to-pdf`, and `compare-pdf` hide desktop export buttons in favor of `btn-mobile-standalone-export`, which lacked `data-agent-action="export"`.
   - *Fix:* Added `data-agent-action="export"` onto `btn-mobile-standalone-export` for 100% mobile/desktop selector parity.

---

## 6. GitHub Actions CI Enforcement & Local Commands

`web/e2e/user-journeys-complete.spec.ts` is explicitly executed on every push and pull request in [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) (`Run Complete User Journeys E2E (e2e/user-journeys-complete.spec.ts)` via `npm run test:journeys` across both `chromium-desktop` and `webkit-mobile-safari`), and guarded by [`scripts/validate_ci_and_docs.py`](../scripts/validate_ci_and_docs.py).

```bash
# Run CI & docs validator + Python CLI suite
python3 scripts/validate_ci_and_docs.py -v
pytest -v

# Run Web Studio typecheck, Vitest, GitHub Pages subpath build & Complete User Journeys E2E
cd web
npm run lint
npm test
VITE_BASE_PATH=/JPG-To-PDF-Converter/ npm run build
test ! -e dist/CNAME
VITE_BASE_PATH=/JPG-To-PDF-Converter/ CI=true npm run test:journeys
```
