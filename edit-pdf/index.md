---
title: "Edit PDF Online — Free Client-Side Text, Ink, Shapes & Stamps | OpenPDF"
description: "Annotate and edit PDF pages directly in your browser. Inspect text blocks, add text callouts, whiteout boxes, highlights, shapes, freehand ink, and images with zero watermarks."
url: "https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/edit-pdf/"
canonical: "https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/edit-pdf/"
last-updated: "2026-11-29"
tool: "edit-pdf"
category: "edit-sign"
site_type: "app"
execution: "client-side-browser"
price_usd: 0
updated: "2026-11-29"
---

# Edit PDF — OpenPDF

> Annotate and edit PDF pages directly in your browser. Inspect text blocks, add text callouts, whiteout boxes, highlights, shapes, freehand ink, and images with zero watermarks.

- **Live Workspace:** [https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/edit-pdf/](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/edit-pdf/)
- **1-Click Sample Deep-Link:** [https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/edit-pdf/?sample=1](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/edit-pdf/?sample=1)
- **Accepted MIME Types:** `application/pdf`
- **Supported URL Query Params:** `?sample=1`
- **Execution Model:** 100% client-side in-browser (`window.openpdf.run('edit-pdf', params)` & WebMCP `document.modelContext` / `navigator.modelContext`). Zero server uploads.

## Headless In-Browser SDK Usage (`window.openpdf`)

```javascript
const result = await window.openpdf.run('edit-pdf', { file: pdfBytes, annotations: [{ kind: 'text', pageIndex: 0, x: 0.1, y: 0.1, text: 'Approved', colorHex: '#dc2626' }] });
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
      "description": "Source PDF document."
    },
    "annotations": {
      "type": "array",
      "description": "Normalized (0..1) text, highlighter, rectangle, ellipse, line, pen, or image annotations.",
      "items": {
        "type": "object"
      }
    },
    "replacements": {
      "type": "array",
      "description": "Optional find/replace pairs automatically matched against inspected PDF text blocks.",
      "items": {
        "type": "object",
        "required": [
          "find",
          "replace"
        ],
        "properties": {
          "find": {
            "type": "string"
          },
          "replace": {
            "type": "string"
          }
        }
      }
    },
    "outputName": {
      "type": "string",
      "default": "edited-document"
    }
  }
}
```

## Playwright Deterministic UI Automation

```javascript
await page.goto('https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/edit-pdf/?sample=1');
await page.locator('[data-agent-action="export"]').first().click();
```

## Companion Python CLI (`imgpdf`)

```bash
imgpdf stamp input.pdf --watermark "APPROVED" -o edited.pdf
```

## Frequently Asked Questions

### Will my annotations shift if I resize or zoom my browser?

No. Coordinates are normalized (0..1) relative to each page CropBox so placement stays exact at every zoom level.

### Does Edit PDF add any watermark to my exported file?

Never. Exported PDFs are 100% watermark-free.
