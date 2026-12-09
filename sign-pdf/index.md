---
title: "Sign PDF Online — Free Electronic Signature in Browser | OpenPDF"
description: "Sign PDF contracts and forms privately in your browser. Draw smooth touch/mouse signatures, type cursive signatures, upload signature PNGs, add date stamps, and apply to one or all pages."
url: "https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/sign-pdf/"
canonical: "https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/sign-pdf/"
last-updated: "2026-11-29"
tool: "sign-pdf"
category: "edit-sign"
site_type: "app"
execution: "client-side-browser"
price_usd: 0
updated: "2026-11-29"
---

# Sign PDF — OpenPDF

> Sign PDF contracts and forms privately in your browser. Draw smooth touch/mouse signatures, type cursive signatures, upload signature PNGs, add date stamps, and apply to one or all pages.

- **Live Workspace:** [https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/sign-pdf/](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/sign-pdf/)
- **1-Click Sample Deep-Link:** [https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/sign-pdf/?sample=1](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/sign-pdf/?sample=1)
- **Accepted MIME Types:** `application/pdf`
- **Supported URL Query Params:** `?sample=1`
- **Execution Model:** 100% client-side in-browser (`window.openpdf.run('sign-pdf', params)` & WebMCP `document.modelContext` / `navigator.modelContext`). Zero server uploads.

## Headless In-Browser SDK Usage (`window.openpdf`)

```javascript
const result = await window.openpdf.run('sign-pdf', { file: pdfBytes, signerName: 'Alex Rivera', dateText: '2026-11-29' });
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
    "signatures": {
      "type": "array",
      "description": "Signature placements with normalized x, y, width, height and pngBytes.",
      "items": {
        "type": "object"
      }
    },
    "signerName": {
      "type": "string",
      "description": "Typed signer name (renders signature stamp automatically if signatures omitted)."
    },
    "dateText": {
      "type": "string",
      "description": "Optional date caption stamped under the signature."
    },
    "applyToAllPages": {
      "type": "boolean",
      "default": false
    },
    "outputName": {
      "type": "string",
      "default": "signed-document"
    }
  }
}
```

## Playwright Deterministic UI Automation

```javascript
await page.goto('https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/sign-pdf/?sample=1');
await page.locator('[data-agent-action="export"]').first().click();
```

## Companion Python CLI (`imgpdf`)

```bash
imgpdf stamp contract.pdf --watermark "Signed: Alex Rivera" -o signed.pdf
```

## Frequently Asked Questions

### Is my signature ever uploaded or stored externally?

Never. Your drawn, typed, or uploaded signature stays strictly in local browser memory.

### Can I apply initials across every page of a contract?

Yes. Enable "Apply to all pages" to stamp your initials or signature at the same spot on every page.
