---
title: "Rotate PDF Online — Lossless Per-Page & Batch Portrait/Landscape | OpenPDF"
description: "Rotate upside-down or sideways PDF pages by 90°, 180°, or 270° losslessly and save permanently. Filter by all, portrait, landscape, odd, or even pages."
url: "https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/rotate-pdf/"
canonical: "https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/rotate-pdf/"
last-updated: "2026-11-29"
tool: "rotate-pdf"
category: "organize"
site_type: "app"
execution: "client-side-browser"
price_usd: 0
updated: "2026-11-29"
---

# Rotate PDF — OpenPDF

> Rotate upside-down or sideways PDF pages by 90°, 180°, or 270° losslessly and save permanently. Filter by all, portrait, landscape, odd, or even pages.

- **Live Workspace:** [https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/rotate-pdf/](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/rotate-pdf/)
- **1-Click Sample Deep-Link:** [https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/rotate-pdf/?sample=1](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/rotate-pdf/?sample=1)
- **Accepted MIME Types:** `application/pdf`
- **Supported URL Query Params:** `?sample=1`, `?angle=90`
- **Execution Model:** 100% client-side in-browser (`window.openpdf.run('rotate-pdf', params)` & WebMCP `document.modelContext` / `navigator.modelContext`). Zero server uploads.

## Headless In-Browser SDK Usage (`window.openpdf`)

```javascript
const result = await window.openpdf.run('rotate-pdf', { file: pdfBytes, angle: 90, target: 'all' });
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
    "angle": {
      "type": "integer",
      "enum": [
        90,
        180,
        270,
        -90
      ],
      "default": 90
    },
    "target": {
      "type": "string",
      "enum": [
        "all",
        "even",
        "odd",
        "portrait",
        "landscape"
      ],
      "default": "all"
    },
    "outputName": {
      "type": "string",
      "default": "rotated-document"
    }
  }
}
```

## Playwright Deterministic UI Automation

```javascript
await page.goto('https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/rotate-pdf/?sample=1');
await page.locator('[data-agent-action="export"]').first().click();
```

## Companion Python CLI (`imgpdf`)

```bash
imgpdf rotate input.pdf --angle 90 -o rotated.pdf
```

## Frequently Asked Questions

### Is rotation saved permanently in the exported PDF?

Yes. Orthogonal /Rotate page attributes are saved directly into the output PDF.

### Can I rotate only landscape pages in a mixed scan batch?

Yes. Target portrait or landscape pages specifically with one click.
