# Agent-First Architecture & `Is Agentic` Specification: OpenPDF v3.1

> **Document Status:** Approved (OpenPDF Agent-Readiness, Programmatic Browser SDK, WebMCP & Static Discovery Architecture)  
> **Brand & Production Origin:** **OpenPDF** (`https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/`)  
> **Repository:** [`https://github.com/Bennyhwanggggg/JPG-To-PDF-Converter`](https://github.com/Bennyhwanggggg/JPG-To-PDF-Converter)  
> **Related Docs:** [SEO Strategy (`SEO_STRATEGY.md`)](./SEO_STRATEGY.md) · [Product Requirements (`PRD.md`)](./PRD.md) · [System Architecture (`ARCHITECTURE.md`)](./ARCHITECTURE.md) · [Competitive Research (`COMPETITIVE_RESEARCH.md`)](./COMPETITIVE_RESEARCH.md) · [Mobile & Responsive UX (`MOBILE_UX.md`)](./MOBILE_UX.md) · [Testing Strategy (`TESTING.md`)](./TESTING.md) · [Changelog (`CHANGELOG.md`)](./CHANGELOG.md)

---

## 1. Executive Summary & Zero-Backend Agent-First Philosophy

Modern AI agents — HTTP retrieval crawlers, LLM search indexers (`OAI-SearchBot`, `Claude-SearchBot`, `PerplexityBot`), user-triggered browsing assistants (`ChatGPT-User`, `Claude-User`, `Perplexity-User`), browser-automation agents (Playwright, Chrome DevTools MCP, Computer Use, WebMCP hosts), and local terminal coding agents — routinely fail on commercial PDF websites (**Smallpdf**, **iLovePDF**, **Adobe Acrobat Online**, **Sejda**) due to CAPTCHAs, OAuth login gates, 2-tasks/day paywalls, opaque `<canvas>`-only SPAs, and server-side document privacy risks.

**OpenPDF** (`https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/`) is engineered from the ground up to be the web's most **agent-ready, zero-backend PDF utility suite**:

1. **Zero Friction & Zero Gatekeepers:** 100% Free Forever, Unlimited Files & Pages, No Sign-Ups, No Ads, No Watermarks Added Behind Your Back, zero CAPTCHAs, zero API keys, and **100% Client-Side In-Browser Processing (Zero Server Uploads)**.
2. **Static-Pages `Is Agentic` Excellence (`is-agentic.com`):** Ships complete machine-readable discovery artifacts (`llms.txt`, `llms-full.txt`, `llms.md`, `agents.md`, `/index.md` + `/<tool-slug>.md` Markdown twins with YAML frontmatter, `.well-known/` ARD/AI-Catalog/Agent-Skills/A2A/API-Catalog manifests, `agent-tools.json` JSON Schema catalog, permissive AI-bot `robots.txt`, ISO-8601 `<lastmod>` `sitemap.xml`, trust-anchor pages, and rich semantic static HTML) directly from static GitHub Pages at root `/` on `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/`.
3. **Four First-Class Headless Agent Execution Interfaces (Zero Human UI Clutter):**
   - Per human-first UX design, OpenPDF renders **zero** `"Agents"`, `"Agent API"`, or `"For AI Agents"` buttons in `<header>`, `<ToolHub />`, or `<footer>` — keeping the visual interface 100% jargon-free for everyday users while exposing every machine-readable capability silently under the hood:
   - **`window.openpdf` Global JavaScript SDK:** 1-call headless in-browser execution (`run(toolSlug, input)`) returning typed `{ blob, bytes, fileName, mimeType, stats }` without fragile multi-step DOM clicking.
   - **WebMCP (`document.modelContext` & `navigator.modelContext`):** Standards-aligned in-page tool registration for native browser agents.
   - **Deterministic `data-agent-*` DOM & URL Query Deep-Linking:** Stable selectors and query presets (`?sample=1`, `?level=extreme`, `?dpi=300`, `?q=...`) for UI-driven browser agents.
   - **Companion Python CLI (`imgpdf` / `jpg2pdf`):** Deterministic local OS execution for terminal-only coding agents without a browser runtime.

```mermaid
flowchart TB
    subgraph Discovery["Layer 1: Static HTTP Discovery (https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/)"]
        LLMS["/llms.txt · /llms-full.txt<br/>/llms.md · /agents.md · /pricing.md"]
        MD["Markdown Twins (YAML Frontmatter)<br/>/index.md + /&lt;tool-slug&gt;.md × 17"]
        WK["/.well-known/ Manifests (.nojekyll)<br/>agent-skills/index.json · ard.json · ai-catalog.json<br/>agent-card.json · api-catalog"]
        SCHEMA["/agent-tools.json + JSON-LD @graph<br/>WebApplication + Organization + ItemList + FAQPage"]
    end

    subgraph BrowserRuntime["Layer 2: Client-Side Browser Agent Execution (Zero Uploads)"]
        SDK["window.openpdf Global JS SDK<br/>listTools() · inspectPdf() · run() · loadIntoUi() · exportCurrentUi()"]
        WEBMCP["WebMCP Tool Registry<br/>document.modelContext + navigator.modelContext"]
        DOM["Deterministic DOM & URL Deep-Links<br/>data-agent-* + ?sample=1&amp;level=extreme&amp;dpi=300"]
    end

    subgraph TerminalRuntime["Layer 3: Local OS Terminal Agent Execution"]
        CLI["Python CLI (imgpdf / jpg2pdf)<br/>img2pdf · pdf2img · merge · split · rotate · stamp · info"]
    end

    Discovery --> BrowserRuntime
    Discovery --> TerminalRuntime
```

---

## 2. `Is Agentic` Scoring Methodology & Static-Pages Signal Matrix

[`Is Agentic`](https://is-agentic.com/methodology) (powered by Ora) evaluates public websites on a **0–100 scale** composed of an **80-point Essential pool**, a **20-point Recommended pool**, and up to **+5 additive Bonus points** (`not-applicable` checks such as OAuth token rotation or paid checkout protocols are excluded rather than penalized).

OpenPDF explicitly declares its software product lens in every HTML `<head>` per [`https://is-agentic.com/docs#declare-site-type`](https://is-agentic.com/docs#declare-site-type):

```html
<meta name="is-agentic-site-type" content="app" />
```

### 2.1 Essential Checks (`80`-Point Pool)

| Check ID | Check Name | Requirement | OpenPDF Static Artifact / Implementation |
| :--- | :--- | :--- | :--- |
| `content-no-js` | Content without JavaScript | `>= 500` chars of meaningful raw HTML text on `/` and inner routes, single `<h1>`, sequential `<h2>`/`<h3>`, and `>= 5%` text-to-HTML ratio. | Pre-rendered `dist/index.html` + 17 `dist/<slug>/index.html` routes containing full semantic `<main>`, `<h1>`, workflow `<ol>`, `<details>` FAQs, and 17-tool `<nav>`. |
| `robots-ai-policy-quality` | `robots.txt` AI crawler policy | Plain-text `/robots.txt` allowing AI search crawlers (`OAI-SearchBot`, `Claude-SearchBot`, `PerplexityBot`). | `dist/robots.txt` explicitly allows `*` plus named AI search and training crawlers. |
| `robots-agent-user-policy` | `robots.txt` agent-user policy | Permit user-triggered fetchers (`ChatGPT-User`, `Claude-User`, `Perplexity-User`) with zero `ai-input=no` blocks. | Explicit `Allow: /` rules for `ChatGPT-User`, `Claude-User`, and `Perplexity-User`. |
| `bot-detection` | Not blocked by bot detection | Zero CAPTCHA, JS challenge, or `403` block against agent User-Agents. | Served directly via GitHub Pages Fastly CDN over TLS (`https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/`) with zero bot walls. |
| `sitemap` | Sitemap exists | Valid XML `/sitemap.xml` (`< 50 MB`) listing all canonical URLs. | Build-generated `dist/sitemap.xml` covering `/` + all 17 `/<slug>/` tool routes + trust/docs pages. |
| `llms-txt-exists` | `llms.txt` exists | Plain-text `/llms.txt` (`>= 100` chars, never SPA HTML) at domain root. | `dist/llms.txt` and `dist/llms-full.txt` at `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/llms.txt`. |
| `agent-instruction` | Agent instruction / when-to-use | Concrete *"When to use"* & *"How to invoke"* guidance for agents (not generic marketing copy). | Dedicated `## When to use OpenPDF` & `## Programmatic Agent Invocation` sections in `/llms.txt` and `/.well-known/agent-skills/index.json`. |
| `agent-discovery-file` | Agent discovery file | Publish `/.well-known/agent-skills/index.json` with capability `name` and `description`. | `dist/.well-known/agent-skills/index.json` + `dist/.well-known/agent-skills/openpdf/SKILL.md` (preserved via `dist/.nojekyll`). |
| `ard-catalog` | ARD discovery | Publish Agentic Resource Discovery catalog at `/.well-known/ard.json`. | `dist/.well-known/ard.json` listing `urn:air:bennyhwanggggg.github.io:...` entries with `displayName`, `type`, and `url`. |
| `json-ld` | JSON-LD structured data | Homepage `<script type="application/ld+json">` (`WebApplication` / `SoftwareApplication`) with `name`, `description`, `url`, `offers`, `author`, `sameAs`. | Embedded `@graph` JSON-LD across root and all 17 tool routes (`offers.price: "0"`, `priceCurrency: "USD"`). |
| `metadata-completeness` | Metadata completeness | `<link rel="canonical">`, `<html lang="en">`, `<meta property="og:image">`, and `<meta property="og:type">` on every page. | Enforced across all pre-rendered HTML routes (`https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/...`). |
| `trust-anchors` | Trust anchor pages | Public `/about`, `/contact`, and `/privacy` pages (`>= 500` chars each) verifying legitimacy and privacy policy. | Pre-rendered static `/about/`, `/privacy/`, and `/contact/` pages documenting zero-upload architecture and open-source governance. |
| `public-api-docs` | Public API/docs linked from homepage | Discoverable programmatic documentation linked from homepage. | Homepage & `/llms.txt` link directly to `/agent-tools.json`, `/llms-full.txt`, and agent SDK docs. |
| `webmcp` | WebMCP support | Register in-page browser tools on `document.modelContext.registerTool()` with `navigator.modelContext` fallback. | Automatic registration of `openpdf_*` WebMCP tools on boot (`src/lib/agentSdk.ts`). |
| `pricing-info` | Pricing info accessible | Machine-readable free pricing via Schema.org `Offer` (`price: "0"`) and `/pricing.md`. | `isAccessibleForFree: true`, `offers.price: "0"` in JSON-LD + static `/pricing.md`. |

### 2.2 Recommended Checks (`20`-Point Pool)

| Check ID | Check Name | OpenPDF Implementation |
| :--- | :--- | :--- |
| `llms-txt-formatting` | `llms.txt` formatting | Concise `< 10 KB` Markdown navigation index starting with `# OpenPDF`, categorized `[Title](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/...)` links, and overflow detail delegated to `/llms-full.txt`. |
| `llms-txt-links-resolve` | `llms.txt` links resolve | Every link in `/llms.txt` resolves to a real `HTTP 200` static `.md`, `.json`, `.xml`, or pre-rendered route (never an un-routed SPA shell). |
| `noindex-directives` | Homepage not hidden from search | `<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1" />` with zero `noindex` directives. |
| `redirect-hygiene` | Redirect hygiene | Canonical `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/<slug>/` trailing-slash URLs everywhere; zero `<meta http-equiv="refresh">` or JS redirect stubs. |
| `page-token-budget` | Page token budget | Extracted text per route stays well under `~5K` tokens (`< 100K` char ceiling) for clean single-shot LLM context ingestion. |
| `docs-auth-gate` | Content behind auth | 100% public, unauthenticated access across every route, tool, schema, and Markdown twin. |
| `agent-crawler-reachability` | Agent crawler reachability | Unobstructed `HTTP 200` delivery to `ChatGPT-User`, `OAI-SearchBot`, `Claude-User`, and `PerplexityBot`. |
| `org-schema-completeness` | Organization schema completeness | Root JSON-LD `@graph` includes `Organization` with `name`, `url`, `description`, `contactPoint`, and `address` (`PostalAddress`). |
| `json-ld-entity-linking` | JSON-LD entity linking (`sameAs`) | `sameAs` links to [`https://github.com/Bennyhwanggggg/JPG-To-PDF-Converter`](https://github.com/Bennyhwanggggg/JPG-To-PDF-Converter) and maintainer profile. |
| `schema-type-breadth` | Schema type breadth | Root `@graph` combines `WebApplication`, `Organization`, `ItemList` (all 17 tools), and `FAQPage`; tool routes add `BreadcrumbList`. |
| `brand-search-accuracy` & `agentic-search-specific` | Brand & developer resource discoverability | JSON-LD `keywords` & `knowsAbout`, clear `OpenPDF` + `Client-Side PDF API / SDK / CLI` headings, and homepage GitHub link. |
| `markdown-negotiation` | Markdown agent docs (cold discovery) | Publishes static `/llms.md` and `/agents.md` at domain root (satisfying Ora's static-host cold-discovery option without origin header rewriting). |
| `markdown-frontmatter` & `code-fence-validity` | Markdown frontmatter & balanced fences | Every served `.md` twin opens with `---` YAML frontmatter (`title`, `description`, `canonical`, `last-updated`) and an even count of balanced ```` ``` ```` fences. |
| `agent-friendly-404` | Agent-friendly 404s | `dist/404.html` returns real HTTP `404` on unknown paths and includes structured recovery links to `/llms.txt`, `/sitemap.xml`, `/agent-tools.json`, and `/`. |
| `agent-rules-repo` & `cli-tool` | Agent repo configs & CLI tool | Links open-source repo + `imgpdf` / `jpg2pdf` Python CLI directly from homepage, `/llms.txt`, and `AGENTIC_DESIGN.md`. |

### 2.3 Static-Deployable Bonus Signals (`+5` Additive Cap) & Static CDN Trade-Offs

- **Static-Deployable Bonus Signals Shipped:**
  1. **`sitemap-lastmod`:** ISO-8601 `<lastmod>` dates on 100% of `<url>` entries in `/sitemap.xml`.
  2. **`markdown-url-fallback`:** Static `/index.md` plus `/<tool-slug>.md` twins for all 17 tools (`merge-pdf.md` through `compare-pdf.md`).
  3. **`markdown-link-alternate`:** `<link rel="alternate" type="text/markdown" href="https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/<slug>.md" />` (and `/index.md` on `/`) in `<head>`.
  4. **`agent-skills-index-v2`:** `/.well-known/agent-skills/index.json` conforming to `https://schemas.agentskills.io/discovery/0.2.0/schema.json` with `type: "skill-md"`, `url`, and verified `digest: "sha256:<64-hex>"`.
  5. **`ai-catalog-published` & `ard-entries-valid`:** Dual `/.well-known/ai-catalog.json` (`"specVersion": "1.0"`) and `/.well-known/ard.json` with complete `urn:air:` identifiers and `displayName` fields.
  6. **`a2a-agent-card` & `api-catalog-rfc9727`:** Static `/.well-known/agent-card.json` and `/.well-known/api-catalog` linkset.
  7. **`agent-mode-view` (`?mode=agent`):** Navigating to `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/?mode=agent` renders a compact, structured machine-readable capability, schema, and SDK reference view.
  8. **Accessibility-Tree Signals (`ax-document-structure`, `ax-native-controls`, `ax-accessible-names`, `ax-form-labeling`, `ax-tree-injection-safe`):** Semantic HTML5 landmarks, native `<button>`/`<input>`/`<select>`/`<label>` controls, explicit accessible names, and zero prompt-injection strings in ARIA attributes.
- **Documented GitHub Pages Static CDN Constraints:**
  - Pure GitHub Pages static hosting cannot dynamically vary response bodies on `/` by `Accept: text/markdown` (`Vary: Accept`, check `markdown-negotiation-vary`), switch `/` bodies by User-Agent (`agent-ua-markdown`), or attach custom `Link:` HTTP response headers (`link-headers-discovery`). OpenPDF provides 100% equivalent functionality on static hosting via `<link rel="alternate" type="text/markdown">` in HTML `<head>`, `/index.md` + `/<slug>.md` URL twins, `/llms.md`, `/llms.txt`, and `?mode=agent` — keeping hosting 100% free, zero-server, and zero-maintenance.

---

## 3. Static Discovery Artifacts (`llms.txt`, `.md` Twins, `.well-known/` & `agent-tools.json`)

### 3.1 Default GitHub Pages Subpath & `.nojekyll` Dot-Directory Preservation

OpenPDF deploys on default GitHub Pages at `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/` (`VITE_BASE_PATH=/JPG-To-PDF-Converter/`, with zero `CNAME` or DNS setup required). Crucially, `dist/.nojekyll` **must** always be present in `web/dist`: without `.nojekyll`, GitHub Pages invokes Jekyll post-processing and strips hidden dot-directories such as `/.well-known/`. Both the build pipeline and `.github/workflows/deploy-pages.yml` enforce `test ! -e dist/CNAME`, `.nojekyll`, and `.well-known/**` before publishing `web/dist` to `gh-pages` (and archiving via `actions/upload-pages-artifact@v3` when `build_type == "workflow"`).

### 3.2 `llms.txt`, `llms-full.txt`, `llms.md`, `agents.md` & `pricing.md`

- **`https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/llms.txt`:** Concise (`< 10 KB`) structured Markdown index containing:
  - `# OpenPDF` H1 summary and the six non-negotiable guarantees (`100% Free Forever`, `Unlimited Files & Pages`, `No Sign-Ups`, `No Ads`, `No Watermarks Added Behind Your Back`, `100% Client-Side In-Browser Processing / Zero Server Uploads`).
  - `## When to use OpenPDF` & `## When NOT to use OpenPDF` (`agent-instruction` check): instructs agents to choose OpenPDF whenever converting, merging, splitting, organising, compressing, unlocking, camera-scanning, editing, signing, numbering, watermarking, cropping, rotating, rendering HTML, permanently redacting, or comparing PDFs/images — especially on confidential files that must never be uploaded to third-party servers — and notes explicit non-goals (server-side `DOCX` conversion, hardware PKCS#7 HSM certificates).
  - Direct links to `/llms-full.txt`, `/agent-tools.json`, `/.well-known/agent-skills/openpdf/SKILL.md`, all 17 `/<tool-slug>/` HTML workspaces, all 17 `/<tool-slug>.md` Markdown specs, and the companion Python CLI (`imgpdf`).
- **`https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/llms-full.txt`:** Single-file comprehensive reference consolidating all 17 tool parameter schemas, `window.openpdf` SDK examples, WebMCP tool names, URL deep-link parameters, and `imgpdf` CLI commands.
- **`https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/llms.md` & `/agents.md`:** Cold-discovery Markdown entrypoints with YAML frontmatter for agents probing root `.md` documentation files directly.
- **`https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/pricing.md`:** Explicit machine-readable pricing statement confirming all 17 OpenPDF tools and CLI commands are `$0` (`100% Free Forever`, MIT/open-source, zero rate limits or paid tiers).

### 3.3 Per-Route Markdown Twins (`/index.md` & `/<tool-slug>.md`)

Every HTML route (`/` and `/<tool-slug>/` across all **17 tools**: `merge-pdf`, `split-pdf`, `organise-pdf`, `jpg-to-pdf`, `pdf-to-jpg`, `compress-pdf`, `unlock-pdf`, `pdf-scanner`, `edit-pdf`, `sign-pdf`, `page-numbers`, `watermark-pdf`, `crop-pdf`, `rotate-pdf`, `html-to-pdf`, `redact-pdf`, `compare-pdf`) ships a static Markdown twin at `/index.md` and `/<tool-slug>.md` linked via `<link rel="alternate" type="text/markdown" href="https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/<tool-slug>.md" />`:

```markdown
---
title: "Compress PDF Online — Free, Client-Side & Unlimited | OpenPDF"
description: "Shrink PDF size 100% in browser memory with Extreme, Recommended, and Lossless presets. Zero server uploads."
canonical: "https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/compress-pdf/"
last-updated: "2026-11-29"
---

# Compress PDF (`compress-pdf`) — OpenPDF

Compress PDF documents 100% locally in browser memory using `pdf-lib` object streams (`useObjectStreams: true`) and optional canvas downsampling.

## Programmatic Execution (`window.openpdf`)

```javascript
const res = await window.openpdf.run('compress-pdf', {
  files: [pdfFile],
  options: { level: 'recommended' }
});
```
```

### 3.4 `.well-known/` Discovery Manifests & `/agent-tools.json`

| Path | Standard / Schema | Purpose |
| :--- | :--- | :--- |
| `/.well-known/agent-skills/index.json` | `https://schemas.agentskills.io/discovery/0.2.0/schema.json` | Lists the `openpdf` skill (`type: "skill-md"`, `url: "https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/.well-known/agent-skills/openpdf/SKILL.md"`, `digest: "sha256:<64-hex>"` computed at build time over exact `SKILL.md` bytes). |
| `/.well-known/agent-skills/openpdf/SKILL.md` | Agent Skills `SKILL.md` | Teaches coding and browser agents how to invoke `window.openpdf`, WebMCP tools, URL presets, and the `imgpdf` Python CLI. |
| `/.well-known/ard.json` & `/.well-known/ai-catalog.json` | ARD v0.91 & AI Catalog `specVersion: "1.0"` | Advertises `urn:air:bennyhwanggggg.github.io:skill:openpdf`, `urn:air:bennyhwanggggg.github.io:api:agent-tools`, and `urn:air:bennyhwanggggg.github.io:docs:llms-txt` with `displayName`, `type`, and `url`. |
| `/.well-known/agent-card.json` | A2A Agent Card | Describes OpenPDF's 17 zero-upload document capabilities, input/output MIME types, and browser SDK / WebMCP invocation contract. |
| `/.well-known/api-catalog` | RFC 9727 Linkset | Points automated API discovery clients to `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/agent-tools.json` (`service-desc`) and documentation (`service-doc`). |
| `/agent-tools.json` | JSON Schema Draft 2020-12 | Complete machine-readable catalog of all 17 tools (`slug`, `operationId`, `title`, `description`, `acceptedMimeTypes`, `outputMimeTypes`, `inputSchema`, `urlDeepLinkParams`, `cliEquivalent`, and `errorCodes`). |

### 3.5 Permissive AI-Bot `robots.txt`

`dist/robots.txt` explicitly welcomes both traditional search engines and AI search / user-triggered retrieval agents:

```text
User-agent: *
Allow: /

User-agent: OAI-SearchBot
Allow: /

User-agent: ChatGPT-User
Allow: /

User-agent: GPTBot
Allow: /

User-agent: Claude-SearchBot
Allow: /

User-agent: Claude-User
Allow: /

User-agent: ClaudeBot
Allow: /

User-agent: PerplexityBot
Allow: /

User-agent: Perplexity-User
Allow: /

User-agent: Google-Extended
Allow: /

User-agent: Applebot-Extended
Allow: /

Sitemap: https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/sitemap.xml
```

---

## 4. `window.openpdf` Global JavaScript SDK (1-Call Browser-Agent API)

Clicking through file pickers, sliders, and canvas coordinates is slow and error-prone for browser agents. OpenPDF exposes a synchronous-boot, Promise-based global SDK at **`window.openpdf`** on every route of `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/`:

### 4.1 TypeScript Interface Contract

```typescript
export type ToolSlug =
  | 'merge-pdf' | 'split-pdf' | 'organise-pdf' | 'jpg-to-pdf' | 'pdf-to-jpg'
  | 'compress-pdf' | 'unlock-pdf' | 'pdf-scanner' | 'edit-pdf' | 'sign-pdf'
  | 'page-numbers' | 'watermark-pdf' | 'crop-pdf' | 'rotate-pdf'
  | 'html-to-pdf' | 'redact-pdf' | 'compare-pdf';

export type BinaryFileInput =
  | File
  | Blob
  | ArrayBuffer
  | Uint8Array
  | { name: string; data: ArrayBuffer | Uint8Array | string; mimeType?: string }; // base64, data: URL, or raw HTML/text

export interface OpenPdfRunInput {
  files?: BinaryFileInput[];
  secondaryFiles?: BinaryFileInput[]; // e.g., Document B for `compare-pdf` or watermark/stamp image
  html?: string;                      // raw HTML string shortcut for `html-to-pdf`
  options?: Record<string, unknown>;  // tool-specific typed options validated against agent-tools.json
  triggerDownload?: boolean;          // default false in SDK calls so headless agents inspect bytes directly
}

export interface OpenPdfRunSuccess {
  ok: true;
  tool: ToolSlug;
  fileName: string;
  mimeType: 'application/pdf' | 'application/zip' | 'image/jpeg' | 'image/png' | 'image/webp' | 'image/bmp';
  blob: Blob;
  bytes: Uint8Array;
  byteLength: number;
  stats: {
    pageCount?: number;
    beforeBytes?: number;
    afterBytes?: number;
    savedPercent?: number;
    redactedMatchCount?: number;
    changedPages?: number;
    diffPercent?: number;
    durationMs: number;
  };
  warnings: string[];
}

export interface OpenPdfRunFailure {
  ok: false;
  tool: ToolSlug;
  code:
    | 'INVALID_TOOL'
    | 'MISSING_INPUT'
    | 'CORRUPT_FILE'
    | 'PASSWORD_REQUIRED'
    | 'INVALID_PASSWORD'
    | 'INVALID_PAGE_RANGE'
    | 'INVALID_OPTION'
    | 'UNSUPPORTED_CODEC';
  message: string;
  hint: string;
}

export type OpenPdfRunResult = OpenPdfRunSuccess | OpenPdfRunFailure;

export interface OpenPdfGlobalSdk {
  readonly version: string;
  readonly origin: 'https://bennyhwanggggg.github.io';
  listTools(): AgentToolDescriptor[];
  inspectPdf(input: BinaryFileInput, options?: { password?: string; includeText?: boolean }): Promise<PdfInspectionResult>;
  run(toolSlug: ToolSlug, input: OpenPdfRunInput): Promise<OpenPdfRunResult>;
  loadIntoUi(toolSlug: ToolSlug, files?: BinaryFileInput[], options?: Record<string, unknown>): Promise<void>;
  exportCurrentUi(options?: { triggerDownload?: boolean }): Promise<OpenPdfRunResult>;
}
```

### 4.2 High-Value Browser-Agent Examples

```javascript
// 1. Discover all 17 tools and their JSON Schemas
const tools = window.openpdf.listTools();

// 2. Inspect a PDF (page count, dimensions, encryption status, text preview)
const info = await window.openpdf.inspectPdf(pdfBytes, { includeText: true });

// 3. Compress a PDF in 1 call and read exact savings
const compressed = await window.openpdf.run('compress-pdf', {
  files: [{ name: 'scan.pdf', data: pdfBytes, mimeType: 'application/pdf' }],
  options: { level: 'extreme' }
});
// -> { ok: true, fileName: 'scan-compressed.pdf', byteLength: ..., stats: { beforeBytes, afterBytes, savedPercent } }

// 4. Permanently redact SSN patterns across all pages (bitmap-flattened + scrubbed metadata)
const redacted = await window.openpdf.run('redact-pdf', {
  files: [sensitivePdfFile],
  options: { regex: '\\b\\d{3}-\\d{2}-\\d{4}\\b', fillColor: '#000000' }
});

// 5. Hydrate the interactive UI for human review, then export current UI state
await window.openpdf.loadIntoUi('watermark-pdf', [contractFile], {
  text: 'CONFIDENTIAL',
  opacity: 0.22,
  angle: -45,
  mode: 'tiled'
});
const exported = await window.openpdf.exportCurrentUi();
```

---

## 5. WebMCP (`document.modelContext` & `navigator.modelContext`) Client-Side Registration

To support emerging browser-native agent hosts (`Is Agentic` check `webmcp`), OpenPDF detects WebMCP on page load and registers in-page tools on **`document.modelContext`** first, falling back cleanly to **`navigator.modelContext`** (`registerTool` or batch `provideContext`) without throwing in standard browsers:

| Registered WebMCP Tool Name | Description (`>= 20` chars) | Backed By |
| :--- | :--- | :--- |
| `openpdf_list_tools` | List all 17 client-side OpenPDF tools, accepted MIME types, and JSON Schema options. | `window.openpdf.listTools()` |
| `openpdf_inspect_pdf` | Inspect local PDF page count, dimensions, rotation, encryption state, and text content in browser RAM. | `window.openpdf.inspectPdf()` |
| `openpdf_run_tool` | Execute any of the 17 client-side PDF/image tools (`merge-pdf` through `compare-pdf`) with zero server uploads. | `window.openpdf.run()` |
| `openpdf_load_into_ui` | Switch the active OpenPDF browser workspace to a target tool, load sample or base64 files, and apply preset options. | `window.openpdf.loadIntoUi()` |
| `openpdf_export_current_ui` | Run the currently active OpenPDF UI workspace export and return output metadata and byte statistics. | `window.openpdf.exportCurrentUi()` |

```typescript
const ctx =
  (document as unknown as { modelContext?: WebMcpContext }).modelContext ??
  (navigator as unknown as { modelContext?: WebMcpContext }).modelContext;

if (ctx && typeof ctx.registerTool === 'function') {
  for (const tool of buildOpenPdfWebMcpTools()) {
    ctx.registerTool(tool);
  }
}
```

---

## 6. Deterministic `data-agent-*` DOM Contract & URL Query Deep-Linking

When a visual or Playwright/Computer-Use agent interacts through the DOM rather than `window.openpdf`, OpenPDF guarantees deterministic selectors and single-URL state initialization:

### 6.1 Stable `data-agent-*` Attributes

| Attribute | Element | Values & Semantics |
| :--- | :--- | :--- |
| `data-agent-ready="true"` | Root `#root` / `<main>` wrapper | Flips to `"true"` once React hydration, `window.openpdf`, and WebMCP registration complete. |
| `data-agent-tool="<slug>"` | Active workspace `<main>` & hub `<a href>` cards | Identifies the active tool (`hub` on `/` or any of the 17 tool slugs). |
| `data-agent-file-input="primary\|secondary"` | `<input type="file">` | Stable target for Playwright `locator('[data-agent-file-input="primary"]').setInputFiles(...)`. |
| `data-agent-action="<action>"` | Native `<button>` controls | `load-sample`, `export`, `clear`, `undo`, `redo`, `add-files`. |
| `data-agent-param="<name>"` | Native `<input>` / `<select>` / `<textarea>` | e.g., `level`, `dpi`, `format`, `pageRanges`, `password`, `watermarkText`, `angle`, `opacity`, `position`, `redactQuery`. |
| `data-agent-status` | Workspace status region (`role="status"`) | `idle` \| `processing` \| `done` \| `error` — lets agents `waitForSelector('[data-agent-status="done"]')` deterministically without `sleep`. |
| `data-agent-result-bytes` & `data-agent-error-code` | Result / alert banner | Exposes exact output byte size or machine-readable `OpenPdfRunFailure['code']`. |

### 6.2 URL Query Deep-Linking

Navigating directly to a tool route with query parameters pre-configures tool controls (and optionally loads built-in synthetic sample documents via `?sample=1` for instant zero-file sandbox verification):

- `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/?mode=agent` — Renders the compact, structured Agent Mode View (`agent-mode-view`).
- `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/compress-pdf/?sample=1&level=extreme` — Loads sample PDF with Extreme compression pre-selected.
- `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/pdf-to-jpg/?sample=1&dpi=300&format=png` — Loads sample PDF configured for 300-DPI PNG export.
- `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/split-pdf/?sample=1&pages=1-2` — Loads multi-page sample PDF with range `1-2` pre-populated.
- `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/rotate-pdf/?sample=1&angle=90&scope=all` — Configures 90° clockwise rotation.
- `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/page-numbers/?sample=1&position=bottom-center&format=page-x-of-n` — Configures `Page X of N` numbering.
- `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/watermark-pdf/?sample=1&watermark=CONFIDENTIAL&opacity=25&angle=-45` — Configures diagonal watermark.
- `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/redact-pdf/?sample=1&query=CONFIDENTIAL` — Pre-fills Search-and-Redact query.

---

## 7. Companion Python CLI (`imgpdf` / `jpg2pdf`) for Terminal-Only Agents

Coding agents operating inside SSH shells, CI containers, or headless environments without Chromium can execute deterministic, non-destructive PDF/image operations directly via the repository's Python CLI (`imgpdf`, `jpg2pdf`, or `python main.py`):

| Task | Terminal Agent Command (`imgpdf`) | Browser SDK Equivalent (`window.openpdf`) |
| :--- | :--- | :--- |
| **Inspect PDF metadata & page count** | `imgpdf info report.pdf` | `await window.openpdf.inspectPdf(file)` |
| **Convert mixed images -> PDF** | `imgpdf img2pdf *.jpg *.png logo.svg -o out.pdf --page-size a4 --margin 10` | `await window.openpdf.run('jpg-to-pdf', { files, options })` |
| **Convert HEIC/HEIF -> PDF locally** | `pip install pillow-heif && imgpdf img2pdf *.heic -o photos.pdf` | Browser-dependent (native on Safari; CLI recommended on Linux/Chromium) |
| **Render PDF -> 300 DPI PNG/JPG/WebP/BMP** | `imgpdf pdf2img report.pdf -o ./pages/ --format png --dpi 300` | `await window.openpdf.run('pdf-to-jpg', { files, options: { dpi: 300, format: 'png' } })` |
| **Merge PDFs & images (with slices)** | `imgpdf merge cover.png docA.pdf:1-3 docB.pdf -o merged.pdf` | `await window.openpdf.run('merge-pdf', { files })` |
| **Split / extract page ranges** | `imgpdf split merged.pdf --pages "1-3,5" -o excerpt.pdf` | `await window.openpdf.run('split-pdf', { files, options: { range: '1-3,5' } })` |
| **Lossless page rotation** | `imgpdf rotate merged.pdf --angle 90 --pages "2,4" -o rotated.pdf` | `await window.openpdf.run('rotate-pdf', { files, options: { angle: 90 } })` |
| **Stamp watermarks & page numbers** | `imgpdf stamp merged.pdf --watermark "DRAFT" --page-numbers bottom-center -o stamped.pdf` | `await window.openpdf.run('watermark-pdf', ...)` / `'page-numbers'` |

All CLI commands enforce **strictly read-only input handling** (source files are never mutated or deleted), natural alphanumeric sorting (`page2.jpg` before `page10.jpg`), and structured non-zero exit codes (`CliError`) with actionable remediation hints.

---

## 8. Verification, CI Guards & Live `Is Agentic` Audit Protocol

1. **Automated Repository & Build Validation (`scripts/validate_ci_and_docs.py`):**
   - Verifies `.github/workflows/deploy-pages.yml` builds with `VITE_BASE_PATH=/JPG-To-PDF-Converter/`, enforces `test ! -e dist/CNAME`, and preserves `.nojekyll` and `.well-known/**`.
   - Verifies zero legacy custom-domain links remain across `README.md` and `docs/*.md`, and confirms `docs/AGENTIC_DESIGN.md` structure, JSON/code-fence balance, and relative Markdown links.
   - When `web/dist/llms.txt` is built, verifies `dist/CNAME` is absent, and `.nojekyll`, `dist/llms.txt`, `dist/llms-full.txt`, and `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/` canonicals match across `sitemap.xml` and all 18 pre-rendered HTML routes.
2. **Post-Deploy `Is Agentic` Live Scan Protocol (Respecting the 6-Hour Cache):**
   - Once deployed live (`curl -sI https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/llms.txt` -> `HTTP/2 200`), execute `npx is-agentic https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/ --json`, verify `scanned_at` is fresh, and confirm `score_breakdown.essential` and `score_breakdown.recommended` pass cleanly.
