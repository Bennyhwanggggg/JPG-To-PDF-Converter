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
import { parseUrlDeepLinkParams } from '../../lib/urlDeepLinks';
import {
  cancelCanvasPdfRender,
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
  const safeMin = Number.isFinite(min) ? min : 0;
  const safeMax = Number.isFinite(max) ? Math.max(safeMin, max) : safeMin;
  if (!Number.isFinite(v)) return safeMin;
  return Math.max(safeMin, Math.min(safeMax, v));
}

function resolveInitialCropMarginPct(): CropMarginPercent {
  if (typeof window !== 'undefined') {
    const deep = parseUrlDeepLinkParams(window.location.search);
    if (deep.cropMargin !== undefined && deep.cropUnit === undefined) {
      const m = clamp(deep.cropMargin, 0, 45);
      return { top: m, right: m, bottom: m, left: m };
    }
  }
  return { top: 6, right: 6, bottom: 6, left: 6 };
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
  } = useUndoRedoHistory<CropMarginPercent>(resolveInitialCropMarginPct());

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
    reset(resolveInitialCropMarginPct());
    setCurrentPage(0);

    openPdfJsDocument(pdfBytes)
      .then((doc) => {
        if (cancelled) {
          void doc.destroy().catch(() => {});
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
      if (docRef) void docRef.destroy().catch(() => {});
    };
  }, [pdfBytes, reset]);

  useEffect(() => {
    let cancelled = false;
    const abortController = new AbortController();
    const canvas = canvasRef.current;
    if (!pdfDoc || !canvas) return;
    const desiredW = Math.max(640, Math.round(stageRef.current?.clientWidth || 760));

    renderPdfPageOntoCanvas(pdfDoc, currentPage, canvas, desiredW, abortController.signal)
      .then((m) => {
        if (!cancelled) {
          setPageSizePt({ width: m.pageWidthPt, height: m.pageHeightPt });
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      abortController.abort();
      cancelCanvasPdfRender(canvas);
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

  const beginCropDrag = (e: React.PointerEvent, mode: DragMode) => {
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
    const minRemaining = 10;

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
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
      <div className="space-y-3">
        <div
          role="toolbar"
          aria-label="Crop canvas controls"
          className="mx-auto flex w-full max-w-[780px] flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/90 bg-white/95 px-3 py-1.5 shadow-xs backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95"
        >
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label="Previous page"
              disabled={currentPage <= 0}
              onClick={() => setCurrentPage((p) => Math.max(0, p - 1))}
              className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 disabled:opacity-35 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold tabular-nums text-slate-700 dark:bg-slate-800 dark:text-slate-200">
              {currentPage + 1} / {pageCount}
            </span>
            <button
              type="button"
              aria-label="Next page"
              disabled={currentPage >= pageCount - 1}
              onClick={() => setCurrentPage((p) => Math.min(pageCount - 1, p + 1))}
              className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 disabled:opacity-35 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <div
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 px-2.5 py-1 text-xs font-semibold tabular-nums text-slate-700 dark:bg-slate-800 dark:text-slate-200"
            data-testid="crop-live-dimensions"
          >
            <Crop className="h-3.5 w-3.5 shrink-0 text-indigo-600 dark:text-indigo-400" />
            <span>
              {croppedPtW} × {croppedPtH} pt · {croppedMmW} × {croppedMmH} mm
            </span>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label="Undo crop change"
              title="Undo"
              data-testid="crop-undo-btn"
              disabled={!canUndo}
              onClick={undo}
              className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 disabled:opacity-35 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <Undo2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              aria-label="Redo crop change"
              title="Redo"
              data-testid="crop-redo-btn"
              disabled={!canRedo}
              onClick={redo}
              className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 disabled:opacity-35 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <Redo2 className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex justify-center rounded-2xl border border-slate-200/70 bg-slate-100/75 p-3 sm:p-6 dark:border-slate-800/80 dark:bg-slate-950/70">
          <div
            ref={stageRef}
            data-testid="visual-page-stage"
            onPointerDown={(e) => beginCropDrag(e, 'draw-new')}
            onPointerMove={handleCropPointerMove}
            onPointerUp={finishCropDrag}
            onPointerCancel={finishCropDrag}
            style={{ touchAction: 'none' }}
            className="relative w-full max-w-[760px] cursor-crosshair select-none overflow-hidden rounded-md bg-white shadow-xl ring-1 ring-slate-900/5"
          >
            <canvas ref={canvasRef} className="block h-auto w-full rounded-md" />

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
              className="absolute z-20 cursor-move border-2 border-indigo-600 shadow-sm"
            >
              <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
                {Array.from({ length: 9 }).map((_, idx) => (
                  <div key={idx} className="border border-white/30" />
                ))}
              </div>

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
                  <span className="h-3 w-3 rounded-sm border-2 border-white bg-indigo-600 shadow" />
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div
        ref={controlsContainerRef}
        className="space-y-3.5 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-bold tracking-wide text-slate-500 uppercase dark:text-slate-400">
            Crop Margins
          </h2>
          <button
            type="button"
            data-testid="crop-reset-btn"
            onClick={() => commit({ top: 0, right: 0, bottom: 0, left: 0 })}
            className="inline-flex min-h-8 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-950/40"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset</span>
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {(
            [
              { label: '5%', v: 5 },
              { label: '10%', v: 10 },
              { label: '15%', v: 15 },
            ] as const
          ).map((p) => (
            <button
              key={p.label}
              type="button"
              data-testid={`crop-preset-${p.v}`}
              onClick={() =>
                commit({ top: p.v, right: p.v, bottom: p.v, left: p.v })
              }
              className="min-h-9 rounded-xl border border-slate-200 bg-slate-50 px-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              {p.label} Trim
            </button>
          ))}
        </div>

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
                className="min-h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-base text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white sm:text-sm"
              />
            </label>
          ))}
        </div>

        <label className="block space-y-1 text-xs font-medium text-slate-600 dark:text-slate-300">
          <span>Pages</span>
          <select
            value={targetScope}
            data-testid="select-crop-target"
            onChange={(e) => setTargetScope(e.target.value as CropTargetScope)}
            className="min-h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-base text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white sm:text-sm"
          >
            <option value="all">All pages ({pageCount})</option>
            <option value="current">Page {currentPage + 1} only</option>
            <option value="odd">Odd pages</option>
            <option value="even">Even pages</option>
          </select>
        </label>
      </div>
    </div>
  );
};

export default CropPdfStudio;
