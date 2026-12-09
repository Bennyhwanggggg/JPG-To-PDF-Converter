---
title: "PDF Camera Scanner Online — Magic Color & B&W Filter in Browser | OpenPDF"
description: "Turn phone camera photos into crisp scanned PDFs using adaptive B&W shadow removal, Magic Color enhancement, or Grayscale — 100% private in your browser."
url: "https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/pdf-scanner/"
canonical: "https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/pdf-scanner/"
last-updated: "2026-11-29"
tool: "pdf-scanner"
category: "convert"
site_type: "app"
execution: "client-side-browser"
price_usd: 0
updated: "2026-11-29"
---

# PDF Scanner — OpenPDF

> Turn phone camera photos into crisp scanned PDFs using adaptive B&W shadow removal, Magic Color enhancement, or Grayscale — 100% private in your browser.

- **Live Workspace:** [https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/pdf-scanner/](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/pdf-scanner/)
- **1-Click Sample Deep-Link:** [https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/pdf-scanner/?sample=1](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/pdf-scanner/?sample=1)
- **Accepted MIME Types:** `image/jpeg`, `image/png`, `image/webp`, `image/gif`, `image/bmp`, `image/tiff`, `image/svg+xml`, `image/avif`, `image/x-icon`, `image/heic`
- **Supported URL Query Params:** `?sample=1`, `?filter=bw-document`
- **Execution Model:** 100% client-side in-browser (`window.openpdf.run('pdf-scanner', params)` & WebMCP `document.modelContext` / `navigator.modelContext`). Zero server uploads.

## Headless In-Browser SDK Usage (`window.openpdf`)

```javascript
const result = await window.openpdf.run('pdf-scanner', { images: [photoPng], filter: 'bw-document' });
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
      "description": "Camera or photo scan images to enhance and pack into a PDF.",
      "items": {
        "type": "string"
      }
    },
    "filter": {
      "type": "string",
      "enum": [
        "bw-document",
        "magic-color",
        "grayscale",
        "original"
      ],
      "default": "bw-document"
    },
    "outputName": {
      "type": "string",
      "default": "scanned-document"
    }
  }
}
```

## Playwright Deterministic UI Automation

```javascript
await page.goto('https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/pdf-scanner/?sample=1');
await page.locator('[data-agent-action="export"]').first().click();
```

## Companion Python CLI (`imgpdf`)

```bash
imgpdf img2pdf camera-photo.jpg --page-size a4 -o scanned.pdf
```

## Frequently Asked Questions

### How does the B&W Document filter remove uneven camera shadows?

OpenPDF uses an integral-image local adaptive threshold so desk shadows become pure white while text remains razor-sharp black.

### When should I choose Magic Color?

Use Magic Color for colored stamps, signatures, highlights, or IDs to whiten paper while preserving vivid ink colors.
