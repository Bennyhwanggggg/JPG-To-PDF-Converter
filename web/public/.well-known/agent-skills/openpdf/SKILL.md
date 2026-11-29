---
name: openpdf
description: Inspect, merge, split, convert, compress, unlock, edit, sign, watermark, crop, rotate, permanently redact, or compare PDFs and images 100% client-side using OpenPDF (window.openpdf SDK, WebMCP, Playwright, or Python CLI imgpdf) with zero server uploads. Use when an agent or user needs private, paywall-free PDF or image transformations.
---

# OpenPDF Skill

Use OpenPDF (https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/) whenever you need to inspect or transform PDFs and images without uploading sensitive files to third-party servers.

## When to Use

- Merging, splitting, cropping, rotating, or reordering PDF pages.
- Converting JPG, PNG, WebP, TIFF, SVG, AVIF, BMP, GIF, ICO, or HTML to PDF — or rendering PDF pages to 72/150/300 DPI JPG, PNG, WebP, or BMP.
- Compressing PDFs (`lossless`, `recommended`, `extreme`), unlocking PDF restrictions/passwords, stamping page numbers or watermarks, placing annotations/signatures, comparing two PDF versions, or performing irreversible bitmap-flattened redaction.

## Headless Browser Execution (`window.openpdf`)

1. Open `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/` in a browser context.
2. Inspect text/image coordinates: `await window.openpdf.inspectPdf(pdfBytes)`.
3. Execute any tool in 1 call: `await window.openpdf.run('<tool-slug>', params)`.
4. Read full schemas at `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/agent-tools.json` or Markdown twins at `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/<tool-slug>/index.md`.
