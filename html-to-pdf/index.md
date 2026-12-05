---
title: "HTML to PDF Converter Online — Live Sandboxed Preview | OpenPDF"
description: "Convert HTML code or .html files to multi-page A4 or Letter PDFs 100% client-side. Includes Invoice, Resume, and Report templates plus a sandboxed live preview."
url: "https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/html-to-pdf/"
canonical: "https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/html-to-pdf/"
last-updated: "2026-11-29"
tool: "html-to-pdf"
category: "convert"
site_type: "app"
execution: "client-side-browser"
price_usd: 0
updated: "2026-11-29"
---

# HTML to PDF — OpenPDF

> Convert HTML code or .html files to multi-page A4 or Letter PDFs 100% client-side. Includes Invoice, Resume, and Report templates plus a sandboxed live preview.

- **Live Workspace:** [https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/html-to-pdf/](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/html-to-pdf/)
- **1-Click Sample Deep-Link:** [https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/html-to-pdf/?sample=1](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/html-to-pdf/?sample=1)
- **Accepted MIME Types:** `text/html`, `text/plain`
- **Supported URL Query Params:** `?sample=1`, `?pageSize=a4`
- **Execution Model:** 100% client-side in-browser (`window.openpdf.run('html-to-pdf', params)` & WebMCP `document.modelContext` / `navigator.modelContext`). Zero server uploads.

## Headless In-Browser SDK Usage (`window.openpdf`)

```javascript
const result = await window.openpdf.run('html-to-pdf', { html: '<h1>Invoice #104</h1><p>Paid in full.</p>', pageSize: 'a4' });
if (result.ok) {
  console.log(result.filename, result.mimeType, result.sizeBytes, result.details);
}
```

## Input JSON Schema

```json
{
  "type": "object",
  "required": [
    "html"
  ],
  "properties": {
    "html": {
      "type": "string",
      "description": "HTML document or fragment string to render into vector PDF."
    },
    "pageSize": {
      "type": "string",
      "enum": [
        "a4",
        "letter"
      ],
      "default": "a4"
    },
    "orientation": {
      "type": "string",
      "enum": [
        "portrait",
        "landscape"
      ],
      "default": "portrait"
    },
    "marginPt": {
      "type": "number",
      "default": 44
    },
    "title": {
      "type": "string"
    },
    "outputName": {
      "type": "string",
      "default": "html-document"
    }
  }
}
```

## Playwright Deterministic UI Automation

```javascript
await page.goto('https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/html-to-pdf/?sample=1');
await page.locator('[data-agent-action="export"]').first().click();
```

## Companion Python CLI (`imgpdf`)

```bash
imgpdf info report.pdf
```

## Frequently Asked Questions

### Is text in HTML to PDF output selectable and searchable?

Yes. OpenPDF renders true vector PDF text, code blocks, lists, and bordered tables with automatic multi-page wrapping.

### Is pasting untrusted HTML safe in OpenPDF?

Yes. The live preview strips active scripts/handlers and renders inside a strict sandbox="" iframe with script execution disabled.
