---
title: "OpenPDF Documentation — Agent SDK, WebMCP, URL Deep-Links & Privacy Architecture"
description: "Complete developer and AI agent documentation for OpenPDF: 17 client-side PDF tools, window.openpdf headless SDK, WebMCP registration, URL query deep-links, and deterministic data-agent-* selectors."
url: "https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/docs/"
canonical: "https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/docs/"
last-updated: "2026-11-29"
site_type: "app"
updated: "2026-11-29"
---

# OpenPDF Documentation & Agent Integration Reference

OpenPDF is a 100% client-side PDF and image utility suite hosted statically at https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/. Every PDF merge, split, compression, password unlock, camera scan, annotation, signature, watermark, redaction, and comparison runs strictly inside local browser memory (WebAssembly + TypeScript) with zero server uploads.

AI agents can integrate with OpenPDF at four levels: (1) reading token-efficient Markdown twins (/index.md, /<slug>/index.md, /llms.txt, /llms-full.txt) and JSON schemas (/agent-tools.json, /openapi.json); (2) invoking window.openpdf.run(toolSlug, params) or window.openpdf.inspectPdf(bytes) headlessly in browser memory; (3) discovering registered browser tools via WebMCP (document.modelContext / navigator.modelContext); or (4) automating deterministic [data-agent-*] controls and ?sample=1 URL deep-links in Playwright.

## Key Links

- [OpenPDF Home](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/)
- [LLMs Index (`llms.txt`)](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/llms.txt)
- [Full Agent Specification (`llms-full.txt`)](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/llms-full.txt)
- [Tool Schemas (`agent-tools.json`)](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/agent-tools.json)
- [OpenAPI 3.1 Specification (`openapi.json`)](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/openapi.json)
- [GitHub Repository](https://github.com/Bennyhwanggggg/JPG-To-PDF-Converter)
