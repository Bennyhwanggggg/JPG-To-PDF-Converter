# `imgpdf` CLI Architecture & Reference

> **Companion Live Web App:** [https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/) (17 100%-client-side PDF & image tools — zero server uploads, offline PWA)  
> **Related Docs:** [README](../README.md) · [Agent Guide (`AGENTS.md`)](../AGENTS.md) · [Web Studio (`WEB_STUDIO.md`)](./WEB_STUDIO.md) · [Offline PWA (`PWA_OFFLINE.md`)](./PWA_OFFLINE.md) · [Agent-First Design (`AGENTIC_DESIGN.md`)](./AGENTIC_DESIGN.md) · [SEO Strategy (`SEO_STRATEGY.md`)](./SEO_STRATEGY.md) · [Mobile UX (`MOBILE_UX.md`)](./MOBILE_UX.md) · [Architecture (`ARCHITECTURE.md`)](./ARCHITECTURE.md) · [Testing (`TESTING.md`)](./TESTING.md) · [Changelog (`CHANGELOG.md`)](./CHANGELOG.md)

`imgpdf` (invocable via `imgpdf`, `jpg2pdf`, `python -m imgpdf`, or `python main.py`) is a cross-platform, 100% local Python toolkit for multi-format `Image <-> PDF` conversion and structural PDF manipulation, complementing the browser-based **OpenPDF Web Studio** at [https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/). Every dependency (`Pillow`, `pypdf`, `PyMuPDF`, `pillow-heif`) installs from prebuilt binary wheels with zero OS-level packages required.

---

## 1. Package Architecture

```text
main.py                  # Direct CLI entrypoint with PEP 723 `# /// script` metadata (`uv run main.py`)
pyproject.toml           # Package metadata, `imgpdf` + `jpg2pdf` console scripts, `[dev]` extras
requirements.txt         # Pure-wheel runtime + dev dependencies (`Pillow`, `pypdf`, `pymupdf<2`, `pillow-heif`, `pytest`, `pyyaml`)
imgpdf/
├── __init__.py          # PEP 562 lazy public Python API & exception exports
├── __main__.py          # `python -m imgpdf` runner
├── cli.py               # Pure-stdlib `argparse` CLI parser, deferred subcommand imports & exit codes
├── formats.py           # Extension registry, HEIF/AVIF opener registration, SVG/PDF detection
├── image_to_pdf.py      # Multi-format Image/SVG -> PDF layout, color normalization, EXIF handling
├── pdf_to_image.py      # High-DPI PDF -> multi-format raster rendering via PyMuPDF
├── pdf_ops.py           # Mixed PDF+Image `merge`, `split`, `rotate`, and `info` inspection
└── utils.py             # `CliError` hierarchy, bounds validators, margin/color/page-range parsers
```

### Zero-Setup Execution, PEP 723 Metadata & Dev Dependencies

- **Single-Command `uv run` (`PEP 723`):** `main.py` embeds standards-compliant PEP 723 `# /// script` metadata (`requires-python = ">=3.10"` and exact runtime dependencies matching `pyproject.toml`), allowing anyone with `uv` installed to run `uv run main.py <subcommand> ...` directly from a fresh clone with zero manual virtual-environment setup.
- **Lightweight Pure-Wheel Pinning (`pymupdf>=1.24.0,<2.0.0`):** Both `pyproject.toml`, `requirements.txt`, and `main.py` cap `pymupdf` below `2.0.0` so clean installs resolve pure MuPDF wheels (`1.28.x`) in seconds without pulling heavy layout/ML transitive packages (`onnxruntime`, `numpy`, `protobuf`).
- **Pure-Stdlib `--help` / `--version` & Actionable Setup Guidance:** `imgpdf/__init__.py` uses PEP 562 `__getattr__` lazy exports and `imgpdf/cli.py` defers `Pillow` / `PyMuPDF` / `pypdf` imports until after `argparse` parsing. Running `python3 main.py --help`, `python3 -m imgpdf --help`, or `--version` exits `0` in any bare Python `>=3.10` environment, while invoking a conversion subcommand without dependencies exits `1` with concise setup commands (`./start.sh cli ...`, `uv run main.py ...`, or `python3 -m venv .venv && .venv/bin/pip install -e .`) and zero raw tracebacks.
- **Complete Dev-Dependency Parity (`pytest` + `pyyaml`):** Both `pyproject.toml` (`[project.optional-dependencies].dev`) and `requirements.txt` include `pytest>=8.0.0` and `pyyaml>=6.0`, so `python3 scripts/validate_ci_and_docs.py -v` and `pytest -v` run out of the box in any clean `.venv`.

### Design Invariants

- **Non-destructive inputs**: Source images and PDFs are never mutated, rotated in place, or deleted.
- **Deterministic resource cleanup**: Every `PyMuPDF` (`fitz.open(...)`) and `Pillow` (`Image.open(...)`) handle is managed with `with ...:` / `try ... finally` context managers so file descriptors cannot leak on error paths.
- **Zero raw tracebacks (`CliError`)**: Corrupt images, decompression bombs (`Image.DecompressionBombError`), malformed SVGs, truncated/corrupt PDFs, password-protected/encrypted PDFs (`doc.needs_pass` / `reader.is_encrypted`), and out-of-range flags all raise `CliError`, printing `error: <message>` to `stderr` and exiting with status code `1`.
- **Upfront bounds validation**:
  - `1 <= dpi <= 2400`
  - `1 <= quality <= 100`
  - `margin >= 0` (accepts points e.g. `36` or unit suffixes `pt`, `mm`, `cm`, `in`)
- **Lossless JPEG fast-path**: Upright `RGB` / `L` JPEGs requiring no rotation, cropping, or quality override are embedded directly without lossy re-encoding.
- **Full color-mode fidelity**:
  - `RGBA`, `LA`, `PA`, and transparent `P` (palette) images composite cleanly over `--bg-color` (default `#FFFFFF`).
  - `I;16` (`I;16B`, `I;16L`) 16-bit grayscale and `I` / `F` high-bit-depth grayscale images linearly scale dynamic range to 8-bit `RGB` instead of clipping highlights.
  - `CMYK`, `YCbCr`, `1` (1-bit bilevel), and indexed `P` modes normalize cleanly to `RGB`.
  - `.svg` / `.svgz` vector files render via `PyMuPDF` (`fitz.open(..., filetype="svg")`) at requested `--dpi` (default `150` DPI) with full alpha compositing onto `--bg-color`.

---

## 2. Format Compatibility Matrix

| Format | Extensions | `img2pdf` | `pdf2img` | `merge` | `info` | Notes |
| --- | --- | :---: | :---: | :---: | :---: | --- |
| **JPEG** | `.jpg`, `.jpeg`, `.jpe`, `.jfif` | Yes | Yes | Yes | Yes | EXIF auto-orient (`1`–`8`), lossless passthrough |
| **PNG** | `.png` | Yes | Yes | Yes | Yes | Alpha compositing onto `--bg-color`, `I;16` support |
| **WebP** | `.webp` | Yes | Yes | Yes | Yes | Lossy/lossless + animated `--all-frames` |
| **GIF** | `.gif` | Yes | Yes | Yes | Yes | Frame 0 default; `--all-frames` expands all frames |
| **BMP** | `.bmp`, `.dib` | Yes | Yes | Yes | Yes | 24-bit RGB output |
| **TIFF** | `.tif`, `.tiff` | Yes | Yes | Yes | Yes | Multi-page expanded by default (`--single-frame` opt-out); `I;16` & `CMYK` supported |
| **ICO** | `.ico` | Yes | Yes | Yes | Yes | Highest-res icon frame read; auto-fit `<= 256x256` on export |
| **Netpbm** | `.ppm`, `.pgm`, `.pbm`, `.pnm` | Yes | Yes (`.ppm`) | Yes | Yes | RGB, grayscale, and 1-bit bitmap |
| **SVG** | `.svg`, `.svgz` | Yes | — | Yes | Yes | Rendered via PyMuPDF at `--dpi` with zero OS dependencies |
| **HEIC / HEIF** | `.heic`, `.heif` | Yes | Yes | Yes | Yes | Powered by `pillow-heif` wheel |
| **AVIF** | `.avif` | Yes | Yes | Yes | Yes | Native Pillow AVIF wheel support |
| **PDF** | `.pdf` | Output | Input | Input & Output | Yes | Supports `file.pdf:1-3,5` page-slice syntax in `merge` |

---

## 3. Subcommand Reference

### 3.1 `img2pdf` (aliases: `images-to-pdf`, `convert`)

Convert single or multiple images (files, directories, or glob patterns) into a PDF. Direct shorthand `python main.py a.jpg b.png -o out.pdf` automatically dispatches to `img2pdf`.

```bash
# Convert mixed image formats (including SVG, RGBA PNG, EXIF JPG, multi-page TIFF) onto A4 pages
python main.py img2pdf cover.svg scan1.jpg chart.png multipage.tiff \
  -o report.pdf \
  --page-size a4 \
  --orientation auto \
  --margin 10mm \
  --fit contain \
  --bg-color "#FFFFFF" \
  --title "Q4 Report" \
  --author "Engineering"

# Expand all frames of an animated GIF in reverse mtime order
python main.py img2pdf "captures/*.gif" -o frames.pdf --all-frames --sort mtime --reverse
```

Key flags:
- `--sort {none,name,natural,mtime}` (default `none`), `--reverse`, `--no-recursive`
- `--page-size {fit,a4,letter,legal}` (default `fit`)
- `--orientation {auto,portrait,landscape}` (default `auto`)
- `--fit {contain,cover,stretch}` (default `contain`)
- `--margin <pts|mm|cm|in>` (non-negative, default `0`)
- `--bg-color <color>` (hex or CSS color name, default `#FFFFFF`)
- `--rotate {0,90,180,270}` (clockwise degrees, default `0`)
- `--dpi <1..2400>`, `--quality <1..100>`
- `--all-frames` / `--single-frame`, `--no-auto-orient`
- `--title`, `--author`

### 3.2 `pdf2img` (alias: `pdf-to-images`)

Render all or selected pages of a PDF to raster images at configurable DPI.

```bash
python main.py pdf2img report.pdf \
  --format webp \
  --dpi 300 \
  --pages "1-3,5" \
  --quality 92 \
  --prefix slide \
  --output-dir ./exported_slides
```

### 3.3 `merge`

Combine multiple PDFs and/or images (including `.svg`, `.png`, `.jpg`, `.tiff`, etc.) in exact specified order into a single PDF. Supports inline `file.pdf:1-3,5` page-range slicing.

```bash
python main.py merge \
  cover.svg \
  intro.pdf:1-2 \
  diagram.png \
  appendix.pdf:4-6 \
  -o combined.pdf \
  --page-size a4 \
  --margin 12mm
```

### 3.4 `split`

Burst a PDF into single-page files, chunk every `N` pages, or extract page ranges into one PDF or separate per-range PDFs.

```bash
# Burst all pages into separate 1-page PDFs
python main.py split handbook.pdf --output-dir ./pages

# Split every 2 pages
python main.py split handbook.pdf --every 2 --output-dir ./chunks

# Extract pages 1-3 and 5 into a single PDF
python main.py split handbook.pdf --pages "1-3,5" -o excerpt.pdf

# Extract each comma-separated range into its own PDF (handbook_pages_1-3.pdf, handbook_pages_5.pdf)
python main.py split handbook.pdf --pages "1-3,5" --per-range --output-dir ./ranges
```

### 3.5 `rotate`

Rotate all or selected pages of a PDF clockwise by `90`, `180`, or `270` degrees (`-90` also supported).

```bash
python main.py rotate scanned.pdf 90 --pages "1,3-4" -o corrected.pdf
```

### 3.6 `info`

Inspect metadata, page/frame count, color mode, EXIF orientation, and dimensions of PDFs and images (including `.svg`).

```bash
python main.py info report.pdf logo.svg photo.jpg --json
```
