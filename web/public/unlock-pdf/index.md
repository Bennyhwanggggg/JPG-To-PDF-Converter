---
title: "Unlock PDF Online — Remove PDF Password & Restrictions Locally | OpenPDF"
description: "Unlock password-protected PDFs (using your password) or strip owner print/copy restrictions into a clean unencrypted PDF — 100% locally in your browser."
url: "https://openpdf.bennyhwang.me/unlock-pdf/"
canonical: "https://openpdf.bennyhwang.me/unlock-pdf/"
last-updated: "2026-11-29"
tool: "unlock-pdf"
category: "optimize-security"
site_type: "app"
execution: "client-side-browser"
price_usd: 0
updated: "2026-11-29"
---

# Unlock PDF — OpenPDF

> Unlock password-protected PDFs (using your password) or strip owner print/copy restrictions into a clean unencrypted PDF — 100% locally in your browser.

- **Live Workspace:** [https://openpdf.bennyhwang.me/unlock-pdf/](https://openpdf.bennyhwang.me/unlock-pdf/)
- **1-Click Sample Deep-Link:** [https://openpdf.bennyhwang.me/unlock-pdf/?sample=1](https://openpdf.bennyhwang.me/unlock-pdf/?sample=1)
- **Accepted MIME Types:** `application/pdf`
- **Supported URL Query Params:** `?sample=1`
- **Execution Model:** 100% client-side in-browser (`window.openpdf.run('unlock-pdf', params)` & WebMCP `document.modelContext` / `navigator.modelContext`). Zero server uploads.

## Headless In-Browser SDK Usage (`window.openpdf`)

```javascript
const result = await window.openpdf.run('unlock-pdf', { file: pdfBytes, password: '' });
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
    "password": {
      "type": "string",
      "default": "",
      "description": "Optional user open password."
    },
    "outputName": {
      "type": "string",
      "default": "unlocked"
    }
  }
}
```

## Playwright Deterministic UI Automation

```javascript
await page.goto('https://openpdf.bennyhwang.me/unlock-pdf/?sample=1');
await page.locator('[data-agent-action="export"]').first().click();
```

## Companion Python CLI (`imgpdf`)

```bash
imgpdf info unlocked.pdf
```

## Frequently Asked Questions

### Can OpenPDF remove owner restrictions without a password?

Yes. PDFs that open without a user prompt but block printing or copying are unlocked automatically.

### Is my PDF password ever sent over the internet?

Never. Decryption runs strictly in local browser memory via PDF.js and pdf-lib.
