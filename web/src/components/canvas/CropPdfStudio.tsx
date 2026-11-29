import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  ChevronLeft,
  ChevronRight,
  Crop,
  Redo2,
  RotateCcw,
  Undo2,
} from 'lucide-react';
import {
  useCanvasKeyboardShortcuts,
  useUndoRedoHistory,
} from './canvasHistory';
import {
  openPdfJsDocument,
  renderPdfPageOntoCanvas,
} from './pdfCanvasRenderer';

export type CropTargetScope = 'all' | 'current' | 'odd' | 'even';

export interface CropMarginPercent {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface CropPdfStudioProps {
  pdfBytes: Uint8Array;
  onCropConfigChange: (config: {
    marginsPct: CropMarginPercent;
    targetScope: CropTargetScope;
    currentPageIndex: number;
  }) => void;
  controlsContainerRef?: React.RefObject<HTMLDivElement | null>;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export const CropPdfStudio: React.FC<CropPdfStudioProps> = ({
  pdfBytes,
  onCropConfigChange,
  controlsContainerRef,
}) => {
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [pageCount, setPageCount] = useState<number>(1);
  const [currentPage, setCurrentPage] = useState<number>(0);
  const [pageSizePt, setPageSizePt] = useState<{ width: number; height: number }>({
    width: 595.28,
    height: 841.89,
  });
  const [targetScope, setTargetScope] = useState<CropTargetScope>('all');
  const [canvasReady, setCanvasReady] = useState<boolean>(false);

  const {
    present: margins,
    presentRef: marginsRef,
    canUndo,
    canRedo,
    setPresentLive,
    commit,
    commitFromSnapshot,
    undo,
    redo,
    reset,
  } = useUndoRedoHistory<CropMarginPercent>({
    top: 6,
    right: 6,
    bottom: 6,
    left: 6,
  });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    onCropConfigChange({
      marginsPct: margins,
      targetScope,
      currentPageIndex: currentPage,
    });
  }, [margins, targetScope, currentPage, onCropConfigChange]);

  useEffect(() => {
    let cancelled = false;
    let docRef: PDFDocumentProxy | null = null;
    reset({ top: 6, right: 6, bottom: 6, left: 6 });
    setCurrentPage(0);

    openPdfJsDocument(pdfBytes)
      .then((doc) => {
        if (cancelled) {
          void doc.destroy();
          return;
        }
        docRef = doc;
        setPdfDoc(doc);
        setPageCount(doc.numPages);
      })
      .catch(() => {
        if (!cancelled) {
          setPdfDoc(null);
          setPageCount(1);
        }
      });

    return () => {
      cancelled = true;
      if (docRef) void docRef.destroy();
    };
  }, [pdfBytes, reset]);

  useEffect(() => {
    let cancelled = false;
    const canvas = canvasRef.current;
    if (!pdfDoc || !canvas) return;
    const desiredW = Math.max(640, Math.round(stageRef.current?.clientWidth || 760));

    setCanvasReady(false);
    renderPdfPageOntoCanvas(pdfDoc, currentPage, canvas, desiredW)
      .then((m) => {
        if (!cancelled) {
          setPageSizePt({ width: m.pageWidthPt, height: m.pageHeightPt });
          setCanvasReady(true);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [pdfDoc, currentPage]);

  useCanvasKeyboardShortcuts({ onUndo: undo, onRedo: redo });

  type DragMode =
    | 'move'
    | 'nw'
    | 'ne'
    | 'sw'
    | 'se'
    | 'n'
    | 's'
    | 'w'
    | 'e'
    | 'draw-new';

  const gestureRef = useRef<{
    pointerId: number;
    mode: DragMode;
    startX: number;
    startY: number;
    origMargins: CropMarginPercent;
    beforeSnapshot: CropMarginPercent;
    moved: boolean;
  } | null>(null);

  const beginCropDrag = (
    e: React.PointerEvent,
    mode: DragMode
  ) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();
    e.preventDefault();
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    gestureRef.current = {
      pointerId: e.pointerId,
      mode,
      startX: e.clientX,
      startY: e.clientY,
      origMargins: { ...marginsRef.current },
      beforeSnapshot: marginsRef.current,
      moved: false,
    };
  };

  const handleCropPointerMove = (e: React.PointerEvent) => {
    const g = gestureRef.current;
    const stage = stageRef.current;
    if (!g || !stage || g.pointerId !== e.pointerId) return;
    e.stopPropagation();
    e.preventDefault();

    const rect = stage.getBoundingClientRect();
    const dxPct = ((e.clientX - g.startX) / Math.max(1, rect.width)) * 100;
    const dyPct = ((e.clientY - g.startY) / Math.max(1, rect.height)) * 100;

    if (
      !g.moved &&
      Math.hypot(e.clientX - g.startX, e.clientY - g.startY) < 2
    ) {
      return;
    }
    g.moved = true;

    const o = g.origMargins;
    const minRemaining = 10; // Keep at least 10% width/height

    if (g.mode === 'draw-new') {
      const p0x = clamp(((g.startX - rect.left) / Math.max(1, rect.width)) * 100, 0, 100);
      const p0y = clamp(((g.startY - rect.top) / Math.max(1, rect.height)) * 100, 0, 100);
      const p1x = clamp(((e.clientX - rect.left) / Math.max(1, rect.width)) * 100, 0, 100);
      const p1y = clamp(((e.clientY - rect.top) / Math.max(1, rect.height)) * 100, 0, 100);
      const left = Math.min(p0x, p1x);
      const right = 100 - Math.max(p0x, p1x);
      const top = Math.min(p0y, p1y);
      const bottom = 100 - Math.max(p0y, p1y);
      if (100 - left - right >= minRemaining && 100 - top - bottom >= minRemaining) {
        setPresentLive({
          top: Math.round(top * 10) / 10,
          right: Math.round(right * 10) / 10,
          bottom: Math.round(bottom * 10) / 10,
          left: Math.round(left * 10) / 10,
        });
      }
      return;
    }

    if (g.mode === 'move') {
      const boxW = 100 - o.left - o.right;
      const boxH = 100 - o.top - o.bottom;
      const nextLeft = clamp(o.left + dxPct, 0, 100 - boxW);
      const nextTop = clamp(o.top + dyPct, 0, 100 - boxH);
      setPresentLive({
        left: Math.round(nextLeft * 10) / 10,
        right: Math.round((100 - nextLeft - boxW) * 10) / 10,
        top: Math.round(nextTop * 10) / 10,
        bottom: Math.round((100 - nextTop - boxH) * 10) / 10,
      });
      return;
    }

    let nextTop = o.top;
    let nextBottom = o.bottom;
    let nextLeft = o.left;
    let nextRight = o.right;

    if (g.mode.includes('n')) {
      nextTop = clamp(o.top + dyPct, 0, 100 - o.bottom - minRemaining);
    }
    if (g.mode.includes('s')) {
      nextBottom = clamp(o.bottom - dyPct, 0, 100 - o.top - minRemaining);
    }
    if (g.mode.includes('w')) {
      nextLeft = clamp(o.left + dxPct, 0, 100 - o.right - minRemaining);
    }
    if (g.mode.includes('e')) {
      nextRight = clamp(o.right - dxPct, 0, 100 - o.left - minRemaining);
    }

    setPresentLive({
      top: Math.round(nextTop * 10) / 10,
      right: Math.round(nextRight * 10) / 10,
      bottom: Math.round(nextBottom * 10) / 10,
      left: Math.round(nextLeft * 10) / 10,
    });
  };

  const finishCropDrag = (e: React.PointerEvent) => {
    const g = gestureRef.current;
    if (!g || g.pointerId !== e.pointerId) return;
    e.stopPropagation();
    try {
      const el = e.currentTarget as HTMLElement;
      if (el.hasPointerCapture(e.pointerId)) {
        el.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    gestureRef.current = null;
    if (g.moved) {
      commitFromSnapshot(g.beforeSnapshot, marginsRef.current);
    }
  };

  const setNumericMargin = useCallback(
    (side: keyof CropMarginPercent, val: number) => {
      const cleanVal = clamp(Number.isFinite(val) ? val : 0, 0, 45);
      commit((curr) => ({ ...curr, [side]: cleanVal }));
    },
    [commit]
  );

  const cropWidthPct = Math.max(10, 100 - margins.left - margins.right);
  const cropHeightPct = Math.max(10, 100 - margins.top - margins.bottom);
  const croppedPtW = Math.round((pageSizePt.width * cropWidthPct) / 100);
  const croppedPtH = Math.round((pageSizePt.height * cropHeightPct) / 100);
  const croppedMmW = Math.round((croppedPtW * 25.4) / 72);
  const croppedMmH = Math.round((croppedPtH * 25.4) / 72);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
      {/* Interactive Visual Crop Stage */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-3 py-2 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label="Previous page"
              disabled={currentPage <= 0}
              onClick={() => setCurrentPage((p) => Math.max(0, p - 1))}
              className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="px-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
              Page {currentPage + 1} / {pageCount}
            </span>
            <button
              type="button"
              aria-label="Next page"
              disabled={currentPage >= pageCount - 1}
              onClick={() => setCurrentPage((p) => Math.min(pageCount - 1, p + 1))}
              className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {/* Live Dimensions Badge */}
          <div
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-800 dark:bg-blue-950/60 dark:text-blue-200"
            data-testid="crop-live-dimensions"
          >
            <Crop className="h-3.5 w-3.5 shrink-0" />
            <span>
              {croppedPtW} × {croppedPtH} pt ({croppedMmW} × {croppedMmH} mm)
            </span>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label="Undo crop change"
              disabled={!canUndo}
              onClick={undo}
              className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200"
            >
              <Undo2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              aria-label="Redo crop change"
              disabled={!canRedo}
              onClick={redo}
              className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200"
            >
              <Redo2 className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex justify-center rounded-2xl border border-slate-200 bg-slate-100/80 p-2 sm:p-4 dark:border-slate-800 dark:bg-slate-950/70">
          <div
            ref={stageRef}
            data-testid="visual-page-stage"
            data-canvas-ready={canvasReady ? 'true' : 'false'}
            onPointerDown={(e) => beginCropDrag(e, 'draw-new')}
            onPointerMove={handleCropPointerMove}
            onPointerUp={finishCropDrag}
            onPointerCancel={finishCropDrag}
            style={{ touchAction: 'none' }}
            className="relative w-full max-w-[760px] cursor-crosshair select-none overflow-hidden rounded-lg bg-white shadow-md ring-1 ring-slate-900/10"
          >
            <canvas
              ref={canvasRef}
              className="block h-auto w-full rounded-lg"
            />

            {/* Dimmed Outside Crop Masks */}
            <div
              style={{ height: `${margins.top}%` }}
              className="pointer-events-none absolute inset-x-0 top-0 bg-slate-950/45"
            />
            <div
              style={{ height: `${margins.bottom}%` }}
              className="pointer-events-none absolute inset-x-0 bottom-0 bg-slate-950/45"
            />
            <div
              style={{
                top: `${margins.top}%`,
                bottom: `${margins.bottom}%`,
                width: `${margins.left}%`,
              }}
              className="pointer-events-none absolute left-0 bg-slate-950/45"
            />
            <div
              style={{
                top: `${margins.top}%`,
                bottom: `${margins.bottom}%`,
                width: `${margins.right}%`,
              }}
              className="pointer-events-none absolute right-0 bg-slate-950/45"
            />

            {/* Interactive Crop Box Overlay */}
            <div
              data-testid="crop-box-overlay"
              onPointerDown={(e) => beginCropDrag(e, 'move')}
              onPointerMove={handleCropPointerMove}
              onPointerUp={finishCropDrag}
              onPointerCancel={finishCropDrag}
              style={{
                left: `${margins.left}%`,
                top: `${margins.top}%`,
                width: `${cropWidthPct}%`,
                height: `${cropHeightPct}%`,
                touchAction: 'none',
              }}
              className="absolute z-20 cursor-move border-2 border-blue-600 shadow-sm"
            >
              {/* Rule-of-thirds subtle grid */}
              <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
                {Array.from({ length: 9 }).map((_, idx) => (
                  <div key={idx} className="border border-white/35" />
                ))}
              </div>

              {/* 4 Corner + 4 Edge Resize Handles */}
              {(
                [
                  { mode: 'nw', cls: '-left-3 -top-3 cursor-nwse-resize' },
                  { mode: 'ne', cls: '-right-3 -top-3 cursor-nesw-resize' },
                  { mode: 'sw', cls: '-bottom-3 -left-3 cursor-nesw-resize' },
                  { mode: 'se', cls: '-bottom-3 -right-3 cursor-nwse-resize' },
                  { mode: 'n', cls: 'left-1/2 -top-3 -translate-x-1/2 cursor-ns-resize' },
                  { mode: 's', cls: '-bottom-3 left-1/2 -translate-x-1/2 cursor-ns-resize' },
                  { mode: 'w', cls: '-left-3 top-1/2 -translate-y-1/2 cursor-ew-resize' },
                  { mode: 'e', cls: '-right-3 top-1/2 -translate-y-1/2 cursor-ew-resize' },
                ] as const
              ).map((h) => (
                <button
                  key={h.mode}
                  type="button"
                  aria-label={`Adjust crop (${h.mode})`}
                  data-testid={`crop-handle-${h.mode}`}
                  onPointerDown={(e) => beginCropDrag(e, h.mode)}
                  onPointerMove={handleCropPointerMove}
                  onPointerUp={finishCropDrag}
                  onPointerCancel={finishCropDrag}
                  style={{ touchAction: 'none' }}
                  className={`absolute z-30 flex h-6 w-6 items-center justify-center ${h.cls}`}
                >
                  <span className="h-3.5 w-3.5 rounded-sm border-2 border-white bg-blue-600 shadow" />
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Inspector Controls */}
      <div
        ref={controlsContainerRef}
        className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            Crop Margins (%)
          </h2>
          <button
            type="button"
            onClick={() => commit({ top: 0, right: 0, bottom: 0, left: 0 })}
            className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-blue-600 hover:bg-blue-50 dark:text-blue-400"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset (0%)</span>
          </button>
        </div>

        {/* Quick Presets */}
        <div className="grid grid-cols-3 gap-1.5">
          {(
            [
              { label: '5% Trim', v: 5 },
              { label: '10% Trim', v: 10 },
              { label: '15% Wide', v: 15 },
            ] as const
          ).map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() =>
                commit({ top: p.v, right: p.v, bottom: p.v, left: p.v })
              }
              className="min-h-10 rounded-xl border border-slate-200 bg-slate-50 px-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              {p.label}
            </button>
          ))}
        </div>

        {/* Numeric Top / Right / Bottom / Left Inputs */}
        <div className="grid grid-cols-2 gap-2.5">
          {(
            [
              { key: 'top', label: 'Top %', testId: 'input-crop-top' },
              { key: 'right', label: 'Right %', testId: 'input-crop-right' },
              { key: 'bottom', label: 'Bottom %', testId: 'input-crop-bottom' },
              { key: 'left', label: 'Left %', testId: 'input-crop-left' },
            ] as const
          ).map((f) => (
            <label key={f.key} className="block space-y-1 text-xs font-medium text-slate-600 dark:text-slate-300">
              <span>{f.label}</span>
              <input
                type="number"
                min={0}
                max={45}
                step={0.5}
                value={margins[f.key]}
                data-testid={f.testId}
                onChange={(e) => setNumericMargin(f.key, Number(e.target.value))}
                className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-base text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white sm:text-sm"
              />
            </label>
          ))}
        </div>

        {/* Scope Selector */}
        <label className="block space-y-1 text-xs font-semibold text-slate-700 dark:text-slate-200">
          <span>Apply Crop To</span>
          <select
            value={targetScope}
            data-testid="select-crop-target"
            onChange={(e) => setTargetScope(e.target.value as CropTargetScope)}
            className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-base text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white sm:text-sm"
          >
            <option value="all">All {pageCount} pages</option>
            <option value="current">Current page only (Page {currentPage + 1})</option>
            <option value="odd">Odd pages only</option>
            <option value="even">Even pages only</option>
          </select>
        </label>

        <p className="text-xs text-slate-500 dark:text-slate-400">
          Drag corners, edges, or anywhere directly on the page to draw a custom crop box with live point &amp; millimeter dimensions.
        </p>
      </div>
    </div>
  );
};

export default CropPdfStudio;
