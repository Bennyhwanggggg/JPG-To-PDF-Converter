# Property-Based & Adversarial Input Fuzz Testing: OpenPDF (`imgpdf` CLI + Web Core Engines)

> **Live Web App (GitHub Pages):** [https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/)  
> **Related Docs:** [README](../README.md) · [Agent Guide (`AGENTS.md`)](../AGENTS.md) · [Web Studio (`WEB_STUDIO.md`)](./WEB_STUDIO.md) · [Offline PWA (`PWA_OFFLINE.md`)](./PWA_OFFLINE.md) · [Agent-First Design (`AGENTIC_DESIGN.md`)](./AGENTIC_DESIGN.md) · [SEO Strategy (`SEO_STRATEGY.md`)](./SEO_STRATEGY.md) · [Mobile UX (`MOBILE_UX.md`)](./MOBILE_UX.md) · [CLI Reference (`CLI.md`)](./CLI.md) · [Architecture (`ARCHITECTURE.md`)](./ARCHITECTURE.md) · [Testing (`TESTING.md`)](./TESTING.md) · [Changelog (`CHANGELOG.md`)](./CHANGELOG.md)

OpenPDF ships two 100% local-execution surfaces — the static client-side **OpenPDF Web Studio** at [https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/) and the Python **`imgpdf` / `jpg2pdf`** CLI toolkit. Because both surfaces parse untrusted binary documents (`PDF`, `JPEG`, `PNG`, `WebP`, `GIF`, `BMP`, `TIFF`, `ICO`, `PPM`, `HEIC`, `AVIF`, `SVG`, `SVGZ`, `HTML`) and user-supplied coordinates, page-range expressions, and arbitrary Unicode typography, permanent deterministic property-based and adversarial fuzz suites enforce zero uncaught crashes across every push and pull request.

---

## 1. Fuzz Suite Architecture & Deterministic Seeds

| Surface | Fuzz Suite Path | Seed / PRNG | Local & CI Command |
| --- | --- | --- | --- |
| **Python CLI & Core Library** (`imgpdf/*`, `main.py`) | [`tests/test_fuzz_cli_and_engine.py`](../tests/test_fuzz_cli_and_engine.py) | `random.Random(20261130)` | `pytest -v tests/test_fuzz_cli_and_engine.py` |
| **Web Core PDF/Image Engines** (`web/src/lib/*`) | [`web/src/lib/__tests__/fuzzEngines.test.ts`](../web/src/lib/__tests__/fuzzEngines.test.ts) | Mulberry32 (`0x20261130`, `0x5eedcafe`, `0x2026abcd`) | `cd web && npm run test:fuzz` |
| **GitHub Actions CI Gate** | [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) + [`scripts/validate_ci_and_docs.py`](../scripts/validate_ci_and_docs.py) | Enforced on `master` / `main` push & PR | `python3 scripts/validate_ci_and_docs.py -v` |

### Safety & Determinism Invariants

1. **Zero Host Network Mutation**: Automated tests never disable Wi-Fi or alter host OS network interfaces; any offline browser tests strictly use Playwright's browser-scoped `context.setOffline(true)`.
2. **Zero External Fuzz Runtime Dependencies**: Both fuzzers run deterministically from fixed PRNG seeds using standard `pytest` and `vitest` dependencies already locked in `requirements.txt` and `web/package.json`.
3. **Zero Raw Tracebacks or Unhandled Rejections**:
   - Every Python CLI subcommand (`img2pdf`, `images-to-pdf`, `convert`, `pdf2img`, `pdf-to-images`, `merge`, `split`, `rotate`, `info --json`) and entrypoint (`main.py`, `python -m imgpdf`, `jpg2pdf`) must raise `ImgPdfError` (`CliError`) on invalid/corrupt inputs and exit non-zero with `error: ...` on `stderr` — never leaking `Traceback (most recent call last)`, `ZeroDivisionError`, `KeyError`, `IndexError`, `AttributeError`, `UnidentifiedImageError`, `PdfReadError`, `FzError*`, or `_io.BytesIO` object addresses.
   - Every Web engine and `window.openpdf.run(...)` call across all 17 canonical OpenPDF tools (`merge-pdf`, `split-pdf`, `organise-pdf`, `jpg-to-pdf`, `pdf-to-jpg`, `compress-pdf`, `unlock-pdf`, `pdf-scanner`, `edit-pdf`, `sign-pdf`, `page-numbers`, `watermark-pdf`, `crop-pdf`, `rotate-pdf`, `html-to-pdf`, `redact-pdf`, `compare-pdf`) must return structured `AgentRunFailure` objects (`INVALID_INPUT`, `UNKNOWN_TOOL`, `PASSWORD_REQUIRED`, `INCORRECT_PASSWORD`) without throwing `WinAnsi cannot encode ...`, `RangeError`, `TypeError`, or writing `NaN` operands into PDF content streams.

---

## 2. Adversarial Input Matrix

### 2.1 Python `imgpdf` CLI & Core Library (`tests/test_fuzz_cli_and_engine.py`)

- **Zero-Byte, Truncated & Bit-Flipped Streams**:
  - `0`-byte files, 9 deterministic mid-stream truncation cut points, 20 seeded byte-mutation trials per format, and pure random binary garbage across `.jpg`, `.jpeg`, `.png`, `.webp`, `.gif`, `.bmp`, `.tiff`, `.ico`, `.ppm`, `.heic`, `.svg`, `.svgz`, and `.pdf`.
- **Adversarial PDF Object Graphs & Encryption**:
  - `0`-page `/Count 0` PDFs, cyclic `/Pages` trees (`/Kids [2 0 R]`), non-numeric `/MediaBox [0 0 (bad) null]`, zero-area `/MediaBox [0 0 0 0]`, non-integer `/Rotate (nan)`, array `/Info [1 2 3]`, corrupt `/FlateDecode` streams, and RC4 password-encrypted PDFs (including emoji and whitespace passwords).
- **Exotic Color Modes, Extreme Aspect Ratios & Corrupt EXIF/TIFF Metadata**:
  - `1×1`, `1×4000`, and `4000×1` aspect ratios across `fit` / `a4` and `contain` / `cover` / `stretch`, plus `pdf2img` round-trips into `png`, `jpg`, and `ico`.
  - `RGBA`, `LA`, `P` (indexed palette with binary alpha `transparency`), `CMYK`, `1` (1-bit bilevel), `I;16` (16-bit grayscale), `F` (32-bit float containing `NaN`, `+Infinity`, and `-Infinity` pixels), EXIF orientations `1..8` + out-of-spec `99`, and TIFF `IFDRational(72, 0)` zero-denominator DPI tags verified under strict RFC 8259 JSON (`allow_nan=False`).
- **Filenames, Page Specs, Rotations & Path Mistakes**:
  - Filenames with emojis, CJK, leading/trailing spaces, brackets/glob metacharacters (`[v2]`), quotes, `#`, `&`, `;`, `=`, `+`, `~`.
  - Malformed page-range specs (`""`, `"   "`, `"0"`, `"-3"`, `"3-"`, `"10-2"`, `"999999"`, `"1--2"`, `"abc"`, `","`, `"1,,2"`, `"-"`, `"1-0"`, non-ASCII digits `"٠-٢"`).
  - Invalid rotation angles (`0`, `360`, `45`, `-45`, `361`, `-90` on `img2pdf --rotate`, booleans, floats, `NaN`).
  - Missing files, empty-string `""` paths, `"."` / `".."` / `"/"` output paths, embedded NUL bytes (`"\x00"`), directory-as-input mistakes, and regular-file-as-output-directory collisions.

### 2.2 Web Core PDF/Image Engines (`web/src/lib/__tests__/fuzzEngines.test.ts`)

- **All 17 OpenPDF Tools Binary Fuzzing**:
  - `0`-byte, `1`-byte, truncated headers/streams, seeded random binary noise, `0`-page PDFs, and RC4-40 password-encrypted PDFs across all 17 tools via `window.openpdf.run(...)` and `importFilesIntoWorkspace(...)`.
- **`WinAnsi` / Unicode / Surrogate Pair / 20,000-Char Token Fuzzing**:
  - Direct fuzzing of `wrapPdfTextToWidth`, `toWinAnsiSafe`, `sanitizeTextForPdfFont`, `applyAnnotationsToPdf` (`Edit PDF`), `applySignaturesToPdf` (`Sign PDF` multi-line captions), `stampPageNumbers`, `stampWatermark`, `exportWorkspaceToPdf`, `convertHtmlToPdfBytes` (`HTML to PDF`), and `buildComparisonReportPdf` (`Compare PDF`).
  - Covers empty strings, whitespace-only strings, zero-width-only strings (`\u200B\uFEFF`), lone high/low UTF-16 surrogates (`\uD800`, `\uDC00`, `\uDC00\uD800`), ZWJ emoji sequences (`👨‍👩‍👧‍👦`, `🏳️‍🌈`, `1️⃣`, `👍🏽`), CJK/Arabic/Hebrew/Devanagari/Extended-Latin (`東京`, `Łódź`, `İstanbul`, `Đà Nẵng`), `0x00..0x9F` control codes, `>20,000`-character unbroken tokens, `250`-deep nested HTML `<div>` trees, and out-of-range HTML numeric entities (`&#xFFFFFFFF;`, `&#99999999;`, `&#xD800;`).
- **Geometric Bounds, Canvas Auto-Crop, Inspector & Codec Fuzzing**:
  - Negative, `NaN`, `±Infinity`, `0`-area, and out-of-page (`> 1.0` / `< 0.0`) coordinates across `cropPdfBytes`, `redactPdfBytes`, `applyAnnotationsToPdf`, `applySignaturesToPdf`, `samplePerimeterMaskColor`, `sampleCoreStrokeInkColor`, `cropNormalizedRegionToDataUrl`, and `liftPageRegionToEditableImage`, asserting zero `NaN` operands in saved PDF streams and zero `#NaNNaNNaN` hex strings.
  - Blank, `1×1`, `NaN`-sized, and negative-padding (`paddingPx = -50`) RGBA signature buffers in `cropRgbaInkBounds` and `exportCroppedSignatureCanvasDataUrl`.
  - Mismatched page counts (`1` vs `4` pages) and mismatched dimensions in `comparePdfDocuments`, invalid dimensions in `diffRgbaBuffers` / `enhanceScanRgba`, truncated 8-bit paletted BMPs in `decodeBmpToRgba`, and `65535×65535` TIFF decompression-bomb headers in `decodeImageFrames`.
  - Malformed URLs, full origins, Windows backslashes, `javascript:` / `data:` asset URIs, inline `?query` / `#hash` pathnames, dangling `?` search strings, malformed `%E0%A4%A` percent-encoding, and non-string runtime arguments across `router.ts`, `urlDeepLinks.ts`, and `agentApi.ts`.

---

## 3. Bugs Uncovered & Permanently Fixed by Fuzzing

### Python `imgpdf` Fixes

1. **Invalid `NaN` JSON output & `ZeroDivisionError` on corrupt TIFF `IFDRational(72, 0)` DPI (`imgpdf/pdf_ops.py`, `imgpdf/image_to_pdf.py`, `imgpdf/cli.py`)**:
   - TIFFs with zero-denominator `XResolution`/`YResolution` caused `inspect_file` to emit `[NaN, NaN]` in `info --json` (invalid RFC 8259 JSON). Fixed with `math.isfinite` + `ZeroDivisionError` guards and `json.dumps(..., allow_nan=False)`.
2. **Empty-string input `""` silently resolving to `Path(".")` and walking CWD + uncaught `mupdf.FzErrorLimit` (`imgpdf/utils.py`, `imgpdf/image_to_pdf.py`, `imgpdf/pdf_to_image.py`, `imgpdf/pdf_ops.py`)**:
   - Passing `""` resolved to `PosixPath('.')`, recursively ingesting the working directory and leaking SWIG `FzErrorLimit` (which inherits from `Exception` rather than `RuntimeError`). Added `validate_path_str` rejecting empty/NUL paths and caught MuPDF `FzError*` exceptions cleanly as `CorruptDocumentError`.
3. **Uncaught `ValueError` on `"."`, `"/"`, `""`, and NUL-byte output paths (`imgpdf/utils.py`)**:
   - `Path(".").with_name(".pdf")` previously raised `ValueError: PosixPath('.') has an empty name`. Fixed via `resolve_pdf_output_path`.
4. **Uncaught `FileExistsError` when `split_pdf` / `pdf_to_images` output directory points to a regular file (`imgpdf/utils.py`, `imgpdf/pdf_ops.py`)**:
   - Added `ensure_output_directory` validating target directory paths and wrapping `mkdir` `OSError`s in `CliError`.
5. **Mid-stream truncated JPEG/BMP/GIF accepted by `inspect_file` (`imgpdf/pdf_ops.py`)**:
   - `Image.open()` lazily read headers without decoding scanlines; calling `img.load()` inside `inspect_file` now catches mid-stream truncation and raises `CorruptDocumentError`.
6. **32-bit float (`mode="F"`) TIFFs containing `NaN` / `±Infinity` pixels (`imgpdf/image_to_pdf.py`)**:
   - Sanitized non-finite float samples before 8-bit luminance scaling so `NaN` spans never corrupt normalization.
7. **Malformed page-range & rotation validation (`imgpdf/utils.py`, `imgpdf/cli.py`, `imgpdf/pdf_ops.py`)**:
   - Rejected explicit empty `--pages ""`, half-open `"-3"` / `"3-"`, non-ASCII digits, `0`/`360` no-op `rotate` angles, and `bool`/`float` types; added `-p` / `--pages` to `_SIGNED_VALUE_FLAGS` so `--pages -3` parses cleanly into `InvalidPageSpecError` instead of raw flag confusion.

### TypeScript Web Core Engine Fixes

1. **`WinAnsi cannot encode "\n" (0x000a)` crash in `Sign PDF` multi-line captions & direct `wrapPdfTextToWidth` Unicode calls (`web/src/lib/pdfEditAndSign.ts`)**:
   - Multi-line `signerName` / `dateText` preserved `\n` through `toWinAnsiSafe` and crashed `captionFont.widthOfTextAtSize`. `applySignaturesToPdf` now collapses caption newlines, and `wrapPdfTextToWidth` sanitizes input via `toWinAnsiSafe` directly and wraps 20,000-char unbroken tokens in $O(N)$ linear time using cached character widths.
2. **`RangeError: Invalid code point` in `HTML to PDF` entity decoder & stack overflow on deep DOM trees (`web/src/lib/pdfScanHtmlCompare.ts`)**:
   - Out-of-range numeric HTML entities (`&#xFFFFFFFF;`, `&#99999999;`, surrogate entities `&#xD800;`) crashed `String.fromCodePoint`; replaced with `safeCodePointToChar` and capped AST recursion depth to `96` levels.
3. **`#NaNNaNNaN` hex colors & out-of-bounds reads in `pdfPageInspector.ts`**:
   - Out-of-page or `NaN` coordinates (`nx = 2.0`, `nw = NaN`) in `samplePerimeterMaskColor`, `sampleCoreStrokeInkColor`, `cropNormalizedRegionToDataUrl`, and `liftPageRegionToEditableImage` read `undefined` past `raster.rgba` and produced `#NaNNaNNaN`; clamped all normalized coordinates and pixel indices to valid buffer bounds.
4. **`RangeError: Invalid typed array length` on negative `paddingPx` & jsdom unimplemented `getContext` stderr noise (`web/src/lib/pdfEditAndSign.ts`)**:
   - Clamped `paddingPx` and `NaN` dimensions in `cropRgbaInkBounds` and guarded unmocked jsdom `<canvas>` elements in `exportCroppedSignatureCanvasDataUrl`.
5. **`"undefined"` page-number stamps, `TypeError` on unknown watermark placement, and `NaN` PDF stream operands (`web/src/lib/pdfCropRotateStamp.ts`, `web/src/lib/pdfEngine.ts`, `web/src/lib/pdfCompressUnlockRedact.ts`)**:
   - Added `clampFinite` guards across all PDF engines, safe `default` branches in `formatPageNumberText` and `resolvePlacementCenter`, `0`-page PDF rejection across all tools, and encrypted-stream rejection in `Edit PDF` / `Sign PDF`.
6. **`NaN` chunking, mid-stream truncated PNG/GIF/JPEG headers, paletted BMP truncation, TIFF decompression bombs, router URL edge cases, and non-string `window.openpdf` arguments (`web/src/lib/pageRanges.ts`, `web/src/lib/bmpCodec.ts`, `web/src/lib/imageCodecs.ts`, `web/src/lib/router.ts`, `web/src/lib/agentApi.ts`)**:
   - Hardened `chunkPageIndices` against `NaN` `chunkSize`, verified complete PNG `IHDR`→`IDAT`→`IEND` chunk framing / GIF `;` trailers / JPEG `SOS`+`EOI` markers in `parseBinaryImageDimensions`, bounded BMP palette offsets and `65535×65535` TIFF IFDs, hardened `router.ts` against malformed `%ZZ` sequences / inline `?query#hash` / `javascript:` asset URIs, and guarded `getToolMeta` / `window.openpdf` against non-string slugs and non-byte JS arrays.

---

## 4. Verification Commands

```bash
# 1. Run Python CLI & core engine fuzz suite (and full pytest suite)
pytest -v tests/test_fuzz_cli_and_engine.py
pytest -v

# 2. Validate CI workflow fuzz steps, 17-slug parity, and Markdown links
python3 scripts/validate_ci_and_docs.py -v

# 3. Run Web Studio TypeScript typecheck, core engine fuzz suite, full Vitest, and GitHub Pages build
cd web
npm run lint
npm run test:fuzz
npm test
VITE_BASE_PATH=/JPG-To-PDF-Converter/ npm run build
test ! -e dist/CNAME
```
