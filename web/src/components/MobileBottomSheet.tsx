import React, { useEffect, useRef, useState } from 'react';
import { Check, Download, X } from 'lucide-react';
import { InspectorControls } from './InspectorControls';
import type {
  ImageExportOptions,
  PdfExportOptions,
  SplitExportOptions,
  StudioMode,
} from '../types/studio';

interface MobileBottomSheetProps {
  open: boolean;
  mode: StudioMode;
  modeLabel: string;
  exportLabel: string;
  isExporting: boolean;
  totalPages: number;
  selectedCount: number;
  pdfOptions: PdfExportOptions;
  imageOptions: ImageExportOptions;
  splitOptions: SplitExportOptions;
  onChangePdfOptions: (patch: Partial<PdfExportOptions>) => void;
  onChangeImageOptions: (patch: Partial<ImageExportOptions>) => void;
  onChangeSplitOptions: (patch: Partial<SplitExportOptions>) => void;
  onClose: () => void;
  onExportFromSheet: () => void;
}

export const MobileBottomSheet: React.FC<MobileBottomSheetProps> = ({
  open,
  mode,
  modeLabel,
  exportLabel,
  isExporting,
  totalPages,
  selectedCount,
  pdfOptions,
  imageOptions,
  splitOptions,
  onChangePdfOptions,
  onChangeImageOptions,
  onChangeSplitOptions,
  onClose,
  onExportFromSheet,
}) => {
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const swipeStartRef = useRef<{ pointerId: number; startY: number } | null>(null);

  useEffect(() => {
    if (!open) {
      setDragOffsetY(0);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleGrabberPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    swipeStartRef.current = { pointerId: e.pointerId, startY: e.clientY };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handleGrabberPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!swipeStartRef.current || swipeStartRef.current.pointerId !== e.pointerId) return;
    const dy = Math.max(0, e.clientY - swipeStartRef.current.startY);
    setDragOffsetY(dy);
  };

  const handleGrabberPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!swipeStartRef.current || swipeStartRef.current.pointerId !== e.pointerId) return;
    const dy = e.clientY - swipeStartRef.current.startY;
    swipeStartRef.current = null;
    if (dy > 72) {
      setDragOffsetY(0);
      onClose();
    } else {
      setDragOffsetY(0);
    }
  };

  return (
    <div
      className="fixed inset-0 z-40 flex flex-col justify-end lg:hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby="mobile-sheet-title"
    >
      {/* Backdrop */}
      <button
        type="button"
        data-testid="mobile-options-backdrop"
        aria-label="Close options drawer"
        onClick={onClose}
        className="absolute inset-0 bg-slate-950/55 backdrop-blur-[2px]"
      />

      {/* Drawer Sheet */}
      <div
        data-testid="mobile-options-sheet"
        style={{
          transform: dragOffsetY > 0 ? `translateY(${dragOffsetY}px)` : undefined,
        }}
        className="safe-sheet-bottom relative z-10 flex max-h-[82dvh] w-full flex-col rounded-t-3xl border-t border-slate-200 bg-white shadow-2xl transition-transform duration-150 dark:border-slate-800 dark:bg-slate-900"
      >
        {/* Swipe-down pill handle */}
        <div
          onPointerDown={handleGrabberPointerDown}
          onPointerMove={handleGrabberPointerMove}
          onPointerUp={handleGrabberPointerUp}
          onPointerCancel={() => {
            swipeStartRef.current = null;
            setDragOffsetY(0);
          }}
          className="touch-drag-handle flex flex-col items-center pt-2.5 pb-1"
        >
          <div className="h-1.5 w-11 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>

        {/* Sheet Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-4 pb-2.5 dark:border-slate-800">
          <div className="min-w-0">
            <h2
              id="mobile-sheet-title"
              className="truncate text-base font-bold text-slate-900 dark:text-white"
            >
              {modeLabel} Options
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {totalPages} {totalPages === 1 ? 'page' : 'pages'} in workspace
            </p>
          </div>

          <button
            type="button"
            data-testid="mobile-options-close"
            onClick={onClose}
            aria-label="Done configuring options"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-xl bg-slate-100 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
          >
            <Check className="h-4 w-4" aria-hidden="true" />
            <span>Done</span>
          </button>
        </div>

        {/* Scrollable Settings Body */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4">
          <InspectorControls
            idPrefix="mobile"
            mode={mode}
            totalPages={totalPages}
            selectedCount={selectedCount}
            pdfOptions={pdfOptions}
            imageOptions={imageOptions}
            splitOptions={splitOptions}
            onChangePdfOptions={onChangePdfOptions}
            onChangeImageOptions={onChangeImageOptions}
            onChangeSplitOptions={onChangeSplitOptions}
          />
        </div>

        {/* Sticky Sheet Footer */}
        <div className="flex shrink-0 items-center gap-2.5 border-t border-slate-100 px-4 pt-3 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-3.5 text-sm font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
          >
            <X className="h-4 w-4" aria-hidden="true" />
            <span>Close</span>
          </button>
          <button
            type="button"
            data-testid="mobile-sheet-export-button"
            disabled={isExporting || totalPages === 0}
            onClick={onExportFromSheet}
            className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50"
          >
            <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{isExporting ? 'Processing…' : exportLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
