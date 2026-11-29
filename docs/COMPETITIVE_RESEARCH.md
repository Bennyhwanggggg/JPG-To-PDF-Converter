# Competitive Research: Image & PDF Conversion Ecosystem

> **Document Status:** Accepted (v2.1 Product, Mobile UX & Architecture Discovery)  
> **Related Docs:** [Mobile & Responsive UX (`MOBILE_UX.md`)](./MOBILE_UX.md) · [Product Requirements (`PRD.md`)](./PRD.md) · [Architecture (`ARCHITECTURE.md`)](./ARCHITECTURE.md) · [Testing Strategy (`TESTING.md`)](./TESTING.md) · [Changelog (`CHANGELOG.md`)](./CHANGELOG.md)

---

## 1. Executive Summary

Online "JPG to PDF" and document-utility tools represent one of the highest-volume utility software categories on the web, used daily for sensitive personal and business records: identity documents, police checks, tax receipts, signed contracts, medical records, academic transcripts, and design assets.

Despite mature incumbents, users today face an uncomfortable trade-off:

1. **Cloud SaaS converters** (*iLovePDF, Smallpdf, PDF24 Tools, Sejda, Adobe Acrobat Online, PDFCandy*) deliver approachable drag-and-drop UX, **but require uploading sensitive documents to third-party servers**, split formats across siloed landing pages, and gate batch limits, page reordering, or repeat usage behind subscription paywalls, hourly task throttles, or ad-heavy interfaces.
2. **Developer CLI tools** (*`img2pdf`, `pymupdf`, `qpdf`, `pypdf`, ImageMagick*) process files locally with zero cloud exposure and scriptable speed, **but lack visual page-level organization** (drag-and-drop mixed PDF + image page grids, live rotation preview, watermark positioning) and each individual tool typically covers only half of the bidirectional Image <-> PDF lifecycle.

**Strategic Positioning for `JPG-To-PDF-Converter` v2.0:**  
Deliver a **dual-surface, open-source document toolkit** combining:
- A **100% client-side Static Web Studio** hosted on GitHub Pages (`WebAssembly` / HTML5 Canvas + `pdf-lib` + `pdfjs-dist` + `jszip`) where **bytes never leave the user's browser**, with zero account walls, zero hourly task caps, and unified multi-format workspaces.
- A **ergonomic, non-destructive Python CLI & library (`imgpdf/` + `main.py`)** supporting bidirectional multi-format conversion (`JPG`, `PNG`, `WebP`, `GIF`, `BMP`, `TIFF`, `SVG`, `AVIF`, `ICO` <-> `PDF`), lossless structural PDF operations (merge, split, extract, rotate), and stamping (page numbers, text watermarks).

---

## 2. Evaluation Criteria

We evaluated six leading web platforms and five CLI/library ecosystems across seven dimensions:

| Dimension | Why It Matters |
| :--- | :--- |
| **Privacy & Data Residency** | Identity documents, background checks, and financial records should not transit external cloud storage buckets or linger on remote servers for 1–2 hours. |
| **Format Breadth (Input & Output)** | Modern workflows mix `JPG`, `PNG` (with alpha), `WebP`, `AVIF`, animated/static `GIF`, `BMP`, multi-page `TIFF`, vector `SVG`, and `ICO` alongside existing `PDF` files. |
| **Page-Level Organization UX** | Users rarely convert a single image in isolation; they combine receipts + existing PDFs, reorder pages visually, rotate sideways scans, delete stray pages, and add page numbers. |
| **Free-Tier Friction & Paywalls** | Task-per-hour throttles, low file-count caps, watermarked outputs, or mandatory sign-in walls break user trust mid-workflow. |
| **Layout & Aspect-Ratio Fidelity** | Naive converters stretch images to A4 or crop content; high-craft tools support fit-to-page, original image dimensions, configurable margins, orientation, and background fill. |
| **Offline & Automation Support** | Power users and CI pipelines need deterministic command-line execution (`glob` inputs, batch folders, exit codes) alongside interactive browser tools. |
| **Operational Cost & Hosting** | A zero-backend static architecture eliminates server compute bills, upload bandwidth costs, GDPR/data-retention liabilities, and rate-limiting requirements. |

---

## 3. Online Web Tools Landscape

### 3.1 Competitor Profiles

#### 1. iLovePDF (`ilovepdf.com`)
- **UX Strengths:** Industry-benchmark card grid UX; intuitive drag-and-drop thumbnail sorting; clean right-hand configuration sidebar with page orientation (*Portrait / Landscape*), page size (*Fit, A4, US Letter*), margin presets (*No margin, Small, Big*), and a "Merge all images in one PDF file" toggle.
- **Limitations & Friction:**
  - **Server-side upload:** Files are uploaded to remote processing servers before conversion and download.
  - **Tiered restrictions:** Divided into Non-Registered, Registered, and Premium tiers; file count and total upload size per task are capped on free tiers.
  - **Format siloing:** The flagship `/jpg_to_pdf` tool historically restricts non-JPG formats or funnels users through separate conversion endpoints.

#### 2. Smallpdf (`smallpdf.com`)
- **UX Strengths:** Polished consumer UI, fast cloud rendering, unified PDF viewer post-conversion, and dedicated landing routes for `JPG`, `PNG`, `BMP`, `GIF`, `TIFF`, `WebP`, and `HEIC`.
- **Limitations & Friction:**
  - **Aggressive free-tier paywall:** Strict daily free task cap (typically 1–2 free tasks/day before hitting a Pro subscription wall or 7-day trial prompt).
  - **Paywalled Pro controls:** Batch processing and several advanced layout/compression options require a paid Pro plan.
  - **Cloud storage transit:** Uploads user documents to cloud object storage (`filestorage.smallpdf.com` / R2) for server-side conversion.

#### 3. PDF24 Tools (`tools.pdf24.org`)
- **UX Strengths:** Genuinely free with no artificial daily task limits or mandatory sign-ups; supports rich paper presets (`A0`–`A6`, `Letter`, `Legal`), drag-and-drop ordering, PDF->Image extraction, merge/split, watermark, and page numbers.
- **Limitations & Friction:**
  - **Server-side processing by default:** Web tools upload files to PDF24 servers in Germany and retain them for up to 1 hour before scheduled deletion — still disqualifying for strict zero-egress privacy requirements.
  - **Ad-supported visual clutter:** Monetized via display advertising on web pages, creating a busier interface with fragmented single-purpose tool tiles (~30+ separate micro-pages).

#### 4. Sejda PDF (`sejda.com`)
- **UX Strengths:** Best-in-class power-user document manipulation workflows (*Alternate & Mix*, *Split by pages / bookmarks / file size / text*, visual *Organize*, *Page Numbers* with custom format tokens, and *Watermark* styling).
- **Limitations & Friction:**
  - **Hourly task & size throttling:** Free web tier enforces strict limits (~3 tasks per hour, ~200 pages or 50 MB max per document, and batch file count limits) before requiring a Web Week Pass or Annual Pro plan.
  - **Server-side processing:** Web workflows upload files to remote infrastructure ( deleted after ~2 hours).

#### 5. Adobe Acrobat Online (`adobe.com/acrobat/online`)
- **UX Strengths:** High color/rendering accuracy, reliable PDF/A compliance, accessible drag-and-drop target, and tight ecosystem integration for existing Creative Cloud subscribers.
- **Limitations & Friction:**
  - **Sign-in & subscription walls:** Prompts for Adobe ID authentication and upsells to Acrobat Standard/Pro after minimal free conversions; multi-file combining and page organization rapidly hit paywalls.
  - **Document Cloud storage:** Uploaded assets are ingested into Adobe cloud services rather than converted locally in browser memory.

#### 6. PDFCandy (`pdfcandy.com`)
- **UX Strengths:** Broadest format catalog among consumer web tools — explicitly supports `JPG`, `PNG`, `TIFF`, `SVG`, `BMP`, `WebP`, and `GIF` to PDF, as well as `PDF` to `JPG`, `PNG`, `TIFF`, `SVG`, and `GIF`.
- **Limitations & Friction:**
  - **Strict free queue throttling:** Enforces 1 free task per hour (or slow queue priority) unless the user purchases a lifetime/subscription upgrade and signs in.
  - **Multi-step page reloads:** Moving from "Images to PDF" to "Rearrange pages" or "Add watermark" requires downloading/re-queuing across separate tool pages.

---

### 3.2 Web Competitor Feature & Privacy Matrix

| Capability / Attribute | iLovePDF | Smallpdf | PDF24 Tools | Sejda Web | Adobe Online | PDFCandy | **Our Web Studio (v2.0)** |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **100% Client-Side (Zero Upload)** | No (Server) | No (Server) | No (Server, 1h TTL) | No (Server, 2h TTL) | No (Cloud) | No (Server) | **Yes (Browser-Only)** |
| **Works Offline After Load** | No | No | No | No | No | No | **Yes (Static SPA)** |
| **Free Usage Limits** | File/size cap | ~2 tasks/day | Unlimited (Ads) | ~3 tasks/hr, 50MB | Sign-in + trial wall | ~1 task/hr | **Unlimited & Ad-Free** |
| **Account Required** | Optional | After limit | No | After limit | Often required | For Pro | **Never** |
| **Input Image Formats** | JPG (+PNG/TIFF Pro) | JPG, PNG, WebP, BMP, GIF, TIFF | JPG, PNG, WebP, BMP, TIFF, SVG | JPG, PNG, TIFF, BMP, GIF | JPG, PNG, BMP, TIFF | JPG, PNG, WebP, GIF, BMP, TIFF, SVG | **JPG, PNG, WebP, GIF, BMP, TIFF, SVG, AVIF, ICO** |
| **Mixed PDF + Image Workspace** | Separate tools | Pro / Separate | Separate tools | Yes (Merge) | Paid Combine | Separate tools | **Yes (Unified Page Grid)** |
| **PDF -> Image Export (ZIP)** | JPG (PNG limited) | JPG / PNG (Pro) | JPG / PNG / WebP | JPG / PNG / TIFF | JPG / PNG / TIFF | JPG / PNG / TIFF / SVG | **PNG, JPG, WebP + Single/ZIP** |
| **Drag-and-Drop Page Reorder** | Yes | Yes (Paid/Trial) | Yes | Yes | Paid | Separate tool | **Yes (Per-Page + Keyboard)** |
| **Per-Page Rotate & Delete** | Rotate | Yes | Yes | Yes | Paid | Separate tool | **Yes (Instant Live Preview)** |
| **Split / Range Extract** | Separate tool | Separate tool | Separate tool | Yes | Paid | Separate tool | **Yes (`1-3, 5, 8-10` + Visual)** |
| **Page Numbers & Watermarks** | Separate tools | Separate tools | Separate tools | Separate tools | Paid | Separate tools | **Built into Export Pipeline** |
| **Open Source (MIT/Permissive)** | Proprietary | Proprietary | Proprietary | Proprietary | Proprietary | Proprietary | **Open Source** |

---

### 3.3 Mobile Web & Responsive Desktop UX Teardown

Because camera-roll document scanning (receipts, IDs, signed forms, whiteboards) makes smartphone browsers — especially **Mobile Safari on iOS** — a primary entry point for PDF converters, we audited how **Smallpdf**, **iLovePDF**, **PDF24 Tools**, and **Adobe Acrobat Online** structure their mobile web and responsive desktop interfaces:

#### 1. Color-Coded Empty-State Tool Cards & Progressive Disclosure
- **Smallpdf & iLovePDF:** Anchor their landing and workspace empty states around **color-coded intent cards** (e.g., coral/red *Images to PDF*, purple *Merge & Organize*, amber/yellow *Split PDF*, sky-blue *PDF to Images*, teal *Watermark / Page Numbers*). Users immediately recognize their goal visually without parsing a dense 20-control toolbar before uploading a single file.
- **PDF24 Tools:** Presents 30+ uniform grid tiles mixed with display ad slots; each tile navigates to an isolated single-purpose page rather than pre-configuring a unified workspace.
- **Adobe Acrobat Online:** Clean hero dropzone on desktop, but aggressively funnels mobile visitors toward signing into Adobe Cloud or installing the native Acrobat iOS/Android app.
- **Our v2.1 Pattern:** Combine Smallpdf/iLovePDF's **color-coded quick-start workflow cards** directly inside a single zero-reload empty state — clicking a card pre-selects the workflow mode and opens the file picker (or accepts drag-and-drop) while keeping every tool inside one unified session.

#### 2. Sticky Bottom Action Docks vs. Scroll-Trapped CTAs
- **iLovePDF & Smallpdf:** On mobile viewports (`< 768px / < 1024px`), once pages are added, primary actions (`+ Add Files`, `Options / Settings` gear, and the high-contrast `Convert / Export` button) pin to a **sticky bottom action dock** inside the one-handed thumb zone, respecting bottom viewport chrome.
- **PDF24 Tools:** Places configuration inputs and the primary `Create PDF` button below the uploaded file list — forcing mobile users who upload 30+ photos to scroll all the way past every thumbnail to trigger conversion.
- **Our v2.1 Pattern:** Render a `100dvh`-aware **sticky bottom action dock** (`+ Add`, `Settings` summary trigger, `Export`) padded with `env(safe-area-inset-bottom)` on `< lg`, paired with a persistent top bar + right-hand inspector on `>= lg`.

#### 3. Slide-Up Bottom-Sheet Configuration Drawers (`< lg`) vs. Desktop Inspector (`>= lg`)
- **Smallpdf & iLovePDF:** Keep a persistent `~320px` right-hand settings sidebar on desktop (`>= 1024px`), where horizontal space is abundant, and collapse those exact controls into a **modal slide-up bottom sheet** on mobile so the 2-column thumbnail grid gets 100% of screen width.
- **Adobe Acrobat Online:** Uses clean contextual drawers on tablet/desktop, though advanced organize/export options sit behind Pro upgrade gates on mobile web.
- **Our v2.1 Pattern:** Mirror the exact `< lg` **slide-up bottom-sheet drawer** (`role="dialog"`, `max-h-[85dvh]`, backdrop/Escape dismiss, `>= 16px` mobile inputs to prevent iOS Safari focus auto-zoom) vs. `>= lg` **persistent right-hand inspector** architecture.

#### 4. Touch Drag-and-Drop vs. 1-Finger Scroll Disambiguation
- **The Mobile Safari Trap:** Standard HTML5 `draggable="true"` does not fire on iOS Safari touch screens. Conversely, naive touch listeners that attach `touch-action: none` or `touchmove.preventDefault()` to entire thumbnail cards block normal 1-finger vertical scrolling across multi-page grids.
- **Smallpdf / iLovePDF / Adobe:** Either restrict free mobile web reordering (upselling native mobile apps) or require explicit drag handles / long-press activation so scrolling through 20+ pages stays natural.
- **Our v2.1 Pattern:** Implement unified **W3C Pointer Events** (`pointerdown` / `pointermove` / `pointerup` + `setPointerCapture`) with `touch-action: none` scoped **exclusively to `>= 44×44px` drag handles** (`[data-drag-handle]`), preserving native 1-finger `pan-y` scrolling across thumbnail bodies plus accessible Move Previous/Next buttons.

#### 5. Mistake Recovery: Undo Toasts & Workspace History
- **Adobe Online & Modern SaaS Editors:** When a user taps `Delete` on a page card on a narrow phone screen, a floating non-blocking **Undo toast** (`"Page removed — Undo"`) and `Undo/Redo` history stack allow instant 1-tap recovery.
- **Legacy Converters (PDF24 / Free Web Utilities):** Deleting a page or mis-ordering a batch requires manually re-uploading from the camera roll and re-sorting from scratch.
- **Our v2.1 Pattern:** Maintain a bounded **Undo / Redo snapshot stack** (`Cmd/Ctrl+Z`, `Cmd/Ctrl+Shift+Z`, header buttons, and reference-safe `ObjectURL` retention) plus a non-blocking bottom **Undo toast** positioned above the mobile sticky dock.

#### 6. iOS Safari Download Friction vs. Native Share Sheet (`navigator.share({ files })`)
- **Incumbent Friction:** Standard `<a download>` links in Mobile Safari quietly place PDFs into Safari's small URL-bar downloads popover rather than Photos, iCloud Drive, or AirDrop — a friction point Smallpdf, iLovePDF, and Adobe exploit to push native iOS App Store downloads with recurring subscription prompts.
- **Our v2.1 Pattern:** Use **Web Share API Level 2** (`navigator.canShare({ files })` + `navigator.share({ files })`) directly from the static Web Studio so iPhone/iPad users get the native iOS **Share Sheet** (*Save to Files*, *AirDrop*, *Mail*, *Books*, *WhatsApp*) in one tap — alongside standard `<a download>` saving — with zero app installation and zero cloud upload.

| Mobile & Responsive UX Criterion | Smallpdf | iLovePDF | PDF24 Tools | Adobe Online | **Our Web Studio (v2.1)** |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Color-Coded Empty-State Cards** | Yes | Yes | 30+ Separate Pages | Partial + Upsell | **Yes (Unified Zero-Reload Workspace)** |
| **Mobile Sticky Bottom Action Dock** | Yes | Yes | No (Bottom Scroll) | App Upsell | **Yes (`100dvh` + `safe-area-inset`)** |
| **Slide-Up Bottom-Sheet Settings (`< lg`)** | Yes | Yes | Inline Stack | Partial (Gated) | **Yes (`< lg` Sheet / `>= lg` Inspector)** |
| **iOS Touch Reorder + Smooth Scroll** | Paid / Native App | Handle / Long-Press | Clunky on iOS | Paid / Sign-In | **Yes (Pointer Events + Handle Scope)** |
| **Swipeable Full-Screen Page Preview** | Viewer Mode | Limited | Separate Preview | Yes (Cloud) | **Yes (`100dvh` Lightbox + Rotate)** |
| **Undo / Redo + Delete Undo Toast** | Partial | Limited | No | Yes | **Yes (Full Stack + Toast + `Cmd+Z`)** |
| **Native iOS Share Sheet (`files`)** | Pushes iOS App | Pushes iOS App | `<a download>` Only | Pushes iOS App | **Yes (`navigator.share` + Download)** |
| **Zero iOS Input Focus Auto-Zoom** | Yes | Mostly | Mixed (`<16px`) | Yes | **Enforced (`>= 16px` Verified in WebKit CI)** |

*(See [`docs/MOBILE_UX.md`](./MOBILE_UX.md) for the complete Mobile Safari & responsive engineering specification.)*

---

## 4. CLI & Open-Source Library Landscape

### 4.1 Ecosystem Comparison

| Tool / Library | Primary Strength | Key Limitations | Role / Lesson for Our CLI (`imgpdf/`) |
| :--- | :--- | :--- | :--- |
| **`img2pdf` (Python)** | Lossless direct embedding of JPEG/PNG byte streams into PDF containers without recompression. | **One-way only** (cannot render `PDF -> Image`, merge/split existing PDFs, or stamp text watermarks/page numbers); rejects RGBA/transparency without manual alpha flattening. | Inspire lossless/high-fidelity image framing and explicit alpha-channel compositing onto configurable background colors. |
| **`PyMuPDF` (`fitz`)** | Ultra-fast C-backed PDF rasterization (`PDF -> PNG/JPG/WebP/TIFF` at arbitrary DPI), SVG handling, and vector text overlay. | Dual-licensed (AGPL-3.0 / Commercial); raw SDK rather than a turnkey end-user CLI with intuitive subcommands (`convert`, `pdf2img`, `merge`, `split`, `stamp`). | Ideal engine for high-DPI `PDF -> Image` rendering, SVG rasterization/conversion, and crisp watermark/page-number stamping. |
| **`pypdf`** | Pure-Python, permissive BSD license, zero system binary dependencies; clean page-tree merging, splitting, rotation, and metadata inspection. | Cannot rasterize PDF pages to bitmap images or decode complex image formats without `Pillow`. | Ideal structural PDF backbone alongside `Pillow` and `PyMuPDF`. |
| **`qpdf` (C++ CLI)** | Fast lossless structural PDF slicing, decryption, and linearization. | External native binary dependency; cryptic flag syntax (`--pages . 1-5 --`) for everyday image/PDF users; zero image conversion support. | Adopt human-friendly page-range syntax (`1-3,5,8-10`) in a unified Python CLI without requiring external OS binaries. |
| **ImageMagick (`magick`)** | Supports 200+ raster formats. | Historically notorious `policy.xml` blocks PDF read/write on Ubuntu/Debian security defaults; rasterizes vector PDFs at 72 DPI unless flags are carefully ordered; heavy memory spikes. | Avoid Ghostscript/`policy.xml` traps entirely; provide predictable DPI defaults (`150` / `300` DPI) and safe memory bounds. |
| **Legacy `main.py` (2019 Repo Baseline)** | 48-line script proving the original personal utility need (converting folder of `.jpg` scans into an A4 PDF). | Hardcoded `./images_to_convert` & output filename; `.jpg` case-sensitive filter only; **destructively deleted and overwrote user's original landscape images on disk** (`os.remove` + `ROTATE_270`); stretched images to `210x297` mm distorting aspect ratios; `fpdf` v1 legacy dependency; zero CLI args or tests. | **Never mutate input files!** Preserve aspect ratios with `fit`/`contain`/`original` layout modes, support modern CLI subcommands, and maintain clean modular architecture. |

> **Note on Self-Hosted Web Suites (e.g., Stirling-PDF):** Tools like Stirling-PDF solve privacy for self-hosters via Docker + Java + LibreOffice backends, but cannot run as zero-install static sites on GitHub Pages. A pure client-side WebAssembly/JS architecture gives non-technical users instant one-click access at `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/` with zero server maintenance.

---

## 5. Five Core Market Gaps We Solve

1. **The Privacy Paradox on Sensitive Scans:** Users converting passports, visa documents, or police checks (interestingly, the original 2019 `main.py` in this repo had `name = "nz_police_check"`!) should never upload those files to third-party servers.
2. **Tool Fragmentation ("Download-Reupload Ping-Pong"):** Competitors force users to visit `/jpg-to-pdf`, download `merged.pdf`, upload to `/merge-pdf` with another PDF, download again, upload to `/rotate-pdf`, and upload again to `/add-page-numbers`. Users want a **single unified page workspace**.
3. **Modern Web Image Format Blind Spots:** Screenshots, web assets, and icons increasingly arrive as `WebP`, `AVIF`, `SVG`, `ICO`, transparent `PNG`, animated `GIF`, or multi-page `TIFF`. Many free tools still reject `AVIF`, `SVG`, `ICO`, or multi-frame `TIFF`/`GIF`, or render transparent `PNG` alpha channels as solid black boxes in PDFs.
4. **Destructive or Distorted Page Geometry:** Stretching a `16:9` screenshot or receipt onto `210x297` mm A4 distorts text legibility. Users need aspect-ratio-preserving `Fit to Page (A4 / Letter)` with configurable margins, `Auto` orientation per image, or `Original Image Size` PDF pages.
5. **CLI <-> Browser Parity Gap:** Developers want fast local batch CLI commands (`imgpdf convert *.webp -o deck.pdf --page-size a4 --margin 10`), while teammates and everyday users want a zero-install browser studio with identical core capabilities.

---

## 6. Concrete Product Decisions Adopted for v2.0

Every finding from our competitive research directly shaped the v2.0 product and engineering specification:

| # | Competitive Insight | Adopted Product & Engineering Decision | Surface |
| :-: | :--- | :--- | :--- |
| **D1** | Cloud uploads expose sensitive personal documents (police checks, IDs, contracts). | **Strict Zero-Network Document Processing:** Enforce 100% client-side execution in Web Studio (`FileReader` / `createImageBitmap` / `OffscreenCanvas` / `pdf-lib` / `pdfjs-dist` / `jszip`) with zero backend API calls, hosted statically on GitHub Pages. | Web Studio |
| **D2** | Users hate bouncing across 5 separate micro-tools to convert, merge, reorder, rotate, and number pages. | **Unified Page-Level Canvas Workspace:** Ingest any combination of images *and* multi-page PDFs into one interactive page grid where every page can be dragged to reorder, rotated 90° CW/CCW, duplicated/deleted, extracted by range, watermarked, and numbered before a single export. | Web Studio & CLI |
| **D3** | Modern formats (`WebP`, `AVIF`, `SVG`, `ICO`, `TIFF`, `GIF`, `BMP`) fail or corrupt alpha channels on legacy converters. | **9-Format Image Matrix + Safe Alpha Flattening:** Support `JPG/JPEG`, `PNG`, `WebP`, `GIF` (static + multi-frame option), `BMP`, `TIFF` (single + multi-page), `SVG`, `AVIF`, and `ICO`. Composite RGBA transparency cleanly onto user-selectable background fill (default `#FFFFFF`). | Web Studio & CLI |
| **D4** | Legacy `main.py` overwrote source files and stretched images to fixed A4 dimensions. | **Non-Destructive, Aspect-Preserving Layout Engine:** Treat all input files as strictly read-only. Support `A4`, `Letter`, `Legal`, and `Original (Fit-to-Image)` page sizes; `Portrait`, `Landscape`, and `Auto` (match image aspect) orientations; and `None`, `Small`, `Medium`, `Large` margins with centered aspect-preserving containment. | Web Studio & CLI |
| **D5** | Extracting pages from PDFs as images requires Pro plans or produces tedious 50-tab single downloads. | **High-DPI `PDF -> Image` + One-Click ZIP Archive:** Render PDF pages at selectable DPI/scale (`72`, `150`, `300` DPI) to `PNG`, `JPG`, or `WebP`, with individual page download or bundled `.zip` export (`jszip` in browser, folder/ZIP in CLI). | Web Studio & CLI |
| **D6** | Browser memory spikes when users drop 50+ high-res phone photos at once. | **Bounded Thumbnail Pipeline & Object URL Lifecycle:** Render lightweight preview thumbnails lazily for the drag-and-drop grid while retaining full-resolution source blobs only during final PDF/ZIP synthesis, revoking `URL.createObjectURL` handles on cleanup. | Web Studio |
| **D7** | Parallel CLI and Web codebases regress without automated round-trip verification. | **Multi-Layer CI Gate + Automatic GitHub Pages CD:** Gate every push/PR on Python `pytest` round-trip format checks + Node `Vitest` + `Playwright` E2E browser workflows, and auto-publish static builds to GitHub Pages on `master`/`main`. | CI/CD |
| **D8** | Mobile Safari's collapsible URL/tab bars and Home Indicator clip `100vh` toolbars, and `< 16px` inputs trigger disorienting viewport auto-zoom. | **Mobile Safari Viewport & Typography Contract:** Enforce `viewport-fit=cover` (without disabling pinch-zoom), `100dvh`/`svh` shells, `env(safe-area-inset-*)` padding, `>= 44×44px` Apple HIG touch targets, and `>= 16px` mobile form typography ([`MOBILE_UX.md`](./MOBILE_UX.md)). | Web Studio |
| **D9** | Desktop-only HTML5 `draggable` fails on iOS Safari, while full-card `touch-action: none` breaks 1-finger page scrolling. | **Scoped Pointer-Event Drag-and-Drop:** Use W3C Pointer Events + `setPointerCapture` with `touch-action: none` strictly scoped to dedicated card drag handles, preserving native 1-finger `pan-y` grid scrolling plus Move Left/Right & keyboard controls. | Web Studio |
| **D10** | Inline settings sidebars crowd narrow mobile screens or push the Export button below dozens of thumbnails. | **Responsive Dock + Slide-Up Bottom Sheet (`< lg`):** Pair color-coded empty-state quick-start cards with a thumb-zone sticky bottom dock and slide-up bottom-sheet drawer on `< lg`, and a persistent right-hand inspector on `>= lg`. | Web Studio |
| **D11** | Accidental single-tap page deletions or mis-rotations on small screens force tedious re-uploads, and tiny thumbnails hide upside-down text. | **Bounded Undo/Redo Stack + Swipeable Preview Lightbox:** Provide full `Undo`/`Redo` (`Cmd/Ctrl+Z`, toolbar buttons, undo-safe `ObjectURL` retention), floating delete **Undo toasts**, and a `100dvh` swipeable page preview modal. | Web Studio |
| **D12** | Mobile Safari's `<a download>` hides exported PDFs behind a tiny URL-bar icon, whereas competitors upsell native App Store installs. | **Native iOS Share Sheet (`navigator.share({ files })`):** Progressive-enhance mobile exports with Web Share API Level 2 for 1-tap *Save to Files* / *AirDrop* / *Mail* alongside WebKit-safe delayed-revocation Blob downloads. | Web Studio |
| **D13** | Chromium-only E2E tests miss real WebKit layout, touch, and font-zoom regressions. | **Dual-Engine Chromium + WebKit Mobile Safari CI:** Install both `chromium` and `webkit` in `.github/workflows/ci.yml` (`npx playwright install --with-deps chromium webkit`) to verify Desktop Chrome and Mobile Safari (`iPhone`) viewports on every PR. | CI/CD |
