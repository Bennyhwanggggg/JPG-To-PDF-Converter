# SEO & Static Route Pre-Rendering Architecture: OpenPDF v3.0

> **Document Status:** Approved (OpenPDF v3.6 Technical SEO, Default GitHub Pages Subpath & Static Pre-Rendering Specification)  
> **Brand & Live Web App:** **OpenPDF** ([https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/))  
> **Related Docs:** [Web Studio (`WEB_STUDIO.md`)](./WEB_STUDIO.md) · [Offline PWA (`PWA_OFFLINE.md`)](./PWA_OFFLINE.md) · [Agent-First Design (`AGENTIC_DESIGN.md`)](./AGENTIC_DESIGN.md) · [CLI Reference (`CLI.md`)](./CLI.md) · [Product Requirements (`PRD.md`)](./PRD.md) · [System Architecture (`ARCHITECTURE.md`)](./ARCHITECTURE.md) · [Competitive Research (`COMPETITIVE_RESEARCH.md`)](./COMPETITIVE_RESEARCH.md) · [Mobile & Responsive UX (`MOBILE_UX.md`)](./MOBILE_UX.md) · [Testing Strategy (`TESTING.md`)](./TESTING.md) · [Changelog (`CHANGELOG.md`)](./CHANGELOG.md)

---

## 1. Executive Summary & Strategic SEO Positioning

Utility PDF searches (`merge pdf`, `split pdf`, `compress pdf`, `jpg to pdf`, `unlock pdf`, `sign pdf`, `redact pdf online`) rank among the highest-intent organic search queries on the web. However, commercial incumbents (**Smallpdf**, **iLovePDF**, **Adobe Acrobat Online**, **Sejda**, **PDF24**) force searchers through cloud uploads, daily/hourly task throttles, subscription paywalls, or display-ad clutter.

**OpenPDF** captures both **broad head terms** and **high-conversion privacy/no-paywall long-tail queries** (`free merge pdf no sign up`, `compress pdf in browser without uploading`, `client side redact pdf free`, `unlock pdf offline`) by pairing:

1. **18 Dedicated, Pre-Rendered Static HTML Entrypoints (`HTTP 200 OK`):** The root **OpenPDF All-Tools Hub** (`https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/`) plus **17 dedicated tool routes** (`https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/<tool-slug>/`), each compiled at build time into its own `dist/<tool-slug>/index.html` document (paired with Markdown twin `dist/<tool-slug>.md` per [`AGENTIC_DESIGN.md`](./AGENTIC_DESIGN.md)).
2. **Unconditional Value Proposition in Every Snippet:** Every `<title>`, `<meta name="description">`, Open Graph card, hero `<h1>`, and `FAQPage` schema reinforces OpenPDF's core guarantees:
   - **100% Free Forever** (`price: "0"` in Schema.org `Offer`)
   - **Unlimited Files & Pages** (no daily/hourly task caps)
   - **No Sign-Ups** (zero account walls or email capture)
   - **No Ads** (zero ad-network CLS or tracking scripts)
   - **No Watermarks Added Behind Your Back**
   - **100% Client-Side In-Browser Processing (Zero Server Uploads — files never leave your device)**

---

## 2. Why Static Route Pre-Rendering Is Mandatory on GitHub Pages

### 2.1 The Classic GitHub Pages SPA `404.html` SEO Anti-Pattern

In a naive single-page application (SPA) deployed to GitHub Pages, only `dist/index.html` and `dist/404.html` exist. When Googlebot, Bingbot, AI retrieval agents, Slack/Discord link unfurlers, or social crawlers request `/JPG-To-PDF-Converter/merge-pdf/` on `https://bennyhwanggggg.github.io`:
1. GitHub Pages' CDN finds no `merge-pdf/index.html` file and serves `dist/404.html` with **HTTP status `404 Not Found`**.
2. Search engines strictly **refuse to index HTTP `404` responses**, regardless of whether client-side JavaScript subsequently mutates `document.title` via `history.pushState`.
3. Non-JS social scrapers (`Twitterbot`, `facebookexternalhit`, `Slackbot`, `LinkedInBot`, `WhatsApp`) read only the static root `<meta property="og:*">` tags, producing generic duplicate previews across all 17 tools.

### 2.2 OpenPDF's Build-Time Pre-Rendering Solution (`dist/<tool-slug>/index.html`)

During `npm run build` (`VITE_BASE_PATH=/JPG-To-PDF-Converter/` for default GitHub Pages `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/`), OpenPDF runs a deterministic **static route pre-render step** (`generate-seo-pages.mjs`) after Vite bundles client assets:

```mermaid
flowchart LR
    META["Tool SEO Registry<br/>(17 Tool Specs + Hub Metadata)"] --> PRERENDER["Post-Build Static Pre-Renderer<br/>(generate-seo-pages.mjs)"]
    VITE["Vite Production Bundle<br/>dist/index.html + Hashed JS/CSS"] --> PRERENDER

    PRERENDER --> ROOT["dist/index.html + dist/.nojekyll<br/>(HTTP 200 · Root All-Tools Hub · Zero CNAME)"]
    PRERENDER --> SLUGS["dist/&lt;tool-slug&gt;/index.html × 17<br/>(HTTP 200 · Unique Head + Semantic Shell + JSON-LD)"]
    PRERENDER --> SITEMAP["dist/sitemap.xml + dist/robots.txt<br/>+ dist/llms.txt + dist/.well-known/** + manifest.webmanifest"]
    PRERENDER --> FALLBACK["dist/404.html<br/>(Unknown Typo Deep-Link Fallback Only)"]
```

- Requesting `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/compress-pdf/` (or `/compress-pdf`, which GitHub Pages `301`-redirects cleanly to `/compress-pdf/`) resolves directly to `dist/compress-pdf/index.html` with **HTTP `200 OK`**.
- Every HTML payload arrives over the wire with **complete route-specific `<head>` metadata, JSON-LD structured data, semantic `<main>` `<h1>` copy, how-to steps, crawlable `<details>` FAQs, and internal `<a href>` links to all 17 tools** before a single byte of JavaScript executes.
- When React mounts in the browser, it reads the current URL pathname (relative to `import.meta.env.BASE_URL`), activates the matching tool workspace immediately with zero flash or layout shift, and keeps client-side route transitions (`<a href>` interception / `pushState`) synchronized with `document.title` and canonical `<head>` tags.

---

## 3. Canonical URL Taxonomy & 17-Tool Keyword Matrix

All canonical URLs use **lowercase kebab-case slugs with trailing slashes** under `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/` to match GitHub Pages directory-index resolution (`dist/<tool-slug>/index.html`) without redirect chains:

| # | Tool Name | Slug (`<tool-slug>`) | Build Artifact | Canonical URL (`https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/...`) | Primary Search Intent & Differentiator Highlighted in `<title>` / Description |
| :-: | :--- | :--- | :--- | :--- | :--- |
| **0** | **OpenPDF Hub** | *(root)* | `dist/index.html` | `/` | All 17 free client-side PDF tools — zero uploads, unlimited, no sign-ups, no ads |
| **1** | **Merge PDF** | `merge-pdf` | `dist/merge-pdf/index.html` | `/merge-pdf/` | Combine unlimited PDFs & images in exact order in browser — 100% free, zero uploads |
| **2** | **Split PDF** | `split-pdf` | `dist/split-pdf/index.html` | `/split-pdf/` | Extract PDF page ranges or burst pages into ZIP locally — no page or file caps |
| **3** | **Organise PDF** | `organise-pdf` | `dist/organise-pdf/index.html` | `/organise-pdf/` | Drag-and-drop reorder, duplicate, delete & preview PDF pages privately in browser |
| **4** | **JPG to PDF** | `jpg-to-pdf` | `dist/jpg-to-pdf/index.html` | `/jpg-to-pdf/` | Convert JPG, PNG, WebP, SVG, TIFF, AVIF, BMP, GIF & ICO to PDF — zero server upload |
| **5** | **PDF to JPG** | `pdf-to-jpg` | `dist/pdf-to-jpg/index.html` | `/pdf-to-jpg/` | High-DPI PDF to JPG, PNG, WebP & BMP extractor with 1-click ZIP — free & offline |
| **6** | **Compress PDF** | `compress-pdf` | `dist/compress-pdf/index.html` | `/compress-pdf/` | Extreme, Recommended & Lossless `pdf-lib` compression with `%` saved — no Pro paywall |
| **7** | **Unlock PDF** | `unlock-pdf` | `dist/unlock-pdf/index.html` | `/unlock-pdf/` | Remove PDF restrictions & decrypt passwords 100% client-side — passwords never leave device |
| **8** | **PDF Scanner** | `pdf-scanner` | `dist/pdf-scanner/index.html` | `/pdf-scanner/` | Scan documents from camera with Magic Color, Grayscale & B&W filters — no app install |
| **9** | **Edit PDF** | `edit-pdf` | `dist/edit-pdf/index.html` | `/edit-pdf/` | Add text boxes, freehand ink, highlighter, shapes & image stamps — zero watermarks |
| **10** | **Sign PDF** | `sign-pdf` | `dist/sign-pdf/index.html` | `/sign-pdf/` | Draw touch/pen signature, type cursive signature, or stamp initials & date locally |
| **11** | **Add Page Numbers** | `page-numbers` | `dist/page-numbers/index.html` | `/page-numbers/` | Stamp 6-position Arabic, Roman, or `Page X of N` numbers with cover-page skip |
| **12** | **Add Watermark** | `watermark-pdf` | `dist/watermark-pdf/index.html` | `/watermark-pdf/` | Custom text or logo watermark with opacity, angle & 9-grid or tiled mosaic repeat |
| **13** | **Crop PDF** | `crop-pdf` | `dist/crop-pdf/index.html` | `/crop-pdf/` | Visual crop overlay & numeric margin trim (`CropBox`/`MediaBox`) on all/odd/even pages |
| **14** | **Rotate PDF** | `rotate-pdf` | `dist/rotate-pdf/index.html` | `/rotate-pdf/` | Lossless 90°/180° per-page or batch portrait/landscape/even/odd PDF rotation |
| **15** | **HTML to PDF** | `html-to-pdf` | `dist/html-to-pdf/index.html` | `/html-to-pdf/` | Paste or upload HTML with live preview & multi-page client-side PDF export |
| **16** | **Redact PDF** | `redact-pdf` | `dist/redact-pdf/index.html` | `/redact-pdf/` | Permanent bitmap-flattened visual & regex Search-and-Redact with scrubbed metadata |
| **17** | **Compare PDF** | `compare-pdf` | `dist/compare-pdf/index.html` | `/compare-pdf/` | Side-by-side & pixel-diff overlay + text diff + downloadable Comparison Report PDF |

---

## 4. Semantic HTML5 Landmark Hierarchy & Internal Linking

Search crawlers and screen readers rely on semantic HTML landmarks and heading hierarchy to understand page topicality and extract Featured Snippets, while human visitors benefit from a calm, zero-footer studio (`document.querySelectorAll('footer').length === 0`, see [`WEB_STUDIO.md`](./WEB_STUDIO.md)). Pre-rendered pages embed semantic landmarks inside `<div id="root"><div data-seo-prerender class="sr-only">...</div></div>` and hydrate into the interactive studio with zero flash:

```html
<body>
  <div id="root">
    <div data-seo-prerender class="sr-only">
      <!-- 1. Global Brand & Primary Navigation -->
      <header>
        <nav aria-label="OpenPDF Primary Navigation">
          <a href="/JPG-To-PDF-Converter/">OpenPDF</a>
          <!-- Crawlable <a href> links to core categories / All Tools Hub -->
        </nav>
      </header>

      <!-- 2. Primary Route Content (Strictly ONE <h1> per URL) -->
      <main id="main-content">
        <section aria-labelledby="tool-hero-heading">
          <h1 id="tool-hero-heading">Redact PDF Online — 100% Free &amp; Client-Side</h1>
          <p>
            Permanently black out sensitive text and graphics with visual boxes or regex Search-and-Redact.
            100% Free Forever · Unlimited Files &amp; Pages · No Sign-Ups · No Ads · Zero Server Uploads.
          </p>
        </section>

        <!-- 3. How It Works & Privacy Architecture -->
        <section aria-labelledby="how-it-works-heading">
          <h2 id="how-it-works-heading">How to Redact a PDF Privately in Your Browser</h2>
          <ol>
            <li>Select or drop your PDF — bytes stay in local browser RAM.</li>
            <li>Draw redaction boxes or run Search-and-Redact text/regex matching.</li>
            <li>Download your permanently bitmap-flattened, metadata-scrubbed PDF.</li>
          </ol>
        </section>

        <!-- 4. Crawlable FAQ Accordion (Mirrors FAQPage JSON-LD 1:1) -->
        <section aria-labelledby="faq-heading">
          <h2 id="faq-heading">Frequently Asked Questions</h2>
          <details>
            <summary>Can someone copy-paste text underneath OpenPDF redactions?</summary>
            <p>No. OpenPDF rasterizes redacted pages onto fresh bitmaps and strips PDF metadata...</p>
          </details>
        </section>

        <!-- 5. Crawlable All-Tools Internal Link Hub (Flat 1-Hop Crawl Depth) -->
        <section aria-labelledby="all-tools-heading">
          <h2 id="all-tools-heading">Explore All 17 Free Client-Side OpenPDF Tools</h2>
          <nav aria-label="All OpenPDF Tools">
            <ul>
              <li><a href="/JPG-To-PDF-Converter/merge-pdf/">Merge PDF</a></li>
              <!-- ...all 17 tool <a href> anchors... -->
            </ul>
          </nav>
        </section>
      </main>
    </div>
  </div>
</body>
```

### Heading & Link Invariants
1. **Exactly One `<h1>` Per Page & Zero `<footer>` Clutter:** Every pre-rendered route has a single, unique `<h1>` matching that route's primary user intent (`Merge PDF Files Online — Free, Unlimited & Private`, `Unlock PDF in Browser — Zero Uploads`, etc.) with sequential `<h2>`/`<h3>` subsections and zero `<footer>` elements anywhere in the DOM.
2. **Real `<a href="...">` Anchors for Navigation:** Every tool card in the **All-Tools Hub** and quick tool switcher renders as a standard `<a href="/JPG-To-PDF-Converter/<tool-slug>/">` element (enhanced with client-side router click handling for instant SPA transitions while preserving `Cmd/Ctrl+Click` new-tab behavior and 100% Googlebot link discovery).
3. **Native `<details>` / `<summary>` FAQ Markup:** Pre-rendered `<details>` elements make FAQ answers immediately crawlable in raw HTML without requiring crawler interaction.

---

## 5. Per-Route `<head>` Metadata & Social Card Specification

Every one of the 18 static HTML entrypoints (`dist/index.html` + `dist/<tool-slug>/index.html`) must emit unique, non-duplicated `<head>` tags:

```html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />

  <!-- Primary Search Snippet Tags (50-60 char title, 140-160 char description) -->
  <title>Compress PDF Online — Free, No Upload &amp; Unlimited | OpenPDF</title>
  <meta
    name="description"
    content="Compress PDF files 100% client-side in your browser with Extreme, Recommended, and Lossless presets. Free forever, unlimited pages, no sign-ups, no ads, zero server uploads."
  />
  <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1" />
  <meta name="is-agentic-site-type" content="app" />

  <!-- Self-Referencing Canonical URL & Markdown Twin -->
  <link rel="canonical" href="https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/compress-pdf/" />
  <link rel="alternate" type="text/markdown" href="https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/compress-pdf.md" />

  <!-- Brand Icons & PWA Manifest -->
  <link rel="icon" type="image/svg+xml" href="/JPG-To-PDF-Converter/favicon.svg" />
  <link rel="manifest" href="/JPG-To-PDF-Converter/manifest.webmanifest" />
  <meta name="theme-color" content="#f8fafc" />

  <!-- Open Graph (Facebook, LinkedIn, Slack, Discord, iMessage) -->
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="OpenPDF" />
  <meta property="og:locale" content="en_US" />
  <meta property="og:title" content="Compress PDF Online — Free, Private &amp; Client-Side | OpenPDF" />
  <meta
    property="og:description"
    content="Shrink PDF file size locally in your browser with before/after byte savings. Zero uploads, no sign-ups, no watermarks, unlimited files."
  />
  <meta property="og:url" content="https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/compress-pdf/" />
  <meta property="og:image" content="https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/og-openpdf.svg" />
  <meta property="og:image:alt" content="OpenPDF — 17 Free 100% Client-Side PDF Tools (Zero Server Uploads)" />

  <!-- Twitter / X Large Summary Card -->
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="Compress PDF Online — Free, Private &amp; Client-Side | OpenPDF" />
  <meta
    name="twitter:description"
    content="Extreme, Recommended &amp; Lossless PDF compression directly in browser memory. 100% free, no sign-up, zero uploads."
  />
  <meta name="twitter:image" content="https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/og-openpdf.svg" />
</head>
```

*(Note: Providing both a crisp vector `/favicon.svg` and the OpenPDF social card `/og-openpdf.svg` from `web/public/og-openpdf.svg` ensures sharp rendering across browser tabs, bookmarks, and chat unfurlers.)*

---

## 6. JSON-LD Structured Data Specification (`WebApplication` + `FAQPage`)

Each pre-rendered route embeds valid Schema.org JSON-LD (`<script type="application/ld+json">`) using `@graph` (or dedicated script blocks) combining:

1. **`WebApplication` Schema:** Explicitly declares `offers.price: "0"` and `offers.priceCurrency: "USD"` so Google Search can surface **Free** rich-result software badges alongside `operatingSystem: "All (Browser Client-Side)"` and `applicationCategory: "BusinessApplication"`.
2. **`FAQPage` Schema:** Encodes 3–5 high-intent tool-specific Q&A entries matching the visible `<details>` FAQ accordion on that page.
3. **`BreadcrumbList` Schema:** Establishes clean 2-level site hierarchy (`OpenPDF` -> `<Tool Name>`) for SERP breadcrumb trails.

```json
{
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebApplication",
      "name": "OpenPDF — Compress PDF",
      "url": "https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/compress-pdf/",
      "applicationCategory": "BusinessApplication",
      "applicationSubCategory": "PDF Utility",
      "operatingSystem": "Any (100% Client-Side Web Browser)",
      "browserRequirements": "Requires HTML5 Canvas, ES2020, and WebAssembly/Web Workers",
      "isAccessibleForFree": true,
      "offers": {
        "@type": "Offer",
        "price": "0",
        "priceCurrency": "USD"
      },
      "featureList": [
        "100% Free Forever — no Pro paywalls or daily task limits",
        "100% Client-Side processing — PDF files never leave your device",
        "Extreme, Recommended, and Lossless pdf-lib object-stream presets",
        "Live before/after byte size comparison and percentage saved",
        "No sign-ups, no ads, and no hidden watermarks"
      ]
    },
    {
      "@type": "BreadcrumbList",
      "itemListElement": [
        {
          "@type": "ListItem",
          "position": 1,
          "name": "OpenPDF",
          "item": "https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/"
        },
        {
          "@type": "ListItem",
          "position": 2,
          "name": "Compress PDF",
          "item": "https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/compress-pdf/"
        }
      ]
    },
    {
      "@type": "FAQPage",
      "mainEntity": [
        {
          "@type": "Question",
          "name": "Does OpenPDF upload my PDF to a server during compression?",
          "acceptedAnswer": {
            "@type": "Answer",
            "text": "Never. OpenPDF compresses PDFs 100% locally inside your browser using pdf-lib object streams and client-side canvas downsampling. Zero bytes leave your device."
          }
        },
        {
          "@type": "Question",
          "name": "Is Extreme PDF compression free without a Pro subscription?",
          "acceptedAnswer": {
            "@type": "Answer",
            "text": "Yes. Unlike Smallpdf or Adobe Acrobat Online, OpenPDF includes Extreme, Recommended, and Lossless compression presets completely free with unlimited files and pages."
          }
        }
      ]
    }
  ]
}
```

---

## 7. Crawl Infrastructure: `sitemap.xml`, `robots.txt` & `manifest.webmanifest`

### 7.1 `dist/robots.txt`

Explicitly welcomes all search and AI crawlers (`OAI-SearchBot`, `ChatGPT-User`, `Claude-SearchBot`, `Claude-User`, `PerplexityBot`, `GPTBot`, `ClaudeBot`, `Google-Extended`; see [`AGENTIC_DESIGN.md`](./AGENTIC_DESIGN.md)) and points directly to `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/sitemap.xml`:

```text
User-agent: *
Allow: /

Sitemap: https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/sitemap.xml
```

### 7.2 `dist/sitemap.xml` (All Canonical Routes)

Generated automatically from the canonical tool registry at build time so it can never drift out of sync when tools or descriptions update:

- Contains canonical `<url>` entries for:
  - `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/` (`<priority>1.0</priority>`)
  - All 17 tool routes (`https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/<tool-slug>/`, `<priority>0.9</priority>`): `merge-pdf`, `split-pdf`, `organise-pdf`, `jpg-to-pdf`, `pdf-to-jpg`, `compress-pdf`, `unlock-pdf`, `pdf-scanner`, `edit-pdf`, `sign-pdf`, `page-numbers`, `watermark-pdf`, `crop-pdf`, `rotate-pdf`, `html-to-pdf`, `redact-pdf`, `compare-pdf`.
- Uses ISO-8601 `<lastmod>` date strings and trailing-slash URLs matching each page's `<link rel="canonical">` byte-for-byte.

### 7.3 `dist/manifest.webmanifest`, `dist/.nojekyll`, Favicon & Social Card

- **Zero `CNAME` / Zero DNS Required:** OpenPDF deploys directly to `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/` with no `dist/CNAME` file, while `dist/.nojekyll` preserves hidden dot-directories (`/.well-known/**`).
- **`manifest.webmanifest`:** Rewritten at build time with base-aware paths (`start_url: "/JPG-To-PDF-Converter/"`, `scope: "/JPG-To-PDF-Converter/"`, `display: "standalone"`, `shortcuts`, `file_handlers`, and raster/vector icons) so users on iOS, Android, macOS, and Windows can install OpenPDF to their home screen / dock as an offline-capable utility app.
- **SVG Favicon & Social Preview Card:** Ships a lightweight crisp vector `favicon.svg` plus a dedicated `1200×630` social preview card (`og-openpdf.svg` in `web/public/og-openpdf.svg`) highlighting *"OpenPDF · 17 Free PDF Tools · 100% In-Browser · Zero Uploads"*.

---

## 8. Mobile-First Indexing, Core Web Vitals & Zero-Bloat Performance

Google evaluates and ranks all pages primarily through **Googlebot Smartphone** (Mobile-First Indexing) and **Core Web Vitals (LCP, INP, CLS)**. OpenPDF's client-side architecture and Mobile Safari engineering rules ([`MOBILE_UX.md`](./MOBILE_UX.md)) provide decisive structural ranking advantages over ad-heavy cloud competitors:

| Ranking Signal | Competitor Liability (PDF24 / Smallpdf / iLovePDF) | OpenPDF v3.0 Engineering Contract |
| :--- | :--- | :--- |
| **Largest Contentful Paint (LCP)** | Delayed by cookie consent modals, Google Tag Manager, ad bidding scripts, and hero carousels | **Sub-second static HTML LCP:** Pre-rendered `<h1>`, subtitle, and dropzone shell stream directly from GitHub Pages' global Fastly CDN with zero render-blocking third-party scripts or external Google Fonts fetches. |
| **Cumulative Layout Shift (CLS)** | Display ad slots pop in asynchronously, shifting dropzones under the user's cursor | **Near-`0.00` CLS:** Zero display ads, explicit intrinsic sizing on icons/cards, and `100dvh` / `100svh` viewport shells prevent sudden layout jumps. |
| **Interaction to Next Paint (INP)** | Heavy telemetry and main-thread ad scripts stall UI taps | **Off-main-thread heavy work:** `pdfjs-dist` runs inside a bundled Web Worker, and heavy tool engines (`pdf-scanner`, `redact-pdf`, `compare-pdf`, `html-to-pdf`) lazy-load on demand while UI gestures stay crisp at 60fps. |
| **Mobile Usability (Googlebot Smartphone)** | Tiny `< 16px` inputs, cramped links, or intrusive "Download our iOS App!" interstitials | **`100dvh` + `viewport-fit=cover` (pinch-zoom preserved)**, `>= 16px` mobile inputs (zero iOS focus zoom), `>= 44×44px` Apple HIG touch targets, zero horizontal overflow (`scrollWidth <= innerWidth` down to `320px`), and zero app-install interstitial banners. |
| **HTTPS, Security & Privacy Trust** | Cross-origin uploads to third-party storage buckets + tracking cookies | Served 100% over TLS on `bennyhwanggggg.github.io/JPG-To-PDF-Converter/` with **zero cookies, zero trackers, and zero external network requests** during document processing. |

---

## 9. Automated SEO & Pre-Render Verification Checklist

Every OpenPDF build and CI run ([`TESTING.md`](./TESTING.md)) validates SEO invariants automatically so no route ever ships un-indexable or misconfigured:

1. **Static Artifact Completeness (`npm run build` + `scripts/validate_ci_and_docs.py`):**
   - `dist/index.html`, `dist/404.html`, `dist/.nojekyll`, `dist/sitemap.xml`, `dist/robots.txt`, `dist/llms.txt`, `dist/llms-full.txt`, `dist/manifest.webmanifest`, `dist/favicon.svg`, and `dist/og-openpdf.svg` exist (and `dist/CNAME` does not exist).
   - All **17 `dist/<tool-slug>/index.html`** files exist on disk and return **HTTP `200 OK`** when served statically under `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/<tool-slug>/` (verified automatically by `test_built_seo_artifacts_when_dist_present` in `scripts/validate_ci_and_docs.py` whenever `web/dist/sitemap.xml` is present).
2. **Metadata Uniqueness & Canonical Integrity (Vitest / Build Check):**
   - Across all 18 static HTML files, every `<title>`, `<meta name="description">`, `<link rel="canonical">`, and `<h1>` is **non-empty and pairwise unique** (zero accidental copy-paste duplicates).
   - Every `<link rel="canonical">` and `og:url` begins with `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/` and matches its entry in `dist/sitemap.xml`.
3. **Structured Data Validity:**
   - Every `<script type="application/ld+json">` parses cleanly via `JSON.parse()` and contains both a `WebApplication` node (`offers.price === "0"`) and a `FAQPage` node with non-empty `mainEntity` Q&A items.
4. **Playwright E2E Crawl & Hydration Check (`chromium` + `webkit`):**
   - Direct cold navigation to `/<tool-slug>/` renders HTTP `200`, displays the correct pre-selected tool `<h1>`, exposes crawlable `<a href>` links in the All-Tools Hub and `<details>` FAQs, maintains zero horizontal overflow on Mobile Safari (`390×844` and `320×568`), and emits **zero external network requests**.
