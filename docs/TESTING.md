# Multi-Layer Testing & Quality Strategy

> **Document Status:** Approved (v2.1 Verification Specification — Chromium & WebKit Mobile Safari)  
> **Related Docs:** [Mobile & Responsive UX (`MOBILE_UX.md`)](./MOBILE_UX.md) · [Product Requirements (`PRD.md`)](./PRD.md) · [Architecture (`ARCHITECTURE.md`)](./ARCHITECTURE.md) · [Competitive Research (`COMPETITIVE_RESEARCH.md`)](./COMPETITIVE_RESEARCH.md) · [Changelog (`CHANGELOG.md`)](./CHANGELOG.md)

---

## 1. Testing Philosophy & Pyramid

Document conversion software fails most painfully on **silent data loss**: clipped margins, distorted aspect ratios, blacked-out PNG transparency, scrambled page order, mutated input files, or silent crashes on unsupported codecs. Our verification strategy enforces four automated layers on every pull request and push:

```text
                  ┌──────────────────────────────────────────┐
                  │   Layer 4: Playwright Browser E2E Suite  │  Real Chromium + WebKit Mobile Safari
                  │   (Desktop + Mobile Safari, Zero-Egress) │  touch reorder, sheets, undo & export
                  ├──────────────────────────────────────────┤
                  │   Layer 3: Web Vitest Unit & Component   │  pdf-lib synthesis, Undo/Redo, share,
                  │   (Format normalizers, state, a11y UI)   │  page rotation/stamping, bad inputs
                  ├──────────────────────────────────────────┤
                  │   Layer 2: Python pytest Round-Trip      │  9-format Image<->PDF matrix, CLI
                  │   (CLI subcommands, non-destructive I/O) │  exit codes, merge/split/stamp
                  ├──────────────────────────────────────────┤
                  │   Layer 1: CI & Docs Integrity Suite     │  YAML schemas, Pages OIDC/enablement,
                  │   (scripts/validate_ci_and_docs.py)      │  Markdown link resolution & sections
                  └──────────────────────────────────────────┘
```

---

## 2. Layer 1: Workflow & Documentation Integrity (`scripts/validate_ci_and_docs.py`)

Executed on every CI run via `python scripts/validate_ci_and_docs.py -v` (`unittest` + `PyYAML`), this suite guards repository infrastructure and documentation contracts:

- **YAML Parsing & PyYAML 1.1 Quirk Safety:** Parses `.github/workflows/ci.yml` and `.github/workflows/deploy-pages.yml`, normalizing YAML 1.1 boolean `True` (`on:`) trigger keys.
- **Dual-Branch Trigger Verification:** Confirms both `master` and `main` are covered on `push` and `pull_request` triggers (`ci.yml`) and `push` + `workflow_dispatch` (`deploy-pages.yml`).
- **GitHub Actions Expression Guard:** Ensures zero job-level `if:` expressions invoke `hashFiles(...)` (which fails prior to `actions/checkout`).
- **GitHub Pages First-Deploy Readiness:** Asserts `deploy-pages.yml` declares `contents: read`, `pages: write`, `id-token: write`, concurrency group `"pages"`, and `actions/configure-pages@v5` with `enablement: true`.
- **Dual-Browser Playwright CI Provisioning:** Asserts `.github/workflows/ci.yml` installs **both `chromium` and `webkit`** (`npx playwright install --with-deps chromium webkit`) so Desktop Chrome and Mobile Safari E2E suites run automatically in CI.
- **Markdown Relative Link Resolution:** Scans `README.md` and `docs/*.md` (ignoring fenced code blocks) to verify every relative link resolves to an existing repository file (allowing explicitly allowlisted sibling-PR targets `docs/CLI.md` and `docs/WEB_STUDIO.md` prior to merge).
- **Required Documentation Coverage:** Verifies all required specs (including [`docs/MOBILE_UX.md`](./MOBILE_UX.md)) exist, are non-empty, and retain expected section headers, Mobile Safari engineering contracts (`100dvh`, `safe-area-inset`, `>= 16px` inputs, `touch-action: none`, `navigator.share`), and historical accuracy (`2019-12-17` baseline in `CHANGELOG.md`).

---

## 3. Layer 2: Python CLI `pytest` Suite (`tests/`)

### 3.1 Programmatic Fixture Generation
Tests generate synthetic, deterministic fixtures in temporary `tmp_path` directories (no bloated binary test assets required in Git):
- **9 Core Formats:** `JPG` (RGB + EXIF orientation tags), `PNG` (RGB + `RGBA` semi-transparent alpha + palette `P`), `WebP`, `GIF` (single-frame + animated multi-frame), `BMP`, `TIFF` (single-page + multi-page IFD), `SVG` (vector shapes + `viewBox`), `AVIF`, and `ICO` (multi-size icon directory).
- **PDF Fixtures:** Multi-page vector/text PDFs with distinct page dimensions and markers (`Page 1`, `Page 2`, ...) to verify exact page ordering and rotation angles.

### 3.2 Required Python Test Matrix

| Test Category | Assertions & Invariants Verified |
| :--- | :--- |
| **Image -> PDF Format Matrix** | Every core format (`JPG`, `PNG`, `WebP`, `GIF`, `BMP`, `TIFF`, `SVG`, `AVIF`, `ICO`) converts to a valid, readable PDF (`pypdf.PdfReader` page count > 0, non-blank rendered pixels). |
| **PDF -> Image Round-Trip** | Multi-page PDF renders at `72`, `150`, and `300` DPI into valid `PNG`, `JPG`, and `WebP` images whose pixel dimensions scale proportionally with DPI. |
| **Non-Destructive Input Invariant** | SHA-256 checksums and file mtimes of all input images (including landscape `.jpg` files that legacy 2019 `main.py` used to delete/overwrite!) remain **byte-for-byte identical** before and after conversion. |
| **Layout, Aspect Ratio & Alpha** | `A4` (`595.28 × 841.89 pt`), `Letter` (`612 × 792 pt`), and `Fit` page boxes match spec; transparent `RGBA` PNG corners composite cleanly to `#FFFFFF` (not `#000000` black). |
| **Merge, Split & Rotate** | Merging PDFs + images preserves exact sequence; splitting `1-2, 4` extracts exact target pages; rotating `90`/`180`/`270` updates page orientation cleanly. |
| **Page Numbers & Watermarks** | Stamped PDFs remain structurally valid and contain expected page-number (`Page 1 of 3`) and watermark text tokens extractable via `pypdf` / `PyMuPDF`. |
| **CLI Subcommands & Exit Codes** | `python main.py --help`, `imgpdf`, and `jpg2pdf` entrypoints return exit code `0` on valid runs and non-zero exit codes with clear `stderr` diagnostics on invalid ranges, missing files, or corrupt inputs. |
| **Corrupt & Unsupported File Feedback** | Truncated/corrupt image headers, zero-byte `.pdf` files, invalid extensions, and `.heic` inputs when `pillow-heif` is absent return clean, human-readable error messages (never raw unhandled tracebacks that leave partial output artifacts). |

---

## 4. Layer 3 & 4: Web Studio Test Suites (`web/`)

### 4.1 Unit & Component Suite (`Vitest` + Testing Library)
- **Page-Range Parser & Validator:** Exhaustive unit tests for valid ranges (`1-3, 5, 8-10`), deduplication/ordering rules, and descriptive error strings on out-of-bounds (`0`, `999`) or malformed (`3-1`, `foo`) inputs.
- **Client-Side PDF Pipeline (`pdf-lib`):** Verifies in-memory synthesis of multi-image PDFs, mixed PDF + image page merging, per-page `90°`/`180°`/`270°` rotation, page deletion/reordering, text watermarks, and `Page {n} of {total}` numbering.
- **Format Normalization & Canvas Guards:** Verifies transparent `PNG` alpha compositing, `SVG` dimension calculation, multi-page `TIFF` frame extraction, and iOS WebKit `16.7 MP` canvas area clamping.
- **Undo / Redo History & Web Share API Helpers:** Verifies bounded `Undo`/`Redo` stack transitions (reorder, rotate, delete, clear), undo-safe `ObjectURL` retention across history snapshots, and `navigator.canShare` / `navigator.share({ files })` progressive enhancement (including graceful `AbortError` user-cancellation handling).
- **Corrupt & Unsupported Input Feedback (Required):** Component/service tests explicitly feed:
  1. Zero-byte and random-byte corrupt `.jpg` / `.pdf` blobs,
  2. Unsupported/undecodable `.heic` / `.heif` blobs (simulating Chromium/Firefox decode rejection), and
  3. Unsupported file extensions (e.g., `.exe`, `.docx`),
  asserting that the UI renders a **clear, accessible error alert** (including the CLI `pillow-heif` fallback hint for `.heic`/`.heif`) while keeping existing valid pages in the workspace intact.

### 4.2 Dual-Engine End-to-End Browser Suite (`Playwright` on Chromium & WebKit Mobile Safari)
- **Browser Projects:**
  - **`chromium` (Desktop Chrome, `1280 × 800`):** Verifies persistent right-hand inspector, color-coded quick-start cards, pointer drag-and-drop, keyboard shortcuts (`Cmd/Ctrl+Z`), and full export pipelines.
  - **`mobile-safari` (`webkit` + iPhone touch viewport, `390 × 844`, `isMobile: true`, `hasTouch: true`):** Exercises real Apple WebKit layout, touch events, dynamic viewport sizing, and Mobile Safari typography rules (see [`MOBILE_UX.md`](./MOBILE_UX.md)).
- **Core E2E User Journeys:**
  1. **Multi-Format Upload -> Organize -> Export PDF:** Upload `JPG` + `PNG` + `SVG` (and/or existing `PDF`), reorder pages, rotate a page `90°`, configure `A4` + margin + watermark/page numbers, click Export, intercept the browser `download` event, and verify `%PDF-` magic header and page count.
  2. **Mobile Safari Responsive & Touch UX Contract (`webkit`):**
     - Assert zero horizontal overflow (`document.documentElement.scrollWidth <= window.innerWidth`).
     - Assert `font-size >= 16px` across mobile `<input>`, `<select>`, and `<textarea>` controls (preventing iOS Safari focus auto-zoom).
     - Assert `>= 44 × 44px` hit areas on sticky bottom action dock controls and card action buttons.
     - Open the `< lg` slide-up bottom-sheet settings drawer, update layout options, dismiss cleanly, reorder pages via Pointer Events without locking vertical scroll, inspect a page in the full-screen preview modal, and verify Undo/Redo recovery after page deletion.
  3. **PDF -> Image / ZIP Extraction:** Load a multi-page PDF, switch to `PDF -> Image` (`PNG` / `JPG`), trigger export, and verify valid image or `.zip` archive download.
  4. **Split / Range Extraction:** Enter a page range (`1-2`), export extracted PDF, and verify resulting page count.
  5. **Corrupt / Unsupported File Resilience E2E:** Drop a malformed file or unsupported `.heic` stub in Chromium and verify a visible `role="alert"` / error banner appears with actionable guidance and the app remains interactive.
  6. **Strict Zero-Upload Privacy Assertion:** Attach `page.on('request', ...)` listener across the entire E2E test session and assert **zero external network requests (`http://` / `https://` outside `localhost` / `127.0.0.1`)** occur during file ingestion, preview, and export.

---

## 5. GitHub Actions CI Enforcement

### 5.1 CI Execution Configuration (`.github/workflows/ci.yml`)

Every push and pull request targeting `master` or `main` runs two parallel jobs:

1. **`python-cli` (`ubuntu-latest`, Python `3.12`):**
   - Uses `actions/setup-python@v5` with `cache: "pip"` and `cache-dependency-path: requirements.txt`.
   - Runs `pip install pyyaml && python scripts/validate_ci_and_docs.py -v`.
   - Runs `python -m py_compile main.py`.
   - Runs `pytest -v` when `tests/` is present.
2. **`web-studio` (`ubuntu-latest`, Node `22`):**
   - Checks `web/package.json` presence at step level (no job-level `hashFiles()`).
   - Runs `npm ci`, `npm run typecheck`, `npm test`, and `VITE_BASE_PATH=/JPG-To-PDF-Converter/ npm run build`.
   - Installs **both Chromium and WebKit** (`npx playwright install --with-deps chromium webkit`) and executes `npm run test:e2e` with explicit `env: { CI: "true" }` for deterministic headless retries, reporter output, and single-run server lifecycle across Desktop Chrome and Mobile Safari.

### 5.2 Local Pre-Push Developer Checklist

```bash
# 1. Validate CI/Pages workflows & Markdown documentation links
python3 scripts/validate_ci_and_docs.py -v

# 2. Run Python CLI compilation & pytest suite (once CLI PR is present)
python3 -m py_compile main.py
pytest -v

# 3. Run Web Studio checks across Chromium + WebKit Mobile Safari (once Web Studio PR is present)
cd web
npm ci
npm run typecheck
npm test
VITE_BASE_PATH=/JPG-To-PDF-Converter/ npm run build
npx playwright install --with-deps chromium webkit
CI=true npm run test:e2e
```
