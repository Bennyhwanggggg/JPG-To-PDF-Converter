---
title: "PDF to JPG Converter Online — High-DPI JPG, PNG, WebP & BMP | OpenPDF"
description: "Convert PDF pages into crisp 300 DPI JPG, PNG, WebP, or BMP images locally in your browser. Export single images or download all pages as a ZIP archive."
url: "https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/pdf-to-jpg/"
canonical: "https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/pdf-to-jpg/"
last-updated: "2026-11-29"
tool: "pdf-to-jpg"
category: "convert"
site_type: "app"
execution: "client-side-browser"
price_usd: 0
updated: "2026-11-29"
---

# PDF to JPG — OpenPDF

> Convert PDF pages into crisp 300 DPI JPG, PNG, WebP, or BMP images locally in your browser. Export single images or download all pages as a ZIP archive.

- **Live Workspace:** [https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/pdf-to-jpg/](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/pdf-to-jpg/)
- **1-Click Sample Deep-Link:** [https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/pdf-to-jpg/?sample=1](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/pdf-to-jpg/?sample=1)
- **Accepted MIME Types:** `application/pdf`
- **Supported URL Query Params:** `?sample=1`, `?dpi=300`, `?format=png`
- **Execution Model:** 100% client-side in-browser (`window.openpdf.run('pdf-to-jpg', params)` & WebMCP `document.modelContext` / `navigator.modelContext`). Zero server uploads.

## Headless In-Browser SDK Usage (`window.openpdf`)

```javascript
const result = await window.openpdf.run('pdf-to-jpg', { file: pdfBytes, dpi: 300, format: 'png' });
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
    "format": {
      "type": "string",
      "enum": [
        "jpg",
        "jpeg",
        "png",
        "webp",
        "bmp"
      ],
      "default": "jpg"
    },
    "dpi": {
      "type": "integer",
      "enum": [
        72,
        150,
        300
      ],
      "default": 150
    },
    "quality": {
      "type": "number",
      "minimum": 0.1,
      "maximum": 1,
      "default": 0.92
    },
    "ranges": {
      "type": "string",
      "description": "Optional 1-based page filter (e.g. \"1-3\")."
    },
    "outputName": {
      "type": "string",
      "default": "pdf-pages"
    }
  }
}
```

## Playwright Deterministic UI Automation

```javascript
await page.goto('https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/pdf-to-jpg/?sample=1');
await page.locator('[data-agent-action="export"]').first().click();
```

## Companion Python CLI (`imgpdf`)

```bash
imgpdf pdf2img input.pdf --format png --dpi 300 -o ./pages/
```

## Frequently Asked Questions

### What resolution (DPI) should I choose when converting PDF to JPG?

Use 150 DPI for crisp screen sharing, 300 DPI for print-quality images, or 72 DPI for lightweight previews.

### Can I export to lossless PNG, WebP, or BMP instead of JPG?

Yes. Switch output format between JPG, PNG, WebP, and BMP before exporting individual files or a .zip archive.
