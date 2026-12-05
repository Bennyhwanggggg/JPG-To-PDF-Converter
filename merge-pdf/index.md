---
title: "Merge PDF Online — Free, Unlimited & No Upload | OpenPDF"
description: "Combine multiple PDF files and images in exact visual order 100% client-side in your browser. Free forever, unlimited files, no sign-up, zero server uploads."
url: "https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/merge-pdf/"
canonical: "https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/merge-pdf/"
last-updated: "2026-11-29"
tool: "merge-pdf"
category: "organize"
site_type: "app"
execution: "client-side-browser"
price_usd: 0
updated: "2026-11-29"
---

# Merge PDF — OpenPDF

> Combine multiple PDF files and images in exact visual order 100% client-side in your browser. Free forever, unlimited files, no sign-up, zero server uploads.

- **Live Workspace:** [https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/merge-pdf/](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/merge-pdf/)
- **1-Click Sample Deep-Link:** [https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/merge-pdf/?sample=1](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/merge-pdf/?sample=1)
- **Accepted MIME Types:** `application/pdf`, `image/jpeg`, `image/png`, `image/webp`, `image/gif`, `image/bmp`, `image/tiff`, `image/svg+xml`, `image/avif`, `image/x-icon`, `image/heic`
- **Supported URL Query Params:** `?sample=1`, `?output=merged-packet`
- **Execution Model:** 100% client-side in-browser (`window.openpdf.run('merge-pdf', params)` & WebMCP `document.modelContext` / `navigator.modelContext`). Zero server uploads.

## Headless In-Browser SDK Usage (`window.openpdf`)

```javascript
const result = await window.openpdf.run('merge-pdf', { files: [pdfBytesA, pdfBytesB], outputName: 'combined' });
if (result.ok) {
  console.log(result.filename, result.mimeType, result.sizeBytes, result.details);
}
```

## Input JSON Schema

```json
{
  "type": "object",
  "required": [
    "files"
  ],
  "properties": {
    "files": {
      "type": "array",
      "minItems": 1,
      "description": "Ordered PDF or image inputs (Uint8Array, ArrayBuffer, Blob, File, base64, or data URL).",
      "items": {
        "type": "string"
      }
    },
    "pageSize": {
      "type": "string",
      "enum": [
        "fit",
        "a4",
        "letter",
        "legal"
      ],
      "default": "fit"
    },
    "orientation": {
      "type": "string",
      "enum": [
        "auto",
        "portrait",
        "landscape"
      ],
      "default": "auto"
    },
    "outputName": {
      "type": "string",
      "default": "merged-document"
    }
  }
}
```

## Playwright Deterministic UI Automation

```javascript
await page.goto('https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/merge-pdf/?sample=1');
await page.locator('[data-agent-action="export"]').first().click();
```

## Companion Python CLI (`imgpdf`)

```bash
imgpdf merge part1.pdf part2.pdf -o combined.pdf
```

## Frequently Asked Questions

### How many PDF files can I merge at once in OpenPDF?

There is no artificial file or page cap. Drop dozens of PDFs and images, drag to reorder them, and export one merged PDF locally.

### Does merging PDFs reduce vector text quality?

No. OpenPDF copies original PDF vector streams losslessly so text, links, and sharp vector graphics stay crisp.
