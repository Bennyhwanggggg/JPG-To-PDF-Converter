---
title: "Split PDF Online — Extract Pages & Burst to ZIP Free | OpenPDF"
description: "Split PDF files by page ranges (e.g. 1-3, 5, 8-10), fixed intervals, or single pages without uploading your document. Instant local ZIP or PDF download."
url: "https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/split-pdf/"
canonical: "https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/split-pdf/"
last-updated: "2026-11-29"
tool: "split-pdf"
category: "organize"
site_type: "app"
execution: "client-side-browser"
price_usd: 0
updated: "2026-11-29"
---

# Split PDF — OpenPDF

> Split PDF files by page ranges (e.g. 1-3, 5, 8-10), fixed intervals, or single pages without uploading your document. Instant local ZIP or PDF download.

- **Live Workspace:** [https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/split-pdf/](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/split-pdf/)
- **1-Click Sample Deep-Link:** [https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/split-pdf/?sample=1](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/split-pdf/?sample=1)
- **Accepted MIME Types:** `application/pdf`
- **Supported URL Query Params:** `?sample=1`, `?ranges=1-2`
- **Execution Model:** 100% client-side in-browser (`window.openpdf.run('split-pdf', params)` & WebMCP `document.modelContext` / `navigator.modelContext`). Zero server uploads.

## Headless In-Browser SDK Usage (`window.openpdf`)

```javascript
const result = await window.openpdf.run('split-pdf', { file: pdfBytes, ranges: '1-2', mergeRanges: true });
if (result.ok) {
  console.log(result.filename, result.mimeType, result.sizeBytes, result.details);
}
```

## Input JSON Schema

```json
{
  "type": "object",
  "required": [
    "file"
  ],
  "properties": {
    "file": {
      "type": "string",
      "description": "Source PDF (Uint8Array, ArrayBuffer, Blob, File, base64, or data URL)."
    },
    "ranges": {
      "type": "string",
      "description": "1-based page range expression such as \"1-3, 5\".",
      "default": "1"
    },
    "strategy": {
      "type": "string",
      "enum": [
        "custom-ranges",
        "every-n",
        "burst"
      ],
      "default": "custom-ranges"
    },
    "everyNPages": {
      "type": "integer",
      "minimum": 1,
      "default": 1
    },
    "mergeRanges": {
      "type": "boolean",
      "default": true
    },
    "outputName": {
      "type": "string",
      "default": "split-document"
    }
  }
}
```

## Playwright Deterministic UI Automation

```javascript
await page.goto('https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/split-pdf/?sample=1');
await page.locator('[data-agent-action="export"]').first().click();
```

## Companion Python CLI (`imgpdf`)

```bash
imgpdf split input.pdf --pages "1-3,5" -o extracted.pdf
```

## Frequently Asked Questions

### How do I extract specific non-contiguous pages from a PDF?

Enter a range expression such as "1-3, 5, 8-10" to extract those exact pages into separate PDFs or a single combined extract.

### Can I download all split PDF parts at once?

Yes. Multi-file splits can be downloaded individually or bundled locally into a single .zip archive.
