# AGENTS.md — Coding & Browser Agent Guide for OpenPDF (`JPG-To-PDF-Converter`)

- **Live Web App (GitHub Pages):** [https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/)
- **Popular Tool Routes:** [Edit PDF](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/edit-pdf/) · [Sign PDF](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/sign-pdf/) · [Merge PDF](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/merge-pdf/) · [JPG to PDF](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/jpg-to-pdf/) · [Redact PDF](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/redact-pdf/) · [Compress PDF](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/compress-pdf/)
- **Live Agent Discovery Endpoints:** [`llms.txt`](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/llms.txt) · [`llms-full.txt`](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/llms-full.txt) · [`agent-tools.json`](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/agent-tools.json) · [`openapi.json`](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/openapi.json) · [`/.well-known/agent-skills/index.json`](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/.well-known/agent-skills/index.json)
- **Repository:** [https://github.com/Bennyhwanggggg/JPG-To-PDF-Converter](https://github.com/Bennyhwanggggg/JPG-To-PDF-Converter)

---

## 1. Architecture & Repository Surfaces

`Bennyhwanggggg/JPG-To-PDF-Converter` ships two 100% local-execution surfaces with zero server uploads:

1. **OpenPDF Web Studio (`web/`):** React 19 + TypeScript + Tailwind CSS v4 + Vite 6 static Progressive Web App deployed automatically to default GitHub Pages at `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/` (`VITE_BASE_PATH=/JPG-To-PDF-Converter/`, zero `CNAME`).
   - **All 17 Canonical Tool Slugs:** `merge-pdf`, `split-pdf`, `organise-pdf`, `jpg-to-pdf`, `pdf-to-jpg`, `compress-pdf`, `unlock-pdf`, `pdf-scanner`, `edit-pdf`, `sign-pdf`, `page-numbers`, `watermark-pdf`, `crop-pdf`, `rotate-pdf`, `html-to-pdf`, `redact-pdf`, `compare-pdf`.
   - **Direct WYSIWYG `Edit PDF` & `Sign PDF`:** In-place PDF text/image inspection (`pdfPageInspector.ts`), `sans`/`serif`/`mono` font families, weight/bold, italic, `0.1pt` size control, ink color sampling, paragraph reflow with draggable width handles, two-pass background source masking, floating contextual pill toolbar, and auto-cropped drawn signature 1-click placement.
   - **Headless Browser Agent Interfaces:** `window.openpdf` (`listTools()`, `inspectPdf()`, `run()`, `openTool()`, `loadSample()`, `getState()`), WebMCP (`navigator.modelContext` & `document.modelContext`), `data-agent-*` DOM attributes, URL query presets (`?sample=1`, `?mode=agent`), and static `.md` twins (`web/public/AGENTS.md` is served at `/JPG-To-PDF-Converter/AGENTS.md`).
2. **Python CLI (`imgpdf/` & `main.py`):** Non-destructive local CLI (`imgpdf`, `jpg2pdf`, `python main.py`) built on `Pillow`, `pypdf`, `PyMuPDF`, and `pillow-heif`, providing `img2pdf` (`convert`), `pdf2img`, `merge`, `split`, `rotate`, and `info --json`.

### One-Command Local Quickstart (From Repo Root)

```bash
git clone https://github.com/Bennyhwanggggg/JPG-To-PDF-Converter.git
cd JPG-To-PDF-Converter

# Launch OpenPDF Web Studio in 1 command (auto-installs web/node_modules if missing -> http://localhost:5173/)
npm start          # or: ./start.sh  |  make dev  |  npm run dev

# Launch production preview in 1 command (prepreview auto-builds web/dist if missing -> http://127.0.0.1:4173/)
npm run preview    # or: ./start.sh preview  |  make preview

# Run Python CLI in 1 command (auto-bootstraps .venv or uses `uv run main.py`)
./start.sh cli --help
```

*(Zero `.env` files, secrets, or backend services required; Node `22` & Python `3.12` pinned in `.nvmrc`, `.node-version`, and `.python-version`. See [`docs/TECH_STACK.md`](docs/TECH_STACK.md) and [`docs/LOCAL_DEVELOPMENT.md`](docs/LOCAL_DEVELOPMENT.md).)*

---

## 2. Non-Negotiable Engineering & Safety Rules

1. **NEVER Disable Host Wi-Fi or Modify OS Network Interfaces:** Automated tests and scripts must never touch host network settings (`nmcli`, `ifconfig`, `ip`, `networksetup`, airplane mode). All offline PWA tests must strictly use Playwright's browser-scoped `await context.setOffline(true)` (`web/e2e/pwa-offline.spec.ts`).
2. **Default GitHub Pages Subpath & Zero `CNAME`:**
   - Production and CI builds run with `VITE_BASE_PATH=/JPG-To-PDF-Converter/` targeting `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/` while preserving `VITE_BASE_PATH=/` compatibility for local development (`web/vite.config.ts`).
   - Never create `web/public/CNAME` or `web/dist/CNAME` (`test ! -e web/dist/CNAME`), and always preserve `web/dist/.nojekyll` so GitHub Pages serves `/.well-known/**`.
3. **Calm UI (Zero Footer, Zero Visible `Agents` Button Clutter):**
   - Keep the sticky glass header minimal (`OpenPDF / <Tool>` breadcrumb switcher, `Undo`/`Redo` inside history workspaces, `Install` when not standalone, and `Light/Dark` toggle) with zero `<footer>` elements (`document.querySelectorAll('footer').length === 0`) and zero visible `Agents` buttons or agent-guide modals.
   - Keep pre-rendered SEO/agent HTML inside `sr-only` `<div data-seo-prerender>` so crawlers get semantic landmarks without pre-hydration flash.
4. **Documentation & Changelog Discipline:**
   - Record architectural changes in [`docs/`](docs/) (`docs/CHANGELOG.md` and relevant `docs/*.md` specs) and keep `python3 scripts/validate_ci_and_docs.py -v` passing.

---

## 3. Verification Commands

```bash
# 1. Validate CI workflows, 17-slug parity, live GitHub Pages canonicals & Markdown links
python3 scripts/validate_ci_and_docs.py -v

# 2. Run Python CLI pytest suite
pytest -v

# 3. Run OpenPDF Web lint/typecheck, Vitest, subpath build & Chromium + WebKit E2E
cd web
npm run lint
npm test
VITE_BASE_PATH=/JPG-To-PDF-Converter/ npm run build
test ! -e dist/CNAME
VITE_BASE_PATH=/JPG-To-PDF-Converter/ CI=true npm run test:e2e
VITE_BASE_PATH=/JPG-To-PDF-Converter/ CI=true npm run test:mobile
```

---

## 4. Documentation Map

- [Root README (`README.md`)](README.md)
- [Tech Stack & Runtime Architecture (`docs/TECH_STACK.md`)](docs/TECH_STACK.md)
- [One-Command Local Development (`docs/LOCAL_DEVELOPMENT.md`)](docs/LOCAL_DEVELOPMENT.md)
- [Web Studio Architecture (`docs/WEB_STUDIO.md`)](docs/WEB_STUDIO.md)
- [Offline PWA & Service Worker (`docs/PWA_OFFLINE.md`)](docs/PWA_OFFLINE.md)
- [Agent-First & `Is Agentic` Spec (`docs/AGENTIC_DESIGN.md`)](docs/AGENTIC_DESIGN.md)
- [SEO & Pre-Rendering Strategy (`docs/SEO_STRATEGY.md`)](docs/SEO_STRATEGY.md)
- [Mobile Safari & Responsive UX (`docs/MOBILE_UX.md`)](docs/MOBILE_UX.md)
- [Python CLI Reference (`docs/CLI.md`)](docs/CLI.md)
- [Product Requirements (`docs/PRD.md`)](docs/PRD.md)
- [System Architecture (`docs/ARCHITECTURE.md`)](docs/ARCHITECTURE.md)
- [Testing & QA Strategy (`docs/TESTING.md`)](docs/TESTING.md)
- [Complete User Journeys (`docs/USER_JOURNEYS.md`)](docs/USER_JOURNEYS.md)
- [Competitive Research (`docs/COMPETITIVE_RESEARCH.md`)](docs/COMPETITIVE_RESEARCH.md)
- [Changelog (`docs/CHANGELOG.md`)](docs/CHANGELOG.md)
