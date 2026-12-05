---
title: "OpenPDF Agent Integration Guide (AGENTS.md)"
description: "How AI agents should discover, inspect, and execute PDF & image workflows on OpenPDF."
url: "https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/AGENTS.md"
canonical: "https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/AGENTS.md"
last-updated: "2026-11-29"
updated: "2026-11-29"
---

# AGENTS.md — Using OpenPDF as an AI Agent

OpenPDF (https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/) is a 100% client-side, zero-upload PDF & image studio with 17 tools.

## Recommended Integration Order

1. **Read Markdown Twins for Documentation (Low Token Cost):**
   - Overview: `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/llms.txt` or `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/index.md`
   - Tool-specific docs: `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/<tool-slug>/index.md` or `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/<tool-slug>.md`
   - Full JSON Schemas: `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/agent-tools.json`
2. **Execute Headlessly in Browser via `window.openpdf` (Fastest & Most Reliable):**
   - Call `await window.openpdf.inspectPdf(pdfBytes)` to read page dimensions, text coordinates, and image boxes.
   - Call `await window.openpdf.run('<tool-slug>', params)` to run any of the 17 tools directly in memory and receive `{ ok, filename, mimeType, sizeBytes, bytes, base64, details }`.
3. **Use WebMCP When Available:**
   - OpenPDF registers `openpdf_inspect_pdf` and `openpdf_<tool_slug>` on `document.modelContext` and `navigator.modelContext`.
4. **Drive the UI Deterministically via URL Params + `data-agent-*`:**
   - Navigate to `https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/<tool-slug>/?sample=1`, wait for `[data-agent-status="idle"]` or `[data-agent-status="ready"]`, and click `[data-agent-action="export"]`.
5. **Local Shell / CI Fallback:**
   - Use the Python CLI `imgpdf` from `https://github.com/Bennyhwanggggg/JPG-To-PDF-Converter`.
