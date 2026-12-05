---
title: "Organise PDF Pages Online — Reorder, Delete & Duplicate Free | OpenPDF"
description: "Rearrange PDF pages visually with drag-and-drop thumbnails. Delete unwanted pages, duplicate sections, and rotate individual pages 100% locally in your browser."
url: "https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/organise-pdf/"
canonical: "https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/organise-pdf/"
last-updated: "2026-11-29"
tool: "organise-pdf"
category: "organize"
site_type: "app"
execution: "client-side-browser"
price_usd: 0
updated: "2026-11-29"
---

# Organise PDF — OpenPDF

> Rearrange PDF pages visually with drag-and-drop thumbnails. Delete unwanted pages, duplicate sections, and rotate individual pages 100% locally in your browser.

- **Live Workspace:** [https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/organise-pdf/](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/organise-pdf/)
- **1-Click Sample Deep-Link:** [https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/organise-pdf/?sample=1](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/organise-pdf/?sample=1)
- **Accepted MIME Types:** `application/pdf`, `image/jpeg`, `image/png`, `image/webp`, `image/gif`, `image/bmp`, `image/tiff`, `image/svg+xml`, `image/avif`, `image/x-icon`, `image/heic`
- **Supported URL Query Params:** `?sample=1`
- **Execution Model:** 100% client-side in-browser (`window.openpdf.run('organise-pdf', params)` & WebMCP `document.modelContext` / `navigator.modelContext`). Zero server uploads.

## Headless In-Browser SDK Usage (`window.openpdf`)

```javascript
const result = await window.openpdf.run('organise-pdf', { file: pdfBytes, pageOrder: [2, 1] });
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
    "pageOrder": {
      "type": "array",
      "description": "1-based page numbers in desired output order (can repeat to duplicate or omit to delete).",
      "items": {
        "type": "integer",
        "minimum": 1
      }
    },
    "rotations": {
      "type": "object",
      "description": "Map of 0-based output page index to orthogonal rotation delta (90, 180, 270)."
    },
    "outputName": {
      "type": "string",
      "default": "organised-document"
    }
  }
}
```

## Playwright Deterministic UI Automation

```javascript
await page.goto('https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/organise-pdf/?sample=1');
await page.locator('[data-agent-action="export"]').first().click();
```

## Companion Python CLI (`imgpdf`)

```bash
imgpdf merge reordered1.pdf reordered2.pdf -o organised.pdf
```

## Frequently Asked Questions

### Can I reorder pages on a touchscreen phone or tablet?

Yes. Dedicated touch drag handles and quick move buttons make rearranging PDF pages smooth on Mobile Safari and Android.

### Can I undo an accidental page deletion or reorder?

Yes. Use Undo/Redo (Ctrl/Cmd+Z or toolbar controls) to revert page deletions, rotations, and reorders.
