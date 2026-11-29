# OpenPDF v3.3 — 17-Tool Client-Side Web App, Static SEO & Offline PWA (`web/`)

> **Surface:** 100% Offline Progressive Web App & Static Multi-Route SPA (`web/`)  
> **Live Target:** `https://openpdf.bennyhwang.me/`  
> **Related Docs:** [README](../README.md) · [Product Requirements (`PRD.md`)](./PRD.md) · [System Architecture (`ARCHITECTURE.md`)](./ARCHITECTURE.md) · [SEO Strategy (`SEO_STRATEGY.md`)](./SEO_STRATEGY.md) · [Agentic Design (`AGENTIC_DESIGN.md`)](./AGENTIC_DESIGN.md) · [Testing Strategy (`TESTING.md`)](./TESTING.md) · [CLI Reference (`CLI.md`)](./CLI.md) · [Mobile Safari UX (`MOBILE_UX.md`)](./MOBILE_UX.md) · [Offline PWA Architecture (`PWA_OFFLINE.md`)](./PWA_OFFLINE.md)

---

## 1. Architectural Overview & Six Unconditional Guarantees

**OpenPDF** (`web/`) is a **100% Free Forever • Unlimited • No Sign-Up • No Ads • Zero-Watermark • 100% Client-Side** React 19 + TypeScript + Tailwind CSS v4 + Vite 6 Progressive Web App. Every PDF, camera scan, password, signature, and redaction executes strictly inside browser memory:

- **Zero Network Egress & 100% Offline Execution:** Both Vite's hashed application bundles and `pdfjs-dist`'s worker (`assets/pdf.worker.min-*.mjs`) are bundled locally and precached on first visit by the Service Worker (`sw.js`), so all 17 tools work **100% offline** in airplane mode.
- **All 17 Client-Side Tools Wired End-to-End:**
  1. `merge-pdf` · 2. `split-pdf` · 3. `organise-pdf` · 4. `jpg-to-pdf` · 5. `pdf-to-jpg` (defaults to JPG) · 6. `compress-pdf` (`Recommended`, `Extreme`, `Lossless`) · 7. `unlock-pdf` (auto-unlocks owner locks + `>= 16px` password prompt) · 8. `pdf-scanner` (`getUserMedia` + mobile `capture="environment"` + `Magic Color`, `B&W Document`, `Grayscale`, `Original` filters) · 9. `edit-pdf` (`VisualCanvasWorkspace`: Text, Pen, Highlighter, Rect, Ellipse, Line, Image Stamp) · 10. `sign-pdf` (Draw/Type/Upload + Signer Name & Date + Apply to All Pages) · 11. `page-numbers` (6 positions + Arabic/Roman + cover skip) · 12. `watermark-pdf` (Text/Logo + 9 placements incl. Tiled Mosaic Repeat) · 13. `crop-pdf` (interactive visual handles + `%` inputs) · 14. `rotate-pdf` (smart batch pills) · 15. `html-to-pdf` (split editor + sandboxed preview + templates) · 16. `redact-pdf` (Search & 1-click Email/Phone/SSN/Card PII scan + permanent bitmap flattening & metadata scrub) · 17. `compare-pdf` (Visual Magenta Pixel Diff + Text Diff + Comparison Report PDF).

---

## 2. Static SEO Pre-Rendering, Offline Service Worker & Cross-Tool Handoff

- **Post-Build Pre-Rendering & Hashed SW (`web/scripts/generate-seo-pages.mjs`):**
  - Enriches `dist/index.html` and `dist/404.html`, emits `dist/.nojekyll`, `dist/CNAME`, `dist/sitemap.xml` (18 canonical URLs), and `dist/robots.txt`, rewrites `manifest.webmanifest` and `./*` subdir asset references, generates `dist/<slug>/index.html` for all **17 tool slugs** (HTTP `200 OK`) with `WebApplication` (`offers.price: "0"`), `FAQPage`, and `BreadcrumbList` JSON-LD, and injects a SHA-256 content-hashed `dist/sw.js` precaching all 18 routes + `pdf.worker`.
  - Automatically resolves `https://openpdf.bennyhwang.me` when `VITE_BASE_PATH=/` while remaining compatible with custom `VITE_BASE_PATH` subpath builds.
- **Runtime Router & Seamless `initialPdf` Cross-Tool Handoff (`App.tsx`):**
  - Synchronizes `window.history.pushState` + `popstate` + `<title>` / `<meta name="description">` / `<link rel="canonical">`, supports OS `window.launchQueue` file association + `?sample=1` deep-linking, and automatically passes loaded PDFs (`sharedFirstPdf`) into `VisualCanvasWorkspace` and `StandaloneToolsWorkspace` via the **Quick Tool Switcher** without re-uploading.

---

## 3. Mobile Safari Ergonomics & Unified Export Parity

- **Single-Line `<= 56px` Header & Safe Areas (`web/index.html`, `web/src/index.css`):** `viewport-fit=cover` (pinch-zoom preserved), `100dvh`, `env(safe-area-inset-*)`, `>= 16px` mobile form controls, `touch-action: none` handles, `document.body.style.overflow = 'hidden'` modal scroll lock, and `@media (max-height: 450px)` compact landscape chrome guarantee zero horizontal overflow across `320×568`, `375×667`, `390×844`, `844×390`, and `1440×900`.
- **Sticky `< lg` Action Docks & Unified `Export Ready` Banner (`fileShare.ts`):** Grid, visual canvas, and standalone workspaces expose a single-line sticky mobile bottom dock alongside the unified **Export Ready** banner (`Download Again` + native iOS `Share / Save` via `navigator.share({ files })`).

---

## 4. Verification Commands

```bash
cd web
npm ci
npm run typecheck
npm test
VITE_BASE_PATH=/ npm run build
VITE_BASE_PATH=/ CI=true npm run test:e2e
```
