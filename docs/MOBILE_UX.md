# Mobile Safari & Responsive Web UX Architecture

> **Document Status:** Approved (v2.1 Mobile & Responsive UX Specification)  
> **Related Docs:** [Competitive Research (`COMPETITIVE_RESEARCH.md`)](./COMPETITIVE_RESEARCH.md) · [Product Requirements (`PRD.md`)](./PRD.md) · [System Architecture (`ARCHITECTURE.md`)](./ARCHITECTURE.md) · [Testing Strategy (`TESTING.md`)](./TESTING.md) · [Changelog (`CHANGELOG.md`)](./CHANGELOG.md)

---

## 1. Why Mobile Safari Is a First-Class Engineering Target

Over half of real-world consumer "JPG to PDF" sessions originate on smartphones — photographing tax receipts, ID cards, signed rental agreements, police checks, or whiteboard notes directly from the iPhone Camera Roll or Files app and immediately packaging them into a clean PDF for email, portal upload, AirDrop, or "Save to Files".

However, **Mobile Safari (WebKit on iOS/iPadOS)** exhibits six platform behaviors that break desktop-centric web converters:

1. **Collapsible Dynamic Browser Chrome:** Bare `100vh` layouts compute height against Safari's *expanded* viewport while the URL/tab bar is still visible, pushing bottom buttons underneath browser chrome or the iPhone Home Indicator.
2. **Automatic Viewport Zoom on `< 16px` Inputs:** Focusing any `<input>`, `<select>`, or `<textarea>` with a computed `font-size < 16px` triggers a forced WebKit page zoom that disorients layout and leaves horizontal scroll offset behind after keyboard dismissal.
3. **No Native Touch Support for HTML5 Drag-and-Drop:** Standard HTML5 `draggable="true"` (`dragstart` / `dragover` / `drop`) does not fire on iOS touch gestures, rendering desktop-only drag-and-drop page grids completely static on iPhones and iPads.
4. **Touch Drag vs. 1-Finger Scroll Contention:** Naive `touchmove` `preventDefault()` listeners across whole page cards hijack 1-finger vertical scrolling, trapping users inside multi-row page grids.
5. **Awkward `<a download>` Discovery on iOS:** Unlike desktop browsers with prominent download trays, Safari's `<a download="packet.pdf">` silently tucks files behind a small address-bar icon rather than presenting iOS's native **Save to Files / AirDrop / Mail** Share Sheet.
6. **Strict WebKit Canvas & Blob Lifecycle Limits:** iOS WebKit enforces a hard `16,777,216`-pixel (`16.7 MP`) per-canvas ceiling, tighter tab Jetsam memory budgets, and asynchronous out-of-process `blob:` download reads that fail if `URL.revokeObjectURL` runs synchronously after `.click()`.

This specification defines how the `JPG-To-PDF-Converter` Web Studio (`web/`) solves every one of these constraints while pairing mobile thumb-zone ergonomics with a high-density desktop power-user workspace.

---

## 2. Competitive UX Patterns Adopted

Drawing on our teardown of **Smallpdf**, **iLovePDF**, **PDF24 Tools**, and **Adobe Acrobat Online** (detailed in [`COMPETITIVE_RESEARCH.md`](./COMPETITIVE_RESEARCH.md)), the v2.1 Web Studio adopts six proven interaction patterns — delivered with **100% local browser execution and zero paywalls**:

| Pattern | Desktop (`>= lg` / `>= 1024px`) | Mobile & Tablet (`< lg` / `< 1024px`) | UX Problem Solved |
| :--- | :--- | :--- | :--- |
| **Color-Coded Empty-State Tool Cards** | Scannable multi-card launcher (*Images -> PDF*, *Merge & Organize*, *PDF -> Images*, *Split & Extract*, *Watermark & Page #*) integrated with a unified hero dropzone | Compact 1–2 column touch card launcher (`>= 44px` rows) + native Camera Roll / Files picker trigger | Eliminates blank-canvas ambiguity and progressive-discloses workflow presets without fragmenting into 30 separate URLs |
| **Primary Action Placement** | Top workspace header + persistent right-hand inspector CTA | **Sticky bottom action dock** (`+ Add`, `Settings`, `Export`) anchored in the 1-handed thumb zone | Prevents scrolling past 40+ page thumbnails just to change page size or tap Export |
| **Configuration Controls** | **Persistent right-hand inspector** (`320–360px` width) visible alongside the multi-column page canvas | **Slide-up bottom-sheet drawer** (`max-h-[85dvh]`) invoked from the bottom dock | Gives the 2-column mobile thumbnail grid 100% of horizontal width while keeping layout/DPI/watermark settings one tap away |
| **Page Reordering** | Pointer drag-and-drop anywhere on handle + hover quick actions + keyboard arrows | Dedicated `touch-action: none` drag handle per card + explicit Move Left/Right buttons | Enables smooth touch reordering on iOS Safari without breaking 1-finger vertical page scrolling |
| **Mistake Recovery** | Top-bar `Undo` / `Redo` buttons + `Cmd/Ctrl+Z` / `Cmd/Ctrl+Shift+Z` + floating Undo toast | Top-bar `Undo` / `Redo` icon buttons (`>= 44×44px`) + non-blocking bottom **Undo toast** above sticky dock | Prevents single-tap accidental page deletions on small screens from ruining a 25-page scan batch |
| **Document Export** | Instant `<a download>` `.pdf` / `.zip` Blob save | **Native Share Sheet (`navigator.share({ files })`)** (*Save to Files*, *AirDrop*, *Mail*) + standard Download button | Bridges directly into iOS Files, AirDrop, Books, and messaging apps with zero native App Store install |

---

## 3. Dynamic Viewport Units & Safe-Area Geometry

### 3.1 Required Viewport Meta Declaration

`web/index.html` must configure `viewport-fit=cover` so backgrounds extend cleanly behind notched / Dynamic Island / Home Indicator regions, while **strictly preserving user pinch-to-zoom**:

```html
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
```

> **Accessibility Guardrail (WCAG 2.1 SC 1.4.4):** Never add `maximum-scale=1.0` or `user-scalable=no` as a shortcut against iOS input auto-zoom. WebKit auto-zoom must be solved purely via `>= 16px` form typography (Section 4) so low-vision users can always pinch-zoom up to `200%+`.

### 3.2 Dynamic Viewport Height (`100dvh` / `svh`)

Mobile Safari dynamically expands and collapses its address bar and bottom navigation toolbar as the user scrolls:
- **`100vh` (= `100lvh`):** Equals the *largest* viewport height (bars collapsed). When bars are visible on initial load, `100vh` overflows the visible screen by `~60–110px`, clipping sticky footers and modal actions.
- **`100svh` (Small Viewport Height):** Equals the viewport height with browser chrome *expanded* — ideal for stable minimum shell heights that avoid layout jumps during scroll.
- **`100dvh` (Dynamic Viewport Height):** Tracks the live visible viewport height as browser bars animate — mandatory for full-screen preview modals, slide-up bottom sheets (`max-height: 85dvh`), and fixed app shells (`min-height: 100dvh` with progressive `100vh` fallback).

```css
.app-shell {
  min-height: 100vh;   /* Legacy fallback */
  min-height: 100dvh;  /* Live Mobile Safari visible viewport */
}

.bottom-sheet-panel {
  max-height: 85vh;
  max-height: 85dvh;
  overscroll-behavior: contain;
}
```

### 3.3 Safe-Area Environment Variables (`env(safe-area-inset-*)`)

On iPhones with Face ID / Dynamic Island and iPads with the Home Indicator (`34px` bottom inset in portrait, `21px` in landscape plus `44px` side sensor housing insets), fixed and sticky surfaces must pad inward using CSS `env()`:

```css
.sticky-top-header {
  padding-top: max(0.5rem, env(safe-area-inset-top, 0px));
  padding-left: max(1rem, env(safe-area-inset-left, 0px));
  padding-right: max(1rem, env(safe-area-inset-right, 0px));
}

.sticky-bottom-dock {
  padding-bottom: calc(0.75rem + env(safe-area-inset-bottom, 0px));
  padding-left: max(1rem, env(safe-area-inset-left, 0px));
  padding-right: max(1rem, env(safe-area-inset-right, 0px));
}
```

Floating Undo/error toasts on mobile viewports must anchor **above** the sticky bottom dock (`bottom: calc(4.75rem + env(safe-area-inset-bottom, 0px))`) so they never obscure the `Export` button or sit underneath the Home Indicator.

---

## 4. Preventing Mobile Safari Input Auto-Zoom (`>= 16px` Rule)

### 4.1 Root Cause in WebKit

Whenever a user taps an interactive text or selection control (`<input type="text">`, `<input type="number">`, `<select>`, `<textarea>`) on iOS Safari whose computed `font-size` is even slightly below `16px` (for example Tailwind's `text-sm` = `14px` or `text-xs` = `12px`), WebKit automatically zooms the visual viewport to bring the text up to readable scale — and **does not zoom back out** when the virtual keyboard closes.

### 4.2 Typography Contract

Every form input, select dropdown, and textarea in the Web Studio must enforce `font-size >= 16px` (`1rem` / Tailwind `text-base`) on mobile and tablet viewports (`< lg`), optionally tightening to `lg:text-sm` (`14px`) only at desktop breakpoints (`>= 1024px`) where pointer precision applies and WebKit auto-zoom does not occur:

| Control Surface | Mobile (`< 1024px`) | Desktop (`>= 1024px`) | Notes |
| :--- | :--- | :--- | :--- |
| Page range input (`1-3, 5, 8-10`) | `16px` (`text-base`) | `14px` (`lg:text-sm`) | Use `inputMode="text"` (commas & hyphens needed) with `autocapitalize="off"` |
| Custom filename / Watermark text | `16px` (`text-base`) | `14px` (`lg:text-sm`) | Prevents zoom inside bottom-sheet settings drawer |
| Margin / Quality / Font-size inputs | `16px` (`text-base`) | `14px` (`lg:text-sm`) | Use `inputMode="numeric"` where pure integers apply |
| Page size / Orientation / DPI `<select>` | `16px` (`text-base`) | `14px` (`lg:text-sm`) | Native iOS wheel/menu picker triggers cleanly without zoom |

---

## 5. Pointer-Event Touch Drag-and-Drop & Scroll Disambiguation

### 5.1 Why HTML5 `draggable` Fails on iOS

HTML5 Drag and Drop (`draggable="true"`, `onDragStart`, `onDragOver`, `onDrop`) was designed around mouse cursors and desktop OS file drag sessions. On iOS Mobile Safari, touching and dragging a `draggable="true"` card either scrolls the page or triggers WebKit's native image/link callout sheet rather than emitting `dragover`/`drop` reorder events.

### 5.2 Unified W3C Pointer Events Architecture

Instead of maintaining fragile parallel Mouse + Touch + HTML5 DnD code paths, the page organizer uses **W3C Pointer Events** (`pointerdown`, `pointermove`, `pointerup`, `pointercancel`):

```mermaid
sequenceDiagram
    participant Finger as User Touch / Mouse
    participant Handle as Card Drag Handle (touch-action: none)
    participant Grid as Page Grid Controller
    participant History as Undo/Redo Store

    Finger->>Handle: pointerdown (primary button / single touch)
    Handle->>Handle: setPointerCapture(pointerId)
    Handle->>Grid: Start drag session (activePageId, initialIndex)
    loop pointermove
        Finger->>Handle: pointermove (clientX, clientY)
        Handle->>Grid: Hit-test card bounding boxes at (clientX, clientY)
        Grid->>Grid: Live preview target slot / reorder visual indicator
    end
    Finger->>Handle: pointerup / pointercancel
    Handle->>Handle: releasePointerCapture(pointerId)
    alt Final index != initialIndex (and not cancelled)
        Grid->>History: Commit REORDER_PAGE command (undoable)
    else Cancelled or unchanged
        Grid->>Grid: Restore original visual position cleanly
    end
```

### 5.3 Strict `touch-action: none` Handle Scoping (Preserving 1-Finger Scroll)

A critical UX trap in mobile grid organizers is setting `touch-action: none` on the **entire page card**. Because thumbnails cover ~80% of a smartphone screen, blocking touch scrolling on cards makes it impossible for users to scroll down a 30-page document with one thumb!

Our disambiguation rule is strict:
1. **Page Grid & Card Body (`touch-action: pan-y` / `manipulation`):** Swiping vertically anywhere on a thumbnail, page badge, or whitespace scrolls the viewport smoothly with native iOS momentum scrolling; tapping the thumbnail opens the full-screen preview modal.
2. **Dedicated Drag Handle (`[data-drag-handle]`):** Each card exposes a clearly visible grip handle (`>= 44×44px` hit box) styled with:
   ```css
   [data-drag-handle] {
     touch-action: none;
     user-select: none;
     -webkit-user-select: none;
     -webkit-touch-callout: none;
     cursor: grab;
   }
   ```
   Touching the drag handle immediately captures the pointer for 2D grid reordering without browser scroll interference or iOS long-press magnifying/callout popups.
3. **Accessible Single-Tap & Keyboard Fallback:** Every page card also provides explicit **Move Earlier / Move Later** (`←` / `→`) controls and keyboard arrow support (`ArrowLeft` / `ArrowRight`) with `aria-live="polite"` position announcements (`"Moved page 3 to position 2 of 8"`).

---

## 6. Apple HIG Touch Targets (`>= 44×44px`) & Responsive Layout Split

### 6.1 `>= 44×44px` Touch Target Standard

Per Apple Human Interface Guidelines (iOS/iPadOS) and WCAG 2.2 Target Size best practices, every interactive touch target on `< lg` viewports must measure **at least `44 × 44 CSS pixels`** (`2.75rem × 2.75rem` / Tailwind `min-h-11 min-w-11`):
- Sticky bottom dock buttons (`Add Files`, `Settings`, `Export`)
- Top header actions (`Undo`, `Redo`, `Clear`)
- Mode selector tabs / empty-state quick-start cards
- Per-page card controls (drag handle, `Rotate 90°`, `Delete`, `Preview` / `Move` buttons)
- Bottom-sheet and preview-lightbox close (`×`), previous (`‹`), and next (`›`) buttons

Visual icon glyphs may remain crisp at `18–20px` inside a `44×44px` padded button container so the UI stays clean and uncluttered while offering generous tap forgiveness.

### 6.2 Responsive Breakpoint Contract (`< lg` vs. `>= lg`)

```text
┌─────────────────────────────────────┐   ┌──────────────────────────────────────────────────────────┐
│  Mobile (`< lg` / `< 1024px`)       │   │  Desktop (`>= lg` / `>= 1024px`)                         │
├─────────────────────────────────────┤   ├──────────────────────────────────────┬───────────────────┤
│ [Brand]          [Undo][Redo][Clear]│   │ [Brand + Mode Pills]  [Undo][Redo]   │ Persistent        │
├─────────────────────────────────────┤   ├──────────────────────────────────────┤ Settings          │
│ ┌───────────────┐ ┌───────────────┐ │   │ ┌─────────┐ ┌─────────┐ ┌─────────┐  │ Inspector         │
│ │ [≡]    Page 1 │ │ [≡]    Page 2 │ │   │ │ Page 1  │ │ Page 2  │ │ Page 3  │  │ (320-360px)       │
│ │   Thumbnail   │ │   Thumbnail   │ │   │ │  Thumb  │ │  Thumb  │ │  Thumb  │  │                   │
│ │  [↻] [🔍] [🗑] │ │  [↻] [🔍] [🗑] │ │   │ └─────────┘ └─────────┘ └─────────┘  │ - Page Size: A4   │
│ └───────────────┘ └───────────────┘ │   │ ┌─────────┐ ┌─────────┐ ┌─────────┐  │ - Orientation     │
│  (2-col `< sm`, 3-col `sm..md`)     │   │ │ Page 4  │ │ Page 5  │ │ + Add   │  │ - Margins         │
│  (1-finger pan-y scroll preserved)  │   │ └─────────┘ └─────────┘ └─────────┘  │ - Page Numbers    │
├─────────────────────────────────────┤   │                                      │ - Watermark       │
│ Sticky Bottom Dock (+ safe-area)    │   │                                      │                   │
│ [+ Add]  [⚙ Settings]  [Export PDF] │   │                                      │ [Export PDF / ZIP]│
└─────────────────────────────────────┘   └──────────────────────────────────────┴───────────────────┘
```

- **Slide-Up Bottom-Sheet Settings Drawer (`< lg`):**
  - Triggered by the `Settings` button in the sticky bottom dock (which displays a concise active-summary pill such as `A4 · Auto` or `PNG · 150 DPI`).
  - Renders as an accessible modal sheet (`role="dialog"`, `aria-modal="true"`, `aria-labelledby`), anchored to the bottom edge with rounded top corners, a visual grabber bar, internal vertical scroll (`max-h-[85dvh] overflow-y-auto overscroll-contain`), backdrop tap dismissal, `Escape` key dismissal, and a sticky bottom **"Done / Export"** bar padded with `env(safe-area-inset-bottom)`.

---

## 7. Swipeable Full-Screen Page Preview Modal

On a `390px`-wide phone screen, a 2-column thumbnail (`~165px` wide) is large enough to recognize page layout, but too small to verify whether fine-print scanned text on a police check or receipt is upside-down (`180°` vs `0°`) or legible.

Tapping a page thumbnail (or its `Preview` button) opens the **Full-Screen Page Preview Lightbox**:
- **Viewport & Layout:** Fixed `inset-0` overlay (`100dvh`) with dark high-contrast backdrop, safe-area top header (`Page 3 of 12 · receipt_03.jpg`, `Close ×` `>= 44×44px`), centered aspect-fit high-resolution page preview reflecting live rotation (`0°`/`90°`/`180°`/`270°`), and safe-area bottom action bar (`Prev`, `Rotate CCW`, `Rotate CW`, `Delete`, `Next`).
- **Horizontal Swipe Navigation:** Supports 1-finger horizontal swipe (`|deltaX| >= 50px` and `|deltaX| > 1.5 * |deltaY|`, ignored when `TouchEvent.touches.length > 1` so 2-finger pinch-zoom gestures never accidentally flip pages!) to step cleanly through pages, paired with visible `Prev`/`Next` buttons and desktop `ArrowLeft`/`ArrowRight`/`Escape` shortcuts.

---

## 8. Workspace Undo / Redo Stack & Non-Blocking Undo Toasts

### 8.1 Bounded State History Architecture

Users organizing multi-page documents on touchscreens frequently tap `Rotate` or `Delete` one time too many, or drop a dragged page one slot off. The workspace store implements a **bounded immutable snapshot stack** (e.g., `MAX_HISTORY = 40`):

- **Undoable Transitions:**
  1. Single-page or bulk page **reorder**
  2. Per-page or bulk `90° CW` / `90° CCW` **rotation**
  3. Single-page or selected-range **deletion**
  4. Page **duplication**
  5. **Adding files** or **clearing workspace**
- **Controls & Shortcuts:**
  - Header `Undo` and `Redo` buttons (`disabled` with accurate `aria-label` when `past.length === 0` or `future.length === 0`).
  - Desktop/iPad hardware keyboard shortcuts: `Cmd+Z` / `Ctrl+Z` for **Undo**, `Cmd+Shift+Z` / `Ctrl+Shift+Z` / `Ctrl+Y` for **Redo** (automatically ignored when focus is inside an `<input>` or `<textarea>` so native text-input undo works normally!).
- **Destructive-Action Undo Toast:**
  - Deleting one or more pages surfaces a non-blocking floating toast (`"Removed Page 4 — [Undo]"`, `role="status"`, `aria-live="polite"`, auto-dismissing after ~5–6 seconds) positioned above the mobile sticky bottom dock so one tap immediately restores the deleted page in its original slot.

### 8.2 Undo-Safe `ObjectURL` Memory Lifecycle

A subtle bug occurs if `URL.revokeObjectURL(page.thumbUrl)` is called immediately when a user deletes a page: if the user then clicks **Undo**, the restored `PageItem` points to a dead `blob:` URL and renders a broken image icon!

To combine **zero memory leaks** with **instant lossless Undo/Redo**:
1. Source asset records (`thumbUrl`, `previewUrl`, compressed `File`/`ArrayBuffer`) are retained in an asset registry referenced by `assetId`.
2. Deleting a page removes its `PageItem` from `present` while `past` still holds the snapshot referencing `assetId` — **zero binary buffer duplication** occurs across snapshots, and `thumbUrl` remains valid for instant `0ms` Undo.
3. `URL.revokeObjectURL(...)` and `pdfDoc.destroy()` execute **only** when:
   - An asset's reference count drops to `0` across `past ∪ present ∪ future` (for instance, when oldest `past` entries roll off `MAX_HISTORY`, or `future` is pruned on a new edit after an undo), OR
   - The user explicitly resets the entire session / unmounts the app.

---

## 9. Web Share API (`navigator.share({ files })`) & Safari Blob Downloads

### 9.1 Native iOS "Save to Files" & AirDrop Integration

Modern Mobile Safari (iOS 15+) supports **Web Share API Level 2** file sharing (`navigator.canShare` + `navigator.share({ files })`). Passing a synthesized `File([blob], filename, { type: mimeType })` opens the native iOS Share Sheet, giving users one-tap access to:
- **Save to Files** (iCloud Drive, On My iPhone, Google Drive, Dropbox)
- **AirDrop** to a nearby Mac/iPad/iPhone
- **Mail, Messages, WhatsApp, Slack, Books, Print**

### 9.2 Handling WebKit Transient User Activation & `AbortError`

Two WebKit platform constraints govern `navigator.share({ files })`:

1. **Transient User Activation Expiry:** Safari requires `navigator.share()` to be invoked within an active user gesture (`navigator.userActivation.isActive`). Synthesizing a 40-page 300-DPI ZIP or PDF can take several seconds of async work, expiring the initial tap's transient activation before `navigator.share()` runs.
   - **Solution:** On export completion, cache the generated `File` object in export-result state so:
     - Fast exports can trigger download/share immediately, AND
     - An explicit **"Share / Save to Files"** button (rendered whenever `typeof navigator.canShare === 'function' && navigator.canShare({ files: [exportFile] })`) invokes `navigator.share({ files: [exportFile], title: exportFile.name })` **synchronously on a fresh user tap**, guaranteeing 100% reliability regardless of how long PDF synthesis took!
2. **Graceful Share-Sheet Cancellation (`AbortError`):** If a user opens the iOS Share Sheet and taps `×` to dismiss without choosing an app, WebKit rejects the `navigator.share()` promise with `DOMException: AbortError`. This is normal user cancellation and **must never** trigger a red error banner.
3. **Delayed `URL.revokeObjectURL` for Standard Downloads:** Always provide a standard **Download** (`<a download>`) action alongside Share. Because WebKit hands `blob:` downloads to an asynchronous background process, revoking `blobUrl` in the same tick (`a.click(); URL.revokeObjectURL(blobUrl)`) can cause empty or failed downloads on iOS Safari. Always delay download `ObjectURL` revocation (e.g., `setTimeout(() => URL.revokeObjectURL(url), 60_000)`).

```ts
export async function shareExportedFile(file: File): Promise<'shared' | 'cancelled' | 'unsupported'> {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
    return 'unsupported';
  }
  if (typeof navigator.canShare === 'function' && !navigator.canShare({ files: [file] })) {
    return 'unsupported';
  }
  try {
    await navigator.share({ files: [file], title: file.name });
    return 'shared';
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return 'cancelled';
    }
    throw err;
  }
}
```

---

## 10. Mobile Safari Canvas & Codec Safeguards

1. **iOS WebKit `16.7 MP` Canvas Area Cap:**
   - Mobile Safari limits any single `<canvas>` to `16,777,216` total pixels (e.g., `4096 × 4096`). Attempting `getContext('2d')` above that area logs a WebKit warning and returns blank pixels.
   - All client-side rasterization helpers (`PDF -> Image` at `300 DPI`, `SVG` rasterization, large camera photo normalization) must compute `scale = Math.min(1, Math.sqrt(16_777_216 / (rawWidth * rawHeight)))` before allocating `<canvas>` dimensions, and reset `canvas.width = 0; canvas.height = 0` immediately after `toBlob()` resolves.
2. **Camera Roll `HEIC` / `HEIF` Seamlessness on Safari + Clear Fallback Elsewhere:**
   - File inputs include `.heic,.heif,image/*,application/pdf` so iOS Photos / Files selection works seamlessly.
   - On Mobile Safari and macOS Safari, native OS HEVC hardware decoders allow `createImageBitmap` / `<img>` to decode `.heic` photos directly in browser memory! On desktop Chromium/Firefox where native HEIC codecs are absent, the decoder catches failure cleanly and displays the actionable fallback alert pointing to JPEG/PNG export or `pip install pillow-heif && imgpdf img2pdf ...`.

---

## 11. WebKit Mobile Safari Automated CI Verification

To ensure Mobile Safari compatibility never regresses, Playwright E2E runs against **both real Chromium and real WebKit** in GitHub Actions (`.github/workflows/ci.yml`):

- **CI Browser Provisioning:** `npx playwright install --with-deps chromium webkit` installs WebKit + Ubuntu system libraries alongside Chromium.
- **Playwright Device Projects:**
  - `chromium` — Desktop Chrome (`1280 × 800`) verifying persistent right-hand inspector, drag-and-drop, keyboard shortcuts (`Ctrl/Cmd+Z`), and full export pipelines.
  - `mobile-safari` (`webkit` + `devices['iPhone 14']` / `390 × 844`, `isMobile: true`, `hasTouch: true`) — Real WebKit engine verifying:
    1. Zero horizontal overflow (`scrollWidth <= innerWidth`) across empty state and populated page grid.
    2. Computed `font-size >= 16px` across mobile `<input>`, `<select>`, and `<textarea>` controls.
    3. Computed bounding boxes `>= 44 × 44px` on primary mobile dock and card action controls.
    4. Sticky bottom dock visibility + slide-up bottom-sheet settings drawer open, configure, and dismiss.
    5. Pointer-Event page reordering + Undo/Redo recovery + full-screen preview modal navigation.
    6. End-to-end PDF / image export with **zero external network requests**.
