---
title: "Add Page Numbers to PDF Online — 6 Positions & Roman Numerals | OpenPDF"
description: "Insert clean vector page numbers into any PDF. Choose 6 header/footer positions, \"Page X of N\" or Roman formats, custom font size, margins, and skip cover pages."
url: "https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/page-numbers/"
canonical: "https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/page-numbers/"
last-updated: "2026-11-29"
tool: "page-numbers"
category: "edit-sign"
site_type: "app"
execution: "client-side-browser"
price_usd: 0
updated: "2026-11-29"
---

# Add Page Numbers — OpenPDF

> Insert clean vector page numbers into any PDF. Choose 6 header/footer positions, "Page X of N" or Roman formats, custom font size, margins, and skip cover pages.

- **Live Workspace:** [https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/page-numbers/](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/page-numbers/)
- **1-Click Sample Deep-Link:** [https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/page-numbers/?sample=1](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/page-numbers/?sample=1)
- **Accepted MIME Types:** `application/pdf`
- **Supported URL Query Params:** `?sample=1`, `?position=bottom-right`, `?format=page-n-of-total`
- **Execution Model:** 100% client-side in-browser (`window.openpdf.run('page-numbers', params)` & WebMCP `document.modelContext` / `navigator.modelContext`). Zero server uploads.

## Headless In-Browser SDK Usage (`window.openpdf`)

```javascript
const result = await window.openpdf.run('page-numbers', { file: pdfBytes, position: 'bottom-center', format: 'page-n-of-total' });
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
    "position": {
      "type": "string",
      "enum": [
        "bottom-center",
        "bottom-right",
        "bottom-left",
        "top-center",
        "top-right",
        "top-left"
      ],
      "default": "bottom-center"
    },
    "format": {
      "type": "string",
      "enum": [
        "page-n-of-total",
        "page-x-of-n",
        "n-slash-total",
        "page-n",
        "n",
        "roman-lower",
        "roman-upper"
      ],
      "default": "page-n-of-total"
    },
    "startPage": {
      "type": "integer",
      "minimum": 1,
      "default": 1
    },
    "startNumber": {
      "type": "integer",
      "minimum": 1,
      "default": 1
    },
    "fontSize": {
      "type": "number",
      "default": 11
    },
    "color": {
      "type": "string",
      "default": "#1e293b"
    },
    "outputName": {
      "type": "string",
      "default": "numbered-document"
    }
  }
}
```

## Playwright Deterministic UI Automation

```javascript
await page.goto('https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/page-numbers/?sample=1');
await page.locator('[data-agent-action="export"]').first().click();
```

## Companion Python CLI (`imgpdf`)

```bash
imgpdf stamp input.pdf --page-numbers bottom-center -o numbered.pdf
```

## Frequently Asked Questions

### Can I skip numbering on my cover page?

Yes. Set Start Page to 2 so page 1 stays clean while subsequent pages are numbered sequentially.

### Do page numbers align inside cropped PDFs?

Yes. OpenPDF aligns headers and footers directly to each page visible CropBox.
