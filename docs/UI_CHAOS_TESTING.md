# UI Chaos, Malformed-File & Deterministic Monkey Testing

- **Live Web App (GitHub Pages):** [https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/)
- **Playwright Chaos & Monkey Spec:** [`web/e2e/fuzz-ui-chaos.spec.ts`](../web/e2e/fuzz-ui-chaos.spec.ts)
- **Vitest Guard Unit Tests:** [`web/tests/uiChaosGuards.test.tsx`](../web/tests/uiChaosGuards.test.tsx)
- **Error Boundary Component:** [`web/src/components/ErrorBoundary.tsx`](../web/src/components/ErrorBoundary.tsx)
- **Related Specifications:** [Testing Strategy](./TESTING.md) · [Web Studio](./WEB_STUDIO.md) · [Offline PWA](./PWA_OFFLINE.md) · [Agent-First Design](./AGENTIC_DESIGN.md) · [SEO Strategy](./SEO_STRATEGY.md) · [Mobile UX](./MOBILE_UX.md)

---

## 1. Architecture & Invariant Harness

OpenPDF executes all 17 PDF and image tools (`merge-pdf`, `split-pdf`, `organise-pdf`, `jpg-to-pdf`, `pdf-to-jpg`, `compress-pdf`, `unlock-pdf`, `pdf-scanner`, `edit-pdf`, `sign-pdf`, `page-numbers`, `watermark-pdf`, `crop-pdf`, `rotate-pdf`, `html-to-pdf`, `redact-pdf`, `compare-pdf`) 100% locally in browser memory with zero server uploads. Because hostile, truncated, encrypted, or oversized user inputs are parsed directly inside the client runtime, UI resilience is enforced at both the component/engine boundary and through automated dual-browser chaos testing (`chromium-desktop` and `webkit-mobile-safari`).

Every test in [`web/e2e/fuzz-ui-chaos.spec.ts`](../web/e2e/fuzz-ui-chaos.spec.ts) attaches `attachChaosMonitor(page)` prior to navigation and asserts `assertChaosInvariants(page, monitor)` continuously:

1. **DOM Mount Integrity:** `#root` remains mounted with rendered child nodes (`childElementCount > 0` — zero white-screen states).
2. **Zero Unhandled Runtime Faults:** `pageErrors === []`, `window.__chaosUnhandledRejections === []`, and `[data-testid="error-boundary-fallback"]` count `=== 0` across normal and adversarial workflows.
3. **Zero Script Execution (`XSS` Sentinel):** `window.__xss === undefined` on both the host window and any child frames, plus zero unexpected `alert`/`confirm`/`prompt` dialogs.
4. **Zero External Network Egress:** Every browser request stays strictly local (`127.0.0.1` / `localhost`, `blob:`, `data:`, `about:`).
5. **Calm UI Invariant:** `document.querySelectorAll('footer').length === 0` across all routes and viewports.
6. **Host-Network Safety:** Offline chaos verification strictly uses Playwright's browser-scoped `await context.setOffline(true)` and never modifies OS or host network interfaces.

---

## 2. Adversarial & Malformed File Upload Corpus

Suites `1A` and `1B` in [`web/e2e/fuzz-ui-chaos.spec.ts`](../web/e2e/fuzz-ui-chaos.spec.ts) feed synthetic hostile payloads through both `<input type="file">` and synthetic `DataTransfer` drag-and-drop events across non-canvas studios (`Merge PDF`, `Organise PDF`, `JPG to PDF`, `Compress PDF`, `Unlock PDF`, `Compare PDF`) and all four visual canvas studios (`Edit PDF`, `Sign PDF`, `Crop PDF`, `Redact PDF`):

| Payload Class | Concrete Test Vectors | Expected Studio Behavior |
|---|---|---|
| Zero-byte files | `0`-byte `.pdf`, `0`-byte `.jpg`, `0`-byte `.png` | Immediate user-friendly `role="alert"` banner; active workspace preserved; zero crashes |
| Disguised MIME / extensions | HTML with `<script>window.__xss=1</script>` renamed to `.pdf`; plain ASCII text renamed to `.jpg` | Magic-byte header inspection rejects missing `%PDF-` / raster headers; zero script execution |
| Truncated / corrupt streams | Half-written `%PDF-1.7` stream; truncated PNG (`IHDR`) and JPEG (`SOI/APP0`) headers | Caught by `validateOpenablePdfFile` / `importFilesIntoWorkspace` before canvas mount |
| Password-encrypted PDFs | Standard Security Handler RC4-40 encrypted PDF (`openpdf`) dropped into `Edit`, `Sign`, `Merge`, `Crop`, `Redact`, `Organise`, `Compress`, `Compare`, and `Unlock` | Rejected with `EncryptedPdfError` in non-unlock tools; accepted into password prompt in `Unlock PDF` |
| Unsupported binaries | `.exe` (`MZ`), `.zip` (`PK`), `.mp4` (`ftypmp42`) | Rejected with `UnsupportedFormatError` listing supported formats |
| Hostile filenames | `<img src=x onerror=window.__xss=1>.pdf`, `../../etc/passwd.pdf`, 240-char names, RTL Arabic/Hebrew + Emoji + CJK (`تقرير_שלום_📄_日本語_документ.pdf`) | Rendered safely via React text nodes; sanitized & length-capped (`<= 120` stem chars) by `sanitizeOutputStem` |
| Batch upload stress | 25 simultaneous mixed `.png` and multi-page `.pdf` files | Natural-order batch import completes cleanly without UI freeze or memory exhaustion |

Crucially, every studio is verified to **recover immediately** on the very next valid file upload or drop without requiring a browser refresh.

---

## 3. XSS, Unicode & Extreme Input Fuzzing

Suite `2` injects XSS vectors (`<script>window.__xss=1</script>`, `<svg onload=window.__xss=1>`, `<svg/onload=window.__xss=1>`, `<img src=x onerror=window.__xss=1>`, `javascript:alert(1)`), null bytes (`\u0000`), RTL Arabic/Hebrew, CJK, multi-codepoint emojis, out-of-range HTML numeric entities (`&#0;`, `&#999999999;`, `&#xFFFFFFFF;`, `&#55296;`), extreme numeric inputs (`-99999`, `0`, `999999`, `NaN`, `1e308`), and `10,000`-character strings across:

- **Hub Search (`ToolHub.tsx`):** Instant client-side filtering and empty-state rendering without DOM injection.
- **`HTML to PDF` Source Editor & Live Preview (`StandaloneToolsWorkspace.tsx` + `pdfScanHtmlCompare.ts`):**
  - Defense-in-depth preview isolation combines inert `DOMParser` sanitization (`sanitizeHtmlForPreview`), removal of executable/framing/external tags (`script`, `iframe`, `object`, `embed`, `base`, `meta`, `link`, etc.), stripping of all `on*` attributes (including slash-delimited `<svg/onload=...>`), neutralization of `javascript:` / `vbscript:` / `data:text/html` URIs and external image beacons, an inline `Content-Security-Policy` (`default-src 'none'; style-src 'unsafe-inline'; img-src data:;`), and `<iframe sandbox="" referrerPolicy="no-referrer">`.
- **`Edit PDF` Inline Text Editor & Custom Font-Size Input (`EditPdfStudio.tsx`):** Clamps custom point inputs cleanly to `[6, 72]pt` with `0.1pt` precision and never renders `NaNpt` or `Infinitypt`.
- **`Sign PDF` Typed Signature & Stamp Captions (`SignatureModal.tsx` + `pdfEditAndSign.tsx`):** Null-byte stripping, bounded `180`-char canvas measurement, and WinAnsi-safe PDF caption synthesis.
- **`Watermark PDF`, `Page Numbers`, `Split PDF` & `Unlock PDF`:** Finite integer/float clamping across opacity, rotation angle, start page, start number, Roman numerals, font sizes, margins, page range expressions, and decryption passwords.

---

## 4. Race Conditions & Seeded Deterministic UI Monkey

1. **In-Flight Render Cancellation & Rapid Route Jumping (`3A`):** Jumps rapidly across `Hub -> Edit PDF -> Sign PDF -> Merge PDF -> Back -> Forward` while sample generation and `pdfjs-dist` page rendering/inspection are mid-flight, verifying `AbortController` + per-canvas `RenderTask` cancellation and `.destroy().catch(() => {})` cleanup.
2. **Synchronous Export Mutex Deduplication (`3A`):** Fires 6 synchronous `.click()` invocations on the active Export button in a single frame and verifies `exportingRef` / `busyRef` dispatches exactly 1 export job and 1 browser download.
3. **50x Undo/Redo, Keyboard Chaos, Out-of-Bounds Drags & Resize Thrashing (`3A`):** Exercises `Delete`, `Backspace`, `Escape`, and `Enter` with and without selection, zero-distance pointer clicks, wild pointer drags from `(-500, -500)` to `(5000, 5000)`, 50x rapid `Undo`/`Redo` bursts, and live viewport switches (`1440×900` <-> `320×568`) in `Edit PDF` and `Sign PDF`.
4. **Seeded Deterministic UI Monkey (`3B`, `seed = 20261130`):** Uses a pure Mulberry32 PRNG (`createMulberry32(20261130)`) to drive 165 deterministic randomized actions (SPA route jumps across all 17 tools, theme toggles, visible button clicks, fuzz-string typing, range/select mutations, and keyboard shortcuts) on both Chromium Desktop and WebKit Mobile Safari while asserting zero errors throughout.

---

## 5. Crash-Prevention Guards & Vulnerabilities Fixed

| Area | Issue Discovered During Audit & Fuzzing | Guard / Fix Implemented |
|---|---|---|
| Top-level & studio fault isolation | No React `ErrorBoundary` wrapped `#root` or studio views | Added [`ErrorBoundary.tsx`](../web/src/components/ErrorBoundary.tsx) in `main.tsx` and `App.tsx` with one-click **Reset Workspace** recovery and automatic `resetKey` clearing |
| `HTML to PDF` preview sanitizer | Regex-based sanitizer missed slash-delimited `<svg/onload=...>`, unclosed `<script>`, control-char `jav&#x09;ascript:`, and `<img src=x>` network fetches | Replaced with inert `DOMParser` AST sanitizer + CSS `@import`/`url()` scrubbing + strict CSP `default-src 'none'` inside `<iframe sandbox="">` |
| `HTML to PDF` numeric entities & `NaN` margin | `String.fromCodePoint(parseInt(...))` threw `RangeError` on `&#0;`, `&#999999999;`, `&#xFFFFFFFF;`, and `Math.min(120, NaN)` propagated `NaN` into `pdf-lib` | Added `safeCodePointToChar` bounds check (`1..0x10FFFF` excluding surrogates) and `Number.isFinite` clamping on `marginPt`, `font-size`, and `<ol start>` |
| Single-PDF & Canvas corrupt/encrypted state poisoning | `VisualCanvasWorkspace` and `StandaloneToolsWorkspace` set `pdfBytes` before verifying `%PDF-` / encryption / structure, mounting blank broken canvases or overwriting valid state; `App.tsx` dropped error `detail` | Added `validateOpenablePdfFile` (`pdf-lib` fast check + `pdfjs` verification + non-blocking `loadingTask.destroy()`), drag-and-drop routing (`stopPropagation` + `onDropCapture` overlay reset), and full `detail` error alerts |
| `Unlock PDF` drag-and-drop rejection | Dropping a password-encrypted PDF onto `Unlock PDF` bubbled to `App.tsx` grid importer, which rejected encrypted PDFs | Routed drag-and-drop directly into `StandaloneToolsWorkspace` so encrypted PDFs open cleanly in `Unlock PDF` while corrupt/non-PDF files show clear alerts |
| Concurrent `pdfjs-dist` canvas render & unmount races | Overlapping `page.render()` calls on the same `<canvas>` or unmounted `doc.destroy()` rejections could throw uncaught errors | Added `WeakMap<HTMLCanvasElement, RenderTask>` cancellation + `AbortSignal` in [`pdfCanvasRenderer.ts`](../web/src/components/canvas/pdfCanvasRenderer.ts) and `.catch(() => {})` on all `destroy()` calls |
| Extreme numeric & filename overflow | `Infinity` / `NaN` / `-99999` in Page Numbers & Watermark produced `NaN` labels or `pdf-lib` coordinate errors; 10,000-char stems exceeded OS path limits | Added `Number.isFinite` bounds clamping across `StandaloneToolsWorkspace`, `EditPdfStudio`, `SignPdfStudio`, `CropPdfStudio`, `RedactPdfStudio`, and `pdfCropRotateStamp.ts`, plus `120`-char stem cap in `sanitizeOutputStem` |
| Rapid multi-click Export races | React `isExporting` / `isBusy` state updates asynchronously, allowing same-tick duplicate exports | Added synchronous `exportingRef` / `busyRef` / `importingRef` mutexes across `App.tsx`, `VisualCanvasWorkspace.tsx`, and `StandaloneToolsWorkspace.tsx` |

---

## 6. CI Enforcement & Verification Commands

`web/e2e/fuzz-ui-chaos.spec.ts` is executed automatically on every push and pull request in [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) (`Run Playwright UI chaos & monkey fuzzing suite (e2e/fuzz-ui-chaos.spec.ts)` via `npm run test:chaos`), and [`scripts/validate_ci_and_docs.py`](../scripts/validate_ci_and_docs.py) enforces its presence and workflow wiring.

```bash
# 1. Validate CI workflows, chaos spec wiring, canonicals & Markdown links
python3 scripts/validate_ci_and_docs.py -v

# 2. Run Python CLI pytest suite
pytest -v

# 3. Run Web Studio typecheck, Vitest guard tests, subpath build & Playwright Chaos/Monkey E2E
cd web
npm run lint
npm test
VITE_BASE_PATH=/JPG-To-PDF-Converter/ npm run build
test ! -e dist/CNAME
VITE_BASE_PATH=/JPG-To-PDF-Converter/ CI=true npm run test:chaos
```
