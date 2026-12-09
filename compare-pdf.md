---
title: "Compare Two PDFs Online — Visual Pixel Diff & Text Diff | OpenPDF"
description: "Compare Original PDF A and Revised PDF B side-by-side 100% client-side. Inspect magenta visual pixel highlights, green/red text diffs, similarity %, and export a Comparison Report PDF."
url: "https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/compare-pdf/"
canonical: "https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/compare-pdf/"
last-updated: "2026-11-29"
tool: "compare-pdf"
category: "edit-sign"
site_type: "app"
execution: "client-side-browser"
price_usd: 0
updated: "2026-11-29"
---

# Compare PDF — OpenPDF

> Compare Original PDF A and Revised PDF B side-by-side 100% client-side. Inspect magenta visual pixel highlights, green/red text diffs, similarity %, and export a Comparison Report PDF.

- **Live Workspace:** [https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/compare-pdf/](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/compare-pdf/)
- **1-Click Sample Deep-Link:** [https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/compare-pdf/?sample=1](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/compare-pdf/?sample=1)
- **Accepted MIME Types:** `application/pdf`
- **Supported URL Query Params:** `?sample=1`
- **Execution Model:** 100% client-side in-browser (`window.openpdf.run('compare-pdf', params)` & WebMCP `document.modelContext` / `navigator.modelContext`). Zero server uploads.

## Headless In-Browser SDK Usage (`window.openpdf`)

```javascript
const result = await window.openpdf.run('compare-pdf', { fileA: pdfBytesV1, fileB: pdfBytesV2 });
if (result.ok) {
  console.log(result.filename, result.mimeType, result.sizeBytes, result.details);
}
```

## Input JSON Schema

```json
{
  "type": "object",
  "required": [
    "fileA",
    "fileB"
  ],
  "properties": {
    "fileA": {
      "type": "string",
      "description": "Baseline PDF (Document A)."
    },
    "fileB": {
      "type": "string",
      "description": "Revised PDF (Document B)."
    },
    "outputName": {
      "type": "string",
      "default": "comparison-report"
    }
  }
}
```

## Playwright Deterministic UI Automation

```javascript
await page.goto('https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/compare-pdf/?sample=1');
await page.locator('[data-agent-action="export"]').first().click();
```

## Companion Python CLI (`imgpdf`)

```bash
imgpdf info v1.pdf && imgpdf info v2.pdf
```

## Frequently Asked Questions

### Does Compare PDF detect both text changes and visual pixel diffs?

Yes. OpenPDF computes LCS line diffs per page and generates visual magenta pixel-change overlays.

### Can I export a PDF summary report of all changes?

Yes. Download a multi-page Comparison Report PDF listing overall similarity and per-page additions and deletions.
