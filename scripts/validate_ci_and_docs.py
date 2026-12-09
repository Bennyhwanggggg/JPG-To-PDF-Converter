#!/usr/bin/env python3
"""Automated CI/CD workflow, Offline PWA, Default GitHub Pages, Is Agentic, SEO, and docs validator.

Kept in `scripts/validate_ci_and_docs.py` to avoid path overlap with `tests/`
and `web/` owned by parallel feature branches. Executed on every CI run via
`python3 scripts/validate_ci_and_docs.py -v` (and compatible with `pytest`).
"""

from __future__ import annotations

import json
import re
import struct
import sys
import tempfile
import unittest
import xml.etree.ElementTree as ET
import zlib
from html.parser import HTMLParser
from pathlib import Path
from typing import Any

try:
    import tomllib  # Python 3.11+
except ModuleNotFoundError:  # pragma: no cover - Python 3.10 fallback
    tomllib = None  # type: ignore[assignment]

import yaml

REPO_ROOT = Path(__file__).resolve().parent.parent
ROOT = REPO_ROOT
CI_WORKFLOW = REPO_ROOT / ".github" / "workflows" / "ci.yml"
PAGES_WORKFLOW = REPO_ROOT / ".github" / "workflows" / "deploy-pages.yml"
WEB_DIST = REPO_ROOT / "web" / "dist"
WEB_PUBLIC_CNAME = REPO_ROOT / "web" / "public" / "CNAME"
ROOT_CNAME = REPO_ROOT / "CNAME"
PYPROJECT_TOML = REPO_ROOT / "pyproject.toml"
ROOT_PACKAGE_JSON = REPO_ROOT / "package.json"
ROOT_RUN_WEB_SCRIPT = REPO_ROOT / "scripts" / "run-web.mjs"
ROOT_START_SH = REPO_ROOT / "start.sh"
ROOT_MAKEFILE = REPO_ROOT / "Makefile"
ROOT_NVMRC = REPO_ROOT / ".nvmrc"
ROOT_NODE_VERSION = REPO_ROOT / ".node-version"
ROOT_PYTHON_VERSION = REPO_ROOT / ".python-version"
WEB_PACKAGE_JSON = REPO_ROOT / "web" / "package.json"
WEB_ENSURE_DIST_SCRIPT = REPO_ROOT / "web" / "scripts" / "ensure-dist-build.mjs"
WEB_ROOT_LAUNCHER_TEST = REPO_ROOT / "web" / "tests" / "rootLauncher.test.ts"
LOCAL_DEV_DOC = REPO_ROOT / "docs" / "LOCAL_DEVELOPMENT.md"
TECH_STACK_DOC = REPO_ROOT / "docs" / "TECH_STACK.md"
DOCS_ASSETS_DIR = REPO_ROOT / "docs" / "assets"
MAIN_PY = REPO_ROOT / "main.py"
WEB_VITE_CONFIG = REPO_ROOT / "web" / "vite.config.ts"
USER_JOURNEYS_SPEC = REPO_ROOT / "web" / "e2e" / "user-journeys-complete.spec.ts"
PYTHON_FUZZ_SUITE = REPO_ROOT / "tests" / "test_fuzz_cli_and_engine.py"
WEB_ENGINE_FUZZ_SUITE = REPO_ROOT / "web" / "src" / "lib" / "__tests__" / "fuzzEngines.test.ts"
FUZZ_TESTING_DOC = REPO_ROOT / "docs" / "FUZZ_TESTING.md"
WEB_CHAOS_E2E_SPEC = REPO_ROOT / "web" / "e2e" / "fuzz-ui-chaos.spec.ts"
WEB_MOBILE_LAYOUT_SPEC = REPO_ROOT / "web" / "e2e" / "mobile-layout.spec.ts"
REMOVED_AGENT_MODAL = REPO_ROOT / "web" / "src" / "components" / "AgentGuideModal.tsx"

GITHUB_PAGES_ORIGIN = "https://bennyhwanggggg.github.io"
GITHUB_PAGES_BASE_PATH = "/JPG-To-PDF-Converter/"
CANONICAL_BASE_URL = f"{GITHUB_PAGES_ORIGIN}{GITHUB_PAGES_BASE_PATH}"
GITHUB_REPO_URL = "https://github.com/Bennyhwanggggg/JPG-To-PDF-Converter"
FORBIDDEN_CUSTOM_DOMAIN_TOKEN = "bennyhwang" + ".me"

PNG_MAGIC_BYTES = b"\x89PNG\r\n\x1a\n"
EXPECTED_PWA_PNG_ICONS: dict[str, tuple[int, int]] = {
    "apple-touch-icon.png": (180, 180),
    "icon-192.png": (192, 192),
    "icon-512.png": (512, 512),
    "icon-maskable-512.png": (512, 512),
}

SIBLING_PR_ALLOWLIST: set[Path] = {
    REPO_ROOT / "docs" / "CLI_REFERENCE.md",
}

ALL_17_TOOL_SLUGS: tuple[str, ...] = (
    "merge-pdf",
    "split-pdf",
    "organise-pdf",
    "jpg-to-pdf",
    "pdf-to-jpg",
    "compress-pdf",
    "unlock-pdf",
    "pdf-scanner",
    "edit-pdf",
    "sign-pdf",
    "page-numbers",
    "watermark-pdf",
    "crop-pdf",
    "rotate-pdf",
    "html-to-pdf",
    "redact-pdf",
    "compare-pdf",
)

EXPECTED_DOC_SECTIONS: dict[str, list[str]] = {
    "README.md": [
        "# OpenPDF",
        "## All 17 Free Client-Side OpenPDF Tools",
        "## Key Capabilities",
        "## Quickstart",
        "## CI/CD & Automatic GitHub Pages Deployment",
        "## Documentation Index",
    ],
    "AGENTS.md": [
        "# AGENTS.md",
        "## 1. Architecture & Repository Surfaces",
        "## 2. Non-Negotiable Engineering & Safety Rules",
        "## 3. Verification Commands",
        "## 4. Documentation Map",
    ],
    "docs/WEB_STUDIO.md": [
        "# OpenPDF Web Studio",
        "## 1. Architectural Overview & Calm Design Principles",
        "## 2. All 17 Free Client-Side OpenPDF Tools",
        "## 3. Verification Commands",
    ],
    "docs/LOCAL_DEVELOPMENT.md": [
        "# Local Development & Full-Stack Setup Guide",
        "## 1. Architecture & Frontend / Backend Topology (Read First)",
        "## 2. Frontend Web Studio (`web/` — Dev Mode & HMR)",
        "## 3. Full Production Parity Locally (Offline PWA, `sw.js`, Prerendered SEO Routes & Subpath)",
        "## 4. Python CLI & Batch Engine (`imgpdf` / `jpg2pdf` / `main.py`)",
        "## 5. All Local Test, Fuzz & Validation Suites",
        "## 6. Prerequisites, Runtime Pins & Troubleshooting",
    ],
    "docs/CLI.md": [
        "# `imgpdf` CLI Architecture & Reference",
        "## 1. Package Architecture",
        "## 2. Format Compatibility Matrix",
        "## 3. Subcommand Reference",
    ],
    "docs/PWA_OFFLINE.md": [
        "# Offline PWA & Native App Architecture: OpenPDF v3.3",
        "## 1. Executive Summary & Offline-First Philosophy",
        "## 2. Service Worker (`sw.js`) Precache & Runtime Caching Strategy",
        "## 3. Cross-Platform Installability (`manifest.webmanifest` + Raster PNG Icons)",
        "## 4. Install UX, Safari Guidance & Standalone Polish",
        "## 5. Automated Offline Verification & Host-Network Safety",
    ],
    "docs/AGENTIC_DESIGN.md": [
        "# Agent-First Architecture & `Is Agentic` Specification",
        "## 1. Executive Summary & Zero-Backend Agent-First Philosophy",
        "## 2. `Is Agentic` Scoring Methodology & Static-Pages Signal Matrix",
        "## 3. Static Discovery Artifacts (`llms.txt`, `.md` Twins, `.well-known/` & `agent-tools.json`)",
        "## 4. `window.openpdf` Global JavaScript SDK",
        "## 5. WebMCP (`document.modelContext` & `navigator.modelContext`)",
        "## 6. Deterministic `data-agent-*` DOM Contract & URL Query Deep-Linking",
        "## 7. Companion Python CLI (`imgpdf` / `jpg2pdf`) for Terminal-Only Agents",
        "## 8. Verification, CI Guards & Live `Is Agentic` Audit Protocol",
    ],
    "docs/SEO_STRATEGY.md": [
        "# SEO & Static Route Pre-Rendering Architecture: OpenPDF v3.0",
        "## 1. Executive Summary & Strategic SEO Positioning",
        "## 2. Why Static Route Pre-Rendering Is Mandatory on GitHub Pages",
        "## 3. Canonical URL Taxonomy & 17-Tool Keyword Matrix",
        "## 4. Semantic HTML5 Landmark Hierarchy & Internal Linking",
        "## 5. Per-Route `<head>` Metadata & Social Card Specification",
        "## 6. JSON-LD Structured Data Specification (`WebApplication` + `FAQPage`)",
        "## 7. Crawl Infrastructure: `sitemap.xml`, `robots.txt` & `manifest.webmanifest`",
        "## 8. Mobile-First Indexing, Core Web Vitals & Zero-Bloat Performance",
        "## 9. Automated SEO & Pre-Render Verification Checklist",
    ],
    "docs/COMPETITIVE_RESEARCH.md": [
        "# Competitive Research",
        "## 1. Executive Summary",
        "## 3. Online Web Tools Landscape",
        "### 3.2 17-Tool Competitive Parity, Paywall & Privacy Matrix",
        "### 3.3 Mobile Web & Responsive Desktop UX Teardown",
        "## 4. CLI & Open-Source Library Landscape",
        "## 6. Concrete Product Decisions Adopted for v2.0",
    ],
    "docs/MOBILE_UX.md": [
        "# Mobile Safari & Responsive Web UX Architecture",
        "## 1. Why Mobile Safari Is a First-Class Engineering Target",
        "## 2. Competitive UX Patterns Adopted",
        "## 3. Dynamic Viewport Units & Safe-Area Geometry",
        "## 4. Preventing Mobile Safari Input Auto-Zoom",
        "## 5. Pointer-Event Touch Drag-and-Drop",
        "## 6. Apple HIG Touch Targets",
        "## 7. Swipeable Full-Screen Page Preview Modal",
        "## 8. Workspace Undo / Redo Stack & Non-Blocking Undo Toasts",
        "## 9. Web Share API",
        "## 10. Mobile Safari Canvas",
        "## 11. WebKit Mobile Safari Automated CI Verification",
    ],
    "docs/PRD.md": [
        "# Product Requirements Document",
        "## 1. Product Vision & Objectives",
        "## 2. Target User Personas",
        "## 3. Supported Format Matrix",
        "## 4. Core Functional Workflows & Requirements",
    ],
    "docs/ARCHITECTURE.md": [
        "# System Architecture",
        "## 1. High-Level System Overview",
        "### 1.1 Tech Stack at a Glance",
        "## 2. Python CLI Architecture",
        "## 3. Static Client-Side Web Studio Architecture",
        "### 3.4 Static Route Pre-Rendering & SEO Build Pipeline",
        "## 4. CI/CD & GitHub Pages Hosting Pipeline",
    ],
    "docs/TECH_STACK.md": [
        "# OpenPDF Tech Stack & Runtime Architecture Guide",
        "## 1. High-Level Overview",
        "### 1.1 Executive Architectural Summary",
        "### 1.2 Tech Stack Matrix at a Glance",
        "## 2. System Topology & Visual Architecture Diagrams",
        "## 3. Deep-Dive Stack Subsections",
        "### 3.1 Web Studio Application & Responsive UI Layer",
        "### 3.2 Client-Side PDF, Image & Document Engines",
        "### 3.3 Offline PWA, Service Worker & Privacy Architecture",
        "### 3.4 AI, WebMCP & Agent Readiness Stack",
        "### 3.5 Python CLI & Core Image-to-PDF Engine",
        "### 3.6 Local Developer Experience & Build Orchestration",
        "### 3.7 Quality Engineering, Fuzzing, Mobile Regression & CI/CD Stack",
    ],
    "docs/TESTING.md": [
        "# Multi-Layer Testing & Quality Strategy",
        "## 1. Testing Philosophy & Pyramid",
        "## 3. Layer 2: Python CLI `pytest` Suite",
        "## 4. Layer 3 & 4: Web Studio Test Suites",
        "## 5. GitHub Actions CI Enforcement",
    ],
    "docs/USER_JOURNEYS.md": [
        "# Complete End-to-End User Journeys & Output Integrity Verification",
        "## 1. Journey Testing Philosophy & Zero-Crash Invariants",
        "## 2. Hub, Navigation, Deep-Linking, Theme, Install & 404 Recovery Journeys",
        "## 3. All-17-Tools Functional Journey & Byte-Verification Matrix",
        "## 4. Mobile Safari (`390×844` & `320×568`) & Offline PWA (`context.setOffline(true)`) Journeys",
        "## 5. Bugs Uncovered & Fixed via User Journey Verification",
        "## 6. GitHub Actions CI Enforcement & Local Commands",
    ],
    "docs/UI_CHAOS_TESTING.md": [
        "# UI Chaos, Malformed-File & Deterministic Monkey Testing",
        "## 1. Architecture & Invariant Harness",
        "## 2. Adversarial & Malformed File Upload Corpus",
        "## 3. XSS, Unicode & Extreme Input Fuzzing",
        "## 4. Race Conditions & Seeded Deterministic UI Monkey",
        "## 5. Crash-Prevention Guards & Vulnerabilities Fixed",
        "## 6. CI Enforcement & Verification Commands",
    ],
    "docs/CHANGELOG.md": [
        "# Changelog",
        "## [3.6.6]",
        "## [3.6.5]",
        "## [3.6.3]",
        "## [3.6.2]",
        "## [3.6.1]",
        "## [3.6.0]",
        "## [3.5.0]",
        "## [3.3.0]",
        "## [3.1.0]",
        "## [3.0.0]",
        "## [2.1.0]",
        "## [2.0.0]",
        "## [1.0.0] - 2019-12-17",
    ],
}

FENCED_CODE_BLOCK_RE = re.compile(r"```[\s\S]*?```", re.MULTILINE)
JSON_FENCE_RE = re.compile(r"```json\s*\n([\s\S]*?)```", re.MULTILINE)
MERMAID_OPEN_FENCE_RE = re.compile(r"^[ \t]*```mermaid[ \t]*$", re.MULTILINE)
MERMAID_FENCE_RE = re.compile(r"^[ \t]*```mermaid[ \t]*\n([\s\S]*?)^[ \t]*```[ \t]*$", re.MULTILINE)
VALID_MERMAID_HEADERS: tuple[str, ...] = (
    "flowchart",
    "graph",
    "sequenceDiagram",
    "classDiagram",
    "stateDiagram",
    "stateDiagram-v2",
    "erDiagram",
    "gantt",
    "pie",
    "mindmap",
    "timeline",
    "gitGraph",
    "journey",
    "quadrantChart",
    "C4Context",
    "architecture-beta",
    "block-beta",
)
PEP723_BLOCK_RE = re.compile(
    r"^# /// script\s*\n((?:#(?: .*|)\n)+)# ///\s*$",
    re.MULTILINE,
)
INLINE_LINK_RE = re.compile(r"!?\[[^\]]*\]\(([^)]+)\)")
REF_LINK_DEF_RE = re.compile(r"^\s*\[[^\]]+\]:\s*(\S+)", re.MULTILINE)
PLAYWRIGHT_INSTALL_RE = re.compile(r"npx\s+playwright\s+install\s+([^\n;&|]+)")
FENCE_LINE_RE = re.compile(r"^[ \t]*(`{3,}|~{3,})", re.MULTILINE)
HASHED_ASSET_ENTRY_RE = re.compile(r"assets/[^\s'\"`]+\.(?:js|mjs|css)")


class _SeoHtmlInspector(HTMLParser):
    """Extract `<title>`, `<link rel="canonical">`, and `application/ld+json` blocks."""

    def __init__(self) -> None:
        super().__init__()
        self._in_title = False
        self._in_ld_json = False
        self._title_chunks: list[str] = []
        self._current_ld_chunks: list[str] = []
        self.canonical_hrefs: list[str] = []
        self.ld_json_blocks: list[str] = []

    @property
    def title(self) -> str:
        return "".join(self._title_chunks).strip()

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        lower_tag = tag.lower()
        attr_map = {k.lower(): (v or "") for k, v in attrs}
        if lower_tag == "title":
            self._in_title = True
        elif lower_tag == "link":
            rel_tokens = attr_map.get("rel", "").lower().split()
            if "canonical" in rel_tokens and attr_map.get("href"):
                self.canonical_hrefs.append(attr_map["href"].strip())
        elif lower_tag == "script":
            if attr_map.get("type", "").strip().lower() == "application/ld+json":
                self._in_ld_json = True
                self._current_ld_chunks = []

    def handle_endtag(self, tag: str) -> None:
        lower_tag = tag.lower()
        if lower_tag == "title":
            self._in_title = False
        elif lower_tag == "script" and self._in_ld_json:
            self._in_ld_json = False
            self.ld_json_blocks.append("".join(self._current_ld_chunks).strip())

    def handle_data(self, data: str) -> None:
        if self._in_title:
            self._title_chunks.append(data)
        elif self._in_ld_json:
            self._current_ld_chunks.append(data)


def _collect_schema_types(node: Any) -> set[str]:
    found: set[str] = set()
    if isinstance(node, dict):
        raw_type = node.get("@type")
        if isinstance(raw_type, str):
            found.add(raw_type)
        elif isinstance(raw_type, list):
            found.update(str(t) for t in raw_type)
        for val in node.values():
            found.update(_collect_schema_types(val))
    elif isinstance(node, list):
        for item in node:
            found.update(_collect_schema_types(item))
    return found


def has_balanced_code_fences(markdown_text: str) -> bool:
    """Verify CommonMark code fences open and close cleanly."""
    open_marker: str | None = None
    for match in FENCE_LINE_RE.finditer(markdown_text):
        fence = match.group(1)
        if open_marker is None:
            open_marker = fence
        elif fence[0] == open_marker[0] and len(fence) >= len(open_marker):
            open_marker = None
    return open_marker is None


def validate_svg_diagram_file(svg_path: Path, tc: unittest.TestCase) -> None:
    """Validate that an architectural SVG file exists, parses as XML, has an explicit positive `viewBox`, and contains non-trivial visual elements."""
    tc.assertTrue(svg_path.is_file(), f"Missing referenced SVG diagram file: {svg_path}")
    raw_svg = svg_path.read_text(encoding="utf-8")
    tc.assertGreaterEqual(
        len(raw_svg.strip()),
        500,
        f"SVG diagram file {svg_path} is unexpectedly small ({len(raw_svg)} chars)",
    )

    try:
        root = ET.fromstring(raw_svg)
    except ET.ParseError as exc:
        tc.fail(f"SVG diagram {svg_path} is not well-formed XML: {exc}")
        return

    local_root_tag = root.tag.split("}", 1)[-1]
    tc.assertEqual(local_root_tag, "svg", f"{svg_path} root XML element must be `<svg>`, got `{root.tag}`")

    view_box_raw = (root.attrib.get("viewBox") or "").strip()
    tc.assertTrue(bool(view_box_raw), f"{svg_path} missing explicit `viewBox` attribute on `<svg>`")
    parts = [p for p in re.split(r"[\s,]+", view_box_raw) if p]
    tc.assertEqual(
        len(parts),
        4,
        f"{svg_path} `viewBox` must have 4 numeric components, got `{view_box_raw}`",
    )
    nums = [float(p) for p in parts]
    tc.assertGreater(nums[2], 100.0, f"{svg_path} `viewBox` width must be > 100, got {nums[2]}")
    tc.assertGreater(nums[3], 100.0, f"{svg_path} `viewBox` height must be > 100, got {nums[3]}")

    visual_tags = {"rect", "path", "line", "circle", "ellipse", "polygon", "polyline", "text"}
    visual_count = 0
    text_count = 0
    has_title = False
    for elem in root.iter():
        tag_name = elem.tag.split("}", 1)[-1]
        if tag_name in visual_tags:
            visual_count += 1
        if tag_name == "text" and (elem.text or "").strip():
            text_count += 1
        if tag_name == "title" and (elem.text or "").strip():
            has_title = True

    tc.assertTrue(has_title, f"{svg_path} must include a non-empty accessible `<title>` element")
    tc.assertGreaterEqual(
        visual_count,
        10,
        f"{svg_path} must contain at least 10 visual SVG elements, found {visual_count}",
    )
    tc.assertGreaterEqual(
        text_count,
        5,
        f"{svg_path} must contain at least 5 non-empty `<text>` labels, found {text_count}",
    )


def extract_and_validate_mermaid_blocks(
    markdown_text: str, source_label: str, tc: unittest.TestCase
) -> list[str]:
    """Verify all ```mermaid fenced code blocks close cleanly and start with a valid Mermaid diagram header."""
    tc.assertTrue(
        has_balanced_code_fences(markdown_text),
        f"Unbalanced code fences in {source_label}",
    )
    open_count = len(MERMAID_OPEN_FENCE_RE.findall(markdown_text))
    blocks = MERMAID_FENCE_RE.findall(markdown_text)
    tc.assertEqual(
        open_count,
        len(blocks),
        f"Unclosed or malformed ```mermaid code block in {source_label} (opened {open_count}, closed {len(blocks)})",
    )

    headers_found: list[str] = []
    for idx, block in enumerate(blocks):
        lines = [ln.strip() for ln in block.splitlines()]
        # Skip leading blank lines, `%%` comments, or optional `---` frontmatter config
        i = 0
        if i < len(lines) and lines[i] == "---":
            i += 1
            while i < len(lines) and lines[i] != "---":
                i += 1
            i += 1
        while i < len(lines) and (not lines[i] or lines[i].startswith("%%")):
            i += 1
        tc.assertLess(
            i,
            len(lines),
            f"Empty ```mermaid block #{idx + 1} in {source_label}",
        )
        first_stmt = lines[i]
        matched_header = next(
            (
                h
                for h in VALID_MERMAID_HEADERS
                if first_stmt == h or first_stmt.startswith(f"{h} ") or first_stmt.startswith(f"{h}\t")
            ),
            None,
        )
        tc.assertIsNotNone(
            matched_header,
            f"Invalid Mermaid diagram header `{first_stmt}` in {source_label} block #{idx + 1} (expected one of {VALID_MERMAID_HEADERS})",
        )
        assert matched_header is not None
        headers_found.append(matched_header)

        non_comment_lines = [ln for ln in lines if ln and not ln.startswith("%%")]
        tc.assertGreaterEqual(
            len(non_comment_lines),
            3,
            f"Mermaid block #{idx + 1} in {source_label} is trivially short",
        )
        if matched_header in ("flowchart", "graph"):
            subgraph_opens = sum(
                1 for ln in non_comment_lines if ln == "subgraph" or ln.startswith("subgraph ")
            )
            subgraph_ends = sum(1 for ln in non_comment_lines if ln == "end")
            tc.assertEqual(
                subgraph_opens,
                subgraph_ends,
                f"Unbalanced `subgraph` ({subgraph_opens}) vs `end` ({subgraph_ends}) in {source_label} Mermaid block #{idx + 1}",
            )

    return headers_found


def validate_built_seo_dist(dist_dir: Path, tc: unittest.TestCase) -> None:
    """Validate built `web/dist` static SEO & Is Agentic artifacts.

    Enforces zero `CNAME` file, `.nojekyll`, `llms.txt`, `llms-full.txt`, and
    default GitHub Pages (`https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/`
    or local root `https://bennyhwanggggg.github.io/` when built with `VITE_BASE_PATH=/`)
    consistency across `sitemap.xml`, `robots.txt`, and all 18 HTML routes.
    """
    sitemap_path = dist_dir / "sitemap.xml"
    robots_path = dist_dir / "robots.txt"
    llms_path = dist_dir / "llms.txt"
    cname_path = dist_dir / "CNAME"
    tc.assertTrue(sitemap_path.is_file(), f"Missing {sitemap_path}")
    tc.assertTrue(robots_path.is_file(), f"Missing {robots_path}")
    tc.assertFalse(
        cname_path.exists(),
        f"Unexpected {cname_path} present — default GitHub Pages must not emit CNAME",
    )

    has_agentic_dist = llms_path.is_file()

    # 1. Determine active base URL from sitemap.xml (strictly bennyhwanggggg.github.io, never custom domain)
    sitemap_raw = sitemap_path.read_text(encoding="utf-8")
    tc.assertNotIn(
        FORBIDDEN_CUSTOM_DOMAIN_TOKEN,
        sitemap_raw,
        "sitemap.xml must not contain legacy custom domain URLs",
    )
    root_xml = ET.fromstring(sitemap_raw)
    locs = {
        (elem.text or "").strip().rstrip("/") + "/"
        for elem in root_xml.iter()
        if elem.tag.endswith("loc") and (elem.text or "").strip()
    }

    allowed_bases = (CANONICAL_BASE_URL, f"{GITHUB_PAGES_ORIGIN}/")
    matched_base = next((b for b in allowed_bases if b in locs), None)
    tc.assertIsNotNone(
        matched_base,
        f"sitemap.xml missing root OpenPDF hub URL (expected `{CANONICAL_BASE_URL}` in {sorted(locs)[:5]})",
    )
    assert matched_base is not None
    expected_base = matched_base

    if has_agentic_dist:
        nojekyll_path = dist_dir / ".nojekyll"
        llms_full_path = dist_dir / "llms-full.txt"

        tc.assertTrue(
            nojekyll_path.is_file(),
            f"Missing {nojekyll_path} (required so GitHub Pages serves /.well-known/**)",
        )
        tc.assertTrue(llms_full_path.is_file(), f"Missing {llms_full_path}")

        llms_text = llms_path.read_text(encoding="utf-8")
        llms_full_text = llms_full_path.read_text(encoding="utf-8")
        tc.assertGreaterEqual(len(llms_text.strip()), 100, "llms.txt must have >= 100 chars")
        tc.assertGreaterEqual(
            len(llms_full_text.strip()), 200, "llms-full.txt must have >= 200 chars"
        )
        tc.assertIn(expected_base, llms_text, f"llms.txt must reference `{expected_base}`")
        tc.assertNotIn(
            FORBIDDEN_CUSTOM_DOMAIN_TOKEN,
            llms_text,
            "llms.txt must not contain legacy custom domain URLs",
        )
        tc.assertNotIn(
            FORBIDDEN_CUSTOM_DOMAIN_TOKEN,
            llms_full_text,
            "llms-full.txt must not contain legacy custom domain URLs",
        )
        for slug in ALL_17_TOOL_SLUGS:
            tc.assertIn(slug, llms_text, f"llms.txt missing tool slug `{slug}`")

    tc.assertIn(expected_base, locs, f"sitemap.xml missing root URL `{expected_base}`")
    for slug in ALL_17_TOOL_SLUGS:
        expected_loc = f"{expected_base}{slug}/"
        tc.assertIn(expected_loc, locs, f"sitemap.xml missing tool URL `{expected_loc}`")

    # 2. Validate robots.txt
    robots_text = robots_path.read_text(encoding="utf-8")
    tc.assertNotIn(
        FORBIDDEN_CUSTOM_DOMAIN_TOKEN,
        robots_text,
        "robots.txt must not contain legacy custom domain URLs",
    )
    tc.assertIn("User-agent:", robots_text, "robots.txt missing `User-agent:` directive")
    tc.assertIn("Allow:", robots_text, "robots.txt missing `Allow:` directive")
    tc.assertIn("sitemap.xml", robots_text, "robots.txt must reference `sitemap.xml`")
    if has_agentic_dist:
        tc.assertIn(
            f"{expected_base}sitemap.xml",
            robots_text,
            f"robots.txt Sitemap directive must point to `{expected_base}sitemap.xml`",
        )

    # 3. Validate root index.html + all 17 <slug>/index.html static pre-rendered pages
    routes: list[tuple[str, Path, str]] = [
        ("root", dist_dir / "index.html", expected_base),
        *[
            (slug, dist_dir / slug / "index.html", f"{expected_base}{slug}/")
            for slug in ALL_17_TOOL_SLUGS
        ],
    ]
    seen_titles: dict[str, str] = {}
    for route_id, html_path, expected_canonical in routes:
        tc.assertTrue(html_path.is_file(), f"Missing pre-rendered HTML route: {html_path}")
        inspector = _SeoHtmlInspector()
        inspector.feed(html_path.read_text(encoding="utf-8"))

        tc.assertTrue(inspector.title, f"Empty or missing <title> in {html_path}")
        tc.assertNotIn(
            inspector.title,
            seen_titles,
            f"Duplicate <title> `{inspector.title}` shared by `{route_id}` and `{seen_titles.get(inspector.title)}`",
        )
        seen_titles[inspector.title] = route_id

        tc.assertGreaterEqual(
            len(inspector.canonical_hrefs),
            1,
            f'Missing `<link rel="canonical">` in {html_path}',
        )
        normalized_canonical = inspector.canonical_hrefs[0].rstrip("/") + "/"
        tc.assertEqual(
            normalized_canonical,
            expected_canonical,
            f"Canonical mismatch in {html_path}: got `{inspector.canonical_hrefs[0]}`, expected `{expected_canonical}`",
        )

        tc.assertGreaterEqual(
            len(inspector.ld_json_blocks),
            1,
            f'Missing `<script type="application/ld+json">` in {html_path}',
        )
        page_schema_types: set[str] = set()
        for raw_ld in inspector.ld_json_blocks:
            parsed_ld = json.loads(raw_ld)
            page_schema_types.update(_collect_schema_types(parsed_ld))
        tc.assertTrue(
            bool(page_schema_types & {"WebApplication", "SoftwareApplication", "FAQPage"}),
            f"{html_path} JSON-LD missing expected Schema.org application/FAQ types: {page_schema_types}",
        )


def validate_manifest_json_object(manifest: Any, tc: unittest.TestCase) -> None:
    """Validate OpenPDF v3.3 `manifest.webmanifest` JSON structure."""
    tc.assertIsInstance(manifest, dict, "manifest.webmanifest must parse to a JSON object")
    assert isinstance(manifest, dict)

    tc.assertIn(
        "OpenPDF",
        str(manifest.get("name", "")),
        "manifest.webmanifest `name` must include `OpenPDF`",
    )
    tc.assertEqual(
        manifest.get("display"),
        "standalone",
        "manifest.webmanifest `display` must equal `'standalone'`",
    )

    icons = manifest.get("icons")
    tc.assertIsInstance(icons, list, "manifest.webmanifest `icons` must be a non-empty list")
    assert isinstance(icons, list)
    tc.assertGreaterEqual(len(icons), 3, "manifest.webmanifest must declare at least 3 icons")

    def _is_png_icon(icon: dict[str, Any]) -> bool:
        icon_type = str(icon.get("type", "")).lower()
        icon_src = str(icon.get("src", "")).lower().split("?", 1)[0]
        return "image/png" in icon_type or icon_src.endswith(".png")

    png_icons = [i for i in icons if isinstance(i, dict) and _is_png_icon(i)]
    has_192_png = any(
        "192x192" in str(i.get("sizes", "")).lower().split() for i in png_icons
    )
    has_512_png = any(
        "512x512" in str(i.get("sizes", "")).lower().split() for i in png_icons
    )
    has_maskable_png = any(
        "maskable" in str(i.get("purpose", "")).lower().split() for i in png_icons
    )
    tc.assertTrue(has_192_png, "manifest.webmanifest missing `192x192` PNG icon")
    tc.assertTrue(has_512_png, "manifest.webmanifest missing `512x512` PNG icon")
    tc.assertTrue(has_maskable_png, "manifest.webmanifest missing `maskable` PNG icon")

    shortcuts = manifest.get("shortcuts")
    tc.assertIsInstance(shortcuts, list, "manifest.webmanifest `shortcuts` must be a list")
    assert isinstance(shortcuts, list)
    tc.assertGreaterEqual(
        len(shortcuts),
        1,
        "manifest.webmanifest `shortcuts` must contain at least 1 shortcut",
    )
    for shortcut in shortcuts:
        tc.assertIsInstance(shortcut, dict)
        assert isinstance(shortcut, dict)
        tc.assertTrue(
            bool(str(shortcut.get("name", "")).strip()),
            f"Shortcut missing `name`: {shortcut!r}",
        )
        tc.assertTrue(
            bool(str(shortcut.get("url", "")).strip()),
            f"Shortcut missing `url`: {shortcut!r}",
        )

    file_handlers = manifest.get("file_handlers")
    tc.assertIsInstance(
        file_handlers, list, "manifest.webmanifest `file_handlers` must be a list"
    )
    assert isinstance(file_handlers, list)
    tc.assertGreaterEqual(
        len(file_handlers),
        1,
        "manifest.webmanifest `file_handlers` must register at least 1 OS file handler",
    )
    accepts_pdf = False
    for handler in file_handlers:
        tc.assertIsInstance(handler, dict)
        assert isinstance(handler, dict)
        tc.assertTrue(
            bool(str(handler.get("action", "")).strip()),
            f"file_handler missing `action`: {handler!r}",
        )
        accept_map = handler.get("accept")
        if isinstance(accept_map, dict) and "application/pdf" in accept_map:
            pdf_exts = accept_map["application/pdf"]
            if isinstance(pdf_exts, list) and ".pdf" in pdf_exts:
                accepts_pdf = True
    tc.assertTrue(
        accepts_pdf,
        "manifest.webmanifest `file_handlers` must accept `application/pdf` (`.pdf`)",
    )


def validate_built_pwa_dist(dist_dir: Path, tc: unittest.TestCase) -> None:
    """Validate built `web/dist` Offline PWA artifacts (`sw.js`, PNG icons, `manifest.webmanifest`)."""
    # 1. Verify dist/sw.js exists, contains hashed /assets/ entries including pdf.worker, and precaches tool routes
    sw_path = dist_dir / "sw.js"
    tc.assertTrue(sw_path.is_file(), f"Missing built Service Worker: {sw_path}")
    sw_text = sw_path.read_text(encoding="utf-8")
    tc.assertGreater(len(sw_text.strip()), 200, f"{sw_path} is unexpectedly short")
    tc.assertIsNotNone(
        HASHED_ASSET_ENTRY_RE.search(sw_text),
        f"{sw_path} must precache hashed `assets/*.js` / `assets/*.css` bundles",
    )
    tc.assertIn(
        "pdf.worker",
        sw_text,
        f"{sw_path} must precache the `pdf.worker` Web Worker bundle for 100% offline PDF execution",
    )
    tc.assertIn("caches", sw_text, f"{sw_path} missing Cache Storage API usage")
    tc.assertIn("skipWaiting", sw_text, f"{sw_path} missing `skipWaiting` update handling")
    for slug in ALL_17_TOOL_SLUGS:
        tc.assertIn(
            slug,
            sw_text,
            f"{sw_path} precache manifest missing OpenPDF tool route `{slug}`",
        )

    # 2. Verify raster PNG icons exist with valid \x89PNG\r\n\x1a\n magic bytes and IHDR dimensions
    for icon_name, (expected_w, expected_h) in EXPECTED_PWA_PNG_ICONS.items():
        icon_path = dist_dir / icon_name
        tc.assertTrue(icon_path.is_file(), f"Missing required raster PWA icon: {icon_path}")
        raw_bytes = icon_path.read_bytes()
        tc.assertGreaterEqual(
            len(raw_bytes),
            24,
            f"{icon_path} is too small ({len(raw_bytes)} bytes) to be a valid PNG",
        )
        tc.assertEqual(
            raw_bytes[:8],
            PNG_MAGIC_BYTES,
            f"{icon_path} does not start with valid PNG magic bytes {PNG_MAGIC_BYTES!r}",
        )
        tc.assertEqual(
            raw_bytes[12:16],
            b"IHDR",
            f"{icon_path} missing PNG IHDR header chunk",
        )
        width, height = struct.unpack(">II", raw_bytes[16:24])
        tc.assertEqual(
            (width, height),
            (expected_w, expected_h),
            f"{icon_path} expected dimensions {expected_w}x{expected_h}, got {width}x{height}",
        )

    # 3. Verify dist/manifest.webmanifest is valid JSON with standalone, 192/512/maskable PNGs, shortcuts & file_handlers
    manifest_path = dist_dir / "manifest.webmanifest"
    tc.assertTrue(manifest_path.is_file(), f"Missing {manifest_path}")
    manifest_data = json.loads(manifest_path.read_text(encoding="utf-8"))
    validate_manifest_json_object(manifest_data, tc)


def _make_minimal_png_bytes(width: int, height: int) -> bytes:
    """Create a valid minimal RGBA PNG byte sequence for unit self-tests."""

    def _chunk(chunk_type: bytes, data: bytes) -> bytes:
        crc = zlib.crc32(chunk_type + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + chunk_type + data + struct.pack(">I", crc)

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    row = b"\x00" + (b"\x4f\x46\xe5\xff" * width)
    compressed = zlib.compress(row * height, level=1)
    return PNG_MAGIC_BYTES + _chunk(b"IHDR", ihdr) + _chunk(b"IDAT", compressed) + _chunk(b"IEND", b"")


def load_workflow(path: Path) -> dict[Any, Any]:
    with path.open("r", encoding="utf-8") as fh:
        parsed = yaml.safe_load(fh)
    if not isinstance(parsed, dict):
        raise AssertionError(f"{path} did not parse into a YAML mapping")
    return parsed


def get_triggers(workflow: dict[Any, Any]) -> dict[str, Any]:
    """Handle PyYAML's YAML 1.1 parsing where unquoted `on:` becomes `True`."""
    triggers = workflow.get("on")
    if triggers is None and True in workflow:
        triggers = workflow[True]
    if not isinstance(triggers, dict):
        raise AssertionError(f"Expected mapping for workflow triggers, got: {triggers!r}")
    return triggers


def extract_markdown_links(markdown_text: str) -> list[str]:
    stripped = FENCED_CODE_BLOCK_RE.sub("", markdown_text)
    targets: list[str] = []
    for raw in INLINE_LINK_RE.findall(stripped):
        cleaned = raw.strip()
        if cleaned.startswith("<") and cleaned.endswith(">"):
            cleaned = cleaned[1:-1].strip()
        else:
            cleaned = cleaned.split()[0]
        targets.append(cleaned)
    for raw in REF_LINK_DEF_RE.findall(stripped):
        targets.append(raw.strip().strip("<>"))
    return targets


def parse_playwright_install_args(run_script: str) -> tuple[bool, set[str]]:
    """Return `(has_with_deps, installed_browsers)` for a `playwright install` command."""
    match = PLAYWRIGHT_INSTALL_RE.search(run_script)
    if not match:
        return False, set()
    tokens = match.group(1).split()
    has_with_deps = "--with-deps" in tokens
    browsers = {tok for tok in tokens if not tok.startswith("-")}
    return has_with_deps, browsers


class WorkflowValidationTests(unittest.TestCase):
    """Validate `.github/workflows/ci.yml` and `.github/workflows/deploy-pages.yml`."""

    def test_workflows_exist_and_parse_cleanly(self) -> None:
        self.assertTrue(CI_WORKFLOW.is_file(), f"Missing {CI_WORKFLOW}")
        self.assertTrue(PAGES_WORKFLOW.is_file(), f"Missing {PAGES_WORKFLOW}")
        ci = load_workflow(CI_WORKFLOW)
        pages = load_workflow(PAGES_WORKFLOW)
        self.assertIn("jobs", ci)
        self.assertIn("jobs", pages)

    def test_ci_triggers_on_master_and_main_push_and_pr(self) -> None:
        triggers = get_triggers(load_workflow(CI_WORKFLOW))
        for event in ("push", "pull_request"):
            self.assertIn(event, triggers, f"ci.yml missing `{event}` trigger")
            branches = triggers[event].get("branches", [])
            self.assertIn("master", branches, f"ci.yml `{event}` missing `master`")
            self.assertIn("main", branches, f"ci.yml `{event}` missing `main`")

    def test_pages_triggers_on_master_main_and_workflow_dispatch(self) -> None:
        triggers = get_triggers(load_workflow(PAGES_WORKFLOW))
        self.assertIn("push", triggers)
        branches = triggers["push"].get("branches", [])
        self.assertIn("master", branches)
        self.assertIn("main", branches)
        self.assertIn("workflow_dispatch", triggers)

    def test_zero_job_level_if_expressions_use_hashfiles(self) -> None:
        for wf_path in (CI_WORKFLOW, PAGES_WORKFLOW):
            wf = load_workflow(wf_path)
            for job_id, job_cfg in wf.get("jobs", {}).items():
                job_if = str(job_cfg.get("if", ""))
                self.assertNotIn(
                    "hashFiles",
                    job_if,
                    f"{wf_path.name} job `{job_id}` uses disallowed job-level hashFiles(): {job_if}",
                )

    def test_workflows_use_default_github_pages_subpath_and_no_cname(self) -> None:
        """Require `VITE_BASE_PATH: /JPG-To-PDF-Converter/` and zero `CNAME` creation in workflows."""
        pages = load_workflow(PAGES_WORKFLOW)
        pages_raw = PAGES_WORKFLOW.read_text(encoding="utf-8")
        self.assertNotIn(
            FORBIDDEN_CUSTOM_DOMAIN_TOKEN,
            pages_raw,
            "deploy-pages.yml must not reference legacy custom domain",
        )
        pages_steps = pages["jobs"]["build"]["steps"]
        pages_build_step = next(
            (s for s in pages_steps if "npm run build" in str(s.get("run", ""))),
            None,
        )
        self.assertIsNotNone(pages_build_step, "deploy-pages.yml missing `npm run build` step")
        assert pages_build_step is not None
        self.assertEqual(
            pages_build_step.get("env", {}).get("VITE_BASE_PATH"),
            GITHUB_PAGES_BASE_PATH,
            f"deploy-pages.yml must strictly set `env.VITE_BASE_PATH: {GITHUB_PAGES_BASE_PATH}`",
        )
        pages_run = str(pages_build_step.get("run", ""))
        self.assertIn(
            "test ! -e dist/CNAME",
            pages_run,
            "deploy-pages.yml must assert `test ! -e dist/CNAME`",
        )
        self.assertIn(".nojekyll", pages_run, "deploy-pages.yml must preserve dist/.nojekyll")
        self.assertIn(".well-known", pages_run, "deploy-pages.yml must preserve dist/.well-known")

        ci = load_workflow(CI_WORKFLOW)
        ci_steps = ci["jobs"]["web-studio"]["steps"]
        ci_build_step = next(
            (s for s in ci_steps if "npm run build" in str(s.get("run", ""))),
            None,
        )
        self.assertIsNotNone(ci_build_step, "ci.yml web-studio missing `npm run build` step")
        assert ci_build_step is not None
        ci_env_base = ci_build_step.get("env", {}).get("VITE_BASE_PATH")
        ci_run = str(ci_build_step.get("run", ""))
        has_subpath_base = (
            ci_env_base == GITHUB_PAGES_BASE_PATH
            or f"VITE_BASE_PATH={GITHUB_PAGES_BASE_PATH}" in ci_run
        )
        self.assertTrue(
            has_subpath_base,
            f"ci.yml build step must build with `VITE_BASE_PATH={GITHUB_PAGES_BASE_PATH}` (got env={ci_env_base!r}, run={ci_run!r})",
        )
        self.assertIn(
            "test ! -e dist/CNAME",
            ci_run,
            "ci.yml build step must verify `test ! -e dist/CNAME`",
        )

        ci_e2e_step = next(
            (s for s in ci_steps if "npm run test:e2e" in str(s.get("run", ""))),
            None,
        )
        self.assertIsNotNone(ci_e2e_step, "ci.yml web-studio missing `npm run test:e2e` step")
        assert ci_e2e_step is not None
        ci_e2e_env_base = ci_e2e_step.get("env", {}).get("VITE_BASE_PATH")
        ci_e2e_run = str(ci_e2e_step.get("run", ""))
        self.assertTrue(
            ci_e2e_env_base == GITHUB_PAGES_BASE_PATH
            or f"VITE_BASE_PATH={GITHUB_PAGES_BASE_PATH}" in ci_e2e_run,
            f"ci.yml Playwright E2E step must run with `VITE_BASE_PATH={GITHUB_PAGES_BASE_PATH}`",
        )

    def test_ci_python_and_web_jobs_configuration(self) -> None:
        ci = load_workflow(CI_WORKFLOW)
        jobs = ci["jobs"]
        self.assertIn("python-cli", jobs)
        self.assertIn("web-studio", jobs)

        py_steps = jobs["python-cli"]["steps"]
        setup_py = next(
            (s for s in py_steps if str(s.get("uses", "")).startswith("actions/setup-python@v5")),
            None,
        )
        self.assertIsNotNone(setup_py, "python-cli missing actions/setup-python@v5")
        assert setup_py is not None
        self.assertEqual(str(setup_py["with"].get("python-version")), "3.12")
        self.assertEqual(str(setup_py["with"].get("cache")), "pip")
        self.assertEqual(str(setup_py["with"].get("cache-dependency-path")), "requirements.txt")

        py_runs = "\n".join(str(s.get("run", "")) for s in py_steps)
        self.assertIn("scripts/validate_ci_and_docs.py", py_runs)
        self.assertIn("py_compile main.py", py_runs)
        self.assertIn("pytest", py_runs)
        self.assertIn(
            "tests/test_fuzz_cli_and_engine.py",
            py_runs,
            "python-cli CI job must explicitly execute `tests/test_fuzz_cli_and_engine.py`",
        )

        web_steps = jobs["web-studio"]["steps"]
        web_runs = "\n".join(str(s.get("run", "")) for s in web_steps)
        self.assertTrue(
            "test:fuzz" in web_runs or "src/lib/__tests__/fuzzEngines.test.ts" in web_runs,
            "web-studio CI job must explicitly execute `npm run test:fuzz` (`src/lib/__tests__/fuzzEngines.test.ts`)",
        )
        setup_node = next(
            (s for s in web_steps if str(s.get("uses", "")).startswith("actions/setup-node@v4")),
            None,
        )
        self.assertIsNotNone(setup_node, "web-studio missing actions/setup-node@v4")
        assert setup_node is not None
        self.assertEqual(str(setup_node["with"].get("node-version")), "22")

        build_step = next(
            (s for s in web_steps if "npm run build" in str(s.get("run", ""))),
            None,
        )
        self.assertIsNotNone(build_step, "web-studio missing `npm run build` step")

        e2e_step = next(
            (s for s in web_steps if "npm run test:e2e" in str(s.get("run", ""))),
            None,
        )
        self.assertIsNotNone(e2e_step, "web-studio missing `npm run test:e2e` step")
        assert e2e_step is not None
        self.assertEqual(
            str(e2e_step.get("env", {}).get("CI")).lower(),
            "true",
            "Playwright E2E step must explicitly set env.CI to 'true'",
        )

        self.assertTrue(
            USER_JOURNEYS_SPEC.is_file(),
            f"Missing complete user journeys E2E spec: {USER_JOURNEYS_SPEC}",
        )
        journeys_step = next(
            (
                s
                for s in web_steps
                if "npm run test:journeys" in str(s.get("run", ""))
                or "e2e/user-journeys-complete.spec.ts" in str(s.get("run", ""))
            ),
            None,
        )
        self.assertIsNotNone(
            journeys_step,
            "ci.yml web-studio must explicitly execute `e2e/user-journeys-complete.spec.ts` (via `npm run test:journeys` or direct spec path)",
        )
        assert journeys_step is not None
        self.assertEqual(journeys_step.get("working-directory"), "web")
        self.assertEqual(
            str(journeys_step.get("env", {}).get("CI")).lower(),
            "true",
            "User journeys Playwright step must explicitly set env.CI to 'true'",
        )
        journeys_env_base = journeys_step.get("env", {}).get("VITE_BASE_PATH")
        journeys_run = str(journeys_step.get("run", ""))
        self.assertTrue(
            journeys_env_base == GITHUB_PAGES_BASE_PATH
            or f"VITE_BASE_PATH={GITHUB_PAGES_BASE_PATH}" in journeys_run,
            f"User journeys Playwright step must run with `VITE_BASE_PATH={GITHUB_PAGES_BASE_PATH}`",
        )

    def test_ci_executes_ui_chaos_and_monkey_fuzzing_suite(self) -> None:
        """Ensure `web/e2e/fuzz-ui-chaos.spec.ts` exists, `test:chaos` is defined, and `ci.yml` executes it."""
        self.assertTrue(
            WEB_CHAOS_E2E_SPEC.is_file(),
            f"Missing browser UI chaos & monkey fuzzing spec: {WEB_CHAOS_E2E_SPEC}",
        )
        chaos_source = WEB_CHAOS_E2E_SPEC.read_text(encoding="utf-8")
        self.assertGreater(len(chaos_source), 1000, "fuzz-ui-chaos.spec.ts is unexpectedly empty")
        self.assertIn("20261130", chaos_source, "fuzz-ui-chaos.spec.ts must include deterministic seed 20261130")

        pkg = json.loads(WEB_PACKAGE_JSON.read_text(encoding="utf-8"))
        chaos_script = str(pkg.get("scripts", {}).get("test:chaos", ""))
        self.assertTrue(bool(chaos_script), "web/package.json missing `scripts[\"test:chaos\"]`")
        self.assertIn(
            "e2e/fuzz-ui-chaos.spec.ts",
            chaos_script,
            "`test:chaos` in web/package.json must invoke `e2e/fuzz-ui-chaos.spec.ts`",
        )

        ci = load_workflow(CI_WORKFLOW)
        web_steps = ci["jobs"]["web-studio"]["steps"]
        chaos_step = next(
            (
                s
                for s in web_steps
                if "npm run test:chaos" in str(s.get("run", ""))
                or "fuzz-ui-chaos.spec.ts" in str(s.get("run", ""))
            ),
            None,
        )
        self.assertIsNotNone(
            chaos_step,
            "ci.yml web-studio job must explicitly execute `npm run test:chaos` (`e2e/fuzz-ui-chaos.spec.ts`)",
        )
        assert chaos_step is not None
        self.assertEqual(chaos_step.get("working-directory"), "web")
        self.assertEqual(str(chaos_step.get("env", {}).get("CI")).lower(), "true")
        self.assertEqual(chaos_step.get("env", {}).get("VITE_BASE_PATH"), GITHUB_PAGES_BASE_PATH)

    def test_ci_executes_mobile_layout_regression_suite(self) -> None:
        """Ensure `web/e2e/mobile-layout.spec.ts` exists, `test:mobile` is wired at root & web, and `ci.yml` executes it."""
        self.assertTrue(
            WEB_MOBILE_LAYOUT_SPEC.is_file(),
            f"Missing Playwright mobile layout & touch regression spec: {WEB_MOBILE_LAYOUT_SPEC}",
        )
        mobile_source = WEB_MOBILE_LAYOUT_SPEC.read_text(encoding="utf-8")
        for required_token in (
            "isMobile: true",
            "hasTouch: true",
            "320",
            "390",
            "844",
            "OPENPDF_TOOL_SLUGS",
            "scrollWidth",
            "15.9",
            "43.5",
        ):
            self.assertIn(
                required_token,
                mobile_source,
                f"web/e2e/mobile-layout.spec.ts missing required mobile regression check `{required_token}`",
            )

        web_pkg = json.loads(WEB_PACKAGE_JSON.read_text(encoding="utf-8"))
        mobile_script = str(web_pkg.get("scripts", {}).get("test:mobile", ""))
        self.assertTrue(bool(mobile_script), 'web/package.json missing `scripts["test:mobile"]`')
        self.assertIn(
            "e2e/mobile-layout.spec.ts",
            mobile_script,
            "`test:mobile` in web/package.json must invoke `e2e/mobile-layout.spec.ts`",
        )

        root_pkg = json.loads(ROOT_PACKAGE_JSON.read_text(encoding="utf-8"))
        self.assertEqual(
            root_pkg.get("scripts", {}).get("test:mobile"),
            "node scripts/run-web.mjs test:mobile",
            "root package.json must delegate `test:mobile` via `node scripts/run-web.mjs test:mobile`",
        )
        self.assertIn(
            "'test:mobile'",
            ROOT_RUN_WEB_SCRIPT.read_text(encoding="utf-8"),
            "scripts/run-web.mjs ALLOWED_WEB_SCRIPTS must include `'test:mobile'`",
        )

        ci = load_workflow(CI_WORKFLOW)
        web_steps = ci["jobs"]["web-studio"]["steps"]
        mobile_step = next(
            (
                s
                for s in web_steps
                if "npm run test:mobile" in str(s.get("run", ""))
                or "e2e/mobile-layout.spec.ts" in str(s.get("run", ""))
            ),
            None,
        )
        self.assertIsNotNone(
            mobile_step,
            "ci.yml web-studio job must explicitly execute `npm run test:mobile` (`e2e/mobile-layout.spec.ts`)",
        )
        assert mobile_step is not None
        self.assertEqual(mobile_step.get("working-directory"), "web")
        self.assertEqual(str(mobile_step.get("env", {}).get("CI")).lower(), "true")
        self.assertEqual(mobile_step.get("env", {}).get("VITE_BASE_PATH"), GITHUB_PAGES_BASE_PATH)

        for doc_rel in ("docs/TESTING.md", "docs/LOCAL_DEVELOPMENT.md", "docs/MOBILE_UX.md"):
            doc_text = (REPO_ROOT / doc_rel).read_text(encoding="utf-8")
            self.assertIn(
                "test:mobile",
                doc_text,
                f"{doc_rel} must document `npm run test:mobile`",
            )

    def test_ci_installs_both_chromium_and_webkit_for_playwright_e2e(self) -> None:
        ci = load_workflow(CI_WORKFLOW)
        web_steps = ci["jobs"]["web-studio"]["steps"]
        pw_install_step = next(
            (s for s in web_steps if "playwright install" in str(s.get("run", ""))),
            None,
        )
        self.assertIsNotNone(
            pw_install_step,
            "web-studio job missing `npx playwright install` step",
        )
        assert pw_install_step is not None
        self.assertEqual(pw_install_step.get("working-directory"), "web")
        step_if = str(pw_install_step.get("if", ""))
        self.assertIn("steps.check_web.outputs.exists == 'true'", step_if)
        self.assertIn("steps.check_e2e.outputs.has_e2e == 'true'", step_if)

        has_with_deps, browsers = parse_playwright_install_args(
            str(pw_install_step.get("run", ""))
        )
        self.assertTrue(
            has_with_deps,
            "Playwright browser install step must pass `--with-deps` on Linux CI runners",
        )
        self.assertIn("chromium", browsers, "Playwright install step must install `chromium`")
        self.assertIn(
            "webkit",
            browsers,
            "Playwright install step must install `webkit` for Mobile Safari E2E",
        )

    def test_ci_verifies_root_launcher_and_prepreview_guard(self) -> None:
        """Ensure ci.yml verifies root npm script wiring, `./start.sh --help`, and `prepreview` / `ensure-dist-build.mjs`."""
        ci = load_workflow(CI_WORKFLOW)
        web_steps = ci["jobs"]["web-studio"]["steps"]
        smoke_step = next(
            (
                s
                for s in web_steps
                if "./start.sh --help" in str(s.get("run", ""))
                and (
                    "prepreview" in str(s.get("run", ""))
                    or "ensure-dist-build.mjs" in str(s.get("run", ""))
                )
            ),
            None,
        )
        self.assertIsNotNone(
            smoke_step,
            "ci.yml web-studio job missing smoke-check step for `./start.sh --help`, root `npm` scripts, and `prepreview` / `ensure-dist-build.mjs`",
        )
        assert smoke_step is not None
        self.assertIsNone(
            smoke_step.get("working-directory"),
            "Root launcher smoke-check step in ci.yml must execute from the repository root",
        )
        smoke_run = str(smoke_step.get("run", ""))
        self.assertIn("npm run lint", smoke_run, "Root launcher smoke check must verify root `npm run lint` delegation")
        self.assertIn("ensure-dist-build.mjs", smoke_run, "Root launcher smoke check must verify `web/scripts/ensure-dist-build.mjs`")

    def test_deploy_pages_dual_mode_gh_pages_and_workflow_deployment(self) -> None:
        pages = load_workflow(PAGES_WORKFLOW)
        perms = pages.get("permissions", {})
        self.assertEqual(perms.get("contents"), "write")
        self.assertEqual(perms.get("pages"), "write")
        self.assertEqual(perms.get("id-token"), "write")

        concurrency = pages.get("concurrency", {})
        self.assertEqual(concurrency.get("group"), "pages")
        self.assertIs(concurrency.get("cancel-in-progress"), False)

        build_job = pages["jobs"]["build"]
        build_outputs = build_job.get("outputs", {})
        self.assertIn(
            "steps.detect_pages_mode.outputs.build_type",
            str(build_outputs.get("build_type", "")),
            "deploy-pages.yml `build` job must export `outputs.build_type` from `detect_pages_mode`",
        )

        build_steps = build_job["steps"]

        # Step A: unconditional orphan push of web/dist to gh-pages branch using GITHUB_TOKEN
        gh_pages_step = next(
            (
                s
                for s in build_steps
                if "git -C web/dist push --force" in str(s.get("run", ""))
            ),
            None,
        )
        self.assertIsNotNone(
            gh_pages_step,
            "deploy-pages.yml missing unconditional `gh-pages` branch publish step",
        )
        assert gh_pages_step is not None
        self.assertIsNone(
            gh_pages_step.get("if"),
            "gh-pages branch publish step must run unconditionally on every master/main push & workflow_dispatch",
        )
        self.assertIn(
            "GITHUB_TOKEN",
            gh_pages_step.get("env", {}),
            "gh-pages publish step must pass `GITHUB_TOKEN` via `env`",
        )
        gh_pages_run = str(gh_pages_step.get("run", ""))
        for required_snippet in (
            "test -f web/dist/index.html",
            "test -f web/dist/.nojekyll",
            "test ! -e web/dist/CNAME",
            "git -C web/dist init",
            "git -C web/dist checkout -B gh-pages",
            "git -C web/dist add -A",
            "git -C web/dist commit",
            "https://x-access-token:${GITHUB_TOKEN}@github.com/${GITHUB_REPOSITORY}.git",
            "gh-pages",
            "rm -rf web/dist/.git",
        ):
            self.assertIn(
                required_snippet,
                gh_pages_run,
                f"gh-pages publish step missing `{required_snippet}`",
            )

        # Step B: dynamic Pages build_type check + conditional workflow-mode OIDC actions
        detect_step = next(
            (s for s in build_steps if s.get("id") == "detect_pages_mode"),
            None,
        )
        self.assertIsNotNone(
            detect_step,
            "deploy-pages.yml missing `id: detect_pages_mode` Pages build_type check step",
        )
        assert detect_step is not None
        self.assertIn("GH_TOKEN", detect_step.get("env", {}))
        detect_run = str(detect_step.get("run", ""))
        self.assertIn('gh api "repos/${GITHUB_REPOSITORY}/pages" --jq \'.build_type\'', detect_run)
        self.assertIn('echo "none"', detect_run)
        self.assertIn("GITHUB_OUTPUT", detect_run)

        cfg_pages = next(
            (
                s
                for s in build_steps
                if str(s.get("uses", "")).startswith("actions/configure-pages@v5")
            ),
            None,
        )
        self.assertIsNotNone(cfg_pages, "deploy-pages.yml missing actions/configure-pages@v5")
        assert cfg_pages is not None
        self.assertIn(
            "steps.detect_pages_mode.outputs.build_type == 'workflow'",
            str(cfg_pages.get("if", "")),
            "actions/configure-pages@v5 must ONLY run when `build_type == 'workflow'` to avoid HttpError 403 when `has_pages` is false",
        )

        upload_step = next(
            (
                s
                for s in build_steps
                if str(s.get("uses", "")).startswith("actions/upload-pages-artifact@v3")
            ),
            None,
        )
        self.assertIsNotNone(upload_step, "deploy-pages.yml missing actions/upload-pages-artifact@v3")
        assert upload_step is not None
        self.assertEqual(upload_step.get("with", {}).get("path"), "web/dist")
        self.assertIn(
            "steps.detect_pages_mode.outputs.build_type == 'workflow'",
            str(upload_step.get("if", "")),
            "actions/upload-pages-artifact@v3 must ONLY run when `build_type == 'workflow'`",
        )

        deploy_job = pages["jobs"]["deploy"]
        self.assertIn(
            "needs.build.outputs.build_type == 'workflow'",
            str(deploy_job.get("if", "")),
            "deploy job (`actions/deploy-pages@v4`) must ONLY run when `build_type == 'workflow'`",
        )
        deploy_steps = deploy_job["steps"]
        deploy_step = next(
            (
                s
                for s in deploy_steps
                if str(s.get("uses", "")).startswith("actions/deploy-pages@v4")
            ),
            None,
        )
        self.assertIsNotNone(deploy_step, "deploy-pages.yml missing actions/deploy-pages@v4")


class DocumentationValidationTests(unittest.TestCase):
    """Validate OpenPDF v3.3 Offline PWA, custom domain URLs, Agentic/SEO specs, 17-tool parity, and links."""

    def test_required_docs_exist_and_have_expected_sections(self) -> None:
        for rel_path, expected_headings in EXPECTED_DOC_SECTIONS.items():
            full_path = REPO_ROOT / rel_path
            self.assertTrue(full_path.is_file(), f"Missing required doc: {rel_path}")
            content = full_path.read_text(encoding="utf-8")
            self.assertGreater(len(content.strip()), 500, f"Doc unexpectedly short: {rel_path}")
            self.assertTrue(
                has_balanced_code_fences(content),
                f"Unclosed fenced code block detected in {rel_path}",
            )
            for heading in expected_headings:
                self.assertIn(
                    heading,
                    content,
                    f"Expected heading `{heading}` not found in {rel_path}",
                )

    def test_pwa_offline_spec_covers_sw_manifest_and_install_ux(self) -> None:
        """Verify `docs/PWA_OFFLINE.md` documents Service Worker, PNG icons, manifest, launchQueue & install UX."""
        pwa_path = REPO_ROOT / "docs" / "PWA_OFFLINE.md"
        self.assertTrue(pwa_path.is_file(), "Missing required spec `docs/PWA_OFFLINE.md`")
        pwa = pwa_path.read_text(encoding="utf-8")

        required_pwa_tokens = (
            CANONICAL_BASE_URL,
            "sw.js",
            "PRECACHE_URLS",
            "CACHE_NAME",
            "pdf.worker",
            "Cache-First",
            "Network-First",
            "SKIP_WAITING",
            "manifest.webmanifest",
            '"standalone"',
            "window-controls-overlay",
            "apple-touch-icon.png",
            "icon-192.png",
            "icon-512.png",
            "icon-maskable-512.png",
            "180×180",
            "maskable",
            "shortcuts",
            "file_handlers",
            "launchQueue",
            "setConsumer",
            "beforeinstallprompt",
            "Add to Home Screen",
            "Add to Dock",
            "navigator.onLine",
            "Offline Ready",
            "Offline Mode",
            "context.setOffline(true)",
            *ALL_17_TOOL_SLUGS,
        )
        for token in required_pwa_tokens:
            self.assertIn(
                token,
                pwa,
                f"docs/PWA_OFFLINE.md missing required v3.3 Offline PWA token `{token}`",
            )

        json_blocks = JSON_FENCE_RE.findall(pwa)
        self.assertGreaterEqual(
            len(json_blocks),
            1,
            "docs/PWA_OFFLINE.md must include a valid ```json `manifest.webmanifest` specification block",
        )
        manifest_sample = json.loads(json_blocks[0])
        validate_manifest_json_object(manifest_sample, self)

        for rel_path in (
            "README.md",
            "docs/PRD.md",
            "docs/ARCHITECTURE.md",
            "docs/MOBILE_UX.md",
            "docs/TESTING.md",
            "docs/CHANGELOG.md",
        ):
            text = (REPO_ROOT / rel_path).read_text(encoding="utf-8")
            self.assertIn(
                "PWA_OFFLINE.md",
                text,
                f"{rel_path} must cross-link to `PWA_OFFLINE.md`",
            )

    def test_built_pwa_artifacts_when_sw_present(self) -> None:
        """Enforce full built PWA verification once `web/dist/sw.js` is present."""
        if not (ROOT / "web" / "dist" / "sw.js").exists():
            self.skipTest(
                "Skipping web/dist PWA artifact checks until `npm run build` generates web/dist/sw.js"
            )
        validate_built_pwa_dist(WEB_DIST, self)

    def test_default_github_pages_canonicals_and_zero_cname_or_custom_domain(self) -> None:
        """Ensure CNAME is absent and README.md, AGENTS.md, metadata, and all docs/*.md reference live GitHub Pages."""
        self.assertFalse(
            WEB_PUBLIC_CNAME.exists(),
            f"{WEB_PUBLIC_CNAME} must not exist when deploying to default GitHub Pages",
        )
        self.assertFalse(
            ROOT_CNAME.exists(),
            f"{ROOT_CNAME} must not exist when deploying to default GitHub Pages",
        )
        self.assertFalse(
            REMOVED_AGENT_MODAL.exists(),
            f"{REMOVED_AGENT_MODAL} must remain removed (no visible Agents modal clutter)",
        )

        doc_files = [
            REPO_ROOT / "README.md",
            REPO_ROOT / "AGENTS.md",
            REPO_ROOT / "web" / "public" / "AGENTS.md",
            *sorted((REPO_ROOT / "docs").glob("*.md")),
        ]
        for md_file in doc_files:
            self.assertTrue(md_file.is_file(), f"Missing expected documentation file: {md_file}")
            text = md_file.read_text(encoding="utf-8")
            rel = md_file.relative_to(REPO_ROOT)
            self.assertNotIn(
                FORBIDDEN_CUSTOM_DOMAIN_TOKEN,
                text,
                f"{rel} still contains legacy custom domain reference",
            )
            self.assertNotIn(
                "AgentGuideModal",
                text,
                f"{rel} must not reference removed AgentGuideModal.tsx component",
            )
            self.assertIn(
                CANONICAL_BASE_URL,
                text,
                f"{rel} must reference canonical GitHub Pages URL `{CANONICAL_BASE_URL}`",
            )

        # Verify README.md features the live GitHub Pages URL in its top hero section plus popular deep links
        readme_text = (REPO_ROOT / "README.md").read_text(encoding="utf-8")
        top_hero = "\n".join(readme_text.splitlines()[:20])
        self.assertIn(
            CANONICAL_BASE_URL,
            top_hero,
            f"README.md must prominently feature `{CANONICAL_BASE_URL}` in its top hero section",
        )
        for deep_slug in ("edit-pdf", "sign-pdf", "merge-pdf", "jpg-to-pdf", "redact-pdf"):
            deep_url = f"{CANONICAL_BASE_URL}{deep_slug}/"
            self.assertIn(
                deep_url,
                readme_text,
                f"README.md missing direct deep link `{deep_url}`",
            )

    def test_package_metadata_and_vite_base_path_safety(self) -> None:
        """Verify pyproject.toml [project.urls], web/package.json metadata, and VITE_BASE_PATH-safe Vite config."""
        self.assertTrue(PYPROJECT_TOML.is_file(), f"Missing {PYPROJECT_TOML}")
        pyproject_raw = PYPROJECT_TOML.read_text(encoding="utf-8")
        self.assertNotIn(FORBIDDEN_CUSTOM_DOMAIN_TOKEN, pyproject_raw)
        self.assertIn(CANONICAL_BASE_URL, pyproject_raw)
        if tomllib is not None:
            pyproject_data = tomllib.loads(pyproject_raw)
            urls = pyproject_data.get("project", {}).get("urls", {})
            self.assertEqual(urls.get("Homepage"), CANONICAL_BASE_URL)
            self.assertEqual(urls.get("Live App"), CANONICAL_BASE_URL)
            self.assertEqual(urls.get("Repository"), GITHUB_REPO_URL)
            self.assertIn("/docs", str(urls.get("Documentation", "")))

        self.assertTrue(WEB_PACKAGE_JSON.is_file(), f"Missing {WEB_PACKAGE_JSON}")
        pkg = json.loads(WEB_PACKAGE_JSON.read_text(encoding="utf-8"))
        self.assertNotIn(FORBIDDEN_CUSTOM_DOMAIN_TOKEN, json.dumps(pkg))
        self.assertEqual(pkg.get("homepage"), CANONICAL_BASE_URL)
        scripts = pkg.get("scripts", {})
        for required_script in (
            "lint",
            "typecheck",
            "test",
            "test:fuzz",
            "build",
            "test:e2e",
            "test:journeys",
            "test:chaos",
        ):
            self.assertIn(
                required_script,
                scripts,
                f"web/package.json missing `scripts.{required_script}`",
            )
        self.assertIn(
            "e2e/user-journeys-complete.spec.ts",
            str(scripts.get("test:journeys", "")),
            "web/package.json `scripts.test:journeys` must target `e2e/user-journeys-complete.spec.ts`",
        )
        self.assertIn(
            "src/lib/__tests__/fuzzEngines.test.ts",
            str(scripts.get("test:fuzz", "")),
            "web/package.json `scripts.test:fuzz` must run `src/lib/__tests__/fuzzEngines.test.ts`",
        )

        # Verify both Python and Web core engine fuzz test files exist and are non-empty
        for fuzz_path in (PYTHON_FUZZ_SUITE, WEB_ENGINE_FUZZ_SUITE, FUZZ_TESTING_DOC):
            self.assertTrue(fuzz_path.is_file(), f"Missing required fuzz artifact: {fuzz_path}")
            self.assertGreater(
                fuzz_path.stat().st_size,
                500,
                f"Fuzz artifact unexpectedly small or empty: {fuzz_path}",
            )

        self.assertTrue(WEB_VITE_CONFIG.is_file(), f"Missing {WEB_VITE_CONFIG}")
        vite_cfg = WEB_VITE_CONFIG.read_text(encoding="utf-8")
        self.assertIn(
            "process.env.VITE_BASE_PATH || '/'",
            vite_cfg,
            "web/vite.config.ts must resolve `base` from `process.env.VITE_BASE_PATH || '/'`",
        )

    def test_root_one_command_launcher_pins_and_prepreview_contracts(self) -> None:
        """Verify root one-command launcher files, runtime version pins, prepreview guard, and LOCAL_DEVELOPMENT.md."""
        self.assertTrue(ROOT_PACKAGE_JSON.is_file(), f"Missing root {ROOT_PACKAGE_JSON}")
        root_pkg = json.loads(ROOT_PACKAGE_JSON.read_text(encoding="utf-8"))
        self.assertIs(root_pkg.get("private"), True, "Root package.json must set `private: true`")
        for forbidden_key in ("workspaces", "dependencies", "devDependencies"):
            self.assertNotIn(
                forbidden_key,
                root_pkg,
                f"Root package.json must omit `{forbidden_key}` so root requires zero node_modules",
            )
        root_scripts = root_pkg.get("scripts", {})
        expected_root_scripts = {
            "start": "dev",
            "dev": "dev",
            "build": "build",
            "preview": "preview",
            "lint": "lint",
            "test": "test",
            "test:fuzz": "test:fuzz",
            "test:e2e": "test:e2e",
            "test:journeys": "test:journeys",
            "test:chaos": "test:chaos",
        }
        for script_key, target_script in expected_root_scripts.items():
            self.assertEqual(
                root_scripts.get(script_key),
                f"node scripts/run-web.mjs {target_script}",
                f"Root package.json `scripts.{script_key}` must delegate via `node scripts/run-web.mjs {target_script}`",
            )

        self.assertTrue(ROOT_RUN_WEB_SCRIPT.is_file(), f"Missing {ROOT_RUN_WEB_SCRIPT}")
        run_web_src = ROOT_RUN_WEB_SCRIPT.read_text(encoding="utf-8")
        for required_token in ("node_modules", "vite", "--prefix", "ci", "install"):
            self.assertIn(
                required_token,
                run_web_src,
                f"scripts/run-web.mjs missing required token `{required_token}`",
            )

        self.assertTrue(ROOT_START_SH.is_file(), f"Missing {ROOT_START_SH}")
        self.assertNotEqual(
            ROOT_START_SH.stat().st_mode & 0o111,
            0,
            "start.sh must be marked executable (`chmod +x`)",
        )
        start_sh_src = ROOT_START_SH.read_text(encoding="utf-8")
        for required_token in ("scripts/run-web.mjs", "preview", "cli", "--help", "uv run main.py"):
            self.assertIn(
                required_token,
                start_sh_src,
                f"start.sh missing required launcher token `{required_token}`",
            )

        self.assertTrue(ROOT_MAKEFILE.is_file(), f"Missing {ROOT_MAKEFILE}")
        makefile_src = ROOT_MAKEFILE.read_text(encoding="utf-8")
        for target in ("dev:", "start:", "preview:", "build:", "cli:", "test:", "lint:"):
            self.assertIn(target, makefile_src, f"Makefile missing required target `{target}`")

        self.assertEqual(ROOT_NVMRC.read_text(encoding="utf-8").strip(), "22")
        self.assertEqual(ROOT_NODE_VERSION.read_text(encoding="utf-8").strip(), "22")
        self.assertEqual(ROOT_PYTHON_VERSION.read_text(encoding="utf-8").strip(), "3.12")

        web_pkg = json.loads(WEB_PACKAGE_JSON.read_text(encoding="utf-8"))
        self.assertEqual(
            web_pkg.get("scripts", {}).get("prepreview"),
            "node scripts/ensure-dist-build.mjs",
            "web/package.json must set `scripts.prepreview` to `node scripts/ensure-dist-build.mjs`",
        )
        self.assertTrue(WEB_ENSURE_DIST_SCRIPT.is_file(), f"Missing {WEB_ENSURE_DIST_SCRIPT}")
        ensure_src = WEB_ENSURE_DIST_SCRIPT.read_text(encoding="utf-8")
        for dist_artifact in ("index.html", "404.html", "sw.js"):
            self.assertIn(
                dist_artifact,
                ensure_src,
                f"web/scripts/ensure-dist-build.mjs must check `{dist_artifact}`",
            )

        self.assertTrue(WEB_ROOT_LAUNCHER_TEST.is_file(), f"Missing {WEB_ROOT_LAUNCHER_TEST}")
        self.assertGreater(WEB_ROOT_LAUNCHER_TEST.stat().st_size, 1000)

        self.assertTrue(LOCAL_DEV_DOC.is_file(), f"Missing {LOCAL_DEV_DOC}")
        local_dev_text = LOCAL_DEV_DOC.read_text(encoding="utf-8")
        for doc_token in (
            "ZERO backend server",
            "pdf-lib",
            "pdfjs-dist",
            "window.openpdf",
            "modelContext",
            "http://localhost:5173/",
            "http://127.0.0.1:4173/",
            "?sample=1",
            "npm start",
            "./start.sh",
            "make dev",
            "npm run preview",
            "prepreview",
            "ensure-dist-build.mjs",
            "unregisterDevServiceWorkers",
            "VITE_BASE_PATH=/JPG-To-PDF-Converter/",
            "./start.sh cli",
            "uv run main.py",
            "python3 -m venv .venv",
            "pillow-heif",
            "python3-venv",
            "pytest -v",
            "npm run test:fuzz",
            "npm run test:e2e",
            "npm run test:journeys",
            "npm run test:chaos",
            "scripts/validate_ci_and_docs.py -v",
            ".nvmrc",
            ".node-version",
            ".python-version",
        ):
            self.assertIn(
                doc_token,
                local_dev_text,
                f"docs/LOCAL_DEVELOPMENT.md missing `{doc_token}`",
            )
        for rel_doc in (
            "README.md",
            "AGENTS.md",
            "docs/WEB_STUDIO.md",
            "docs/TESTING.md",
            "docs/ARCHITECTURE.md",
        ):
            self.assertIn(
                "LOCAL_DEVELOPMENT.md",
                (REPO_ROOT / rel_doc).read_text(encoding="utf-8"),
                f"{rel_doc} must link to `docs/LOCAL_DEVELOPMENT.md`",
            )

    def test_agentic_design_spec_covers_is_agentic_sdk_webmcp_and_cli(self) -> None:
        agentic = (REPO_ROOT / "docs" / "AGENTIC_DESIGN.md").read_text(encoding="utf-8")
        required_agentic_tokens = (
            CANONICAL_BASE_URL,
            "is-agentic-site-type",
            "llms.txt",
            "llms-full.txt",
            "AGENTS.md",
            "openapi.json",
            ".md",
            ".nojekyll",
            ".well-known/agent-skills/index.json",
            ".well-known/ard.json",
            ".well-known/ai-catalog.json",
            "agent-tools.json",
            "robots.txt",
            "OAI-SearchBot",
            "ChatGPT-User",
            "Claude-User",
            "PerplexityBot",
            "sitemap.xml",
            "lastmod",
            "window.openpdf",
            "listTools",
            "inspectPdf",
            "run(",
            "openTool",
            "loadSample",
            "getState",
            "document.modelContext",
            "navigator.modelContext",
            "data-agent-",
            "?sample=1",
            "level=extreme",
            "dpi=300",
            "imgpdf",
        )
        for token in required_agentic_tokens:
            self.assertIn(
                token,
                agentic,
                f"docs/AGENTIC_DESIGN.md missing required agentic architecture token `{token}`",
            )

    def test_openpdf_brand_guarantees_and_all_17_tool_slugs(self) -> None:
        self.assertEqual(len(ALL_17_TOOL_SLUGS), 17)
        self.assertEqual(len(set(ALL_17_TOOL_SLUGS)), 17)

        docs_requiring_all_17_slugs = (
            "README.md",
            "AGENTS.md",
            "docs/TECH_STACK.md",
            "docs/WEB_STUDIO.md",
            "docs/PWA_OFFLINE.md",
            "docs/AGENTIC_DESIGN.md",
            "docs/PRD.md",
            "docs/ARCHITECTURE.md",
            "docs/COMPETITIVE_RESEARCH.md",
            "docs/SEO_STRATEGY.md",
            "docs/TESTING.md",
            "docs/USER_JOURNEYS.md",
            "docs/CHANGELOG.md",
        )
        for rel_path in docs_requiring_all_17_slugs:
            text = (REPO_ROOT / rel_path).read_text(encoding="utf-8")
            self.assertIn("OpenPDF", text, f"{rel_path} must use the OpenPDF brand name")
            self.assertIn(
                CANONICAL_BASE_URL,
                text,
                f"{rel_path} must include the canonical OpenPDF GitHub Pages URL `{CANONICAL_BASE_URL}`",
            )
            for slug in ALL_17_TOOL_SLUGS:
                self.assertIn(
                    slug,
                    text,
                    f"{rel_path} is missing OpenPDF tool slug `{slug}`",
                )

        # Verify OpenPDF's core guarantees appear explicitly in README, PRD, SEO_STRATEGY, and AGENTIC_DESIGN
        core_guarantees = (
            "100% Free Forever",
            "Unlimited Files & Pages",
            "No Sign-Ups",
            "No Ads",
            "No Watermarks Added Behind Your Back",
            "100% Client-Side In-Browser Processing",
            "Zero Server Uploads",
        )
        for rel_path in (
            "README.md",
            "docs/PWA_OFFLINE.md",
            "docs/PRD.md",
            "docs/SEO_STRATEGY.md",
            "docs/AGENTIC_DESIGN.md",
        ):
            text = (REPO_ROOT / rel_path).read_text(encoding="utf-8")
            for guarantee in core_guarantees:
                self.assertIn(
                    guarantee,
                    text,
                    f"{rel_path} missing core OpenPDF guarantee `{guarantee}`",
                )

    def test_seo_strategy_spec_covers_prerendering_metadata_and_json_ld(self) -> None:
        seo = (REPO_ROOT / "docs" / "SEO_STRATEGY.md").read_text(encoding="utf-8")
        required_seo_tokens = (
            "generate-seo-pages.mjs",
            "index.html",
            "200 OK",
            "<header>",
            "<nav",
            "<main",
            "<h1",
            "<section",
            "<details>",
            "<title>",
            'name="description"',
            'rel="canonical"',
            "og:title",
            "og:description",
            "og:url",
            "og:image",
            "og-openpdf.svg",
            "twitter:card",
            "twitter:title",
            "application/ld+json",
            "WebApplication",
            '"price": "0"',
            "FAQPage",
            "BreadcrumbList",
            "sitemap.xml",
            "robots.txt",
            "manifest.webmanifest",
            "favicon.svg",
            "100dvh",
            "16px",
            "viewport-fit=cover",
        )
        for token in required_seo_tokens:
            self.assertIn(
                token,
                seo,
                f"docs/SEO_STRATEGY.md missing required SEO architecture token `{token}`",
            )

        # Ensure embedded JSON-LD sample block parses cleanly and uses custom domain URLs
        json_blocks = JSON_FENCE_RE.findall(seo)
        self.assertGreaterEqual(
            len(json_blocks),
            1,
            "docs/SEO_STRATEGY.md must include at least one valid ```json JSON-LD example block",
        )
        parsed_ld = json.loads(json_blocks[0])
        self.assertEqual(parsed_ld.get("@context"), "https://schema.org")
        graph = parsed_ld.get("@graph", [])
        types = {node.get("@type") for node in graph if isinstance(node, dict)}
        self.assertIn("WebApplication", types)
        self.assertIn("FAQPage", types)
        web_app = next(n for n in graph if n.get("@type") == "WebApplication")
        self.assertEqual(web_app.get("offers", {}).get("price"), "0")
        self.assertTrue(
            str(web_app.get("url", "")).startswith(CANONICAL_BASE_URL),
            f"JSON-LD WebApplication.url must start with `{CANONICAL_BASE_URL}`",
        )

    def test_built_seo_artifacts_when_dist_present(self) -> None:
        sitemap_path = WEB_DIST / "sitemap.xml"
        if not sitemap_path.is_file():
            self.skipTest(
                "Skipping web/dist SEO artifact checks until `npm run build` generates web/dist/sitemap.xml"
            )
        validate_built_seo_dist(WEB_DIST, self)

    def test_pm_and_architecture_alignment_contracts(self) -> None:
        readme = (REPO_ROOT / "README.md").read_text(encoding="utf-8")
        prd = (REPO_ROOT / "docs" / "PRD.md").read_text(encoding="utf-8")
        arch = (REPO_ROOT / "docs" / "ARCHITECTURE.md").read_text(encoding="utf-8")
        testing = (REPO_ROOT / "docs" / "TESTING.md").read_text(encoding="utf-8")

        # HEIC/HEIF browser-dependency + CLI pillow-heif fallback clarity
        for name, text in (("README.md", readme), ("docs/PRD.md", prd)):
            self.assertIn("HEIC", text, f"{name} must clarify HEIC/HEIF behavior")
            self.assertIn("pillow-heif", text, f"{name} must point to CLI pillow-heif fallback")

        # CLI package structure alignment
        for module_name in (
            "__init__.py",
            "cli.py",
            "image_to_pdf.py",
            "pdf_to_image.py",
            "pdf_ops.py",
            "utils.py",
            "jpg2pdf",
            "imgpdf",
        ):
            self.assertIn(module_name, arch, f"docs/ARCHITECTURE.md missing `{module_name}`")

        # v3.0+ critical client-side tool invariants in PRD & ARCHITECTURE
        for token in (
            "useObjectStreams",
            "getUserMedia",
            'capture="environment"',
            "Magic Color",
            "getTextContent()",
            "CropBox",
            "MediaBox",
            "Comparison Report PDF",
        ):
            self.assertIn(token, prd, f"docs/PRD.md missing v3.0 tool detail `{token}`")
            self.assertIn(token, arch, f"docs/ARCHITECTURE.md missing v3.0 tool detail `{token}`")

        # Corrupt/unsupported file & permanent redaction testing requirements
        self.assertIn("corrupt", testing.lower())
        self.assertIn("pillow-heif", testing)
        self.assertIn("getTextContent()", testing)

    def test_mobile_ux_spec_covers_safari_and_responsive_contracts(self) -> None:
        mobile_ux = (REPO_ROOT / "docs" / "MOBILE_UX.md").read_text(encoding="utf-8")
        self.assertIn("OpenPDF", mobile_ux)
        required_tokens = (
            "100dvh",
            "svh",
            "viewport-fit=cover",
            "env(safe-area-inset-",
            "16px",
            "touch-action: none",
            "44",
            "navigator.share",
            "navigator.canShare",
            "AbortError",
            "Undo",
            "Redo",
            "URL.revokeObjectURL",
            "16,777,216",
            "webkit",
            "apple-touch-icon.png",
            "Add to Home Screen",
        )
        for token in required_tokens:
            self.assertIn(
                token,
                mobile_ux,
                f"docs/MOBILE_UX.md missing required Mobile Safari / UX token `{token}`",
            )

    def test_competitive_research_covers_paywalls_and_mobile_ux_benchmarks(self) -> None:
        comp = (REPO_ROOT / "docs" / "COMPETITIVE_RESEARCH.md").read_text(encoding="utf-8")
        for competitor in ("Smallpdf", "iLovePDF", "PDF24", "Adobe Acrobat Online", "Sejda"):
            self.assertIn(competitor, comp)
        for pattern in (
            "sticky bottom action dock",
            "slide-up bottom sheet",
            "touch-action: none",
            "Undo toast",
            "navigator.share",
            "MOBILE_UX.md",
            "SEO_STRATEGY.md",
        ):
            self.assertIn(
                pattern,
                comp,
                f"docs/COMPETITIVE_RESEARCH.md missing benchmark detail `{pattern}`",
            )

    def test_v3_cross_doc_links_and_webkit_ci_alignment(self) -> None:
        for rel_path in (
            "README.md",
            "docs/PWA_OFFLINE.md",
            "docs/AGENTIC_DESIGN.md",
            "docs/COMPETITIVE_RESEARCH.md",
            "docs/PRD.md",
            "docs/ARCHITECTURE.md",
            "docs/MOBILE_UX.md",
            "docs/TESTING.md",
            "docs/CHANGELOG.md",
        ):
            text = (REPO_ROOT / rel_path).read_text(encoding="utf-8")
            self.assertIn(
                "SEO_STRATEGY.md",
                text,
                f"{rel_path} must cross-link to `SEO_STRATEGY.md`",
            )

        for rel_path in (
            "README.md",
            "docs/PWA_OFFLINE.md",
            "docs/SEO_STRATEGY.md",
            "docs/COMPETITIVE_RESEARCH.md",
            "docs/PRD.md",
            "docs/ARCHITECTURE.md",
            "docs/MOBILE_UX.md",
            "docs/TESTING.md",
            "docs/CHANGELOG.md",
        ):
            text = (REPO_ROOT / rel_path).read_text(encoding="utf-8")
            self.assertIn(
                "AGENTIC_DESIGN.md",
                text,
                f"{rel_path} must cross-link to `AGENTIC_DESIGN.md`",
            )

        for rel_path in (
            "README.md",
            "docs/PWA_OFFLINE.md",
            "docs/AGENTIC_DESIGN.md",
            "docs/SEO_STRATEGY.md",
            "docs/COMPETITIVE_RESEARCH.md",
            "docs/PRD.md",
            "docs/ARCHITECTURE.md",
            "docs/TESTING.md",
            "docs/CHANGELOG.md",
        ):
            text = (REPO_ROOT / rel_path).read_text(encoding="utf-8")
            self.assertIn(
                "MOBILE_UX.md",
                text,
                f"{rel_path} must cross-link to `MOBILE_UX.md`",
            )

        arch = (REPO_ROOT / "docs" / "ARCHITECTURE.md").read_text(encoding="utf-8")
        testing = (REPO_ROOT / "docs" / "TESTING.md").read_text(encoding="utf-8")
        readme = (REPO_ROOT / "README.md").read_text(encoding="utf-8")
        for name, text in (
            ("docs/ARCHITECTURE.md", arch),
            ("docs/TESTING.md", testing),
            ("README.md", readme),
        ):
            self.assertIn(
                "npx playwright install --with-deps chromium webkit",
                text,
                f"{name} must document dual-browser `chromium webkit` Playwright setup",
            )

    def test_all_relative_markdown_links_resolve(self) -> None:
        md_files = [
            REPO_ROOT / "README.md",
            REPO_ROOT / "AGENTS.md",
            *sorted((REPO_ROOT / "docs").glob("*.md")),
        ]
        broken_links: list[str] = []

        for md_file in md_files:
            text = md_file.read_text(encoding="utf-8")
            for raw_target in extract_markdown_links(text):
                if (
                    not raw_target
                    or raw_target.startswith(("#", "http://", "https://", "mailto:", "data:"))
                ):
                    continue
                path_part = raw_target.split("#", 1)[0].split("?", 1)[0]
                if not path_part:
                    continue
                resolved = (md_file.parent / path_part).resolve()
                if resolved.exists() or resolved in SIBLING_PR_ALLOWLIST:
                    continue
                broken_links.append(
                    f"{md_file.relative_to(REPO_ROOT)} -> {raw_target} (expected {resolved})"
                )

        self.assertEqual(
            broken_links,
            [],
            "Broken relative Markdown links detected:\n  " + "\n  ".join(broken_links),
        )

    def test_tech_stack_doc_cross_links_and_dependency_alignment(self) -> None:
        """Verify `docs/TECH_STACK.md` cross-links, architectural coverage, and live dependency/pin alignment."""
        self.assertTrue(TECH_STACK_DOC.is_file(), f"Missing {TECH_STACK_DOC}")
        tech_stack = TECH_STACK_DOC.read_text(encoding="utf-8")

        # 1. Discoverability & "Tech Stack at a Glance" cross-links
        for rel_doc in (
            "README.md",
            "AGENTS.md",
            "docs/ARCHITECTURE.md",
            "docs/LOCAL_DEVELOPMENT.md",
            "docs/CHANGELOG.md",
        ):
            doc_text = (REPO_ROOT / rel_doc).read_text(encoding="utf-8")
            self.assertIn(
                "TECH_STACK.md",
                doc_text,
                f"{rel_doc} must cross-link to `TECH_STACK.md`",
            )

        for glance_doc in ("README.md", "docs/ARCHITECTURE.md"):
            glance_text = (REPO_ROOT / glance_doc).read_text(encoding="utf-8")
            self.assertIn(
                "Tech Stack at a Glance",
                glance_text,
                f"{glance_doc} must include a `Tech Stack at a Glance` summary section",
            )

        # 2. Align Web Studio dependencies & exact version specifiers with `web/package.json`
        web_pkg = json.loads(WEB_PACKAGE_JSON.read_text(encoding="utf-8"))
        all_web_deps: dict[str, str] = {
            **web_pkg.get("dependencies", {}),
            **web_pkg.get("devDependencies", {}),
        }
        tracked_web_packages = (
            "react",
            "react-dom",
            "pdf-lib",
            "pdfjs-dist",
            "jszip",
            "utif",
            "lucide-react",
            "vite",
            "typescript",
            "tailwindcss",
            "vitest",
            "jsdom",
            "@playwright/test",
            "pngjs",
        )
        for pkg_name in tracked_web_packages:
            self.assertIn(pkg_name, all_web_deps, f"Expected `{pkg_name}` in web/package.json")
            version_spec = str(all_web_deps[pkg_name])
            self.assertIn(
                pkg_name,
                tech_stack,
                f"docs/TECH_STACK.md missing web package `{pkg_name}`",
            )
            self.assertIn(
                version_spec,
                tech_stack,
                f"docs/TECH_STACK.md out of sync with web/package.json `{pkg_name}` version `{version_spec}`",
            )

        # 3. Align Python runtime & dependencies across `pyproject.toml`, `main.py` PEP 723, and `docs/TECH_STACK.md`
        main_py_text = MAIN_PY.read_text(encoding="utf-8")
        pep723_match = PEP723_BLOCK_RE.search(main_py_text)
        self.assertIsNotNone(pep723_match, "main.py missing PEP 723 `# /// script` metadata block")
        assert pep723_match is not None
        pep723_toml_raw = "\n".join(
            line[2:] if line.startswith("# ") else line[1:]
            for line in pep723_match.group(1).splitlines()
        )

        if tomllib is not None:
            pyproject_data = tomllib.loads(PYPROJECT_TOML.read_text(encoding="utf-8"))
            pep723_data = tomllib.loads(pep723_toml_raw)
            project_tbl = pyproject_data.get("project", {})
            req_py = str(project_tbl.get("requires-python", ""))
            self.assertEqual(
                pep723_data.get("requires-python"),
                req_py,
                "main.py PEP 723 `requires-python` must match pyproject.toml",
            )
            py_deps = list(project_tbl.get("dependencies", []))
            self.assertEqual(
                pep723_data.get("dependencies"),
                py_deps,
                "main.py PEP 723 `dependencies` must match pyproject.toml `[project].dependencies`",
            )
            self.assertIn(req_py, tech_stack, f"docs/TECH_STACK.md missing Python version spec `{req_py}`")
            dev_deps = list(project_tbl.get("optional-dependencies", {}).get("dev", []))
            for dep_spec in [*py_deps, *dev_deps]:
                self.assertIn(
                    dep_spec,
                    tech_stack,
                    f"docs/TECH_STACK.md missing Python dependency constraint `{dep_spec}` from pyproject.toml",
                )

        # 4. Align runtime pin files (.nvmrc, .python-version) and core architectural tokens
        node_pin = ROOT_NVMRC.read_text(encoding="utf-8").strip()
        py_pin = ROOT_PYTHON_VERSION.read_text(encoding="utf-8").strip()
        for required_token in (
            node_pin,
            py_pin,
            "PEP 723",
            "uv run main.py",
            "pdf.worker.min.mjs",
            "sw.js",
            "manifest.webmanifest",
            "window.openpdf",
            "modelContext",
            "llms.txt",
            "openapi.json",
            "agent-tools.json",
            "scripts/run-web.mjs",
            "ensure-dist-build.mjs",
            "deploy-pages.yml",
            "ci.yml",
            "context.setOffline(true)",
        ):
            self.assertIn(
                required_token,
                tech_stack,
                f"docs/TECH_STACK.md missing required stack token `{required_token}`",
            )

    def test_svg_diagrams_and_mermaid_blocks_across_docs(self) -> None:
        """Verify custom SVG diagrams under `docs/assets/` and all ```mermaid blocks across docs."""
        self.assertTrue(DOCS_ASSETS_DIR.is_dir(), f"Missing {DOCS_ASSETS_DIR} directory")
        expected_svgs = (
            "tech-stack-layers.svg",
            "client-pdf-pipeline.svg",
            "testing-cicd-pipeline.svg",
        )
        tech_stack = TECH_STACK_DOC.read_text(encoding="utf-8")
        for svg_name in expected_svgs:
            svg_path = DOCS_ASSETS_DIR / svg_name
            validate_svg_diagram_file(svg_path, self)
            self.assertIn(
                f"assets/{svg_name}",
                tech_stack,
                f"docs/TECH_STACK.md must embed `{svg_name}`",
            )

        # Validate any additional `.svg` files referenced by Markdown docs
        md_files = [
            REPO_ROOT / "README.md",
            REPO_ROOT / "AGENTS.md",
            *sorted((REPO_ROOT / "docs").glob("*.md")),
        ]
        for md_file in md_files:
            md_text = md_file.read_text(encoding="utf-8")
            rel_label = str(md_file.relative_to(REPO_ROOT))
            extract_and_validate_mermaid_blocks(md_text, rel_label, self)
            for target in extract_markdown_links(md_text):
                if target.startswith(("http://", "https://", "#", "mailto:", "data:")):
                    continue
                clean_target = target.split("#", 1)[0].split("?", 1)[0]
                if clean_target.lower().endswith(".svg"):
                    resolved_svg = (md_file.parent / clean_target).resolve()
                    if DOCS_ASSETS_DIR in resolved_svg.parents:
                        validate_svg_diagram_file(resolved_svg, self)

        tech_stack_mermaid_headers = extract_and_validate_mermaid_blocks(
            tech_stack, "docs/TECH_STACK.md", self
        )
        self.assertGreaterEqual(
            len(tech_stack_mermaid_headers),
            3,
            "docs/TECH_STACK.md must include at least 3 Mermaid architecture diagrams",
        )
        self.assertIn("flowchart", tech_stack_mermaid_headers)
        self.assertIn("sequenceDiagram", tech_stack_mermaid_headers)


class ValidatorHelperSelfTests(unittest.TestCase):
    """Self-tests for PyYAML `on:`, Playwright args, code fences, link extraction, SEO dist, and PWA dist."""

    def test_get_triggers_handles_yaml_1_1_boolean_true_key(self) -> None:
        raw_yaml = "on:\n  push:\n    branches: [master, main]\njobs: {}\n"
        parsed = yaml.safe_load(raw_yaml)
        self.assertIn(True, parsed)
        triggers = get_triggers(parsed)
        self.assertEqual(triggers["push"]["branches"], ["master", "main"])

    def test_extract_markdown_links_and_balanced_fences(self) -> None:
        sample = (
            "See [PRD](./PRD.md#vision) and [Testing](<docs/TESTING.md>).\n"
            "```markdown\n"
            "[Ignored](nonexistent/inside-fence.md)\n"
            "```\n"
            "[ref]: ./ARCHITECTURE.md\n"
        )
        extracted = extract_markdown_links(sample)
        self.assertEqual(extracted, ["./PRD.md#vision", "docs/TESTING.md", "./ARCHITECTURE.md"])
        self.assertTrue(has_balanced_code_fences(sample))
        self.assertFalse(has_balanced_code_fences("```js\nconst x = 1;\n"))

    def test_validate_svg_diagram_and_mermaid_helpers_reject_invalid_inputs(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_dir = Path(tmp)
            valid_svg = tmp_dir / "valid.svg"
            rects = "\n".join(
                f'  <rect x="{i * 20}" y="10" width="18" height="30" fill="#1e293b" />'
                for i in range(6)
            )
            texts = "\n".join(
                f'  <text x="12" y="{40 + i * 20}">Layer {i}</text>' for i in range(6)
            )
            valid_svg.write_text(
                '<?xml version="1.0" encoding="UTF-8"?>\n'
                '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="400" viewBox="0 0 800 400">\n'
                "  <title>Architecture Diagram</title>\n"
                "  <desc>Valid test SVG diagram with sufficient length and primitives to pass threshold checks cleanly.</desc>\n"
                f"{rects}\n{texts}\n</svg>\n",
                encoding="utf-8",
            )
            validate_svg_diagram_file(valid_svg, self)

            # Missing viewBox is rejected
            no_vb = tmp_dir / "no_vb.svg"
            no_vb.write_text(
                valid_svg.read_text(encoding="utf-8").replace('viewBox="0 0 800 400"', ""),
                encoding="utf-8",
            )
            with self.assertRaises(AssertionError):
                validate_svg_diagram_file(no_vb, self)

            # Malformed XML is rejected
            broken_xml = tmp_dir / "broken.svg"
            broken_xml.write_text("<svg viewBox='0 0 800 400'><rect>" + ("x" * 600), encoding="utf-8")
            with self.assertRaises(AssertionError):
                validate_svg_diagram_file(broken_xml, self)

        valid_md = (
            "# Sample\n\n"
            "```mermaid\n"
            "flowchart LR\n"
            "  subgraph S1[ Core ]\n"
            "    A --> B\n"
            "  end\n"
            "```\n\n"
            "```mermaid\n"
            "sequenceDiagram\n"
            "  Alice->>Bob: Hello\n"
            "  Bob-->>Alice: Hi\n"
            "```\n"
        )
        self.assertEqual(
            extract_and_validate_mermaid_blocks(valid_md, "valid.md", self),
            ["flowchart", "sequenceDiagram"],
        )

        # Invalid diagram header rejected
        with self.assertRaises(AssertionError):
            extract_and_validate_mermaid_blocks(
                "```mermaid\nnotADiagramType\n  A --> B\n  B --> C\n```\n",
                "bad-header.md",
                self,
            )

        # Unbalanced subgraph/end rejected
        with self.assertRaises(AssertionError):
            extract_and_validate_mermaid_blocks(
                "```mermaid\nflowchart TB\n  subgraph S1\n    A --> B\n```\n",
                "unclosed-subgraph.md",
                self,
            )

    def test_parse_playwright_install_args_distinguishes_single_vs_dual_browsers(self) -> None:
        deps_only_chromium, browsers_single = parse_playwright_install_args(
            "npx playwright install --with-deps chromium"
        )
        self.assertTrue(deps_only_chromium)
        self.assertEqual(browsers_single, {"chromium"})
        self.assertNotIn("webkit", browsers_single)

        deps_dual, browsers_dual = parse_playwright_install_args(
            "npx playwright install --with-deps chromium webkit"
        )
        self.assertTrue(deps_dual)
        self.assertEqual(browsers_dual, {"chromium", "webkit"})

    def test_validate_built_seo_dist_accepts_valid_and_rejects_broken_dist(self) -> None:
        def populate_dist(dist: Path, base_url: str) -> None:
            urls = [base_url, *(f"{base_url}{s}/" for s in ALL_17_TOOL_SLUGS)]
            sitemap_entries = "\n".join(
                f"  <url><loc>{u}</loc><lastmod>2026-11-29</lastmod></url>" for u in urls
            )
            (dist / "sitemap.xml").write_text(
                f'<?xml version="1.0" encoding="UTF-8"?>\n'
                f'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
                f"{sitemap_entries}\n</urlset>\n",
                encoding="utf-8",
            )
            (dist / "robots.txt").write_text(
                f"User-agent: *\nAllow: /\nSitemap: {base_url}sitemap.xml\n",
                encoding="utf-8",
            )

            def render_route_html(title: str, canonical: str) -> str:
                ld = json.dumps(
                    {
                        "@context": "https://schema.org",
                        "@graph": [
                            {
                                "@type": "WebApplication",
                                "name": title,
                                "offers": {"@type": "Offer", "price": "0", "priceCurrency": "USD"},
                            },
                            {"@type": "FAQPage", "mainEntity": []},
                        ],
                    }
                )
                return (
                    f"<!doctype html><html><head>"
                    f"<title>{title}</title>"
                    f'<link rel="canonical" href="{canonical}" />'
                    f'<script type="application/ld+json">{ld}</script>'
                    f"</head><body><main><h1>{title}</h1></main></body></html>"
                )

            (dist / "index.html").write_text(
                render_route_html("OpenPDF — All 17 Free PDF Tools", base_url),
                encoding="utf-8",
            )
            for slug in ALL_17_TOOL_SLUGS:
                slug_dir = dist / slug
                slug_dir.mkdir(parents=True, exist_ok=True)
                (slug_dir / "index.html").write_text(
                    render_route_html(f"OpenPDF — {slug}", f"{base_url}{slug}/"),
                    encoding="utf-8",
                )

        # 1. Local root build (`VITE_BASE_PATH=/` -> https://bennyhwanggggg.github.io/) passes cleanly
        with tempfile.TemporaryDirectory() as tmp_root:
            root_dist = Path(tmp_root)
            populate_dist(root_dist, f"{GITHUB_PAGES_ORIGIN}/")
            validate_built_seo_dist(root_dist, self)

        # 2. Full default GitHub Pages + agentic dist (/JPG-To-PDF-Converter/, .nojekyll, llms.txt, llms-full.txt, NO CNAME)
        with tempfile.TemporaryDirectory() as tmp:
            dist = Path(tmp)
            populate_dist(dist, CANONICAL_BASE_URL)
            (dist / ".nojekyll").write_text("", encoding="utf-8")
            slug_links = "\n".join(
                f"- [{s}]({CANONICAL_BASE_URL}{s}/)" for s in ALL_17_TOOL_SLUGS
            )
            (dist / "llms.txt").write_text(
                f"# OpenPDF\n\n17 free client-side PDF tools at {CANONICAL_BASE_URL}\n{slug_links}\n",
                encoding="utf-8",
            )
            (dist / "llms-full.txt").write_text(
                f"# OpenPDF Full Reference\n\nComplete programmatic reference for {CANONICAL_BASE_URL} "
                + ("window.openpdf " * 20)
                + f"\n{slug_links}\n",
                encoding="utf-8",
            )
            validate_built_seo_dist(dist, self)

            # Presence of a stray CNAME file in dist is strictly rejected!
            (dist / "CNAME").write_text("example.org\n", encoding="utf-8")
            with self.assertRaises(AssertionError):
                validate_built_seo_dist(dist, self)
            (dist / "CNAME").unlink()

            # Corrupt JSON-LD in a tool route is caught
            (dist / "merge-pdf" / "index.html").write_text(
                "<!doctype html><html><head><title>Broken</title>"
                f'<link rel="canonical" href="{CANONICAL_BASE_URL}merge-pdf/" />'
                '<script type="application/ld+json">{not-valid-json</script></head></html>',
                encoding="utf-8",
            )
            with self.assertRaises(json.JSONDecodeError):
                validate_built_seo_dist(dist, self)

    def test_validate_built_pwa_dist_accepts_valid_and_rejects_broken_dist(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            dist = Path(tmp)

            def write_valid_sw(include_worker: bool = True, include_all_slugs: bool = True) -> None:
                slugs = ALL_17_TOOL_SLUGS if include_all_slugs else ALL_17_TOOL_SLUGS[:-1]
                precache = [
                    "/",
                    "/assets/index-9f8e7d6c.js",
                    "/assets/index-1a2b3c4d.css",
                    *(["/assets/pdf.worker.min-5e6f7a8b.mjs"] if include_worker else []),
                    *(f"/{s}/" for s in slugs),
                ]
                (dist / "sw.js").write_text(
                    "const CACHE_NAME = 'openpdf-v3.3-abc12345';\n"
                    f"const PRECACHE_URLS = {json.dumps(precache)};\n"
                    "self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE_NAME).then(c => c.addAll(PRECACHE_URLS))); });\n"
                    "self.addEventListener('message', (e) => { if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting(); });\n"
                    "self.addEventListener('fetch', () => {});\n",
                    encoding="utf-8",
                )

            def write_valid_icons() -> None:
                for icon_name, (w, h) in EXPECTED_PWA_PNG_ICONS.items():
                    (dist / icon_name).write_bytes(_make_minimal_png_bytes(w, h))

            def build_valid_manifest() -> dict[str, Any]:
                return {
                    "id": "/",
                    "name": "OpenPDF — Free Offline Client-Side PDF Studio",
                    "short_name": "OpenPDF",
                    "start_url": "/",
                    "scope": "/",
                    "display": "standalone",
                    "display_override": ["window-controls-overlay", "standalone", "minimal-ui"],
                    "icons": [
                        {"src": "/icon-192.png", "sizes": "192x192", "type": "image/png", "purpose": "any"},
                        {"src": "/icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any"},
                        {
                            "src": "/icon-maskable-512.png",
                            "sizes": "512x512",
                            "type": "image/png",
                            "purpose": "maskable",
                        },
                    ],
                    "shortcuts": [
                        {"name": "Merge PDF", "url": "/merge-pdf/"},
                        {"name": "Edit PDF", "url": "/edit-pdf/"},
                        {"name": "Sign PDF", "url": "/sign-pdf/"},
                        {"name": "Compress PDF", "url": "/compress-pdf/"},
                    ],
                    "file_handlers": [
                        {
                            "action": "/",
                            "accept": {
                                "application/pdf": [".pdf"],
                                "image/jpeg": [".jpg", ".jpeg"],
                                "image/png": [".png"],
                            },
                        }
                    ],
                }

            write_valid_sw()
            write_valid_icons()
            (dist / "manifest.webmanifest").write_text(
                json.dumps(build_valid_manifest()), encoding="utf-8"
            )

            # 1. Valid PWA dist passes cleanly
            validate_built_pwa_dist(dist, self)

            # 2. Missing pdf.worker in sw.js is rejected
            write_valid_sw(include_worker=False)
            with self.assertRaises(AssertionError):
                validate_built_pwa_dist(dist, self)

            # 3. Missing tool slug route in sw.js is rejected
            write_valid_sw(include_worker=True, include_all_slugs=False)
            with self.assertRaises(AssertionError):
                validate_built_pwa_dist(dist, self)
            write_valid_sw()

            # 4. Corrupt PNG magic bytes on icon-192.png is rejected
            (dist / "icon-192.png").write_bytes(b"NOT_A_PNG_HEADER" * 4)
            with self.assertRaises(AssertionError):
                validate_built_pwa_dist(dist, self)

            # 5. Mismatched PNG dimensions on apple-touch-icon.png is rejected
            write_valid_icons()
            (dist / "apple-touch-icon.png").write_bytes(_make_minimal_png_bytes(64, 64))
            with self.assertRaises(AssertionError):
                validate_built_pwa_dist(dist, self)
            write_valid_icons()

            # 6. Non-standalone display, missing maskable icon, missing shortcuts, or missing file_handlers rejected
            for mutator in (
                lambda m: m.__setitem__("display", "browser"),
                lambda m: m.__setitem__(
                    "icons", [i for i in m["icons"] if i.get("purpose") != "maskable"]
                ),
                lambda m: m.__setitem__("shortcuts", []),
                lambda m: m.__setitem__("file_handlers", []),
            ):
                bad_manifest = build_valid_manifest()
                mutator(bad_manifest)
                (dist / "manifest.webmanifest").write_text(
                    json.dumps(bad_manifest), encoding="utf-8"
                )
                with self.assertRaises(AssertionError):
                    validate_built_pwa_dist(dist, self)


if __name__ == "__main__":
    suite = unittest.defaultTestLoader.loadTestsFromModule(sys.modules[__name__])
    runner = unittest.TextTestRunner(
        verbosity=2 if "-v" in sys.argv or "--verbose" in sys.argv else 1
    )
    result = runner.run(suite)
    sys.exit(0 if result.wasSuccessful() else 1)
