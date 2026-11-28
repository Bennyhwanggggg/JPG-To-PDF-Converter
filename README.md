# JPG-To-PDF-Converter (v2.0: Multi-Format CLI + Client-Side Web Studio)

**Privacy-first, open-source Image <-> PDF conversion, merging, splitting, and page-level organization** — available both as a **100% client-side Static Web Studio** on GitHub Pages (zero server uploads) and as a **fast, non-destructive Python CLI (`imgpdf` / `jpg2pdf`)**.

- **Live Web Studio:** [https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/)
- **Privacy Guarantee:** In the Web Studio, your files **never leave your browser**. All image decoding, PDF assembly, page reordering, rotation, watermarking, and ZIP packaging execute locally in browser memory.

---

## Key Capabilities

| Capability | Static Web Studio (`web/`) | Python CLI (`imgpdf/` & `main.py`) |
| :--- | :--- | :--- |
| **Image -> PDF** | `JPG`, `PNG`, `WebP`, `GIF`, `BMP`, `TIFF`, `SVG`, `AVIF`, `ICO` -> `PDF` | `JPG`, `PNG`, `WebP`, `GIF`, `BMP`, `TIFF`, `SVG`, `AVIF`, `ICO` (+ optional `HEIC`/`HEIF`) -> `PDF` |
| **PDF -> Image** | High-DPI (`72` / `150` / `300` DPI) export to `PNG`, `JPG`, `WebP` + single-click `.zip` | High-DPI export to `PNG`, `JPG`, `WebP`, `TIFF`, `BMP`, `GIF`, `ICO`, `AVIF` + folder/ZIP |
| **Unified Organize & Merge** | Drag-and-drop (and keyboard) page grid mixing multiple PDFs + images | Lossless `merge` combining PDFs and images in exact natural/argument order |
| **Split & Extract** | Visual selection or range expressions (`1-3, 5, 8-10`) to PDF / `.zip` | `split` by page ranges, single pages, or chunks |
| **Rotate, Number & Watermark** | Live per-page `90°` rotation, `Page {n} of {total}` numbering & diagonal/center watermarks | `rotate`, `watermark`, and `page-numbers` flags/subcommands |
| **Page Layout Fidelity** | `A4`, `Letter`, `Legal`, `Fit/Original`, `Auto`/`Portrait`/`Landscape`, margins & RGBA fill | Identical aspect-preserving geometry; strictly read-only on source files |

> **Note on `HEIC` / `HEIF` Support:**  
> Because HEVC/HEIC patent codecs are only enabled natively in select browsers (such as Safari on macOS/iOS) and omitted in standard desktop Chromium/Firefox builds, **`HEIC`/`HEIF` decoding in the Web Studio is browser-dependent**. When a browser cannot decode a `.heic`/`.heif` file natively, the Web Studio displays a clear fallback message recommending either exporting as JPG/PNG or running the local Python CLI with optional `pillow-heif` (`pip install pillow-heif`).

---

## Quickstart

### 1. Use Instantly in Browser (Zero Install)

Open **[https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/)** — drop images and/or PDFs onto the workspace, arrange/rotate pages, configure page size or watermarks, and download your PDF or image ZIP locally.

### 2. Python CLI (`imgpdf` / `jpg2pdf` / `python main.py`)

Requires **Python 3.10+** (tested in CI on **Python 3.12**).

```bash
# Clone and install dependencies in a virtual environment
git clone https://github.com/Bennyhwanggggg/JPG-To-PDF-Converter.git
cd JPG-To-PDF-Converter
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

# Optional: install editable package for `imgpdf` and `jpg2pdf` console commands
pip install -e .

# Optional: enable local HEIC/HEIF support in the CLI
pip install pillow-heif
```

Common CLI workflows (invocable via `imgpdf`, `jpg2pdf`, or `python main.py`):

```bash
# Inspect available commands and flags
python main.py --help

# Convert mixed images into an A4 PDF with margins and page numbers
imgpdf img2pdf ./scans/*.jpg ./diagrams/*.png ./logo.svg -o packet.pdf --page-size a4 --margin 10

# Render PDF pages to 300 DPI PNG images
imgpdf pdf2img packet.pdf -o ./exported_pages/ --format png --dpi 300

# Merge existing PDFs and images, or split specific page ranges
imgpdf merge cover.png report.pdf appendix.pdf -o full-report.pdf
imgpdf split full-report.pdf --pages "1-3,5" -o summary.pdf
```

*(Once the CLI module PR merges, see `docs/CLI.md` for the complete flag-by-flag CLI reference.)*

### 3. Local Web Studio Development (`web/`)

Requires **Node.js 20+** (tested in CI on **Node.js 22**).

```bash
cd web
npm ci

# Start local Vite dev server
npm run dev

# Run typecheck, unit tests (Vitest), production Pages build, and Playwright E2E
npm run typecheck
npm test
VITE_BASE_PATH=/JPG-To-PDF-Converter/ npm run build
CI=true npm run test:e2e
```

*(Once the Web Studio PR merges, see `docs/WEB_STUDIO.md` for component architecture and browser testing details.)*

---

## Repository Structure

```text
JPG-To-PDF-Converter/
├── main.py                              # Python CLI entrypoint
├── imgpdf/                              # Modular Python conversion & PDF operations package
│   ├── __init__.py
│   ├── cli.py                           # CLI parser & command dispatch (`imgpdf` / `jpg2pdf`)
│   ├── image_to_pdf.py                  # Multi-format Image -> PDF layout & alpha compositing
│   ├── pdf_to_image.py                  # High-DPI PDF -> Image rendering & ZIP export
│   ├── pdf_ops.py                       # Merge, split, rotate, page numbers & watermarks
│   └── utils.py                         # Natural sorting, range parsing & path validation
├── web/                                 # 100% client-side Vite + React + TypeScript Web Studio
├── scripts/
│   └── validate_ci_and_docs.py          # Automated YAML workflow & Markdown link validator
├── docs/                                # Product, architecture & QA documentation suite
└── .github/workflows/
    ├── ci.yml                           # Multi-layer CI (docs/YAML, Python CLI, Web Studio + E2E)
    └── deploy-pages.yml                 # Automated GitHub Pages build & OIDC deployment
```

---

## Documentation Index

- **[Competitive Research (`docs/COMPETITIVE_RESEARCH.md`)](docs/COMPETITIVE_RESEARCH.md)** — Feature, privacy, and paywall analysis of iLovePDF, Smallpdf, PDF24, Sejda, Adobe Acrobat Online, PDFCandy, and CLI ecosystems (`img2pdf`, `PyMuPDF`, `pypdf`, `qpdf`).
- **[Product Requirements (`docs/PRD.md`)](docs/PRD.md)** — Personas, 9-format + PDF matrix, browser-dependent HEIC fallback policy, and core workflow specifications.
- **[System Architecture (`docs/ARCHITECTURE.md`)](docs/ARCHITECTURE.md)** — Python `imgpdf/` module design (`Pillow` + `pypdf` + `PyMuPDF`), client-side `web/` architecture (`pdf-lib` + `pdfjs-dist` + `jszip`), Mermaid data flows, memory hygiene, and GitHub Pages pipeline.
- **[Testing & QA Strategy (`docs/TESTING.md`)](docs/TESTING.md)** — 4-layer verification pyramid (`validate_ci_and_docs.py`, `pytest`, `Vitest`, `Playwright` E2E, zero-upload network assertions, and corrupt/unsupported file error handling).
- **[Changelog (`docs/CHANGELOG.md`)](docs/CHANGELOG.md)** — Evolution from the `2019-12-17` `[1.0.0]` script to `[2.0.0]`.
- **CI/CD Workflows:** [`.github/workflows/ci.yml`](.github/workflows/ci.yml) · [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml) · [`scripts/validate_ci_and_docs.py`](scripts/validate_ci_and_docs.py)
