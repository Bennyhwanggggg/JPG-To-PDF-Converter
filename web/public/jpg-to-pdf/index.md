---
title: "JPG to PDF Converter Online — All Image Formats, Free & Private | OpenPDF"
description: "Convert JPG, PNG, WebP, TIFF, SVG, AVIF, BMP, GIF, and ICO images to PDF in your browser. Custom A4/Letter/Fit page sizes, margins, EXIF auto-rotation, zero uploads."
url: "https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/jpg-to-pdf/"
canonical: "https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/jpg-to-pdf/"
last-updated: "2026-11-29"
tool: "jpg-to-pdf"
category: "convert"
site_type: "app"
execution: "client-side-browser"
price_usd: 0
updated: "2026-11-29"
---

# JPG to PDF — OpenPDF

> Convert JPG, PNG, WebP, TIFF, SVG, AVIF, BMP, GIF, and ICO images to PDF in your browser. Custom A4/Letter/Fit page sizes, margins, EXIF auto-rotation, zero uploads.

- **Live Workspace:** [https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/jpg-to-pdf/](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/jpg-to-pdf/)
- **1-Click Sample Deep-Link:** [https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/jpg-to-pdf/?sample=1](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/jpg-to-pdf/?sample=1)
- **Accepted MIME Types:** `image/jpeg`, `image/png`, `image/webp`, `image/gif`, `image/bmp`, `image/tiff`, `image/svg+xml`, `image/avif`, `image/x-icon`, `image/heic`
- **Supported URL Query Params:** `?sample=1`, `?pageSize=a4`
- **Execution Model:** 100% client-side in-browser (`window.openpdf.run('jpg-to-pdf', params)` & WebMCP `document.modelContext` / `navigator.modelContext`). Zero server uploads.

## Headless In-Browser SDK Usage (`window.openpdf`)

```javascript
const result = await window.openpdf.run('jpg-to-pdf', { images: [pngBytes], pageSize: 'a4' });
if (result.ok) {
  console.log(result.filename, result.mimeType, result.sizeBytes, result.details);
}
```

## Input JSON Schema

```json
{
  "type": "object",
  "required": [
    "images"
  ],
  "properties": {
    "images": {
      "type": "array",
      "minItems": 1,
      "description": "Image inputs in JPG, PNG, WebP, GIF, BMP, TIFF, SVG, AVIF, or ICO format.",
      "items": {
        "type": "string"
      }
    },
    "pageSize": {
      "type": "string",
      "enum": [
        "a4",
        "letter",
        "legal",
        "fit"
      ],
      "default": "a4"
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
    "marginPreset": {
      "type": "string",
      "enum": [
        "none",
        "small",
        "medium",
        "large"
      ],
      "default": "small"
    },
    "backgroundColor": {
      "type": "string",
      "default": "#ffffff"
    },
    "outputName": {
      "type": "string",
      "default": "images-to-pdf"
    }
  }
}
```

## Playwright Deterministic UI Automation

```javascript
await page.goto('https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/jpg-to-pdf/?sample=1');
await page.locator('[data-agent-action="export"]').first().click();
```

## Companion Python CLI (`imgpdf`)

```bash
imgpdf img2pdf scan1.jpg scan2.png --page-size a4 -o scans.pdf
```

## Frequently Asked Questions

### Which image formats can I convert to PDF besides JPG?

OpenPDF supports JPG/JPEG, PNG, WebP, GIF, BMP, multi-page TIFF, SVG, AVIF, and ICO — plus HEIC/HEIF on browsers with native HEIC codecs such as Safari.

### Will camera photos appear sideways in the exported PDF?

No. OpenPDF reads JPEG EXIF orientation metadata and normalizes portrait and landscape photos automatically.
