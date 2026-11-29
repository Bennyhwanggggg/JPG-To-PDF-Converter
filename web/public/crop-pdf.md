---
title: "Crop PDF Online — Visual Margin Trim Without Rasterizing | OpenPDF"
description: "Crop whitespace margins from PDF pages visually or numerically via lossless CropBox/MediaBox updates across all, odd, even, or selected pages."
url: "https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/crop-pdf/"
canonical: "https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/crop-pdf/"
last-updated: "2026-11-29"
tool: "crop-pdf"
category: "organize"
site_type: "app"
execution: "client-side-browser"
price_usd: 0
updated: "2026-11-29"
---

# Crop PDF — OpenPDF

> Crop whitespace margins from PDF pages visually or numerically via lossless CropBox/MediaBox updates across all, odd, even, or selected pages.

- **Live Workspace:** [https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/crop-pdf/](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/crop-pdf/)
- **1-Click Sample Deep-Link:** [https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/crop-pdf/?sample=1](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/crop-pdf/?sample=1)
- **Accepted MIME Types:** `application/pdf`
- **Supported URL Query Params:** `?sample=1`, `?margin=10`
- **Execution Model:** 100% client-side in-browser (`window.openpdf.run('crop-pdf', params)` & WebMCP `document.modelContext` / `navigator.modelContext`). Zero server uploads.

## Headless In-Browser SDK Usage (`window.openpdf`)

```javascript
const result = await window.openpdf.run('crop-pdf', { file: pdfBytes, top: 8, right: 8, bottom: 8, left: 8, unit: 'percent' });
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
    "top": {
      "type": "number",
      "minimum": 0,
      "default": 8
    },
    "right": {
      "type": "number",
      "minimum": 0,
      "default": 8
    },
    "bottom": {
      "type": "number",
      "minimum": 0,
      "default": 8
    },
    "left": {
      "type": "number",
      "minimum": 0,
      "default": 8
    },
    "unit": {
      "type": "string",
      "enum": [
        "percent",
        "pt",
        "mm",
        "fraction"
      ],
      "default": "percent"
    },
    "targetPages": {
      "type": "string",
      "enum": [
        "all",
        "odd",
        "even"
      ],
      "default": "all"
    },
    "outputName": {
      "type": "string",
      "default": "cropped-document"
    }
  }
}
```

## Playwright Deterministic UI Automation

```javascript
await page.goto('https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/crop-pdf/?sample=1');
await page.locator('[data-agent-action="export"]').first().click();
```

## Companion Python CLI (`imgpdf`)

```bash
imgpdf info cropped.pdf
```

## Frequently Asked Questions

### Does cropping a PDF degrade vector text?

No. OpenPDF updates PDF CropBox and MediaBox geometry losslessly without rasterizing text.

### Can I crop odd and even pages separately?

Yes. Target all, odd, even, or the currently viewed page.
