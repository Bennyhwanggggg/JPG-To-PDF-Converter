---
title: "Compress PDF Online — Free, No Upload & Unlimited | OpenPDF"
description: "Reduce PDF file size for email and portal uploads with Lossless, Recommended, or Extreme compression. 100% local in-browser PDF compressor with zero uploads."
url: "https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/compress-pdf/"
canonical: "https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/compress-pdf/"
last-updated: "2026-11-29"
tool: "compress-pdf"
category: "optimize-security"
site_type: "app"
execution: "client-side-browser"
price_usd: 0
updated: "2026-11-29"
---

# Compress PDF — OpenPDF

> Reduce PDF file size for email and portal uploads with Lossless, Recommended, or Extreme compression. 100% local in-browser PDF compressor with zero uploads.

- **Live Workspace:** [https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/compress-pdf/](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/compress-pdf/)
- **1-Click Sample Deep-Link:** [https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/compress-pdf/?sample=1](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/compress-pdf/?sample=1)
- **Accepted MIME Types:** `application/pdf`
- **Supported URL Query Params:** `?sample=1`, `?level=extreme`
- **Execution Model:** 100% client-side in-browser (`window.openpdf.run('compress-pdf', params)` & WebMCP `document.modelContext` / `navigator.modelContext`). Zero server uploads.

## Headless In-Browser SDK Usage (`window.openpdf`)

```javascript
const result = await window.openpdf.run('compress-pdf', { file: pdfBytes, level: 'recommended' });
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
    "level": {
      "type": "string",
      "enum": [
        "lossless",
        "recommended",
        "extreme"
      ],
      "default": "recommended"
    },
    "outputName": {
      "type": "string",
      "default": "compressed"
    }
  }
}
```

## Playwright Deterministic UI Automation

```javascript
await page.goto('https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/compress-pdf/?sample=1');
await page.locator('[data-agent-action="export"]').first().click();
```

## Companion Python CLI (`imgpdf`)

```bash
imgpdf info input.pdf
```

## Frequently Asked Questions

### What is the difference between Lossless, Recommended, and Extreme compression?

Lossless compacts PDF cross-reference tables into object streams without changing pixels; Recommended (~130 DPI) balances crisp text and high savings; Extreme (~85 DPI) maximizes size reduction.

### Could Recommended compression make a tiny text-only PDF larger?

No. OpenPDF compares against lossless output and automatically returns the smaller file.
