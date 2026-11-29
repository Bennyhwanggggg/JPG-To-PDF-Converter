---
title: "Redact PDF Online — Permanent True Text-Destroying Redaction | OpenPDF"
description: "Permanently redact sensitive text, emails, phones, SSNs, cards, and graphics in PDFs 100% client-side. Pixel-flattens redacted pages and scrubs metadata so text is unrecoverable."
url: "https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/redact-pdf/"
canonical: "https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/redact-pdf/"
last-updated: "2026-11-29"
tool: "redact-pdf"
category: "optimize-security"
site_type: "app"
execution: "client-side-browser"
price_usd: 0
updated: "2026-11-29"
---

# Redact PDF — OpenPDF

> Permanently redact sensitive text, emails, phones, SSNs, cards, and graphics in PDFs 100% client-side. Pixel-flattens redacted pages and scrubs metadata so text is unrecoverable.

- **Live Workspace:** [https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/redact-pdf/](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/redact-pdf/)
- **1-Click Sample Deep-Link:** [https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/redact-pdf/?sample=1](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/redact-pdf/?sample=1)
- **Accepted MIME Types:** `application/pdf`
- **Supported URL Query Params:** `?sample=1`, `?search=CONFIDENTIAL`
- **Execution Model:** 100% client-side in-browser (`window.openpdf.run('redact-pdf', params)` & WebMCP `document.modelContext` / `navigator.modelContext`). Zero server uploads.

## Headless In-Browser SDK Usage (`window.openpdf`)

```javascript
const result = await window.openpdf.run('redact-pdf', { file: pdfBytes, search: 'CONFIDENTIAL' });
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
    "search": {
      "type": "string",
      "description": "Literal or regex pattern to locate and irreversibly burn out."
    },
    "useRegex": {
      "type": "boolean",
      "default": false
    },
    "caseSensitive": {
      "type": "boolean",
      "default": false
    },
    "redactions": {
      "type": "array",
      "description": "Explicit normalized (0..1) redaction boxes { pageIndex, x, y, width, height }.",
      "items": {
        "type": "object"
      }
    },
    "dpi": {
      "type": "integer",
      "default": 200
    },
    "outputName": {
      "type": "string",
      "default": "redacted-document"
    }
  }
}
```

## Playwright Deterministic UI Automation

```javascript
await page.goto('https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/redact-pdf/?sample=1');
await page.locator('[data-agent-action="export"]').first().click();
```

## Companion Python CLI (`imgpdf`)

```bash
imgpdf info redacted.pdf
```

## Frequently Asked Questions

### Can hidden text be copied from underneath an OpenPDF redaction?

No. Redacted pages are flattened into sanitized pixel bitmaps with opaque fill burned over redaction boxes before encoding into a fresh metadata-scrubbed PDF.

### What PII patterns can I auto-detect in one click?

Built-in 1-click chips scan all pages for Emails, Phone Numbers, SSNs, and Payment Card numbers.
