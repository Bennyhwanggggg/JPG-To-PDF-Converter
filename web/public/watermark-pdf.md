---
title: "Add Watermark to PDF Online — Text, Logo & Tiled Mosaic | OpenPDF"
description: "Stamp custom CONFIDENTIAL/DRAFT text or PNG/JPG logo watermarks onto PDF pages. Adjust opacity, rotation, 9-grid placement, or full-page tiled mosaic privately."
url: "https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/watermark-pdf/"
canonical: "https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/watermark-pdf/"
last-updated: "2026-11-29"
tool: "watermark-pdf"
category: "edit-sign"
site_type: "app"
execution: "client-side-browser"
price_usd: 0
updated: "2026-11-29"
---

# Add Watermark — OpenPDF

> Stamp custom CONFIDENTIAL/DRAFT text or PNG/JPG logo watermarks onto PDF pages. Adjust opacity, rotation, 9-grid placement, or full-page tiled mosaic privately.

- **Live Workspace:** [https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/watermark-pdf/](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/watermark-pdf/)
- **1-Click Sample Deep-Link:** [https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/watermark-pdf/?sample=1](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/watermark-pdf/?sample=1)
- **Accepted MIME Types:** `application/pdf`
- **Supported URL Query Params:** `?sample=1`, `?watermark=CONFIDENTIAL`, `?position=tiled`, `?angle=35`
- **Execution Model:** 100% client-side in-browser (`window.openpdf.run('watermark-pdf', params)` & WebMCP `document.modelContext` / `navigator.modelContext`). Zero server uploads.

## Headless In-Browser SDK Usage (`window.openpdf`)

```javascript
const result = await window.openpdf.run('watermark-pdf', { file: pdfBytes, text: 'CONFIDENTIAL', placement: 'center', opacity: 0.24 });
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
    "text": {
      "type": "string",
      "default": "CONFIDENTIAL",
      "description": "Watermark text to stamp."
    },
    "imageBytes": {
      "type": "string",
      "description": "Optional PNG/JPG watermark logo (base64, data URL, or Uint8Array)."
    },
    "placement": {
      "type": "string",
      "enum": [
        "center",
        "diagonal",
        "tiled",
        "tile",
        "top-left",
        "top-center",
        "top-right",
        "middle-left",
        "middle-right",
        "bottom-left",
        "bottom-center",
        "bottom-right"
      ],
      "default": "center"
    },
    "opacity": {
      "type": "number",
      "minimum": 0.05,
      "maximum": 1,
      "default": 0.24
    },
    "rotationDeg": {
      "type": "number",
      "default": 35
    },
    "fontSize": {
      "type": "number",
      "default": 44
    },
    "color": {
      "type": "string",
      "default": "#dc2626"
    },
    "outputName": {
      "type": "string",
      "default": "watermarked-document"
    }
  }
}
```

## Playwright Deterministic UI Automation

```javascript
await page.goto('https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/watermark-pdf/?sample=1');
await page.locator('[data-agent-action="export"]').first().click();
```

## Companion Python CLI (`imgpdf`)

```bash
imgpdf stamp input.pdf --watermark "CONFIDENTIAL" -o watermarked.pdf
```

## Frequently Asked Questions

### Can I tile a repeating watermark grid across the entire page?

Yes. Choose the "Tiled" placement to repeat text or logo watermarks in an angled mosaic across every page.

### Can I upload a PNG logo as my watermark?

Yes. Both custom text and transparent PNG/JPG logo watermarks are supported.
