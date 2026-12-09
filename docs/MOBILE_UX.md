# Mobile Safari & Responsive Web UX Architecture: OpenPDF v3.0

> **Document Status:** Approved (OpenPDF v3.6 Mobile Safari, Calm Zero-Footer Chrome, Standalone PWA & Touch Canvas UX Specification)  
> **Brand & Live Web App:** **OpenPDF** ([https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/](https://bennyhwanggggg.github.io/JPG-To-PDF-Converter/))  
> **Related Docs:** [Web Studio (`WEB_STUDIO.md`)](./WEB_STUDIO.md) · [Offline PWA (`PWA_OFFLINE.md`)](./PWA_OFFLINE.md) · [Agent-First Design (`AGENTIC_DESIGN.md`)](./AGENTIC_DESIGN.md) · [SEO Strategy (`SEO_STRATEGY.md`)](./SEO_STRATEGY.md) · [CLI Reference (`CLI.md`)](./CLI.md) · [Competitive Research (`COMPETITIVE_RESEARCH.md`)](./COMPETITIVE_RESEARCH.md) · [Product Requirements (`PRD.md`)](./PRD.md) · [System Architecture (`ARCHITECTURE.md`)](./ARCHITECTURE.md) · [Testing Strategy (`TESTING.md`)](./TESTING.md) · [Changelog (`CHANGELOG.md`)](./CHANGELOG.md)

---

## 1. Why Mobile Safari Is a First-Class Engineering Target

Over half of real-world consumer PDF utility sessions originate on smartphones — scanning receipts or IDs with the phone camera (`pdf-scanner`), signing rental agreements with a finger (`sign-pdf`), unlocking statements (`unlock-pdf`), compressing attachments (`compress-pdf`), or packaging Camera Roll photos (`jpg-to-pdf`) directly from **Mobile Safari on iOS/iPadOS** for AirDrop, Mail, or "Save to Files".

Unlike competitors that cripple mobile web pages to force App Store subscriptions, **OpenPDF** delivers all **17 client-side PDF tools** directly in Mobile Safari under our six core guarantees: **100% Free Forever, Unlimited Files & Pages, No Sign-Ups, No Ads, No Watermarks Added Behind Your Back, and 100% Client-Side In-Browser Processing (Zero Server Uploads)**.

To achieve native-grade polish, OpenPDF explicitly solves six **Mobile Safari (WebKit)** platform behaviors:

1. **Collapsible Dynamic Browser Chrome:** Bare `100vh` layouts compute height against Safari's *expanded* viewport while the URL/tab bar is still visible, pushing bottom buttons underneath browser chrome or the iPhone Home Indicator.
2. **Automatic Viewport Zoom on `< 16px` Inputs:** Focusing any `<input>`, `<select>`, or `<textarea>` with a computed `font-size < 16px` triggers a forced WebKit page zoom that disorients layout and leaves horizontal scroll offset behind after keyboard dismissal.
3. **No Native Touch Support for HTML5 Drag-and-Drop:** Standard HTML5 `draggable="true"` does not fire on iOS touch gestures, rendering desktop-only drag-and-drop page grids completely static on iPhones and iPads.
4. **Touch Drag/Draw vs. 1-Finger Scroll Contention:** Naive `touchmove` `preventDefault()` listeners across whole page cards hijack 1-finger vertical scrolling, whereas un-scoped touch events inside signature pads (`sign-pdf`), freehand ink (`edit-pdf`), crop handles (`crop-pdf`), or redaction boxes (`redact-pdf`) cause the page to scroll while drawing.
5. **Awkward `<a download>` Discovery on iOS:** Safari's `<a download="packet.pdf">` silently tucks files behind a small address-bar icon rather than presenting iOS's native **Save to Files / AirDrop / Mail** Share Sheet.
6. **Strict WebKit Canvas, Camera & Blob Lifecycle Limits:** iOS WebKit enforces a hard `16,777,216`-pixel (`16.7 MP`) per-canvas ceiling, strict user-gesture camera/share rules, and asynchronous out-of-process `blob:` download reads that fail if `URL.revokeObjectURL` runs synchronously after `.click()`.

---

## 2. Competitive UX Patterns Adopted Across All 17 OpenPDF Tools

Drawing on our teardown of **Smallpdf**, **iLovePDF**, **PDF24 Tools**, **Sejda**, and **Adobe Acrobat Online** ([`COMPETITIVE_RESEARCH.md`](./COMPETITIVE_RESEARCH.md)), OpenPDF adopts seven responsive patterns across desktop and mobile:

| Pattern | Desktop (`>= lg` / `>= 1024px`) | Mobile & Tablet (`< lg` / `< 1024px`) | UX Problem Solved |
| :--- | :--- | :--- | :--- |
| **Color-Coded 17-Tool Hub & Direct URLs** | Categorized 17-tool launcher cards (`<a href="/<slug>/">`) + instant dropzone | Scannable 1–2 column touch cards (`>= 44px` rows) + native Camera Roll / Files picker | Combines zero-reload tool switching with crawlable `HTTP 200` SEO tool pages ([`SEO_STRATEGY.md`](./SEO_STRATEGY.md)) |
| **Primary Action Placement** | Top workspace header + persistent right-hand inspector CTA | **Sticky bottom action dock** (`+ Add`, `Settings`, primary tool CTA) in the 1-handed thumb zone | Prevents scrolling past 40+ thumbnails just to configure options or tap Export |
| **Configuration Controls** | **Persistent right-hand inspector** (`320–360px` width) alongside the workspace canvas | **Slide-up bottom-sheet drawer** (`max-h-[85dvh]`) invoked from the bottom dock | Gives mobile page grids and interactive canvases 100% of screen width |
| **Page Reordering (`merge-pdf`, `organise-pdf`, `jpg-to-pdf`)** | Pointer drag-and-drop on handle + hover quick actions + keyboard arrows | Dedicated `touch-action: none` drag handle per card + explicit Move Left/Right buttons | Smooth touch reordering on iOS Safari without breaking 1-finger vertical scrolling |
| **Interactive Canvas Overlays (`edit-pdf`, `sign-pdf`, `crop-pdf`, `redact-pdf`)** | Precision mouse/trackpad drawing, resize handles & normalized coordinates | Scoped `touch-action: none` on active drawing pad / crop handles / signature box (`>= 44×44px` hit zones) + Pan/Scroll mode toggle | Lets users sign, annotate, crop, and draw redaction boxes cleanly with a finger or Apple Pencil |
| **Camera Capture (`pdf-scanner`)** | Live `getUserMedia` webcam viewfinder + filter preview | `getUserMedia({ video: { facingMode: 'environment' } })` + `<input type="file" accept="image/*" capture="environment">` | Instant rear-camera document capture with Magic Color / Grayscale / B&W filters and zero app install |
| **Mistake Recovery & Native Export** | Top-bar `Undo` / `Redo` + `Cmd/Ctrl+Z` + `<a download>` | `>= 44×44px` `Undo`/`Redo` + floating **Undo toast** above dock + **Native Share Sheet (`navigator.share({ files })`)** | Instant 1-tap recovery from stray taps and direct iOS *Save to Files* / *AirDrop* export |

---

## 3. Dynamic Viewport Units & Safe-Area Geometry

### 3.1 Required Viewport Meta Declaration

Every pre-rendered HTML page configures `viewport-fit=cover` while **strictly preserving user pinch-to-zoom** (essential both for WCAG 2.1 SC 1.4.4 accessibility and Google Mobile-First Indexing):

```html
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
```

> **Accessibility Guardrail:** Never set `maximum-scale=1.0` or `user-scalable=no`. Solve iOS focus auto-zoom exclusively via `>= 16px` form typography (Section 4).

### 3.2 Dynamic Viewport Height (`100dvh` / `svh`) & Safe Areas (`env(safe-area-inset-*)`)

- **`100svh`:** Viewport height with Mobile Safari chrome *expanded* — ideal for stable minimum shell sizing without scroll jumps.
- **`100dvh`:** Tracks live visible height as Safari bars animate — mandatory for full-screen preview modals, camera scanner overlays, and slide-up bottom sheets (`max-height: 85dvh` with `100vh` CSS fallback).
- **`env(safe-area-inset-*)`:** Sticky headers, sticky bottom action docks, bottom-sheet footers, and floating Undo/status toasts (`bottom: calc(4.75rem + env(safe-area-inset-bottom, 0px))`) pad inward against Face ID / Dynamic Island / Home Indicator insets in both portrait (`390×844`, `320×568`) and landscape (`844×390`).

```css
.app-shell {
  min-height: 100vh;
  min-height: 100dvh;
}

.sticky-bottom-dock {
  padding-bottom: calc(0.75rem + env(safe-area-inset-bottom, 0px));
  padding-left: max(1rem, env(safe-area-inset-left, 0px));
  padding-right: max(1rem, env(safe-area-inset-right, 0px));
}
```

---

## 4. Preventing Mobile Safari Input Auto-Zoom (`>= 16px` Rule)

Whenever a user focuses any `<input>`, `<select>`, or `<textarea>` on iOS Safari with a computed `font-size < 16px`, WebKit forcefully zooms the viewport. Every interactive form control across all 17 OpenPDF tools enforces `font-size >= 16px` (`1rem` / `text-base`) below `lg` (`< 1024px`):

- Page-range inputs (`split-pdf`, `pdf-to-jpg`, `watermark-pdf`),
- Password decryption field (`unlock-pdf`),
- Search-and-Redact literal/regex query box (`redact-pdf`),
- Typed signature & text annotation inputs (`sign-pdf`, `edit-pdf`),
- Numeric crop margins, start page number, font size, opacity, and angle controls (`crop-pdf`, `page-numbers`, `watermark-pdf`),
- Raw HTML code editor `<textarea>` (`html-to-pdf`),
- Format, preset, position, and filter `<select>` menus.

---

## 5. Pointer-Event Touch Drag-and-Drop, Drawing & Scroll Disambiguation

OpenPDF uses unified **W3C Pointer Events** (`pointerdown`, `pointermove`, `pointerup`, `pointercancel` + `setPointerCapture`) across both grid organization and interactive canvas overlays:

1. **Thumbnail Grids (`merge-pdf`, `organise-pdf`, `jpg-to-pdf`, `rotate-pdf`):**
   - Card bodies keep `touch-action: pan-y` / `manipulation` so 1-finger vertical scrolling across 50+ pages stays buttery-smooth.
   - `touch-action: none` (plus `user-select: none` and `-webkit-touch-callout: none`) is scoped **exclusively to dedicated `>= 44×44px` drag handles** (`[data-drag-handle]`), paired with accessible Move Previous/Next buttons and keyboard arrows.
2. **Signature Pad, Ink, Crop & Redaction Canvases (`sign-pdf`, `edit-pdf`, `crop-pdf`, `redact-pdf`):**
   - Inside the bounded signature modal pad (`signature-draw-pad`) and on active pen/highlighter/crop-box/redaction-box surfaces, `touch-action: none` captures finger and Apple Pencil strokes cleanly without scrolling the underlying document.
   - Both **`crop-pdf`** (`crop-mode-adjust` / `crop-mode-scroll`) and **`redact-pdf`** (`redact-mode-draw` / `redact-mode-scroll`) provide a 1-tap **Scroll** mode toggle in the studio toolbar that switches `visual-page-stage` to `touch-action: pan-y` so mobile users can smoothly scroll past tall portrait PDF pages to reach margin/redaction controls below.
   - In **`edit-pdf`** (`select` mode), unselected text and image blocks keep `touch-action: manipulation` so 1-finger vertical scrolling glides over paragraphs without accidentally dragging text out of place; tapping an item (`<= 10px` movement) selects/edits it, and selected items expose `>= 44×44px` touch drag/resize handles (`touch-action: none`), a single-row horizontally scrollable `contextual-format-bar` that never wraps over neighboring elements on `320px` screens, and a 1-tap **Done (`✓`)** button (`contextual-done-btn` / `sig-done-btn`) for touch keyboards without an `Escape` key.
3. **Compare PDF & PDF Scanner Mobile Ergonomics (`compare-pdf`, `pdf-scanner`):**
   - On narrow `< md` screens where two side-by-side A4 pages would become tiny, `compare-pdf` supports seamless toggling between **Stacked / Side-by-Side**, **Overlay Slider** (`Split Wipe` / `Opacity Blend`), and **Text-Diff** views with `>= 44×44px` tabs and zero horizontal overflow.
   - `pdf-scanner` provides both a rear-camera capture trigger (`<input capture="environment">`, **Take Photo**) and a separate Photo Library picker (`<input accept="image/*" multiple>` without `capture`, **Upload Photos**), paired with `>= 44×44px` scan reorder/rotate/delete/filter controls.

---

## 6. Apple HIG Touch Targets (`>= 44×44px`) & Responsive Layout Split

Every interactive touch control on `< lg` viewports measures **at least `44 × 44 CSS pixels`** (`min-h-11 min-w-11`), including tool-switcher pills, sticky bottom dock actions, `Undo`/`Redo`, card drag/rotate/delete/preview controls, camera shutter/filter buttons, signature pad controls, and modal close buttons.

- **`< lg` (`< 1024px`):** Full-width workspace + thumb-zone **sticky bottom action dock** + modal **slide-up bottom sheet** (`role="dialog"`, `aria-modal="true"`, `overscroll-behavior: contain`, `Escape` & backdrop dismiss).
- **`>= lg` (`>= 1024px`):** Multi-column workspace canvas + **persistent right-hand settings inspector** (`320–360px`).

---

## 7. Swipeable Full-Screen Page Preview Modal

Tapping a page thumbnail opens a `100dvh` high-contrast lightbox (`Page N of Total`) supporting 1-finger horizontal swipe navigation (ignoring multi-touch `touches.length > 1` so 2-finger pinch-zoom never triggers accidental page flips), live `90°` rotation, delete, and `ArrowLeft`/`ArrowRight`/`Escape` shortcuts.

---

## 8. Workspace Undo / Redo Stack & Non-Blocking Undo Toasts

- **Bounded Snapshot Stack (`MAX_HISTORY = 40`):** Tracks reorder, rotate, delete, duplicate, annotation, and workspace transitions via header `Undo`/`Redo` buttons and `Cmd/Ctrl+Z` / `Cmd/Ctrl+Shift+Z` (ignoring keystrokes inside focused `<input>`/`<textarea>` elements).
- **Non-Blocking Undo Toast:** Deleting pages triggers `"Page removed — [Undo]"` (`role="status"`, `aria-live="polite"`) anchored cleanly above the sticky bottom dock.
- **Undo-Safe `ObjectURL` Lifecycle:** `URL.revokeObjectURL` and `pdfDoc.destroy()` are deferred until an asset's reference count reaches `0` across `past ∪ present ∪ future` snapshots (or session reset), guaranteeing zero broken thumbnails on `Undo` and zero memory leaks.

---

## 9. Web Share API (`navigator.share({ files })`) & Safari Blob Downloads

OpenPDF caches each exported `.pdf` / `.zip` / image `File` in result state so users on iOS/Android can tap **"Share / Save to Files"** (`navigator.canShare({ files })` -> `navigator.share({ files })` within a fresh user gesture, handling user sheet dismissal `DOMException: AbortError` silently without error banners) alongside standard `<a download>` links with delayed `URL.revokeObjectURL` (`60s` timeout for WebKit background download safety).

---

## 10. Mobile Safari Canvas, Camera & Codec Safeguards

1. **iOS WebKit `16,777,216` Pixel (`16.7 MP`) Canvas Ceiling:** Every rasterization helper (`pdf-to-jpg`, `compress-pdf`, `redact-pdf` bitmap flatten, `compare-pdf` pixel diff, `pdf-scanner` filter canvas) clamps `width * height <= 16_777_216` and zeroes `canvas.width = 0; canvas.height = 0` immediately after `toBlob()` completes.
2. **Camera Stream Lifecycle (`pdf-scanner`):** Requests `{ video: { facingMode: { ideal: 'environment' } }, audio: false }`, falls back cleanly to `<input type="file" accept="image/*" capture="environment">` when `getUserMedia` is denied/unavailable, and stops all `MediaStreamTrack`s on modal close or route change.
3. **Browser-Dependent `HEIC` / `HEIF` Handling:** Decodes `.heic`/`.heif` natively on Mobile Safari / macOS Safari and surfaces a friendly fallback alert (`JPEG/PNG` or local CLI `pip install pillow-heif`) on browsers without HEVC codecs.

---

## 11. WebKit Mobile Safari Automated CI Verification & Standalone Home Screen PWA UX

- **iOS/iPadOS Home Screen & macOS Safari Dock Installation ([`PWA_OFFLINE.md`](./PWA_OFFLINE.md)):** Every pre-rendered route includes `<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />` (raster `180×180` PNG required by iOS Home Screen), `<meta name="apple-mobile-web-app-title" content="OpenPDF" />`, and `<meta name="mobile-web-app-capable" content="yes" />`. Tapping **Install App** on Mobile Safari opens a body-scroll-locked visual **Add to Home Screen** sheet (or **Add to Dock** on macOS Safari), automatically hides when launched in `standalone` mode (`navigator.standalone === true` or `matchMedia('(display-mode: standalone)').matches`), respects Dynamic Island / notch safe-area insets, and keeps `320×568` headers single-line (`<= 56px`).
- **Dual-Engine Automated Browser Gates (`npm run test:mobile`):** Playwright E2E runs against **both Desktop/Mobile `chromium` and Mobile Safari `webkit`** (`npx playwright install --with-deps chromium webkit`) in `.github/workflows/ci.yml`. A dedicated mobile layout & touch regression suite (`web/e2e/mobile-layout.spec.ts`, invoked via `npm run test:mobile` from the repo root or `web/`) audits the Hub, `InstallAppModal`, `QuickToolSwitcher`, `MobileBottomSheet`, `LightboxModal`, and **all 17 PDF tools in both empty and loaded-document states** across `320×568` (iPhone SE), `390×844` (iPhone 14/15), and `844×390` (landscape) with `isMobile: true, hasTouch: true` — enforcing zero horizontal page/container overflow, zero `overflow-hidden`-clipped controls, safe-area dock padding (`>= 12px`), `>= 16px` mobile inputs (`input`, `select`, `textarea`, `[contenteditable]`), `>= 44×44px` portrait touch targets across 100% of enabled controls, touch pointer gestures (`organise-pdf`, `edit-pdf`, `sign-pdf`, `crop-pdf`, `redact-pdf`), `context.setOffline(true)` Service Worker execution, and **zero external network requests**.
