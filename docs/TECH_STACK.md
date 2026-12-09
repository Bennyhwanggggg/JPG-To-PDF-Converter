# OpenPDF Tech Stack & Runtime Architecture Guide

> **Document Status:** Canonical Reference (OpenPDF v3.6 — Web Studio, Client-Side PDF/Image Engines, Offline PWA, Agentic SDK, Python CLI, DX & CI/CD)  
> **Brand & Live Web App:** **OpenPDF** ([https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/))  
> **Repository:** [`https://github.com/Bennyhwanggggg/JPG-To-PDF-Converter`](https://github.com/Bennyhwanggggg/JPG-To-PDF-Converter)  
> **Related Docs:** [README (`../README.md`)](../README.md) · [System Architecture (`ARCHITECTURE.md`)](./ARCHITECTURE.md) · [Local Development (`LOCAL_DEVELOPMENT.md`)](./LOCAL_DEVELOPMENT.md) · [Web Studio (`WEB_STUDIO.md`)](./WEB_STUDIO.md) · [Offline PWA (`PWA_OFFLINE.md`)](./PWA_OFFLINE.md) · [Agent-First Design (`AGENTIC_DESIGN.md`)](./AGENTIC_DESIGN.md) · [SEO Strategy (`SEO_STRATEGY.md`)](./SEO_STRATEGY.md) · [Mobile Safari UX (`MOBILE_UX.md`)](./MOBILE_UX.md) · [Python CLI (`CLI.md`)](./CLI.md) · [Testing Strategy (`TESTING.md`)](./TESTING.md) · [Fuzz Testing (`FUZZ_TESTING.md`)](./FUZZ_TESTING.md) · [UI Chaos Testing (`UI_CHAOS_TESTING.md`)](./UI_CHAOS_TESTING.md) · [Complete User Journeys (`USER_JOURNEYS.md`)](./USER_JOURNEYS.md) · [Changelog (`CHANGELOG.md`)](./CHANGELOG.md)

---

## Table of Contents

- [1. High-Level Overview](#1-high-level-overview)
  - [1.1 Executive Architectural Summary](#11-executive-architectural-summary)
  - [1.2 Tech Stack Matrix at a Glance](#12-tech-stack-matrix-at-a-glance)
- [2. System Topology & Visual Architecture Diagrams](#2-system-topology--visual-architecture-diagrams)
  - [2.1 Layered Full-Stack Architecture (SVG)](#21-layered-full-stack-architecture-svg)
  - [2.2 End-to-End Dual-Surface System Topology (Mermaid)](#22-end-to-end-dual-surface-system-topology-mermaid)
  - [2.3 Zero-Upload Client-Side PDF & Image Data-Flow Pipeline (SVG)](#23-zero-upload-client-side-pdf--image-data-flow-pipeline-svg)
  - [2.4 Client-Side Tool-to-Engine Routing & Execution Sequence (Mermaid)](#24-client-side-tool-to-engine-routing--execution-sequence-mermaid)
  - [2.5 Multi-Gate CI/CD, Fuzzing, Mobile Regression & OIDC Deployment (SVG + Mermaid)](#25-multi-gate-cicd-fuzzing-mobile-regression--oidc-deployment-svg--mermaid)
- [3. Deep-Dive Stack Subsections](#3-deep-dive-stack-subsections)
  - [3.1 Web Studio Application & Responsive UI Layer](#31-web-studio-application--responsive-ui-layer)
  - [3.2 Client-Side PDF, Image & Document Engines](#32-client-side-pdf-image--document-engines)
  - [3.3 Offline PWA, Service Worker & Privacy Architecture](#33-offline-pwa-service-worker--privacy-architecture)
  - [3.4 AI, WebMCP & Agent Readiness Stack](#34-ai-webmcp--agent-readiness-stack)
  - [3.5 Python CLI & Core Image-to-PDF Engine](#35-python-cli--core-image-to-pdf-engine)
  - [3.6 Local Developer Experience & Build Orchestration](#36-local-developer-experience--build-orchestration)
  - [3.7 Quality Engineering, Fuzzing, Mobile Regression & CI/CD Stack](#37-quality-engineering-fuzzing-mobile-regression--cicd-stack)

---

## 1. High-Level Overview

### 1.1 Executive Architectural Summary

**OpenPDF** (`JPG-To-PDF-Converter`) is engineered as a **zero-backend, zero-upload, dual-surface monorepo**. Every document transformation runs locally on the user's own hardware — either inside the browser's memory/worker sandbox or inside a local OS Python process — eliminating application servers, databases, queues, API keys, `.env` files, and cloud storage risks:

1. **Surface A — OpenPDF Web Studio (`web/`):** A 100% client-side **React 19 + TypeScript 5.7 + Vite 6 + Tailwind CSS v4** Progressive Web Application hosting all **17 canonical PDF and image tools** (`merge-pdf`, `split-pdf`, `organise-pdf`, `jpg-to-pdf`, `pdf-to-jpg`, `compress-pdf`, `unlock-pdf`, `pdf-scanner`, `edit-pdf`, `sign-pdf`, `page-numbers`, `watermark-pdf`, `crop-pdf`, `rotate-pdf`, `html-to-pdf`, `redact-pdf`, and `compare-pdf`) at **[https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/)**. Vector mutations, WYSIWYG text/image editing, electronic signatures, password decryption, camera scanning, permanent bitmap redaction, and document diffing execute entirely in browser RAM (`ArrayBuffer` / `Uint8Array`, `pdf-lib`, `pdfjs-dist` Web Worker, HTML5 `<canvas>`, `utif`, `jszip`, and in-house TypeScript binary codecs).
2. **Surface B — Standalone Python CLI & Library (`imgpdf/` & `main.py`):** A non-destructive command-line toolkit and importable Python `>=3.10` package (`imgpdf`, `jpg2pdf`, `python -m imgpdf`, `uv run main.py`, `./start.sh cli`) built on prebuilt C/Rust wheel libraries (**`Pillow`**, **`pypdf`**, **`PyMuPDF`**, and **`pillow-heif`**) with **PEP 723** inline script metadata and a **stdlib-only `argparse` lazy-import fast path**. Note that the Python CLI is an independent terminal/batch companion — `web/` never calls Python over HTTP.
3. **Offline-First PWA & Native OS Integration (`sw.js` + `manifest.webmanifest`):** Build-time Service Worker precache injection (`generate-seo-pages.mjs`) caches all 18 static HTML routes, hashed JS/CSS chunks, and the `pdf.worker.min.mjs` bundle under a content-hashed `CACHE_NAME`, enabling 100% offline execution alongside `standalone` OS windows, maskable PNG icons, Dock/Home Screen `shortcuts`, OS `file_handlers` (`window.launchQueue`), and iOS `navigator.share({ files })`.
4. **Headless AI & Browser Agent Layer (`window.openpdf` + WebMCP + Static Discovery):** Ships a synchronous-boot global JS SDK (`window.openpdf`), WebMCP tool registration (`navigator.modelContext` / `document.modelContext`), deterministic `data-agent-*` selectors, URL query presets (`?sample=1`, `?mode=agent`), and static `Is Agentic` discovery endpoints (`llms.txt`, `llms-full.txt`, `openapi.json`, `agent-tools.json`, `.md` twins, and `/.well-known/*`) with zero visible UI clutter.
5. **Static OIDC GitHub Pages Hosting & 4-Layer CI Gate (`.github/workflows/`):** Every change is verified across workflow/docs/SVG/Mermaid contracts, Python 3.12 `pytest` + seeded fuzzing, TypeScript/Vitest + seeded engine fuzzing, and dual-browser Playwright (`chromium` + `webkit` Mobile Safari across E2E, 458 mobile states, Complete User Journeys, and Chaos Monkey) before deploying statically to GitHub Pages via OIDC (`actions/deploy-pages@v4`) with `VITE_BASE_PATH=/JPG-To-PDF-Converter/` and zero `CNAME`.

### 1.2 Tech Stack Matrix at a Glance

Every package name and version constraint below is grounded directly in [`package.json`](../package.json), [`web/package.json`](../web/package.json), [`pyproject.toml`](../pyproject.toml), [`main.py`](../main.py), [`requirements.txt`](../requirements.txt), [`.nvmrc`](../.nvmrc), [`.python-version`](../.python-version), and [`.github/workflows/`](../.github/workflows/):

| Architectural Layer | Primary Technologies & Packages | Version / Pin | Core Responsibility | Execution Boundary | Repository Anchor |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Web UI & State Shell** | `react`, `react-dom`, `typescript`, `lucide-react` | `^19.0.0`, `^5.7.3`, `^0.475.0` | Calm zero-footer SPA, path router, `ErrorBoundary`, 40-step ref-counted Undo/Redo store, W3C Pointer-Event studios | Browser Main Thread | [`web/src/`](../web/src/) |
| **Bundler, CSS & Static Prerenderer** | `vite`, `@vitejs/plugin-react`, `tailwindcss`, `@tailwindcss/vite`, Node prerenderer | `^6.2.0`, `^4.3.4`, `^4.0.9`, Node `22` | ES2022 bundle, `?url` worker emission, `100dvh`/safe-area utility CSS, 18 static HTML + `.md` routes, JSON-LD, `sw.js` injection | Build Time (Node `22`) | [`web/vite.config.ts`](../web/vite.config.ts), [`web/scripts/generate-seo-pages.mjs`](../web/scripts/generate-seo-pages.mjs) |
| **Client Vector PDF Engine** | `pdf-lib` | `^1.17.1` | Lossless `copyPages`, `useObjectStreams` compression, `CropBox`/`MediaBox`, `/Rotate`, WYSIWYG text/ink/signature/watermark stamping, metadata scrubbing | Browser RAM (`Uint8Array`) | [`web/src/lib/pdfEngine.ts`](../web/src/lib/pdfEngine.ts), [`web/src/lib/pdfEditAndSign.ts`](../web/src/lib/pdfEditAndSign.ts) |
| **Client PDF Parser, Decryptor & Rasterizer** | `pdfjs-dist` (`pdf.worker.min.mjs`) | `^4.10.38` | Off-main-thread PDF parsing, owner/user RC4 & AES password unlock, `getTextContent()` regex & diff extraction, bounded `<canvas>` DPI rendering | Dedicated Browser Web Worker + `<canvas>` | [`web/src/lib/pdfWorker.ts`](../web/src/lib/pdfWorker.ts), [`web/src/lib/pdfCompressUnlockRedact.ts`](../web/src/lib/pdfCompressUnlockRedact.ts) |
| **Client Image, Archive & Custom Binary Codecs** | `utif`, `jszip`, HTML5 `<canvas>`, `getUserMedia`, pure-TS codecs | `^3.1.0`, `^3.10.1`, Native Web APIs | Multi-IFD TIFF decode (`utif`), `.zip` export (`jszip`), pure-TS BMP/PNG/DCT-JPEG/EXIF/RC4-fixture codecs, camera LUTs, sandboxed `DOMParser` HTML->PDF | Browser RAM (Zero Egress) | [`web/src/lib/imageCodecs.ts`](../web/src/lib/imageCodecs.ts), [`web/src/lib/bmpCodec.ts`](../web/src/lib/bmpCodec.ts), [`web/src/lib/pdfScanHtmlCompare.ts`](../web/src/lib/pdfScanHtmlCompare.ts) |
| **Offline PWA & OS Integration** | Service Worker (`sw.js`), Web App Manifest, `launchQueue`, Web Share | Cache Storage API, W3C PWA | SHA-256 precache of 18 routes + `pdf.worker`, `standalone` window, raster/maskable PNGs (`node:zlib`), OS **Open With**, iOS Share Sheet | Browser Service Worker + Host OS | [`web/public/sw.js`](../web/public/sw.js), [`web/src/lib/pwa.ts`](../web/src/lib/pwa.ts) |
| **AI, WebMCP & Agent Discovery** | `window.openpdf`, `modelContext`, `llms.txt`, `openapi.json`, `agent-tools.json`, `.well-known/*` | OpenAPI `3.1.0`, JSON Schema `2020-12`, Agent Skills `0.2.0` | 1-call headless browser execution, 18 WebMCP tools, `data-agent-*` DOM contract, `?sample=1` / `?mode=agent`, static `Is Agentic` artifacts | Static CDN + Browser Context | [`web/src/lib/agentApi.ts`](../web/src/lib/agentApi.ts), [`web/public/.well-known/`](../web/public/.well-known/) |
| **Python CLI & Core Document Library** | `Python`, `Pillow`, `pypdf`, `pymupdf` (`fitz`), `pillow-heif`, `setuptools` | Python `>=3.10` (pin `3.12`), `>=10.3.0`, `>=4.2.0`, `>=1.24.0,<2.0.0`, `>=0.16.0`, `>=68` | `imgpdf` / `jpg2pdf` / PEP 723 `uv run main.py`, stdlib fast path, EXIF/RGBA/16-bit image->PDF, 1–2400 DPI PDF->image, SVG/HEIC, lossless merge/split/rotate/`info --json` | Local OS Process (Read-Only Inputs) | [`pyproject.toml`](../pyproject.toml), [`main.py`](../main.py), [`imgpdf/`](../imgpdf/) |
| **Local DX & One-Command Orchestration** | Root `package.json`, `scripts/run-web.mjs`, `start.sh`, `Makefile` | Node `>=20.0.0` (pin `22` in `.nvmrc` / `.node-version`) | Zero-dependency root launcher (`npm start`, `npm run preview`, `./start.sh cli`), auto-`npm ci`, `prepreview` dist guard, Playwright browser bootstrapper | Local Developer Shell | [`package.json`](../package.json), [`scripts/run-web.mjs`](../scripts/run-web.mjs), [`start.sh`](../start.sh) |
| **Quality, Fuzzing & Browser E2E** | `pytest`, `pyyaml`, `vitest`, `jsdom`, `@testing-library/*`, `pngjs`, `@playwright/test` | `>=8.0.0`, `>=6.0`, `^5.1.2`, `^26.0.0`, `^16.2.0`, `^7.0.0`, `^1.51.0` | Docs/YAML/SVG/Mermaid validator, seeded Python & TS engine fuzzers, Dual-engine Chromium + WebKit E2E, 458-state mobile gate, Journeys & Chaos Monkey | Local Shell & `ubuntu-latest` CI | [`scripts/validate_ci_and_docs.py`](../scripts/validate_ci_and_docs.py), [`tests/`](../tests/), [`web/tests/`](../web/tests/), [`web/e2e/`](../web/e2e/) |
| **CI/CD & Static Hosting** | GitHub Actions, `actions/configure-pages@v5`, `upload-pages-artifact@v3`, `deploy-pages@v4` | Node `22`, Python `3.12`, OIDC TLS Fastly CDN | Dual-job PR gate (`ci.yml`) + dual-mode `gh-pages` orphan branch snapshot & OIDC deployment (`deploy-pages.yml`) at `/JPG-To-PDF-Converter/` | GitHub Actions -> GitHub Pages CDN | [`.github/workflows/ci.yml`](../.github/workflows/ci.yml), [`.github/workflows/deploy-pages.yml`](../.github/workflows/deploy-pages.yml) |

---

## 2. System Topology & Visual Architecture Diagrams

### 2.1 Layered Full-Stack Architecture (SVG)

The custom architectural diagram below maps every runtime layer across **Surface A (OpenPDF Web Studio)**, **Surface B (Python CLI & Library)**, and **Layer 5 (One-Command DX, Multi-Gate CI/Fuzzing & Static OIDC Hosting)**:

![OpenPDF Full-Stack Technology & Execution Architecture](./assets/tech-stack-layers.svg)

### 2.2 End-to-End Dual-Surface System Topology (Mermaid)

```mermaid
flowchart TB
    subgraph DevAndRepo["Zero-Backend Monorepo (JPG-To-PDF-Converter)"]
        direction LR
        ROOT["Root 1-Command DX<br/>package.json · scripts/run-web.mjs<br/>start.sh · Makefile · .nvmrc (22) · .python-version (3.12)"]
        WEBSRC["Web Studio Source (web/)<br/>React 19 + TS 5.7 + Tailwind v4 + Vite 6<br/>17 PDF Tools + agentApi.ts + pwa.ts"]
        CLISRC["Python CLI Source (main.py + imgpdf/)<br/>PEP 723 Metadata + Stdlib Fast Path<br/>img2pdf · pdf2img · merge · split · rotate · info"]
    end

    subgraph BuildAndDeploy["Static Build, Prerender & GitHub Actions Pipeline"]
        VITEBUILD["Vite 6 Production Build<br/>VITE_BASE_PATH=/JPG-To-PDF-Converter/<br/>ES2022 Bundles + pdf.worker.min.mjs"]
        PRERENDER["generate-seo-pages.mjs<br/>18 HTML Routes (200 OK) + 18 .md Twins<br/>sw.js SHA-256 Precache + llms.txt + .well-known/*"]
        PAGES["GitHub Pages Global Fastly CDN<br/>https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/<br/>Zero CNAME · .nojekyll · OIDC deploy-pages@v4"]
    end

    subgraph BrowserClient["Surface A: User Browser / Standalone PWA Sandbox (0 Server Uploads)"]
        SW["Service Worker (sw.js)<br/>Cache-First Assets + Offline Shell Fallback"]
        UI["Responsive React 19 UI<br/>Desktop Inspector / Mobile Safe-Area Dock<br/>40-Step Ref-Counted Undo/Redo"]
        ENGINES["In-Memory Document Engines<br/>pdf-lib ^1.17.1 + pdfjs-dist ^4.10.38 Worker<br/>Canvas 2D + utif ^3.1.0 + jszip ^3.10.1 + TS Codecs"]
        AGENTS["Headless Agent Interfaces<br/>window.openpdf + WebMCP (modelContext)<br/>data-agent-* + ?sample=1 / ?mode=agent"]
    end

    subgraph LocalTerminal["Surface B: Local OS Terminal / Automation Runtime (0 Network Calls)"]
        PYRUN["Entrypoints: imgpdf · jpg2pdf<br/>./start.sh cli · uv run main.py"]
        PYLIBS["Prebuilt Binary Wheels (Python >=3.10 / 3.12)<br/>Pillow >=10.3 + pillow-heif >=0.16<br/>PyMuPDF >=1.24,<2.0 (fitz) + pypdf >=4.2"]
    end

    ROOT --> WEBSRC
    ROOT --> CLISRC
    WEBSRC --> VITEBUILD --> PRERENDER --> PAGES
    PAGES --> SW --> UI --> ENGINES
    AGENTS --> ENGINES
    CLISRC --> PYRUN --> PYLIBS
```

### 2.3 Zero-Upload Client-Side PDF & Image Data-Flow Pipeline (SVG)

Every file dropped, selected, captured from a camera, opened from Finder/Explorer, or passed into `window.openpdf.run()` stays strictly inside the browser's local memory perimeter:

![OpenPDF Zero-Upload In-Browser PDF & Image Data-Flow Pipeline](./assets/client-pdf-pipeline.svg)

### 2.4 Client-Side Tool-to-Engine Routing & Execution Sequence (Mermaid)

#### Tool-to-Engine Routing Matrix (`web/src/lib/*`)

```mermaid
flowchart LR
    INPUT["Local Input Bytes<br/>File / Drag-Drop / Camera /<br/>launchQueue / window.openpdf"] --> GUARD["Magic-Byte &amp; Structural Guard<br/>validateOpenablePdfFile()<br/>imageCodecs.ts + exif.ts"]

    GUARD --> LANE_VEC["Pure Vector Lane (pdf-lib)<br/>• merge-pdf (copyPages)<br/>• split-pdf (+ JSZip)<br/>• organise-pdf (Undo/Redo)<br/>• rotate-pdf (/Rotate)<br/>• crop-pdf (CropBox/MediaBox)<br/>• page-numbers &amp; watermark-pdf"]
    GUARD --> LANE_HYB["Hybrid WYSIWYG Lane<br/>• edit-pdf (pdfPageInspector +<br/>  2-pass source mask + pdf-lib)<br/>• sign-pdf (auto-crop ink + embedPng)<br/>• jpg-to-pdf (embedJpg / RGBA fill)"]
    GUARD --> LANE_RAS["Bounded Raster &amp; AST Lane<br/>• pdf-to-jpg (72-300 DPI + BMP/ZIP)<br/>• compress-pdf (ObjectStreams + JPEG)<br/>• pdf-scanner (getUserMedia + LUTs)<br/>• html-to-pdf (DOMParser AST + CSP)"]
    GUARD --> LANE_SEC["Security Flatten &amp; Dual-Doc Lane<br/>• redact-pdf (regex getTextContent +<br/>  pixel burn-in + metadata scrub)<br/>• unlock-pdf (Worker decrypt + rebuild)<br/>• compare-pdf (RGBA + text diff PDF)"]

    LANE_VEC & LANE_HYB & LANE_RAS & LANE_SEC --> EXPORT["Local Output Delivery<br/>Blob Download (60s revokeObjectURL)<br/>iOS navigator.share({ files })<br/>AgentRunResult { bytes, base64 }"]
```

#### Multi-Engine In-Browser Execution Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Caller as Human User or window.openpdf Agent
    participant UI as React 19 Studio / agentApi.ts
    participant Worker as pdfjs-dist Web Worker (pdf.worker.min.mjs)
    participant Canvas as HTML5 2D Canvas / TS Software Codec
    participant PdfLib as pdf-lib PDFDocument (RAM)

    Caller->>UI: Supply local File / Uint8Array + tool options
    UI->>UI: Verify magic bytes, page count & finite bounds (0 network requests)

    alt Pure Vector Tool (merge, split, organise, rotate, crop, numbers, watermark)
        UI->>PdfLib: PDFDocument.load() -> copyPages / setCropBox / setRotation / drawText
        PdfLib-->>UI: Lossless Uint8Array (useObjectStreams: true)
    else Direct WYSIWYG Edit or Sign (edit-pdf, sign-pdf)
        UI->>Worker: getPage() + getTextContent() + operatorList inspection
        Worker-->>UI: Normalized [0..1] text blocks, font families & image bounds
        UI->>Canvas: Sample 2-pass perimeter background & stroke ink / auto-crop signature ink
        Canvas-->>PdfLib: Paint source-mask rects + reflowed WinAnsi text + PNG signature stamps
        PdfLib-->>UI: Vector-preserved edited PDF Uint8Array
    else Permanent Security Redaction (redact-pdf)
        UI->>Worker: Run literal / PII RegExp against getTextContent() transform matrices
        Worker->>Canvas: Render redacted page at target DPI (<= 16.7MP ceiling)
        Canvas->>Canvas: Burn opaque fill rects into RGBA pixels + zero canvas dimensions
        Canvas-->>PdfLib: Embed flat bitmap into brand-new PDFDocument + scrub XMP/Info metadata
        PdfLib-->>UI: Irreversibly redacted Uint8Array (0 underlying text streams on redacted pages)
    else Local Password Unlock (unlock-pdf)
        UI->>Worker: getDocument({ data, password }) in isolated Worker RAM
        Worker-->>PdfLib: Strip owner flags (vector fast path) or reconstruct 200-DPI decrypted pages
        PdfLib-->>UI: Clean unencrypted PDF Uint8Array
    end

    UI-->>Caller: Trigger Blob download / iOS Web Share Sheet / typed AgentRunResult
```

### 2.5 Multi-Gate CI/CD, Fuzzing, Mobile Regression & OIDC Deployment (SVG + Mermaid)

![OpenPDF 4-Layer Quality, Fuzzing & OIDC Deployment Pipeline](./assets/testing-cicd-pipeline.svg)

```mermaid
flowchart TB
    PR["Push or Pull Request to master / main"] --> CI_PY["Job 1: python-cli (Ubuntu · Python 3.12)"]
    PR --> CI_WEB["Job 2: web-studio (Ubuntu · Node 22)"]

    subgraph PyGates["Python & Repository Contract Gates"]
        V1["validate_ci_and_docs.py -v<br/>YAML · 17 Slugs · Canonicals · SVG · Mermaid · Pins"]
        V2["py_compile main.py + compileall imgpdf/"]
        V3["pytest -v (Multi-Format CLI + Non-Destructive SHA-256)"]
        V4["pytest -v tests/test_fuzz_cli_and_engine.py<br/>Seeded PRNG Random(20261130)"]
        V1 --> V2 --> V3 --> V4
    end

    subgraph WebGates["Web Studio, Fuzz, Mobile & Dual-Browser E2E Gates"]
        W1["npm ci -> npm run typecheck (tsc -b --noEmit)"]
        W2["npm test (Vitest 5.1 + jsdom 26) -> npm run test:fuzz (Mulberry32)"]
        W3["Root Launcher & prepreview Guard Smoke Check<br/>./start.sh --help · make -n · ensure-dist-build.mjs"]
        W4["VITE_BASE_PATH=/JPG-To-PDF-Converter/ npm run build<br/>18 Routes + sw.js + .nojekyll + test ! -e dist/CNAME"]
        W5["Playwright ^1.51 (Chromium + WebKit Mobile Safari)<br/>test:e2e -> test:mobile (458 states) -> test:journeys -> test:chaos"]
        W1 --> W2 --> W3 --> W4 --> W5
    end

    CI_PY --> PyGates
    CI_WEB --> WebGates

    PyGates & WebGates -->|"Merge to master / main"| CD["deploy-pages.yml (Node 22 · permissions: contents/pages/id-token write)"]
    CD --> GH_BRANCH["Step A (Unconditional): Force-push clean orphan commit<br/>of web/dist to refs/heads/gh-pages"]
    CD --> DETECT{"Step B: gh api repos/.../pages<br/>build_type == 'workflow'?"}
    DETECT -->|"Yes"| OIDC["configure-pages@v5 -> upload-pages-artifact@v3 -> deploy-pages@v4<br/>Live at https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/"]
    DETECT -->|"Legacy / Disabled"| SAFE["Exits 0 cleanly via Step A snapshot (Zero HttpError 403)"]
```

---

## 3. Deep-Dive Stack Subsections

### 3.1 Web Studio Application & Responsive UI Layer

Located under [`web/`](../web/), the frontend is a static multi-route Progressive Web Application compiled to `ES2022` with zero server-side rendering runtime:

- **Core UI & Language Stack ([`web/package.json`](../web/package.json), [`web/tsconfig.app.json`](../web/tsconfig.app.json)):**
  - **`react` (`^19.0.0`) & `react-dom` (`^19.0.0`):** Drives three specialized workspace shells mounted by [`web/src/App.tsx`](../web/src/App.tsx):
    1. **Page Grid Studio (`PageGrid.tsx`):** Multi-file drag-and-drop card grid for `merge-pdf`, `split-pdf`, `organise-pdf`, `jpg-to-pdf`, and `pdf-to-jpg`, paired with full-screen swipeable `LightboxModal.tsx`.
    2. **Interactive Visual Canvas Studio (`VisualCanvasWorkspace.tsx`):** High-precision normalized `[0..1]` coordinate overlays for `edit-pdf` (`EditPdfStudio.tsx`), `sign-pdf` (`SignPdfStudio.tsx`), `crop-pdf` (`CropPdfStudio.tsx`), and `redact-pdf` (`RedactPdfStudio.tsx`).
    3. **Standalone & Dual-Pane Studio (`StandaloneToolsWorkspace.tsx`):** Tailored workflows for `compress-pdf`, `unlock-pdf`, `pdf-scanner`, `page-numbers`, `watermark-pdf`, `rotate-pdf`, `html-to-pdf` (split code/live-preview), and `compare-pdf` (Side-by-Side, Overlay Slider, and Text Diff).
  - **`typescript` (`^5.7.3`):** Enforced via composite project references (`tsc -b --noEmit`) across application code (`tsconfig.app.json`) and Node/Vite config (`tsconfig.node.json`).
  - **`vite` (`^6.2.0`) & `@vitejs/plugin-react` (`^4.3.4`):** Resolves `base: process.env.VITE_BASE_PATH || '/'` in [`web/vite.config.ts`](../web/vite.config.ts) so local development runs cleanly at `http://localhost:5173/` while production builds relocate every asset, route, manifest, and Service Worker path under `/JPG-To-PDF-Converter/`.
  - **`tailwindcss` (`^4.0.9`) & `@tailwindcss/vite` (`^4.0.9`):** Rust/Oxide Vite-native CSS pipeline powering Light (`#f8fafc`) and Obsidian Dark (`#0b0f19`) themes, hairline glass surfaces (`backdrop-blur-xl`), dynamic viewport utilities (`100dvh` / `svh`), and safe-area inset helpers (`.safe-dock`, `.pb-mobile-dock`).
  - **`lucide-react` (`^0.475.0`):** Tree-shaken vector iconography across tool squircles, contextual formatting bars, and mobile action docks.
- **Calm Zero-Footer UI & Static Multi-Route Prerendering ([`web/scripts/generate-seo-pages.mjs`](../web/scripts/generate-seo-pages.mjs)):**
  - OpenPDF enforces a strict **zero-`<footer>`, zero-visible-`Agents`-button** visual hierarchy (`document.querySelectorAll('footer').length === 0` across all routes).
  - Immediately after `vite build`, `generate-seo-pages.mjs` generates `dist/index.html` plus **17 static `dist/<tool-slug>/index.html` entrypoints** so cold hits on GitHub Pages return **`HTTP 200 OK`** instead of a `404.html` SPA fallback. Crawlable semantic `<header>`, `<nav>`, `<main>`, `<h1>`, step-by-step `<ol>`, and `<details>` FAQs live inside an accessible `sr-only` `<div data-seo-prerender style="display:none">` container inside `#root`, giving search and AI crawlers complete static HTML while preventing pre-hydration layout flash.
- **Desktop Inspector vs. Mobile Safe-Area Docks & Touch/Scroll Disambiguation ([`MOBILE_UX.md`](./MOBILE_UX.md)):**
  - **`>= lg` (`>= 1024px`):** Multi-column workspace canvas paired with a persistent `320–360px` right-hand `InspectorControls.tsx` panel.
  - **`< lg` (`< 1024px`):** Full-width canvas paired with a thumb-zone **sticky bottom action dock** (`padding-bottom: calc(0.75rem + env(safe-area-inset-bottom, 0px))`) and a modal slide-up **`MobileBottomSheet.tsx`** (`max-h-[85dvh]`, `overscroll-behavior: contain`).
  - **Mobile Safari Hardening:** Every visible `<input>`, `<select>`, `<textarea>`, and `[contenteditable]` enforces `font-size >= 16px` (`text-base`) to prevent WebKit focus auto-zoom while keeping pinch-zoom enabled (`viewport-fit=cover`, never `user-scalable=no`). All portrait interactive targets measure **`>= 44×44 CSS px`**.
  - **Touch vs. 1-Finger Scroll Ergonomics:** W3C Pointer Events (`pointerdown`/`pointermove`/`pointerup` + `setPointerCapture`) scope `touch-action: none` strictly to `>= 44×44px` card drag handles, signature pads, and active crop/redaction handles while keeping card bodies and unselected `Edit PDF` items `touch-action: manipulation` / `pan-y`. Both `crop-pdf` (`Crop`/`Scroll`) and `redact-pdf` (`Draw`/`Scroll`) provide 1-tap mode pills to scroll smoothly past tall pages on phones.
- **Fault Isolation & Reference-Counted Undo/Redo ([`ErrorBoundary.tsx`](../web/src/components/ErrorBoundary.tsx), [`history.ts`](../web/src/lib/history.ts)):**
  - Top-level and studio-level React `ErrorBoundary` wrappers guarantee one-click workspace recovery without white-screening.
  - A bounded 40-step (`MAX_HISTORY = 40`) immutable Undo/Redo stack reference-counts `blob:` `ObjectURL`s and `PDFDocumentProxy` handles across `past ∪ present ∪ future`, deferring `URL.revokeObjectURL` and `pdfDoc.destroy()` until eviction so `Undo` never breaks thumbnails and evicted pages never leak RAM.

---

### 3.2 Client-Side PDF, Image & Document Engines

All 17 browser tools are implemented in [`web/src/lib/`](../web/src/lib/) with **7 runtime npm packages** and **zero-dependency in-house TypeScript binary codecs**:

1. **`pdf-lib` (`^1.17.1`):** Pure TypeScript/JavaScript PDF creation and structural mutation engine used for lossless `copyPages`, PDF 1.5 cross-reference object-stream compression (`save({ useObjectStreams: true })`), `CropBox`/`MediaBox` trimming, `/Rotate` dictionary updates, Standard 14 font typography (`Helvetica`, `TimesRoman`, `Courier` + bold/oblique variants with `WinAnsi` sanitization via `toWinAnsiSafe`), vector shape/ink drawing, PNG/JPEG XObject embedding, XMP/Info dictionary scrubbing, and multi-page Comparison Report synthesis.
2. **`pdfjs-dist` (`^4.10.38`) + Bundled Web Worker ([`pdfWorker.ts`](../web/src/lib/pdfWorker.ts)):** Imported with Vite's static asset query (`import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'`) so Vite emits a self-hosted, content-hashed worker bundle precached by `sw.js`. Invoked with `{ isEvalSupported: false, disableFontFace: true }` for off-main-thread parsing, password decryption (`PasswordResponses`), `getTextContent()` affine transform matrix extraction, and `<canvas>` page rasterization. Concurrent canvas renders are serialized/canceled cleanly via a `WeakMap<HTMLCanvasElement, RenderTask>` + `AbortSignal` harness (`pdfCanvasRenderer.ts`).
3. **HTML5 `<canvas>` 2D Pipeline & Software Rasterizer Fallback ([`pdfCompressUnlockRedact.ts`](../web/src/lib/pdfCompressUnlockRedact.ts)):** Every browser rasterization path enforces iOS WebKit's **`MAX_CANVAS_PIXELS = 16_777_216` (`4096 × 4096`)** area cap and **`MAX_CANVAS_SIDE = 8192`** dimension cap (`clampViewportScale`), and executes `canvas.width = 0; canvas.height = 0` inside `finally` blocks immediately after `toDataURL` / `toBlob`. For headless Node/Vitest environments without native `<canvas>`, OpenPDF includes deterministic pure-TypeScript **RFC-2083 PNG (`encodeRgbaToPngBytes`)** and **ITU-T.81 Baseline DCT JPEG (`encodeRgbaToJpegBytes`)** encoders.
4. **Multi-Format Image, Archive & Encryption Primitives:**
   - **`utif` (`^3.1.0`) & [`imageCodecs.ts`](../web/src/lib/imageCodecs.ts):** Decodes single- and multi-page TIFF IFDs (with `65535×65535` decompression-bomb guards), pairs with [`exif.ts`](../web/src/lib/exif.ts) for JPEG APP1 EXIF orientation `1..8` transposition, and rasterizes `.svg` files through isolated `Blob` `<img>` URLs so embedded `<script>` tags never execute.
   - **[`bmpCodec.ts`](../web/src/lib/bmpCodec.ts) & [`pngCodec.ts`](../web/src/lib/pngCodec.ts):** In-house binary **24-bit Windows BMP** encoder (`pdf-to-jpg` `.bmp` export) and 1/4/8/24/32-bit BMP decoder.
   - **`jszip` (`^3.10.1`):** Packages burst/range PDF splits (`split-pdf`) and multi-page raster exports (`pdf-to-jpg`) into downloadable `.zip` archives in memory.
   - **Zero-Dependency Local PDF Encryption/Decryption ([`pdfCompressUnlockRedact.ts`](../web/src/lib/pdfCompressUnlockRedact.ts), [`sampleFiles.ts`](../web/src/lib/sampleFiles.ts)):** Decryption in `unlock-pdf` uses zero external crypto wrappers — `pdfjs-dist` decrypts owner-restricted (empty password) and user-password-encrypted RC4/AES streams in Worker RAM, taking a lossless `pdf-lib` vector copy fast path when streams are unciphered or reconstructing crisp 200-DPI unencrypted pages otherwise. `sampleFiles.ts` includes a pure-TypeScript **ISO 32000-1 Standard Security Handler Revision 2 (RC4-40)** PDF generator (`buildSampleLockedPdfBytes`) to synthesize locked sample fixtures on the fly for 1-click user trials and automated E2E testing.
5. **Direct WYSIWYG Inspector, Auto-Cropped Signatures & Sandboxed HTML-to-PDF:**
   - **WYSIWYG `Edit PDF` ([`pdfPageInspector.ts`](../web/src/lib/pdfPageInspector.ts), [`pdfEditAndSign.ts`](../web/src/lib/pdfEditAndSign.ts)):** Inspects page text runs and image XObjects into normalized `[0..1]` editable blocks; samples perimeter pixels (`samplePerimeterMaskColor`) and core glyph strokes (`sampleCoreStrokeInkColor`) in two passes so edited/moved text masks original glyphs seamlessly without rectangular halos; supports `sans`/`serif`/`mono` families, weight (`400`/`600`/`700`), italic, `0.1pt` size stepping, region lift, and $O(N)$ cached-width paragraph reflow handles.
   - **Auto-Cropped `Sign PDF` ([`pdfEditAndSign.ts`](../web/src/lib/pdfEditAndSign.ts)):** Scans drawn RGBA strokes (`cropRgbaInkBounds`) to trim transparent dead space before 1-click page placement, alongside typed cursive/serif rendering, uploaded PNG/JPG stamps, initials, and multi-line `WinAnsi`-safe signer/date captions.
   - **Defense-in-Depth `HTML to PDF` ([`pdfScanHtmlCompare.ts`](../web/src/lib/pdfScanHtmlCompare.ts)):** Sanitizes untrusted HTML via an inert `DOMParser` AST walker (stripping `script`/`iframe`/`object`/`base`/`on*` attributes, `javascript:`/`data:text/html` URIs, and CSS `@import`/`url()` beacons, with recursion capped at `96` levels and safe Unicode code-point decoding `safeCodePointToChar`), previews inside `<iframe sandbox="" referrerPolicy="no-referrer">` with inline CSP `default-src 'none'; style-src 'unsafe-inline'; img-src data:;`, and paginates laid-out blocks into multi-page vector PDFs via `pdf-lib`.

#### Complete 17-Tool -> Engine Mapping & Processing Rationale

| # | Tool Slug | Processing Mode | Primary Engine Modules & Packages | Why Vector vs. Raster vs. Hybrid Is Used |
| :-: | :--- | :--- | :--- | :--- |
| **1** | `merge-pdf` | **Pure Vector** (+ Image Embed) | `pdf-lib` (`copyPages`, `embedJpg`/`embedPng`), `pdfEngine.ts` | Preserves 100% of original vector text, searchable glyphs, hyperlinks, and exact page boxes without re-encoding loss. |
| **2** | `split-pdf` | **Pure Vector** (+ Archive) | `pdf-lib` (`copyPages`), `pageRanges.ts`, `jszip` | Extracts single PDFs or multi-file `.zip` chunks in milliseconds with zero generation loss or DPI degradation. |
| **3** | `organise-pdf` | **Hybrid** (Raster Thumbnails + Vector Export) | `pdfjs-dist` (`~360px` thumbs), `history.ts`, `pdf-lib` | Low-memory worker thumbnails enable 60fps drag-reordering/Undo while final export mutates original vector pages losslessly. |
| **4** | `jpg-to-pdf` | **Hybrid** (Passthrough + Canvas Composite) | `pdf-lib` (`embedJpg`/`embedPng`), `imageCodecs.ts`, `utif`, `exif.ts`, `<canvas>` | Unrotated opaque JPEGs embed directly without recompression; `PNG`/`WebP`/`TIFF`/`BMP`/`SVG`/`AVIF`/`ICO` normalize EXIF & composite alpha cleanly onto `#FFFFFF`. |
| **5** | `pdf-to-jpg` | **Controlled Raster** | `pdfjs-dist`, `<canvas>` (`<=16.7MP`), `bmpCodec.ts`, `jszip` | Converts vector PDF pages into pixel bitmaps (`JPG`, `PNG`, `WebP`, or 24-bit `BMP`) at exact `72`/`150`/`300` DPI scales. |
| **6** | `compress-pdf` | **Adaptive Vector / Raster** | `pdf-lib` (`useObjectStreams: true`), `pdfjs-dist`, `<canvas>` (`pdfCompressUnlockRedact.ts`) | **Lossless** repacks cross-reference streams without touching pixels; **Recommended (`130 DPI`, `q=0.72`)** and **Extreme (`85 DPI`, `q=0.48`)** downsample heavy scan bitmaps while keeping whichever output is smaller (`keepSmallest`). |
| **7** | `unlock-pdf` | **Adaptive Vector / Raster Decrypt** | `pdfjs-dist` (`getDocument({ password })`), `pdf-lib` (`pdfCompressUnlockRedact.ts`) | Uses a lossless `pdf-lib` vector copy when streams are unciphered (owner-flag locks) and falls back to 200-DPI Worker decryption + `pdf-lib` reconstruction for RC4/AES stream ciphers. |
| **8** | `pdf-scanner` | **Controlled Raster -> PDF** | `navigator.mediaDevices.getUserMedia`, `<canvas>` `ImageData` LUTs, `pdf-lib` (`pdfScanHtmlCompare.ts`) | Camera frames are inherently raster photos requiring per-pixel contrast/white-point stretching (**Magic Color**), luminance (**Grayscale**), or adaptive thresholding (**B&W Document**) before PDF packaging. |
| **9** | `edit-pdf` | **Hybrid WYSIWYG Vector + Pixel Sampling** | `pdfPageInspector.ts` (`pdfjs-dist`), `<canvas>` color sampler, `pdfEditAndSign.ts` (`pdf-lib`) | Samples local raster pixels only to infer background mask & ink colors, then writes crisp vector mask rects, reflowed `StandardFonts` text, vector shapes, and image XObjects onto the original vector PDF. |
| **10** | `sign-pdf` | **Hybrid Raster Ink + Vector PDF** | `<canvas>` Pointer-Event pad (`cropRgbaInkBounds`), `pdfEditAndSign.ts` (`pdf-lib`) | Captures smooth pressure/touch ink as a transparent auto-cropped PNG XObject and stamps vector captions onto untouched vector PDF pages. |
| **11** | `page-numbers` | **Pure Vector** | `pdf-lib` (`StandardFonts`, `widthOfTextAtSize`), `pdfCropRotateStamp.ts` | Stamps sharp, searchable Arabic/Roman/`Page X of N` vector text across 6 anchor positions without touching page content streams. |
| **12** | `watermark-pdf` | **Pure Vector** (+ Logo XObject) | `pdf-lib` (`drawText` / `drawImage` with `opacity` & `degrees`), `pdfCropRotateStamp.ts` | Vector text/image overlays at 9-grid or tiled mosaic coordinates keep file size tiny and text sharp at any zoom level. |
| **13** | `crop-pdf` | **Pure Vector** | `pdf-lib` (`setCropBox`, `setMediaBox`), `pdfCropRotateStamp.ts` | Updating PDF page boundary boxes (`>= 18 pt` clamped) trims margins instantaneously across all/even/odd pages with zero re-encoding. |
| **14** | `rotate-pdf` | **Pure Vector** | `pdf-lib` (`setRotation(degrees(...))`), `pdfCropRotateStamp.ts` | Mutating the `/Rotate` page dictionary entry (`90°`/`180°`/`270°`) is $O(1)$ per page and 100% lossless. |
| **15** | `html-to-pdf` | **Sandboxed AST -> Vector PDF** | `DOMParser` sanitizer, `<iframe sandbox="">` preview, `pdf-lib` (`pdfScanHtmlCompare.ts`) | Parses sanitized HTML headings, paragraphs, lists, code blocks, and rules into structured typography drawn directly as searchable vector `pdf-lib` text across paginated sheets. |
| **16** | `redact-pdf` | **Security Raster-Flatten + Vector Passthrough** | `pdfjs-dist` (`getTextContent()` regex), `<canvas>` pixel burn-in, fresh `pdf-lib` doc (`pdfCompressUnlockRedact.ts`) | Vector overlay rectangles are *not* real redaction because underlying `Tj`/`TJ` text operators remain selectable/extractable. Flattening redacted pages to opaque bitmaps in a fresh metadata-scrubbed `PDFDocument` physically destroys hidden text streams while keeping unredacted pages vector-sharp. |
| **17** | `compare-pdf` | **Dual-Engine Raster + Text Diff -> Vector Report** | `pdfjs-dist` (dual-doc render + `getTextContent()`), RGBA pixel-diff buffer, `pdf-lib` (`pdfScanHtmlCompare.ts`) | Combines pixel-level layout/graphic diffing (`|dR|+|dG|+|dB| > threshold`) with token/line text diffing so both visual shifts and wording edits are caught and exported into a vector Comparison Report PDF. |

---

### 3.3 Offline PWA, Service Worker & Privacy Architecture

Detailed in [`docs/PWA_OFFLINE.md`](./PWA_OFFLINE.md), OpenPDF combines offline-first reliability with strict data-privacy engineering:

- **Build-Time Service Worker Precache Injection ([`web/public/sw.js`](../web/public/sw.js) -> `dist/sw.js`):**
  - During `npm run build`, [`web/scripts/generate-seo-pages.mjs`](../web/scripts/generate-seo-pages.mjs) walks `web/dist/`, computes a SHA-256 content digest across build outputs to stamp `CACHE_NAME = "openpdf-v3.3-<shortHash>"`, and injects `PRECACHE_URLS` containing `/`, `/404.html`, all 17 `/<tool-slug>/` routes, every hashed `/assets/*.js` and `/assets/*.css` bundle, **`/assets/pdf.worker*.mjs`**, `/manifest.webmanifest`, raster PNG icons, and `/llms.txt`.
  - **Runtime Caching Policies:** Same-origin `GET` requests use **Cache-First** for immutable hashed `/assets/*` and icons, **Network-First** (`fetch(req, { cache: 'no-cache' })` -> precached `/<slug>/` shell fallback) for `navigate` requests, and **Stale-While-Revalidate** for manifest/Markdown metadata. Cross-origin requests are never intercepted or cached.
  - **Immediate Sync & Dev Safety ([`web/src/lib/pwa.ts`](../web/src/lib/pwa.ts)):** `sw.js` runs `skipWaiting()` on `install` and `clients.claim()` on `activate` (purging older `CACHE_NAME` entries). `pwa.ts` registers `/sw.js` with `{ updateViaCache: 'none' }` only when `import.meta.env.PROD` is true, and runs `unregisterDevServiceWorkers()` during `vite dev` so HMR is never poisoned by stale caches.
- **Cross-Platform Installability (`manifest.webmanifest`, Raster PNGs & `InstallAppModal.tsx`):**
  - Ships deterministic `node:zlib`-encoded raster PNG icons (`apple-touch-icon.png` `180×180`, `icon-192.png` `192×192`, `icon-512.png` `512×512`, and dedicated 80%-safe-zone `icon-maskable-512.png` `512×512` `"purpose": "maskable"`), `display: "standalone"`, `display_override: ["window-controls-overlay", "standalone", "minimal-ui"]`, 4 jump-list `shortcuts`, and desktop OS `file_handlers` (`window.launchQueue.setConsumer` for **Open With -> OpenPDF** on `.pdf`, `.jpg`, `.png`, `.webp`).
  - [`InstallAppModal.tsx`](../web/src/components/InstallAppModal.tsx) triggers native `beforeinstallprompt` on Chromium/Android, renders step-by-step **Add to Home Screen** (iOS/iPadOS Safari) and **Add to Dock** (macOS Safari) sheets, and auto-hides when running in `standalone` mode.
- **Browser-Only Memory Lifecycle & Zero-Upload / Zero-Analytics Guarantees:**
  - User documents live exclusively in transient V8/JavaScriptCore `ArrayBuffer`, `Uint8Array`, and `Blob` allocations. Only theme preference (`localStorage['openpdf-theme']`) is persisted locally; **zero cookies, zero IndexedDB document copies, zero analytics scripts, zero error-reporting beacons, and zero upload endpoints exist**.
  - Exported files trigger `<a download>` with a WebKit-safe `60s` delayed `URL.revokeObjectURL` timer (`fileShare.ts`) or native mobile sharing via `navigator.canShare({ files })` -> `navigator.share({ files })` (silently ignoring user cancellation `AbortError`).

---

### 3.4 AI, WebMCP & Agent Readiness Stack

Detailed in [`docs/AGENTIC_DESIGN.md`](./AGENTIC_DESIGN.md) and [`docs/SEO_STRATEGY.md`](./SEO_STRATEGY.md), OpenPDF exposes four zero-clutter programmatic interfaces for LLM crawlers, browser agents, and coding assistants:

1. **`window.openpdf` Global JavaScript SDK ([`web/src/lib/agentApi.ts`](../web/src/lib/agentApi.ts)):**
   - Attached synchronously on boot across all 18 routes: `listTools()`, `inspectPdf(input)` (page dimensions, normalized text blocks, embedded image boxes), `run(toolSlug, params)` (accepting `Uint8Array`, `ArrayBuffer`, `Blob`, `File`, `number[]`, base64, or `data:` URLs and returning `{ ok, tool, filename, mimeType, sizeBytes, bytes, base64, details }` or typed `AgentRunFailure`), `openTool(slug)`, `loadSample(slug)`, and `getState()`.
2. **WebMCP In-Page Tool Registration (`navigator.modelContext` & `document.modelContext`):**
   - Automatically registers **18 client-side WebMCP tools** (`openpdf_inspect_pdf` plus `openpdf_merge_pdf` through `openpdf_compare_pdf`) via `registerTool()` / `provideContext()` when a WebMCP-capable browser host is detected.
3. **Deterministic `data-agent-*` DOM Contract & URL Query Presets:**
   - Stable attributes (`data-agent-ready="true"`, `data-agent-tool`, `data-agent-file-input`, `data-agent-action="export|load-sample|clear|undo|redo"`, `data-agent-param`, `data-agent-status="idle|processing|done|error"`) and single-URL presets (`?sample=1`, `?mode=agent`, `?level=extreme`, `?dpi=300`, `?format=png`, `?search=...`).
4. **Static Discovery, OpenAPI & Schema.org Graph (`web/public/` & `generate-seo-pages.mjs`):**
   - **Root Discovery & Markdown Twins:** [`llms.txt`](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/llms.txt), [`llms-full.txt`](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/llms-full.txt), `llms.md`, `AGENTS.md` / `agents.md`, `pricing.md`, `/index.md`, and 17 `/<tool-slug>.md` YAML-frontmatter Markdown twins linked via `<link rel="alternate" type="text/markdown">`.
   - **Machine Schemas & `.well-known/` (preserved via `.nojekyll`):** [`openapi.json`](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/openapi.json) (OpenAPI `3.1.0`), [`agent-tools.json`](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/agent-tools.json) (JSON Schema `2020-12`), [`/.well-known/agent-skills/index.json`](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/.well-known/agent-skills/index.json) (Agent Skills Discovery `0.2.0` with SHA-256 `SKILL.md` digest), `/.well-known/ard.json`, `/.well-known/ai-catalog.json`, `/.well-known/agent-card.json`, `/.well-known/api-catalog` (RFC 9727), and `/.well-known/security.txt`.
   - **Structured SEO & Crawler Signals:** `<meta name="is-agentic-site-type" content="app" />`, Schema.org `@graph` JSON-LD (`WebApplication` with `offers.price: "0"`, `Organization`, `ItemList`, `BreadcrumbList`, `FAQPage`), ISO-8601 `<lastmod>` `sitemap.xml`, and permissive AI-bot `robots.txt` (`OAI-SearchBot`, `ChatGPT-User`, `ClaudeBot`, `Claude-User`, `PerplexityBot`, `Google-Extended`).

---

### 3.5 Python CLI & Core Image-to-PDF Engine

Detailed in [`docs/CLI.md`](./CLI.md), the local Python toolkit ([`main.py`](../main.py) + [`imgpdf/`](../imgpdf/)) provides high-throughput terminal and batch automation without a browser:

- **Runtime, Packaging & PEP 723 Zero-Setup Metadata ([`pyproject.toml`](../pyproject.toml), [`main.py`](../main.py)):**
  - Targets **`Python >=3.10`** (pinned to **`3.12`** in [`.python-version`](../.python-version) and CI) using `setuptools>=68` (`setuptools.build_meta`), installing both **`imgpdf`** and **`jpg2pdf`** console scripts.
  - [`main.py`](../main.py) embeds **PEP 723** inline script metadata (`# /// script` with `requires-python = ">=3.10"` and exact dependency bounds) so Astral `uv` users can run `uv run main.py ...` from a bare checkout with automatic isolated wheel resolution and zero manual `venv` steps.
- **Stdlib-Only CLI Fast Path ([`imgpdf/cli.py`](../imgpdf/cli.py)):**
  - Top-level CLI parsing imports **only Python standard library modules** (`argparse`, `importlib`, `json`, `pathlib`, `re`, `shlex`, `sys`). Heavy C/Rust extensions (`Pillow`, `pymupdf`, `pypdf`, `pillow_heif`) are lazy-imported inside the matched subcommand handler (`img2pdf`/`convert`/`images-to-pdf`, `pdf2img`/`pdf-to-images`, `merge`, `split`, `rotate`, `info`).
  - As a result, `python3 main.py --help`, `--version`, argument validation, negative-unit flag normalization (`--margin -5mm` -> `CliError`), and structured missing-dependency remediation hints (`./start.sh cli`, `uv run main.py`) run in `< 20ms` even on bare system Python without installed wheels.
- **Core Wheel Libraries & Responsibilities:**
  - **`Pillow>=10.3.0` + `pillow-heif>=0.16.0` ([`imgpdf/formats.py`](../imgpdf/formats.py), [`imgpdf/image_to_pdf.py`](../imgpdf/image_to_pdf.py)):** Registers `pillow_heif.register_heif_opener()` for local `HEIC`/`HEIF`/`AVIF` decoding (solving desktop browser HEVC patent gaps), applies `ImageOps.exif_transpose` for EXIF orientations `1..8`, expands multi-frame `TIFF`/`GIF`/`WebP`/`APNG` sequences, composites `RGBA`/`LA`/`P` transparency onto `--bg-color` (`#FFFFFF` default), normalizes `CMYK`, `1`-bit, `I;16` 16-bit grayscale, and `F` 32-bit float pixels (guarding `NaN`/`±Infinity`), and computes `fit`/`a4`/`letter`/`legal` page geometry (`contain`/`cover`/`stretch`).
  - **`pymupdf>=1.24.0,<2.0.0` (`fitz`, [`imgpdf/pdf_to_image.py`](../imgpdf/pdf_to_image.py), [`imgpdf/image_to_pdf.py`](../imgpdf/image_to_pdf.py)):** Rasterizes PDF pages at `1–2400 DPI` into `PNG`, `JPG`, `WebP`, `BMP`, `TIFF`, `GIF`, `ICO`, `PPM`, `AVIF`, or `HEIC`, renders vector `.svg` and gzip-compressed `.svgz` inputs cleanly to PDF/raster surfaces, and powers fast page/metadata inspection while catching SWIG `FzError*` exceptions as clean `CorruptDocumentError`s.
  - **`pypdf>=4.2.0` ([`imgpdf/pdf_ops.py`](../imgpdf/pdf_ops.py)):** Performs lossless structural `merge` (supporting inline `file.pdf:1-3,5` page-slice syntax interleaved with raw images/SVGs), `split` (`--pages`, `--per-range`, `--every N`, `--burst`), and `rotate` (`90`, `180`, `270`, `-90`).
  - **Non-Destructive & RFC 8259 JSON Invariants:** Source files are opened strictly read-only (verified by SHA-256 before/after assertions in `pytest`), `inspect_file` forces `img.load()` to catch mid-stream truncations, and `imgpdf info --json` serializes with `json.dumps(..., allow_nan=False)` so corrupt TIFF `IFDRational(72, 0)` tags never emit invalid `NaN` JSON.

---

### 3.6 Local Developer Experience & Build Orchestration

Detailed in [`docs/LOCAL_DEVELOPMENT.md`](./LOCAL_DEVELOPMENT.md), the repository boots from a clean clone in **one command** with zero global tool assumptions beyond Node `20+` (or Python `3.10+` for CLI):

- **Toolchain Version Pins:**
  - **Node.js:** Pinned to **`22`** in [`.nvmrc`](../.nvmrc) and [`.node-version`](../.node-version) (`"node": ">=20.0.0"` in root [`package.json`](../package.json)), matching GitHub Actions `actions/setup-node@v4`.
  - **Python:** Pinned to **`3.12`** in [`.python-version`](../.python-version) (`requires-python = ">=3.10"` in [`pyproject.toml`](../pyproject.toml)), matching GitHub Actions `actions/setup-python@v5`.
- **Zero-Dependency Root `package.json` + [`scripts/run-web.mjs`](../scripts/run-web.mjs):**
  - Root [`package.json`](../package.json) declares `"private": true` and intentionally omits `"workspaces"`, `"dependencies"`, and `"devDependencies"`, requiring zero root `node_modules`.
  - Running `npm start`, `npm run dev`, `npm run build`, `npm run preview`, `npm run lint`, `npm test`, `npm run test:fuzz`, `npm run test:e2e`, `npm run test:mobile`, `npm run test:journeys`, or `npm run test:chaos` at the repo root invokes [`scripts/run-web.mjs`](../scripts/run-web.mjs), which checks `web/node_modules/.bin/vite`, auto-runs `npm --prefix web ci` (or `install` if unlocked) on first use, and forwards extra CLI flags (`npm start -- --port 3000`).
- **Unified POSIX `./start.sh`, `Makefile` & Lifecycle Guards:**
  - **[`start.sh`](../start.sh) & [`Makefile`](../Makefile):** Provide ergonomic aliases (`./start.sh`, `./start.sh preview`, `./start.sh build`, `./start.sh cli ...`, `make dev`, `make preview`, `make cli ARGS="..."`, `make test-mobile`). For `./start.sh cli`, the script checks `.venv/bin/imgpdf`, delegates to `uv run main.py` when `uv` is available, or bootstraps `.venv` automatically (including a `--without-pip` + host `pip3 --python` fallback for minimal Debian/Ubuntu hosts without `ensurepip`).
  - **`prepreview` Build Guard ([`web/scripts/ensure-dist-build.mjs`](../web/scripts/ensure-dist-build.mjs)):** Wired to `"prepreview"` in `web/package.json` so `npm run preview` verifies `dist/index.html`, `dist/404.html`, and `dist/sw.js` exist and automatically runs the full `npm run build` (`tsc -b --noEmit && vite build && node scripts/generate-seo-pages.mjs`) if `web/dist` is missing or incomplete.
  - **Playwright Browser Guard ([`web/scripts/ensure-playwright-browsers.mjs`](../web/scripts/ensure-playwright-browsers.mjs)):** Wired to `pretest:e2e`, `pretest:mobile`, `pretest:journeys`, and `pretest:chaos` to auto-install missing `chromium` and `webkit` binaries (`--with-deps` on Linux) before Playwright runs.

---

### 3.7 Quality Engineering, Fuzzing, Mobile Regression & CI/CD Stack

Detailed in [`docs/TESTING.md`](./TESTING.md), [`docs/FUZZ_TESTING.md`](./FUZZ_TESTING.md), [`docs/UI_CHAOS_TESTING.md`](./UI_CHAOS_TESTING.md), and [`docs/USER_JOURNEYS.md`](./USER_JOURNEYS.md), OpenPDF enforces a 4-layer automated verification stack:

| Gate / Suite | Runner & Tooling | Command | What It Proves |
| :--- | :--- | :--- | :--- |
| **Layer 1: Repo, Docs, SVG, Mermaid & Dist Validator** | Python `unittest` + `pyyaml>=6.0` + `tomllib` + `ET` ([`scripts/validate_ci_and_docs.py`](../scripts/validate_ci_and_docs.py)) | `python3 scripts/validate_ci_and_docs.py -v` | Workflow YAML schemas, dual-mode Pages guards, 17-slug parity, live `/JPG-To-PDF-Converter/` canonicals, zero `CNAME`, well-formed SVG XML/`viewBox` diagrams, balanced Mermaid code blocks & headers, dependency version alignment (`TECH_STACK.md` <-> `web/package.json` & `pyproject.toml`/`main.py`), relative link resolution, and built `dist/` SEO + PWA icon/manifest checks. |
| **Layer 2A: Python CLI & Library Round-Trips** | `pytest>=8.0.0` ([`tests/`](../tests/)) | `pytest -v` | Bidirectional conversion across `JPG`, `PNG`, `WebP`, `GIF`, `BMP`, multi-page `TIFF`, `SVG`/`SVGZ`, `AVIF`, `ICO`, Netpbm, and `HEIC`/`HEIF` (`pillow-heif`); `merge`/`split`/`rotate`/`info --json`; stdlib zero-setup CLI (`test_zero_setup_cli.py`); and SHA-256 input immutability. |
| **Layer 2B: Seeded Python CLI/Engine Fuzzer** | `pytest` + `random.Random(20261130)` ([`tests/test_fuzz_cli_and_engine.py`](../tests/test_fuzz_cli_and_engine.py)) | `pytest -v tests/test_fuzz_cli_and_engine.py` | 0-byte, truncated, bit-flipped, cyclic `/Pages`, `IFDRational(72, 0)` zero-denominator DPI, `NaN`/`±Infinity` float TIFFs, RC4 PDFs, and hostile path/range/angle inputs exit with clean `CliError` messages and zero raw tracebacks. |
| **Layer 3A: Web Typecheck & Component/Engine Unit Tests** | `typescript ^5.7.3`, `vitest ^5.1.2`, `jsdom ^26.0.0`, `@testing-library/react ^16.2.0`, `pngjs ^7.0.0` ([`web/tests/`](../web/tests/)) | `npm run lint && npm test` | Strict TypeScript compilation, 17-tool unit engines, permanent redaction byte/stream absence (`getTextContent()` + raw byte scan), WYSIWYG inspector/reflow, Undo/Redo ref-counting, root launcher delegation, `window.openpdf`/WebMCP contracts, and built SEO/PWA artifacts. |
| **Layer 3B: Seeded Web Engine Fuzzer** | `vitest` + Mulberry32 PRNG (`0x20261130`, `0x5eedcafe`, `0x2026abcd`) ([`fuzzEngines.test.ts`](../web/src/lib/__tests__/fuzzEngines.test.ts)) | `npm run test:fuzz` | Adversarial binary fuzzing across all 17 tools, lone UTF-16 surrogates, ZWJ emojis, 20,000-char unbroken tokens, 250-deep HTML trees, `NaN`/`±Infinity` coordinates, `65535×65535` TIFF bomb headers, and malformed URL/router inputs. |
| **Layer 4A: Dual-Engine Playwright Core & Offline PWA E2E** | `@playwright/test ^1.51.0` (`chromium` + `webkit`) ([`web/e2e/`](../web/e2e/)) | `npm run test:e2e` | Direct cold HTTP `200` route loads, WYSIWYG `Edit PDF` & `Sign PDF` studios, `window.openpdf` + WebMCP browser execution, strict zero external network egress, and 100% offline Service Worker execution via Playwright's browser-scoped **`await context.setOffline(true)`** (never touching host OS network settings). |
| **Layer 4B: 458-State Mobile Layout & Touch Gate** | Playwright Mobile Safari (`webkit`) + Mobile Chrome (`chromium`) ([`mobile-layout.spec.ts`](../web/e2e/mobile-layout.spec.ts)) | `npm run test:mobile` | Audits Hub, modals, and all 17 tools (empty + loaded states) across `320×568` (iPhone SE), `390×844` (iPhone 14/15), and `844×390` (landscape) with `isMobile: true, hasTouch: true`: `0` horizontal overflow, `0` clipped controls, `>= 16px` inputs, `>= 44×44px` portrait targets, safe-area docks, and real touch `PointerEvent` gestures. |
| **Layer 4C: Complete User Journeys (Byte-Verified)** | Playwright `chromium-desktop` + `webkit-mobile-safari` ([`user-journeys-complete.spec.ts`](../web/e2e/user-journeys-complete.spec.ts)) | `npm run test:journeys` | End-to-end human flows across Hub search, theme persistence, deep-links, `404.html` recovery, offline PWA reload, and **all 17 tools** with real downloaded `%PDF-` / `PK\x03\x04` ZIP / PNG / JPG byte-structure verification. |
| **Layer 4D: Adversarial UI Chaos & Seeded Monkey** | Playwright + Mulberry32 (`seed = 20261130`) ([`fuzz-ui-chaos.spec.ts`](../web/e2e/fuzz-ui-chaos.spec.ts)) | `npm run test:chaos` | Hostile file drops (HTML-disguised `.pdf`, 0-byte, truncated, RC4-locked, 25-file bursts), XSS payload sentinels (`window.__xss === undefined`), 6x synchronous export-click deduplication, rapid route-jump render cancellation, and 165-action deterministic UI Monkey runs. |

#### GitHub Actions CI & Dual-Mode OIDC Deployment ([`.github/workflows/`](../.github/workflows/))

- **Continuous Integration ([`.github/workflows/ci.yml`](../.github/workflows/ci.yml)):** Runs on every `push` and `pull_request` targeting `master` or `main` with `permissions: contents: read` and **zero job-level `hashFiles()` expressions**:
  - **`python-cli` (`ubuntu-latest`, Python `3.12`):** Executes `validate_ci_and_docs.py -v`, `py_compile`, `pytest -v`, and `pytest -v tests/test_fuzz_cli_and_engine.py`.
  - **`web-studio` (`ubuntu-latest`, Node `22`):** Executes `npm ci`, `npm run typecheck`, `npm test`, `npm run test:fuzz`, root launcher + `prepreview` smoke checks, `VITE_BASE_PATH=/JPG-To-PDF-Converter/ npm run build` (`test ! -e dist/CNAME`), `npx playwright install --with-deps chromium webkit`, `npm run test:e2e`, `npm run test:mobile`, `npm run test:journeys`, and `npm run test:chaos`.
- **Dual-Mode GitHub Pages Deployment ([`.github/workflows/deploy-pages.yml`](../.github/workflows/deploy-pages.yml)):** Triggered on `push` to `master`/`main` and `workflow_dispatch` with `permissions: contents: write, pages: write, id-token: write` and `concurrency: { group: "pages", cancel-in-progress: false }`:
  - **Step A (`gh-pages` Orphan Snapshot):** Builds `web/dist` with `VITE_BASE_PATH=/JPG-To-PDF-Converter/`, enforces `test -f web/dist/index.html && test -f web/dist/.nojekyll && test ! -e web/dist/CNAME`, and force-pushes a clean orphan commit to `refs/heads/gh-pages` using `GITHUB_TOKEN`.
  - **Step B (OIDC Workflow Deployment):** Queries `gh api "repos/${GITHUB_REPOSITORY}/pages" --jq '.build_type'` (`detect_pages_mode`) and executes `actions/configure-pages@v5` -> `actions/upload-pages-artifact@v3` -> `actions/deploy-pages@v4` whenever `build_type == 'workflow'`, publishing live to **[https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/)** while avoiding `HttpError 403` if Pages workflow mode is ever toggled off.
