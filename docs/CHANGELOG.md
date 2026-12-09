# Changelog

All notable changes to **OpenPDF** (`JPG-To-PDF-Converter`) are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [3.6.7] - 2026-12-09

### Security & Dependencies
- **Vitest & `@vitest/mocker` `^5.1.2` Upgrade (`web/package.json`, `web/package-lock.json`, `docs/TECH_STACK.md`, `README.md`, `docs/ARCHITECTURE.md`, `docs/assets/`):**
  - Upgraded `vitest` (`^3.0.7` -> `^5.1.2`, resolved `5.1.2`) and `@vitest/mocker` (`3.2.7` -> `5.1.2`), removing transitive `tinypool` (`1.1.1`) and resolving all `npm audit --prefix web` security advisories (`GHSA-82fw-gwwq-j7x9`, `GHSA-qxg6-89mg-rqv8`, `GHSA-5gmw-xhrv-c9v3`, `GHSA-85c8-ppgw-ccpr` -> `0` vulnerabilities) while syncing stack documentation and SVG architecture diagrams.

---

## [3.6.6] - 2026-12-06

### Overview
**Canonical Tech Stack & Runtime Architecture Guide (`docs/TECH_STACK.md`), Custom SVG & Mermaid Visual Diagrams (`docs/assets/`), and Automated Stack/Diagram Validation (`scripts/validate_ci_and_docs.py`)** — establishing a single authoritative high-level to deep-dive reference covering every technology, version constraint, runtime pin, and client-side/CLI execution pipeline across **OpenPDF** ([https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/)).

### Added
- **Authoritative Tech Stack Specification (`docs/TECH_STACK.md`):**
  - Added executive dual-surface overview, stack-wide version/boundary matrix, and seven deep-dive engineering subsections covering Web Studio UI & responsive layout (`React ^19.0.0`, `TypeScript ^5.7.3`, `Vite ^6.2.0`, `Tailwind CSS ^4.0.9`, `lucide-react ^0.475.0`), client-side PDF/image/codec engines (`pdf-lib ^1.17.1`, `pdfjs-dist ^4.10.38` Worker, `utif ^3.1.0`, `jszip ^3.10.1`, pure-TS BMP/PNG/JPEG/EXIF/RC4-fixture codecs, and complete 17-tool vector vs. raster vs. hybrid mapping), Offline PWA & privacy (`sw.js`, `manifest.webmanifest`, `launchQueue`), AI/WebMCP & static discovery (`window.openpdf`, `modelContext`, `llms.txt`, `openapi.json`, `.well-known/*`), Python CLI (`Python >=3.10` / `3.12`, PEP 723 `uv run main.py`, stdlib fast path, `Pillow`, `pypdf`, `PyMuPDF`, `pillow-heif`), one-command local DX (`scripts/run-web.mjs`, `start.sh`, `Makefile`, `prepreview`), and 4-layer CI/fuzzing/mobile/OIDC deployment.
- **Custom SVG Architectural Illustrations (`docs/assets/`):**
  - Added [`docs/assets/tech-stack-layers.svg`](./assets/tech-stack-layers.svg) (layered full-stack map across Surface A Web Studio, Surface B Python CLI, and Layer 5 DX/CI/CD), [`docs/assets/client-pdf-pipeline.svg`](./assets/client-pdf-pipeline.svg) (4-stage zero-upload in-browser PDF/image data-flow inside the zero-egress firewall boundary), and [`docs/assets/testing-cicd-pipeline.svg`](./assets/testing-cicd-pipeline.svg) (4-layer verification pyramid + dual-mode OIDC GitHub Pages deployment), paired with 4 Mermaid topology, routing, sequence, and CI/CD diagrams.
- **Automated Tech Stack, SVG, Mermaid & Dependency-Pin Validation (`scripts/validate_ci_and_docs.py`):**
  - Added automated checks verifying `docs/TECH_STACK.md` structure and cross-links from `README.md` and `docs/ARCHITECTURE.md`, well-formed XML/SVG parsing with explicit `viewBox` and visual element thresholds across `docs/assets/*.svg`, balanced Mermaid code blocks with valid diagram type headers across `docs/*.md`, and live dependency/version alignment between `docs/TECH_STACK.md`, `web/package.json`, `pyproject.toml`, and `main.py` PEP 723 metadata.

### Changed
- **Tech Stack at a Glance & Discoverability Links (`README.md`, `docs/ARCHITECTURE.md`, `AGENTS.md`, `docs/LOCAL_DEVELOPMENT.md`):**
  - Added concise **Tech Stack at a Glance** sections embedding `tech-stack-layers.svg` and linking to [`docs/TECH_STACK.md`](./TECH_STACK.md) in `README.md` and `docs/ARCHITECTURE.md`, plus navigation links in `AGENTS.md` and `docs/LOCAL_DEVELOPMENT.md`.

---

## [3.6.5] - 2026-12-05

### Overview
**Comprehensive Mobile-Friendliness Overhaul & Automated 17-Tool Mobile Layout Regression Gate (`npm run test:mobile`)** — auditing and hardening every screen across the **OpenPDF** Hub, modals, and all 17 client-side PDF tools (`merge-pdf`, `split-pdf`, `organise-pdf`, `jpg-to-pdf`, `pdf-to-jpg`, `compress-pdf`, `unlock-pdf`, `pdf-scanner`, `edit-pdf`, `sign-pdf`, `page-numbers`, `watermark-pdf`, `crop-pdf`, `rotate-pdf`, `html-to-pdf`, `redact-pdf`, `compare-pdf`) at **[https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/)** across `320×568` (iPhone SE), `375×667`, `390×844` (iPhone 14/15), `430×932`, `768×1024`, and `844×390` (landscape) on both Mobile Safari (`webkit`) and Mobile Chrome (`chromium`).

### Added
- **Dedicated Playwright Mobile Layout & Touch Regression Suite (`web/e2e/mobile-layout.spec.ts`, `package.json`, `web/package.json`, `scripts/run-web.mjs`, `Makefile`, `.github/workflows/ci.yml`, `scripts/validate_ci_and_docs.py`):**
  - Added `npm run test:mobile` (`make test-mobile`) running across both Mobile Safari (`webkit`) and Mobile Chrome (`chromium`) with `isMobile: true, hasTouch: true` across `320×568`, `390×844`, and `844×390` for the Hub, `InstallAppModal`, `QuickToolSwitcher`, `MobileBottomSheet`, `LightboxModal`, and **all 17 tools in both empty and loaded-document states**.
  - Enforces zero horizontal page/container overflow (`scrollWidth <= innerWidth`), zero off-screen or `overflow-hidden`-clipped controls, `>= 16px` computed font-size on all visible `<input>`, `<select>`, `<textarea>`, and `[contenteditable]` elements, `>= 44×44px` portrait touch targets across 100% of enabled controls, safe-area sticky dock padding, and real touch `PointerEvent` reorder/draw/crop/redact/scroll-toggle gestures in CI.
- **1-Tap Touch Scroll / Draw Mode Toggles & Mobile `Done` Controls (`CropPdfStudio.tsx`, `RedactPdfStudio.tsx`, `EditPdfStudio.tsx`, `SignPdfStudio.tsx`, `StandaloneToolsWorkspace.tsx`):**
  - Added `Crop` / `Scroll` (`crop-mode-adjust` / `crop-mode-scroll`) and `Draw` / `Scroll` (`redact-mode-draw` / `redact-mode-scroll`) toolbar pills so mobile users can switch `visual-page-stage` to `touch-action: pan-y` to scroll smoothly past tall PDF pages.
  - Added 1-tap `Done` (`contextual-done-btn`, `sig-done-btn`) buttons inside `Edit PDF` and `Sign PDF` contextual bars for touch keyboards without an `Escape` key, plus separate rear-camera **Take Photo** (`capture="environment"`) and **Upload Photos** (gallery picker without `capture`) triggers in `pdf-scanner`.

### Fixed
- **`320×568` Horizontal Overflow, Modal Clipping, Handle Clipping, Safe-Area Dock Padding & Touch Targets (`App.tsx`, `index.css`, `ToolHub.tsx`, `PageGrid.tsx`, `VisualCanvasWorkspace.tsx`, `EditPdfStudio.tsx`, `CropPdfStudio.tsx`, `RedactPdfStudio.tsx`, `SignPdfStudio.tsx`, `SignatureModal.tsx`, `StandaloneToolsWorkspace.tsx`, `InstallAppModal.tsx`, `InspectorControls.tsx`):**
  - Eliminated `+34px` horizontal page overflow in `Edit PDF` (`pen`/`text`/`shape` modes on `320×568`), fixed `QuickToolSwitcher` clipping of `All Tools` and `btn-close-switcher` on `320×568` (`min-w-0` search input + `shrink-0` `44×44px` controls), unclipped all 8 `Crop PDF` handles from `overflow-hidden`, wired `.safe-dock` + `.pb-mobile-dock` onto `VisualCanvasWorkspace` (`>= 12px` safe-area inset padding instead of `0px`), preserved 1-finger vertical scrolling over unselected `Edit PDF` text/image items (`touch-action: manipulation`), exposed `Duplicate` on mobile `PageGrid` cards, and upgraded every `< lg` interactive control across all 17 tools to `>= 44×44px` (`0` portrait controls `< 44×44px` across 458 audited states).

---

## [3.6.3] - 2026-11-30

### Overview
**Complete 17-Tool End-to-End User Journeys Suite, Byte-Level Output Verification, CI Gate & Bug Fixes** — adding [`web/e2e/user-journeys-complete.spec.ts`](../web/e2e/user-journeys-complete.spec.ts) (`npm run test:journeys`), [`docs/USER_JOURNEYS.md`](./USER_JOURNEYS.md), and explicit GitHub Actions CI execution across both Chromium Desktop and WebKit Mobile Safari at **[https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/)**, while fixing four real user-flow bugs uncovered during byte-verified journey testing.

### Added
- **Comprehensive 17-Tool User Journey E2E Suite (`web/e2e/user-journeys-complete.spec.ts`, `web/package.json`, `.github/workflows/ci.yml`):**
  - Added end-to-end Playwright journeys verifying Hub search/filtering, Light/Dark persistence, Install modal dismissal (`Escape`, close button, backdrop), direct deep-links, `?sample=1` auto-loading, Back/Forward navigation, `404.html` recovery, Mobile Safari (`390×844` & `320×568`), `context.setOffline(true)` Offline PWA reload + conversion, and byte-verified exports across all 17 tools (`merge-pdf` through `compare-pdf`) with `0` `pageerror`, `0` `console.error`, `0` failed assets, and `0` external network requests.
  - Added `"test:journeys": "playwright test e2e/user-journeys-complete.spec.ts"` to `web/package.json`, wired an explicit `Run Complete User Journeys E2E (e2e/user-journeys-complete.spec.ts)` step into `.github/workflows/ci.yml`, documented full coverage in [`docs/USER_JOURNEYS.md`](./USER_JOURNEYS.md), and added CI enforcement assertions in `scripts/validate_ci_and_docs.py`.

### Fixed
- **Streamless Blank Page PDF Export Crash (`web/src/App.tsx`, `web/src/lib/pdfEngine.ts`, `web/tests/codecsAndPdfEngine.test.ts`):**
  - Fixed `"Can't embed page with missing Contents"` when exporting Organise/Merge workspaces containing inserted blank A4 pages (or external PDFs with empty `/Contents`-free pages) in A4/Letter/Legal modes.
- **Cross-Workspace `Ctrl/Cmd+Z` Undo Listener Collision (`web/src/App.tsx`):**
  - Scoped `App.tsx`'s global `keydown` Undo/Redo handler strictly to active Page Grid workspaces so pressing `Ctrl/Cmd+Z` inside `Edit PDF`, `Sign PDF`, `Redact PDF`, or `Crop PDF` never mutates background workspace history.
- **Standalone/Canvas `?sample=1` Deep-Links & Mobile Export Agent Attribute (`web/src/components/StandaloneToolsWorkspace.tsx`, `web/src/components/canvas/RedactPdfStudio.tsx`, `web/src/components/canvas/CropPdfStudio.tsx`):**
  - Added automatic `?sample=1` loading for `pdf-scanner` and `compare-pdf`, wired URL deep-link query presets (`?filter=`, `?search=`, `?margin=`, `?angle=`, `?position=`, `?format=`, `?watermark=`), and added `data-agent-action="export"` to `btn-mobile-standalone-export` on `< 1024px` viewports.

---

## [3.6.2] - 2026-11-30

### Overview
**Live GitHub Pages Documentation, Package Metadata & Validation Guardrails Release** — prominently linking the live GitHub Pages deployment **[https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/)** (and deep-linked tool routes `/edit-pdf/`, `/sign-pdf/`, `/merge-pdf/`, `/jpg-to-pdf/`, `/redact-pdf/`, `/compress-pdf/`) across `README.md`, root `AGENTS.md`, `pyproject.toml`, `web/package.json`, and every document in `docs/*.md`, while aligning all technical specs with the exact shipped OpenPDF application and CLI on `master`.

### Added
- **Repository Agent & Contributor Guide (`AGENTS.md`):**
  - Added root `AGENTS.md` linking the live GitHub Pages web studio (`https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/`), machine-readable discovery endpoints (`llms.txt`, `llms-full.txt`, `agent-tools.json`, `openapi.json`, `/.well-known/agent-skills/index.json`), all 17 canonical tool slugs (`merge-pdf` through `compare-pdf`), and non-negotiable engineering invariants (`context.setOffline(true)` host-network safety, `VITE_BASE_PATH=/JPG-To-PDF-Converter/` with zero `CNAME`, and calm zero-footer / zero-`Agents`-button UI).
- **Package Metadata Links & `npm run lint` Script (`pyproject.toml`, `web/package.json`):**
  - Added PEP 621 `readme = "README.md"` and `[project.urls]` (`Homepage`, `Live App`, `Repository`, `Documentation`, `Changelog`, `Issues`) to `pyproject.toml` pointing to `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/` and `https://github.com/Bennyhwanggggg/JPG-To-PDF-Converter`.
  - Added `"homepage": "https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/"`, `"repository"`, and `"lint": "tsc -b --noEmit"` to `web/package.json` while keeping `web/vite.config.ts` strictly `VITE_BASE_PATH`-driven (`base: process.env.VITE_BASE_PATH || '/'`).
- **Expanded Automated Documentation & Metadata Guardrails (`scripts/validate_ci_and_docs.py`):**
  - Added regression assertions verifying `README.md`, `AGENTS.md`, `pyproject.toml`, `web/package.json`, and all `docs/*.md` (`CLI.md`, `WEB_STUDIO.md`, `PWA_OFFLINE.md`, `AGENTIC_DESIGN.md`, `SEO_STRATEGY.md`, `MOBILE_UX.md`, `PRD.md`, `ARCHITECTURE.md`, `TESTING.md`, `COMPETITIVE_RESEARCH.md`, `CHANGELOG.md`) reference `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/`, contain zero `CNAME` or custom-domain regressions, contain zero removed agent-guide modal artifacts, and list all 17 tool slugs accurately.

### Changed
- **Root `README.md` & `docs/*.md` Live-Site & Shipped-Feature Alignment (`README.md`, `docs/{CLI,WEB_STUDIO,PRD,ARCHITECTURE,SEO_STRATEGY,AGENTIC_DESIGN,MOBILE_UX,PWA_OFFLINE,TESTING,COMPETITIVE_RESEARCH}.md`):**
  - Featured `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/` in a top-of-README hero callout, shields badges, quick-launch deep links, and all 17 rows of the tools table, plus added the live Web Studio cross-link header to `docs/CLI.md`.
  - Updated `Edit PDF` (`edit-pdf`) and `Sign PDF` (`sign-pdf`) documentation across `README.md`, `docs/WEB_STUDIO.md`, `docs/PRD.md`, `docs/ARCHITECTURE.md`, and `docs/COMPETITIVE_RESEARCH.md` to reflect direct WYSIWYG in-place PDF text/image editing (`sans`/`serif`/`mono` font families, weight/bold, italic, `0.1pt` size control, ink color sampling, paragraph width-handle reflow, two-pass background source masking, floating contextual pill toolbar) and auto-cropped drawn signature 1-click placement.
  - Updated `docs/SEO_STRATEGY.md` to reflect the zero-`<footer>`, `sr-only` `[data-seo-prerender]` landmark architecture (`document.querySelectorAll('footer').length === 0`), aligned `docs/AGENTIC_DESIGN.md` with the exact shipped `window.openpdf` SDK (`listTools`, `inspectPdf`, `run`, `openTool`, `loadSample`, `getState`), WebMCP (`openpdf_inspect_pdf` + 17 `openpdf_<tool_slug>` tools), and `/openapi.json`, and aligned CLI documentation with the exact shipped `imgpdf` subcommands (`img2pdf`, `pdf2img`, `merge`, `split`, `rotate`, `info --json`).

---

## [3.6.1] - 2026-11-29

### Overview
**Dual-Mode GitHub Pages Auto-Deploy Fix (`.github/workflows/deploy-pages.yml`)** — eliminating `actions/configure-pages@v5` `HttpError: Resource not accessible by integration` when repository `has_pages` is `false` (`GITHUB_TOKEN` lacks `administration: write`) so every merge to `master` or `main` reliably publishes **OpenPDF** (`https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/`) and finishes **GREEN (`SUCCESS`)**.

### Fixed
- **Resilient Dual-Mode `gh-pages` + Workflow Deployment (`.github/workflows/deploy-pages.yml`):**
  - Updated workflow permissions to `contents: write`, `pages: write`, and `id-token: write` on `push` (`branches: [master, main]`) and `workflow_dispatch`.
  - **Step A (`gh-pages` Orphan Branch Publish):** Always builds `web/dist` with `VITE_BASE_PATH=/JPG-To-PDF-Converter/`, verifies `test -f web/dist/index.html && test -f web/dist/.nojekyll && test ! -e web/dist/CNAME`, and force-pushes a clean orphan commit to `refs/heads/gh-pages` via `GITHUB_TOKEN` (`rm -rf web/dist/.git` cleanup afterward).
  - **Step B (Conditional `build_type == "workflow"` OIDC Deploy):** Queries `gh api "repos/${GITHUB_REPOSITORY}/pages" --jq '.build_type'` (with `"none"` fallback when `has_pages` is `false`) and gates `actions/configure-pages@v5`, `actions/upload-pages-artifact@v3`, and `actions/deploy-pages@v4` strictly on `build_type == 'workflow'`.
- **CI Validator & Documentation Updates (`scripts/validate_ci_and_docs.py`, `README.md`, `docs/ARCHITECTURE.md`, `docs/TESTING.md`, `docs/AGENTIC_DESIGN.md`):**
  - Updated `WorkflowValidationTests` in `scripts/validate_ci_and_docs.py` to enforce `contents: write`, unconditional `gh-pages` orphan publishing, and `build_type == 'workflow'` guards on `configure-pages@v5` / `upload-pages-artifact@v3` / `deploy-pages@v4`.

---

## [3.6.0] - 2026-11-29

### Overview
**Default GitHub Pages Migration (`https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/`) & Zero-CNAME/Zero-DNS Deployment** — switching **OpenPDF** back from custom-domain root hosting to default GitHub Pages subpath hosting at **[https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/)** (`VITE_BASE_PATH=/JPG-To-PDF-Converter/`) so zero external DNS or `CNAME` configuration is required while keeping 100% parity across all 17 client-side PDF tools, static SEO pre-rendering, offline Service Worker + PWA manifest paths, and `Is Agentic` discovery artifacts.

### Changed
- **Zero-CNAME Default GitHub Pages CI/CD (`.github/workflows/deploy-pages.yml`, `.github/workflows/ci.yml`):**
  - Removed `web/public/CNAME`, stripped all `CNAME` generation from `deploy-pages.yml` and `web/scripts/generate-seo-pages.mjs`, added `test ! -e dist/CNAME` CI/CD guards, preserved `actions/configure-pages@v5` (`with: enablement: true`), and configured production & CI builds/E2E to run with `VITE_BASE_PATH=/JPG-To-PDF-Converter/`.
- **Subpath-Safe SEO, PWA, Service Worker, Router & Agentic Discovery (`web/index.html`, `web/scripts/generate-seo-pages.mjs`, `web/public/sw.js`, `web/src/lib/router.ts`, `web/src/lib/openpdfCatalog.ts`, `web/src/App.tsx`, `web/src/lib/agentApi.ts`):**
  - Updated canonical base URL to `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/` (respecting `VITE_BASE_PATH` so both `/JPG-To-PDF-Converter/` in production and `/` in local dev/E2E work seamlessly), re-synced `web/public/` static discovery manifests (`llms.txt`, `llms-full.txt`, `AGENTS.md`, `.md` twins, `openapi.json`, `agent-tools.json`, `.well-known/*`, `sitemap.xml`, `robots.txt`), made `manifest.webmanifest` subpath rewriting idempotent, scoped `sw.js` fetch interception to `BASE_PATH`, and restored base-aware `?mode=agent` discovery view alongside `?sample=1` deep-links.
- **Documentation & Automated Validator Alignment (`README.md`, `docs/*.md`, `scripts/validate_ci_and_docs.py`):**
  - Updated all canonical live URLs and workflow/dist assertions across `README.md`, `docs/`, and `scripts/validate_ci_and_docs.py` to enforce `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/` with zero `CNAME` artifacts.

---

## [3.5.0] - 2026-11-29

### Overview
**Aesthetic Simplification, Complete Footer Removal, Service Worker Live-vs-Local Parity & 13-Tool UX Polish** release for **OpenPDF** ([https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/)) — elevating the entire web studio with calm Apple / Linear / Raycast restraint, zero `<footer>` or `Agents` header clutter anywhere in the application, zero pre-render HTML flash, immediate Service Worker activation across deployments, and rich interactive UX across all 17 tools ([`docs/WEB_STUDIO.md`](./WEB_STUDIO.md), [`docs/PWA_OFFLINE.md`](./PWA_OFFLINE.md), [`docs/SEO_STRATEGY.md`](./SEO_STRATEGY.md), [`docs/AGENTIC_DESIGN.md`](./AGENTIC_DESIGN.md), [`docs/MOBILE_UX.md`](./MOBILE_UX.md)).

### Changed
- **Complete Footer Removal & Calm UI Redesign (`web/src/App.tsx`, `web/src/components/ToolHub.tsx`, `web/src/components/StandaloneToolsWorkspace.tsx`, `web/src/components/InstallAppModal.tsx`, `web/src/index.css`):**
  - Removed all `<footer>` elements, top-right `Agents` button clutter, and cluttered bottom "How It Works" / FAQ marketing walls across the Home Hub and all 17 tool routes (`merge-pdf` through `compare-pdf`), preserving structured Schema.org JSON-LD and `sr-only` `[data-seo-prerender]` semantics.
  - Redesigned the Home Hub with soft radial ambient light/obsidian dark backdrops (`#f8fafc` / `#0b0f19`), centered hero (`All your PDF tools, right in your browser.`), unified Search + Quick-Start dropbar, segmented category pills (`All`, `Organize`, `Convert`, `Edit & Sign`, `Optimize`), and quiet elevated tool cards with concise 4–6 word descriptions.
  - Simplified the sticky glass `<header>` into a single-line bar with the `OpenPDF` home mark, `/ <Tool Name>` breadcrumb switcher, and minimal icon-first right controls (`Undo`/`Redo` scoped to history workspaces, compact `Install` trigger, and `Light/Dark` toggle).
- **Real-User UX Polish Across All Non-Canvas OpenPDF Tools (`web/src/components/StandaloneToolsWorkspace.tsx`, `web/src/components/PageGrid.tsx`, `web/src/lib/sampleFiles.ts`):**
  - **Unlock PDF:** Added 1-click **Try Locked PDF** (`openpdf` RC4-40 encrypted sample fixture), `<form>` Enter-to-submit decryption, non-flashing local encryption check, and friendly **"This PDF is already unlocked"** status feedback when uploading an unencrypted PDF.
  - **Compress, Compare, Organise, Split, Rotate, Page Numbers & Watermark:** Added 1-click live preset size calculation & caching, **Compare PDF** page switcher pills + interactive **Overlay Slider**, per-card **Insert Blank Page After** (`+`), color-coded Split range badges (`Split PDF #N` / `Excluded`), `Reset (0°)` batch rotation pill, cover-page skip (`Start on Page 2`), and **Diagonal (-45°)** / **Tiled Mosaic Repeat** watermarks.
- **Service Worker Immediate Sync & Zero Pre-Render Flash (`web/public/sw.js`, `web/src/lib/pwa.ts`, `web/scripts/generate-seo-pages.mjs`):**
  - Updated `pwa.ts` to register `/sw.js` with `{ updateViaCache: 'none' }` in production only, trigger `registration.update()` on load and `visibilitychange`, and automatically unregister lingering localhost Service Workers in `import.meta.env.DEV` (`vite dev`).
  - Updated `sw.js` to call `await self.skipWaiting()` unconditionally after `cache.addAll(PRECACHE_URLS)` in `install`, `await self.clients.claim()` in `activate`, and fetch online `navigate` requests with `{ cache: 'no-cache' }` before falling back to precached shells offline.
  - Wrapped static pre-rendered `#root` fallback HTML inside accessible `sr-only` `<div data-seo-prerender>` with zero `<footer>` tags so crawlers and `Is Agentic` read 100% of semantic HTML while human browsers see zero unstyled flash.

---

## [3.3.0] - 2026-11-29

### Overview
Full **100% Offline Progressive Web App (PWA) & Cross-Platform Native App Installation** release for **OpenPDF** ([https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/)) — ensuring all 17 client-side PDF tools (`merge-pdf` through `compare-pdf`) load and execute with zero internet connection via build-time Service Worker precaching (`sw.js` + `pdf.worker*.mjs`), paired with desktop OS `file_handlers`, Home Screen / Dock `shortcuts`, raster PNG icons, and platform-adaptive install UX ([`docs/PWA_OFFLINE.md`](./PWA_OFFLINE.md)).

### Added
- **Offline PWA & Native Install Specification (`docs/PWA_OFFLINE.md`):**
  - Documented build-time Service Worker (`dist/sw.js`) precache manifest injection covering `/`, all 17 `/<slug>/` routes, hashed `/assets/*.js` & `/assets/*.css` bundles, and the hashed **`pdf.worker*.mjs`** Web Worker, using deterministic content-hashed `CACHE_NAME` versioning, Cache-First for immutable hashed assets, Network-First with instant Precached Shell fallback for HTML navigations, automatic stale cache cleanup on `activate`, and non-intrusive `SKIP_WAITING` update notifications.
  - Documented cross-platform installability via `manifest.webmanifest` (`display: "standalone"`, `display_override: ["window-controls-overlay", "standalone", "minimal-ui"]`), separate `any` (`icon-192.png`, `icon-512.png`, `favicon.svg`) and `maskable` (`icon-maskable-512.png`) icons, `180×180` `apple-touch-icon.png` for iOS/iPadOS Home Screen, 4 jump-list `shortcuts` (`Merge PDF`, `Edit PDF`, `Sign PDF`, `Compress PDF`), and Desktop OS `file_handlers` (`window.launchQueue.setConsumer` opening `.pdf` and image files directly from Finder / Explorer into OpenPDF).
  - Documented 1-click `beforeinstallprompt` native install on Chrome/Edge/Android, tailored visual **Add to Home Screen / Add to Dock** sheet on iOS/iPadOS Mobile Safari and macOS Safari, automatic hiding when running in `standalone` mode, Dynamic Island / notch safe-area insets, and live **Offline Ready / Offline Mode** (`navigator.onLine`) status indicators.
- **Automated PWA Build & Spec Validation (`scripts/validate_ci_and_docs.py` & `docs/TESTING.md`):**
  - Added `docs/PWA_OFFLINE.md` section, token, and relative link checks plus `test_built_pwa_artifacts_when_sw_present` (guarded on `web/dist/sw.js` for staged parallel PRs, with full `tempfile` self-tests) verifying `dist/sw.js` (`assets/` + `pdf.worker` + all 17 tool routes), valid `\x89PNG\r\n\x1a\n` PNG magic bytes & `IHDR` headers on `apple-touch-icon.png` / `icon-192.png` / `icon-512.png` / `icon-maskable-512.png`, and `dist/manifest.webmanifest` (`display == "standalone"`, `192x192` + `512x512` + `maskable` PNG icons, `shortcuts`, and `file_handlers`).

### Changed
- Updated [README (`../README.md`)](../README.md), [System Architecture (`docs/ARCHITECTURE.md`)](./ARCHITECTURE.md), [Product Requirements (`docs/PRD.md`)](./PRD.md), [Mobile Safari & Responsive UX (`docs/MOBILE_UX.md`)](./MOBILE_UX.md), and [Testing Strategy (`docs/TESTING.md`)](./TESTING.md) for v3.3 Offline PWA capabilities while keeping all live canonical URLs on `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/`.

---

## [3.1.0] - 2026-11-29

### Overview
Custom domain migration of **OpenPDF** to **[https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/)** (`VITE_BASE_PATH=/`, `CNAME`, `.nojekyll`, `.well-known/**`) paired with OpenPDF's complete **Agent-First & `Is Agentic` Architecture ([`docs/AGENTIC_DESIGN.md`](./AGENTIC_DESIGN.md))**.

### Added
- **Agent-First & `Is Agentic` Architecture Specification (`docs/AGENTIC_DESIGN.md`):**
  - Documented all `Is Agentic` (`is-agentic.com`) Essential (`80`-pt), Recommended (`20`-pt), and static-deployable Bonus (`+5`-pt) checks (`<meta name="is-agentic-site-type" content="app">`, `llms.txt`, `llms-full.txt`, `llms.md`, `agents.md`, `pricing.md`, `/index.md` + 17 `/<tool-slug>.md` Markdown twins with YAML frontmatter, `.well-known/agent-skills/index.json` v0.2.0 SHA-256 manifest, `.well-known/ard.json`, `.well-known/ai-catalog.json`, `.well-known/agent-card.json`, `.well-known/api-catalog`, `agent-tools.json` JSON Schema catalog, AI-crawler `robots.txt`, and `<lastmod>` `sitemap.xml`).
  - Specified the `window.openpdf` global JavaScript SDK (`listTools()`, `inspectPdf()`, `run(toolSlug, input)`, `loadIntoUi()`, `exportCurrentUi()`), WebMCP (`document.modelContext` + `navigator.modelContext`) client-side tool registration, deterministic `data-agent-*` DOM contract, URL query deep-linking (`?sample=1`, `?level=extreme`, `?dpi=300`, `?mode=agent`), and companion Python CLI (`imgpdf`) parity.

### Changed
- **Custom Domain CI/CD & Documentation Migration (`.github/workflows/deploy-pages.yml`, `.github/workflows/ci.yml`, `README.md`, `docs/*.md`, `scripts/validate_ci_and_docs.py`):**
  - Migrated GitHub Pages deployment to root `VITE_BASE_PATH=/` at `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/` (preserving `CNAME`, `.nojekyll`, and `.well-known/**` in `web/dist`, with `public/CNAME` transitional auto-detection in `ci.yml`).
  - Updated all canonical live URLs across `README.md` and `docs/{SEO_STRATEGY,PRD,ARCHITECTURE,COMPETITIVE_RESEARCH,MOBILE_UX,TESTING,CHANGELOG}.md` to `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/`, and expanded `scripts/validate_ci_and_docs.py` to enforce custom-domain root workflows, `docs/AGENTIC_DESIGN.md`, zero stale `*.github.io` subpath links, and `CNAME`/`llms.txt`/`llms-full.txt` dist artifacts.

---

## [3.0.0] - 2026-11-29

### Overview
Major expansion and rebrand of the client-side web application to **OpenPDF** (`https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/`) — delivering **all 17 essential PDF tools 100% free, unlimited, ad-free, sign-up-free, watermark-free, and 100% client-side in browser memory (zero server uploads)**, paired with build-time **static route pre-rendering (`dist/<tool-slug>/index.html`)** and structured-data SEO for GitHub Pages.

### Added
- **OpenPDF 17-Tool Client-Side Suite Specification (`docs/PRD.md`, `docs/ARCHITECTURE.md`, `docs/COMPETITIVE_RESEARCH.md`, `README.md`):**
  - Rebranded the web suite to **OpenPDF** with six explicit guarantees across all surfaces: **100% Free Forever, Unlimited Files & Pages, No Sign-Ups, No Ads, No Watermarks Added Behind Your Back, and 100% Client-Side In-Browser Processing (Zero Server Uploads)**.
  - Specified product requirements, competitive paywall parity (vs. Smallpdf, iLovePDF, PDF24 Tools, Adobe Acrobat Online, and Sejda), and browser execution architecture for all **17 client-side PDF tools**:
    1. `merge-pdf` (**Merge PDF**)
    2. `split-pdf` (**Split PDF**)
    3. `organise-pdf` (**Organise PDF**)
    4. `jpg-to-pdf` (**JPG to PDF** — JPG + all core image formats)
    5. `pdf-to-jpg` (**PDF to JPG** — JPG default + PNG, WebP, BMP + ZIP)
    6. `compress-pdf` (**Compress PDF** — Extreme, Recommended & Lossless `pdf-lib` object-stream presets with before/after bytes & `%` saved)
    7. `unlock-pdf` (**Unlock PDF** — 100% client-side owner-lock removal & local password decryption via `pdfjs-dist` + `pdf-lib`)
    8. `pdf-scanner` (**PDF Scanner from Camera** — live `getUserMedia` + mobile `<input capture="environment">` + Magic Color, Grayscale & B&W Document threshold filters)
    9. `edit-pdf` (**Edit PDF** — text boxes, freehand pen, highlighter, rectangles, ellipses, lines & image stamps)
    10. `sign-pdf` (**Sign PDF** — touch/pen signature pad, typed cursive/serif signature, or uploaded stamp + initials & date stamp on any page)
    11. `page-numbers` (**Add Page Numbers** — 6 anchor positions, Arabic/Roman/`Page X of N`, skip cover page, custom start number, font size & color)
    12. `watermark-pdf` (**Add Watermark** — text or logo image watermark, opacity, angle, 9-grid or tiled mosaic repeat)
    13. `crop-pdf` (**Crop PDF** — interactive crop box overlay + numeric margin trim across all/even/odd/selected pages via `CropBox`/`MediaBox`)
    14. `rotate-pdf` (**Rotate PDF** — lossless per-page or batch all/portrait/landscape/even/odd rotation)
    15. `html-to-pdf` (**HTML to PDF** — paste/upload HTML with live sandboxed preview & multi-page client-side PDF export)
    16. `redact-pdf` (**Redact PDF** — visual redaction boxes + regex Search-and-Redact via `getTextContent()`, permanently flattening redacted pages onto fresh bitmaps with scrubbed metadata)
    17. `compare-pdf` (**Compare PDF** — side-by-side & pixel-diff overlay + per-page text diff + downloadable Comparison Report PDF)
- **SEO & Static Route Pre-Rendering Architecture (`docs/SEO_STRATEGY.md`):**
  - Specified build-time generation of `dist/index.html` + 17 `dist/<tool-slug>/index.html` entrypoints so Googlebot/Bingbot receives **HTTP `200 OK`** (rather than GitHub Pages' un-indexable `404.html` SPA fallback) with unique `<title>`, `<meta name="description">`, `<link rel="canonical">`, Open Graph (`og:*`), Twitter Cards (`twitter:*`), and JSON-LD (`WebApplication` `price: "0"` + `FAQPage` + `BreadcrumbList`), plus semantic HTML5 landmarks (`<header>`, `<nav>`, `<main>`, `<h1>`, `<section>`, crawlable `<a href>` All-Tools Hub & `<details>` FAQs), `sitemap.xml`, `robots.txt`, `manifest.webmanifest`, SVG favicon, social card, and Core Web Vitals / Mobile-First Indexing safeguards.
- **Automated Documentation & SEO Validation (`scripts/validate_ci_and_docs.py` & `docs/TESTING.md`):**
  - Expanded `scripts/validate_ci_and_docs.py` to verify `docs/SEO_STRATEGY.md` sections, metadata/JSON-LD contracts, relative link integrity, OpenPDF brand guarantees, and the presence of all 17 canonical tool slugs across `README.md`, `docs/PRD.md`, `docs/ARCHITECTURE.md`, `docs/COMPETITIVE_RESEARCH.md`, and `docs/SEO_STRATEGY.md`.

### Changed
- Updated [Mobile Safari & Responsive UX (`docs/MOBILE_UX.md`)](./MOBILE_UX.md) and [Testing Strategy (`docs/TESTING.md`)](./TESTING.md) to cover touch signature pads, camera scanner stream cleanup, crop/redact canvas touch scoping, permanent redaction verification, and static 18-route SEO verification.

---

## [2.1.0] - 2026-11-29

### Overview
Mobile Safari & responsive desktop UX overhaul inspired by competitive teardowns of **Smallpdf**, **iLovePDF**, **PDF24 Tools**, and **Adobe Acrobat Online**, paired with **real WebKit (Mobile Safari) Playwright E2E CI enforcement** in GitHub Actions.

### Added
- **Mobile Safari & Responsive UX Specification (`docs/MOBILE_UX.md` & `docs/COMPETITIVE_RESEARCH.md`):**
  - Added deep-dive engineering specification [Mobile Safari & Responsive Web UX (`docs/MOBILE_UX.md`)](./MOBILE_UX.md) covering dynamic viewport units (`100dvh` / `svh`), `viewport-fit=cover` + `env(safe-area-inset-*)`, `>= 16px` mobile form typography (preventing WebKit focus auto-zoom without disabling pinch-zoom), scoped Pointer-Event touch drag-and-drop (`touch-action: none` on handles preserving 1-finger scroll), `>= 44×44px` Apple HIG touch targets, `< lg` sticky bottom dock + slide-up bottom-sheet settings drawer vs. `>= lg` persistent inspector, swipeable `100dvh` page preview modal, bounded Undo/Redo stack with undo-safe `ObjectURL` retention, Web Share API (`navigator.share({ files })`) for native iOS *Save to Files* / *AirDrop*, and iOS WebKit `16.7 MP` canvas area guards.
  - Expanded [Competitive Research (`docs/COMPETITIVE_RESEARCH.md`)](./COMPETITIVE_RESEARCH.md) with a dedicated Mobile Web & Desktop UX teardown and comparison matrix across Smallpdf, iLovePDF, PDF24 Tools, and Adobe Acrobat Online (Decisions `D8`–`D13`).
- **Real WebKit (Mobile Safari) Playwright E2E CI Upgrade (`.github/workflows/ci.yml` & `scripts/validate_ci_and_docs.py`):**
  - Upgraded `.github/workflows/ci.yml` to install **both `chromium` and `webkit`** (`npx playwright install --with-deps chromium webkit`) so GitHub Actions executes real WebKit Mobile Safari E2E tests alongside Desktop Chromium.
  - Expanded `scripts/validate_ci_and_docs.py` to enforce `docs/MOBILE_UX.md` structure, cross-doc v2.1 links, Mobile Safari engineering contracts, and dual-browser (`chromium` + `webkit`) CI installation.

### Changed
- Updated [Product Requirements (`docs/PRD.md`)](./PRD.md), [System Architecture (`docs/ARCHITECTURE.md`)](./ARCHITECTURE.md), [Testing Strategy (`docs/TESTING.md`)](./TESTING.md), and root [README (`../README.md`)](../README.md) to reflect v2.1 Mobile Safari compatibility, Undo/Redo workflows, Web Share API export, and Chromium + WebKit E2E verification.

---

## [2.0.0] - 2026-11-29

### Overview
Major architectural evolution transforming the repository from a hardcoded single-folder `.jpg` script into a **full multi-format Python CLI (`imgpdf` / `jpg2pdf`)** and a **100% client-side Static Web Studio** hosted on GitHub Pages (`https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/`), backed by automated CI/CD verification.

### Added
- **Competitive Research & Technical Documentation Suite (`docs/`):**
  - Added [Competitive Research (`docs/COMPETITIVE_RESEARCH.md`)](./COMPETITIVE_RESEARCH.md) analyzing iLovePDF, Smallpdf, PDF24 Tools, Sejda, Adobe Acrobat Online, PDFCandy, and CLI tools (`img2pdf`, `PyMuPDF`, `pypdf`, `qpdf`, ImageMagick).
  - Added [Product Requirements (`docs/PRD.md`)](./PRD.md), [System Architecture (`docs/ARCHITECTURE.md`)](./ARCHITECTURE.md), and [Testing Strategy (`docs/TESTING.md`)](./TESTING.md).
  - Rewrote root [README (`../README.md`)](../README.md) with CLI + Web Studio quickstarts, format compatibility matrices, privacy guarantees, and documentation navigation.
- **GitHub Actions CI/CD & GitHub Pages Pipeline (`.github/workflows/` & `scripts/`):**
  - Added `.github/workflows/ci.yml` gating pushes and PRs to `master` and `main` across Python `3.12` (`validate_ci_and_docs.py`, `py_compile`, `pytest`) and Node `22` (`typecheck`, `Vitest`, Vite Pages build, `Playwright` E2E with `CI=true`).
  - Added `.github/workflows/deploy-pages.yml` with OIDC permissions, `actions/configure-pages@v5` (`enablement: true` for automatic first-deploy Pages provisioning), SPA `404.html` routing support, and graceful pre-merge landing fallback.
  - Added `scripts/validate_ci_and_docs.py` `unittest` + `PyYAML` automated verification suite for workflow YAML rules, Pages permissions, relative Markdown link integrity, and documentation completeness.
- **Multi-Format Python CLI Package (`imgpdf/` + `main.py`):**
  - Bidirectional conversion across `JPG/JPEG`, `PNG`, `WebP`, `GIF`, `BMP`, `TIFF` (single & multi-page), `SVG`, `AVIF`, and `ICO` <-> `PDF`, plus optional local `HEIC`/`HEIF` support via `pillow-heif`.
  - Dedicated subcommands (`img2pdf`/`convert`, `pdf2img`, `merge`, `split`, `rotate`, `watermark`/`stamp`, `info`) exposed via `imgpdf`, `jpg2pdf`, and `python main.py`.
  - Aspect-ratio-preserving page layouts (`A4`, `Letter`, `Legal`, `Fit/Original`), configurable margins, `RGBA` background fill compositing, page-number stamping, and diagonal/center text watermarks.
- **100% Client-Side Web Studio (`web/`):**
  - Zero-upload browser workspace built with Vite, React, TypeScript, Tailwind CSS, `pdf-lib`, `pdfjs-dist`, and `jszip`.
  - Unified mixed-media page grid supporting drag-and-drop reordering, keyboard navigation, per-page `90°` rotation, deletion, page-range splitting/extraction, watermarks, page numbering, high-DPI `PDF -> Image` ZIP export, and clear user-facing error banners (including browser-dependent `HEIC`/`HEIF` fallback guidance).

### Fixed
- **Eliminated Destructive Input Mutation:** Legacy v1.0 behavior deleted and overwrote original landscape `.jpg` files on disk (`os.remove` + `ROTATE_270`). All v2.0+ operations are strictly read-only on input files.
- **Fixed Aspect-Ratio Distortion:** Images are scaled proportionally within page margins (`contain`) or sized to exact image dimensions (`fit`) instead of stretching every image to `210 × 297 mm`.
- **Repository Hygiene (`.gitignore`):** Added comprehensive Python, Node/Vite, Playwright, coverage, and OS ignore patterns while removing the overly broad `**.pdf` wildcard rule.

---

## [1.0.0] - 2019-12-17

### Added
- Initial repository creation (`1894d82`, `4b1ab63`, `ed46fcd`) by Mitsunari / Benny Hwang:
  - `main.py` procedural utility script using `fpdf` and `Pillow` (`PIL`) to walk `./images_to_convert`, collect `.jpg` files, rotate landscape images (`width > height`), and generate an A4 (`210 × 297 mm`) PDF.
  - `requirements.txt` listing `fpdf`, `Pillow`, and `natsort`.
  - Initial `.gitignore` for `images_to_convert/**` and `.DS_Store`.
