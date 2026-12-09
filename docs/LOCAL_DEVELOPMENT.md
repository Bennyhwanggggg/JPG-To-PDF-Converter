# Local Development & Full-Stack Setup Guide (`OpenPDF` Web Studio + `imgpdf` CLI)

> **Live Web App (GitHub Pages):** [https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/)  
> **Related Docs:** [README](../README.md) · [Tech Stack (`TECH_STACK.md`)](./TECH_STACK.md) · [Agent Guide (`AGENTS.md`)](../AGENTS.md) · [Web Studio (`WEB_STUDIO.md`)](./WEB_STUDIO.md) · [Offline PWA (`PWA_OFFLINE.md`)](./PWA_OFFLINE.md) · [Agent-First Design (`AGENTIC_DESIGN.md`)](./AGENTIC_DESIGN.md) · [SEO Strategy (`SEO_STRATEGY.md`)](./SEO_STRATEGY.md) · [Mobile UX (`MOBILE_UX.md`)](./MOBILE_UX.md) · [CLI Reference (`CLI.md`)](./CLI.md) · [Architecture (`ARCHITECTURE.md`)](./ARCHITECTURE.md) · [Testing (`TESTING.md`)](./TESTING.md) · [Fuzz Testing (`FUZZ_TESTING.md`)](./FUZZ_TESTING.md) · [User Journeys (`USER_JOURNEYS.md`)](./USER_JOURNEYS.md)

---

## 1. Architecture & Frontend / Backend Topology (Read First)

If you just cloned `JPG-To-PDF-Converter` and are looking for a backend API server, database migration, Docker Compose stack, Redis queue, or `.env.example` file — **none exist because none are needed**:

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│                     JPG-To-PDF-Converter (Zero-Backend Repo)                 │
├──────────────────────────────────────┬───────────────────────────────────────┤
│  1. Frontend + In-Browser Engine     │  2. Local CLI / Batch Engine          │
│     (`web/` — OpenPDF Web Studio)    │     (`imgpdf/` + `main.py`)           │
│                                      │                                       │
│  • React 19 + TypeScript + Vite 6    │  • Standalone Python 3.10+ package    │
│  • 100% of all 17 PDF & image tools  │  • `imgpdf`, `jpg2pdf`, `main.py`     │
│    execute in browser RAM/Workers:   │  • Built on `Pillow`, `PyMuPDF`,      │
│    `pdf-lib`, `pdfjs-dist`, Canvas,  │    `pypdf`, and `pillow-heif` wheels  │
│    `jszip`, `utif`, `window.openpdf`,│  • For terminal, shell scripts, CI    │
│    and WebMCP (`modelContext`)       │    pipelines & HEIC/TIFF batch jobs   │
│  • ZERO backend server, ZERO DB,     │  • Strictly local & non-destructive;  │
│    ZERO `.env` or API keys           │    NOT called by `web/` over HTTP     │
└──────────────────────────────────────┴───────────────────────────────────────┘
```

- **100% Web App Functionality = Pure Frontend (`web/`):** Every operation across all **17 canonical tools** (`merge-pdf`, `split-pdf`, `organise-pdf`, `jpg-to-pdf`, `pdf-to-jpg`, `compress-pdf`, `unlock-pdf`, `pdf-scanner`, `edit-pdf`, `sign-pdf`, `page-numbers`, `watermark-pdf`, `crop-pdf`, `rotate-pdf`, `html-to-pdf`, `redact-pdf`, `compare-pdf`) runs completely inside the user's browser. Starting `web/` gives you 100% of the live application at [https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/).
- **100% CLI Functionality = Standalone Python (`imgpdf/` & `main.py`):** The Python package is an independent local command-line companion for terminal users and batch automation — it is **not** a backend service for `web/`.

### One-Command Quickstart Summary (From Repo Root)

```bash
git clone https://github.com/Bennyhwanggggg/JPG-To-PDF-Converter.git
cd JPG-To-PDF-Converter

# 1. Start OpenPDF Web Studio in dev mode with HMR (-> http://localhost:5173/)
npm start          # or: ./start.sh  |  make dev  |  npm run dev

# 2. Start full production parity preview: Offline PWA + sw.js + SEO routes (-> http://127.0.0.1:4173/)
npm run preview    # or: ./start.sh preview  |  make preview

# 3. Run the Python CLI in 1 command (auto-bootstraps .venv or uses `uv run main.py`)
./start.sh cli --help
```

---

## 2. Frontend Web Studio (`web/` — Dev Mode & HMR)

### 2.1 One-Command Startup from Repository Root (Recommended)

```bash
npm start
# Equivalent alternatives at repo root:
#   npm run dev
#   ./start.sh
#   make dev   (or bare `make`)
```

How the root launcher works under the hood:
- Root [`package.json`](../package.json) is marked `"private": true` with **no `"workspaces"`**, **no `"dependencies"`**, and **no `"devDependencies"`** so the repository root needs zero `node_modules` of its own and `cd web && npm ci` in CI workflows stays untouched.
- [`scripts/run-web.mjs`](../scripts/run-web.mjs) checks whether `web/node_modules/.bin/vite` (or `vite.cmd` on Windows) exists. On a clean clone, it automatically runs `npm --prefix web ci` (falling back to `npm --prefix web install` only if `web/package-lock.json` is absent) and then runs `npm --prefix web run dev`, forwarding any extra CLI flags.

### 2.2 Explicit Manual Commands Inside `web/`

```bash
cd web
npm ci
npm run dev
```

### 2.3 Local URLs, Deep-Links & Headless Browser Agent SDK

Once Vite starts (typically in `< 250ms`):
- **Hub Workspace:** `http://localhost:5173/` (`VITE_BASE_PATH` defaults to `/` locally in [`web/vite.config.ts`](../web/vite.config.ts))
- **Direct Tool Routes:** `http://localhost:5173/edit-pdf/`, `http://localhost:5173/sign-pdf/`, `http://localhost:5173/merge-pdf/`, `http://localhost:5173/redact-pdf/`, `http://localhost:5173/compare-pdf/`, etc.
- **Instant Sample & Agent Query Params:** Append `?sample=1` (e.g. `http://localhost:5173/edit-pdf/?sample=1`) to auto-load built-in synthetic sample documents, or `?mode=agent` for deterministic headless inspection.
- **In-Browser Agent SDK & WebMCP (DevTools Console or Playwright):**
  ```js
  window.openpdf.listTools();                        // Metadata + JSON Schemas for all 17 tools
  await window.openpdf.loadSample('edit-pdf');       // Load sample PDF into active studio
  window.openpdf.getState();                         // Inspect active tool, status & pageCount
  navigator.modelContext;                            // WebMCP tool registry (`document.modelContext`)
  ```

---

## 3. Full Production Parity Locally (Offline PWA, `sw.js`, Prerendered SEO Routes & Subpath)

### Why `vite dev` vs. `npm run preview` Differ

During `vite dev` (`import.meta.env.DEV`), `unregisterDevServiceWorkers()` in [`web/src/lib/pwa.ts`](../web/src/lib/pwa.ts) **intentionally unregisters `sw.js` and clears `openpdf-*` Cache Storage** so Service Worker precaches never serve stale bundles over Hot Module Replacement (HMR). In addition, static per-route HTML/Markdown files are generated at build time by [`web/scripts/generate-seo-pages.mjs`](../web/scripts/generate-seo-pages.mjs).

Whenever you want to test **full production parity locally** — including:
- **100% Offline PWA execution** (`sw.js` precaching all 17 routes, hashed JS/CSS chunks, and the `pdf.worker` bundle)
- **Installable Web App Manifest** (`manifest.webmanifest`, raster PNG icons, `shortcuts`, OS `file_handlers` / `launchQueue`)
- **Pre-rendered static SEO HTML routes** (`dist/<tool-slug>/index.html`, `sr-only` `[data-seo-prerender]` landmarks, JSON-LD `WebApplication` + `FAQPage`)
- **Agent discovery & Markdown twins** (`/llms.txt`, `/llms-full.txt`, `/openapi.json`, `/agent-tools.json`, `/<tool-slug>.md`, `/.well-known/*`, `sitemap.xml`, `robots.txt`, and `404.html`)

run the local production preview server:

```bash
# From repo root (1 command -> http://127.0.0.1:4173/)
npm run preview    # or: ./start.sh preview  |  make preview
```

### How the `prepreview` Build Guard Prevents Silent `404`s

In Vite 6, running `vite preview` before `web/dist/` exists starts a server on port `4173` without error while silently returning empty `HTTP 404` responses, and running bare `npx vite build` omits `generate-seo-pages.mjs`. To prevent both traps, [`web/package.json`](../web/package.json) wires `"prepreview": "node scripts/ensure-dist-build.mjs"`. [`web/scripts/ensure-dist-build.mjs`](../web/scripts/ensure-dist-build.mjs) verifies `dist/index.html`, `dist/404.html`, and `dist/sw.js` exist and automatically runs `npm run build` (`tsc -b --noEmit && vite build && node scripts/generate-seo-pages.mjs`) whenever any artifact is missing.

### Simulating the Exact GitHub Pages Subpath (`/JPG-To-PDF-Converter/`) Locally

Production deploys to [https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/) with `VITE_BASE_PATH=/JPG-To-PDF-Converter/` and zero `CNAME` files. To reproduce the exact GitHub Pages subpath locally:

```bash
cd web
VITE_BASE_PATH=/JPG-To-PDF-Converter/ npm run build
test ! -e dist/CNAME
VITE_BASE_PATH=/JPG-To-PDF-Converter/ npx vite preview --host 127.0.0.1 --port 4173
# Open http://127.0.0.1:4173/JPG-To-PDF-Converter/
```

---

## 4. Python CLI & Batch Engine (`imgpdf` / `jpg2pdf` / `main.py`)

### 4.1 One-Command CLI Execution from Repository Root

```bash
# Auto-creates .venv and installs `-e .` on first run (or uses `uv run main.py` if `uv` is on PATH)
./start.sh cli --help
./start.sh cli img2pdf ./scans/*.jpg -o packet.pdf --page-size a4 --sort natural
make cli ARGS="info packet.pdf --json"

# Or directly with Astral `uv` (if installed):
uv run main.py --help
```

### 4.2 Full Editable Virtualenv Setup (For CLI & Test Development)

Requires **Python 3.10+** (pinned to **Python 3.12** in [`.python-version`](../.python-version) and CI). Every dependency (`Pillow`, `pypdf`, `PyMuPDF`, `pillow-heif`, `pytest`) ships prebuilt binary wheels on macOS, Linux, and Windows — no OS-level `libheif`, Poppler, or Cairo packages are needed.

```bash
# Note for minimal Debian/Ubuntu hosts: ensure `python3-venv` is installed (`sudo apt-get install -y python3-venv`),
# or use `./start.sh cli`, which includes a `--without-pip` + `pip3 --python` bootstrap fallback.
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
pip install -e ".[dev]"
```

Once activated, the CLI is available as `imgpdf`, `jpg2pdf`, `python -m imgpdf`, or `python main.py`:

```bash
# 1. Convert images (JPG, PNG, WebP, GIF, BMP, multi-page TIFF, SVG, AVIF, ICO, Netpbm, HEIC/HEIF) -> PDF
imgpdf convert ./photos/*.jpg ./diagram.svg -o report.pdf --page-size a4 --margin 10mm --sort natural

# 2. Render PDF pages -> raster images (PNG, JPG, WebP, BMP, TIFF, GIF, ICO, PPM, AVIF, HEIC; aliases: pdf2img / pdf-to-images)
imgpdf pdf-to-images report.pdf -o ./pages_out/ --format png --dpi 300 --pages "1-3"

# 3. Merge PDFs (with inline `file.pdf:1-3` page slices) and images
imgpdf merge cover.png report.pdf:1-2 appendix.pdf -o combined.pdf

# 4. Split / burst / extract page ranges
imgpdf split combined.pdf --pages "1-2,4" -o excerpt.pdf

# 5. Losslessly rotate all or selected pages (90, 180, 270, -90)
imgpdf rotate excerpt.pdf 90 --pages "1" -o rotated.pdf

# 6. Inspect structured JSON metadata, dimensions & encryption flags
imgpdf info rotated.pdf --json
```

*(See [`docs/CLI.md`](./CLI.md) for the complete flag-by-flag CLI specification.)*

---

## 5. All Local Test, Fuzz & Validation Suites

OpenPDF enforces a 4-layer verification pyramid in [`.github/workflows/ci.yml`](../.github/workflows/ci.yml). Every suite can be run locally from the repository root:

### 5.1 Layer 1 — CI Workflows, Docs, 17-Slug Parity, PWA & SEO Validator

```bash
# Requires PyYAML (`pip install pyyaml` inside a fresh venv if not already installed)
python3 scripts/validate_ci_and_docs.py -v
```

*(Tip: running `VITE_BASE_PATH=/JPG-To-PDF-Converter/ npm run build` beforehand also enables the built `web/dist` SEO + Offline PWA artifact assertions inside `validate_ci_and_docs.py` with zero skipped checks.)*

### 5.2 Layer 2 — Python Unit & Seeded Engine/CLI Fuzz Suites (`pytest`)

```bash
# Run full Python CLI & multi-format round-trip test suite (including HEIC, TIFF, SVG, Netpbm, PDF ops)
pytest -v

# Run dedicated seeded Python CLI & engine fuzz suite
pytest -v tests/test_fuzz_cli_and_engine.py
```

### 5.3 Layer 3 — Web Typecheck, Unit & Seeded Core Engine Fuzz Suites (`tsc` + `Vitest`)

```bash
# From repo root (or `make lint` / `make test`):
npm run lint          # Runs `tsc -b --noEmit` across web/
npm test              # Runs all Vitest suites including `web/tests/rootLauncher.test.ts`
npm run test:fuzz     # Runs seeded adversarial PDF/image fuzz suite (`web/src/lib/__tests__/fuzzEngines.test.ts`)
```

### 5.4 Layer 4 — Playwright Dual-Browser E2E, Complete User Journeys & UI Chaos Monkey

`web/package.json` wires `pretest:e2e`, `pretest:mobile`, `pretest:journeys`, and `pretest:chaos` to [`web/scripts/ensure-playwright-browsers.mjs`](../web/scripts/ensure-playwright-browsers.mjs), which **automatically installs missing `chromium` and `webkit` browsers** (with `--with-deps` on Linux) before Playwright launches:

```bash
# Full Playwright E2E suite across Desktop Chromium + Mobile Safari WebKit
npm run test:e2e

# Dedicated Mobile Safari (WebKit) + Mobile Chrome (Chromium) layout & touch regression suite (`web/e2e/mobile-layout.spec.ts`)
npm run test:mobile   # or: make test-mobile

# Byte-verified 17-tool Complete User Journeys suite (`web/e2e/user-journeys-complete.spec.ts`)
npm run test:journeys

# Seeded Adversarial UI Chaos & Monkey Fuzzing suite (`web/e2e/fuzz-ui-chaos.spec.ts`)
npm run test:chaos

# Exact CI GitHub Pages subpath E2E invocation:
VITE_BASE_PATH=/JPG-To-PDF-Converter/ CI=true npm run test:e2e
```

> **Safety Rule:** Offline PWA E2E tests (`web/e2e/pwa-offline.spec.ts`) strictly use Playwright's browser-scoped `await context.setOffline(true)` and **never** disable host Wi-Fi or modify OS network interfaces.

---

## 6. Prerequisites, Runtime Pins & Troubleshooting

| Requirement / Pin File | Version | Notes |
| :--- | :--- | :--- |
| **Node.js** ([`.nvmrc`](../.nvmrc), [`.node-version`](../.node-version)) | **`22`** (`>= 20` supported) | Picked up automatically by `nvm use`, `fnm`, `volta`, `asdf`, and `mise` |
| **Python** ([`.python-version`](../.python-version)) | **`3.12`** (`>= 3.10` supported) | Picked up automatically by `pyenv`, `uv`, `asdf`, and `mise` |
| **`.env` / Secrets / External Services** | **None** | Zero environment variables, API keys, databases, or Docker containers |

### Common Troubleshooting

1. **Customizing Dev (`5173`) or Preview (`4173`) Ports:**
   - Dev server: `npm start -- --port 3000` (or `./start.sh dev --port 3000` / `make dev ARGS="--port 3000"`).
   - Preview server: `npm run preview -- --port 4200` (or `./start.sh preview --port 4200`).
2. **Clearing Cached `localhost` Service Workers:**
   - Opening `npm start` (`vite dev`) automatically unregisters localhost Service Workers and deletes `openpdf-*` caches via `unregisterDevServiceWorkers()`.
   - If another project previously registered a Service Worker on the same port, open Browser DevTools -> **Application -> Service Workers -> Unregister** (or run `navigator.serviceWorker.getRegistrations().then(rs => rs.forEach(r => r.unregister()))` in the console) and hard-reload.
3. **`ensurepip is not available` When Running `python3 -m venv .venv` on Debian/Ubuntu:**
   - Minimal Ubuntu/Debian images omit `ensurepip` by default. Either run `./start.sh cli --help` (which falls back to `python3 -m venv --without-pip .venv` + `pip3 --python` when host `pip3` is available), install `uv`, or install the OS venv module (`sudo apt-get update && sudo apt-get install -y python3-venv`).
4. **Playwright Missing Shared Libraries on Fresh Linux Hosts:**
   - Run `cd web && npx playwright install --with-deps chromium webkit` (handled automatically on Linux by `web/scripts/ensure-playwright-browsers.mjs` when running `npm run test:e2e`, `npm run test:journeys`, or `npm run test:chaos`).
