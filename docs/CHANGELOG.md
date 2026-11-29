# Changelog

All notable changes to `JPG-To-PDF-Converter` are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
- **Eliminated Destructive Input Mutation:** Legacy v1.0 behavior deleted and overwrote original landscape `.jpg` files on disk (`os.remove` + `ROTATE_270`). All v2.0 operations are strictly read-only on input files.
- **Fixed Aspect-Ratio Distortion:** Images are scaled proportionally within page margins (`contain`) or sized to exact image dimensions (`fit`) instead of stretching every image to `210 × 297 mm`.
- **Repository Hygiene (`.gitignore`):** Added comprehensive Python, Node/Vite, Playwright, coverage, and OS ignore patterns while removing the overly broad `**.pdf` wildcard rule.

---

## [1.0.0] - 2019-12-17

### Added
- Initial repository creation (`1894d82`, `4b1ab63`, `ed46fcd`) by Mitsunari / Benny Hwang:
  - `main.py` procedural utility script using `fpdf` and `Pillow` (`PIL`) to walk `./images_to_convert`, collect `.jpg` files, rotate landscape images (`width > height`), and generate an A4 (`210 × 297 mm`) PDF.
  - `requirements.txt` listing `fpdf`, `Pillow`, and `natsort`.
  - Initial `.gitignore` for `images_to_convert/**` and `.DS_Store`.
