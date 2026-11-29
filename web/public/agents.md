---
title: "OpenPDF Agent Integration Guide (AGENTS.md)"
description: "How AI agents should discover, inspect, and execute PDF & image workflows on OpenPDF."
url: "https://openpdf.bennyhwang.me/AGENTS.md"
canonical: "https://openpdf.bennyhwang.me/AGENTS.md"
last-updated: "2026-11-29"
updated: "2026-11-29"
---

# AGENTS.md — Using OpenPDF as an AI Agent

OpenPDF (https://openpdf.bennyhwang.me/) is a 100% client-side, zero-upload PDF & image studio with 17 tools.

## Recommended Integration Order

1. **Read Markdown Twins for Documentation (Low Token Cost):**
   - Overview: `https://openpdf.bennyhwang.me/llms.txt` or `https://openpdf.bennyhwang.me/index.md`
   - Tool-specific docs: `https://openpdf.bennyhwang.me/<tool-slug>/index.md` or `https://openpdf.bennyhwang.me/<tool-slug>.md`
   - Full JSON Schemas: `https://openpdf.bennyhwang.me/agent-tools.json`
2. **Execute Headlessly in Browser via `window.openpdf` (Fastest & Most Reliable):**
   - Call `await window.openpdf.inspectPdf(pdfBytes)` to read page dimensions, text coordinates, and image boxes.
   - Call `await window.openpdf.run('<tool-slug>', params)` to run any of the 17 tools directly in memory and receive `{ ok, filename, mimeType, sizeBytes, bytes, base64, details }`.
3. **Use WebMCP When Available:**
   - OpenPDF registers `openpdf_inspect_pdf` and `openpdf_<tool_slug>` on `document.modelContext` and `navigator.modelContext`.
4. **Drive the UI Deterministically via URL Params + `data-agent-*`:**
   - Navigate to `https://openpdf.bennyhwang.me/<tool-slug>/?sample=1`, wait for `[data-agent-status="idle"]` or `[data-agent-status="ready"]`, and click `[data-agent-action="export"]`.
5. **Local Shell / CI Fallback:**
   - Use the Python CLI `imgpdf` from `https://github.com/Bennyhwanggggg/JPG-To-PDF-Converter`.
