import { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Loader2,
  RotateCcw,
  RotateCw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { renderHighResPdfPreview } from '../lib/pdfEngine';
import type { StudioDocument, StudioPageItem } from '../types/studio';

interface LightboxModalProps {
  pageIndex: number | null;
  pages: StudioPageItem[];
  documentsById: Map<string, StudioDocument>;
  onClose: () => void;
  onNavigate: (nextIndex: number) => void;
  onRotatePage: (pageId: string, delta: 90 | -90) => void;
}

export function LightboxModal({
  pageIndex,
  pages,
  documentsById,
  onClose,
  onNavigate,
  onRotatePage,
}: LightboxModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [highResUrl, setHighResUrl] = useState<string | null>(null);
  const [loadingHiRes, setLoadingHiRes] = useState(false);

  const activePage = pageIndex !== null ? pages[pageIndex] ?? null : null;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (activePage) {
      if (!dialog.open && typeof dialog.showModal === 'function') {
        dialog.showModal();
      }
    } else if (dialog.open && typeof dialog.close === 'function') {
      dialog.close();
    }
  }, [activePage]);

  useEffect(() => {
    setZoom(1);
    if (!activePage) {
      setHighResUrl(null);
      return;
    }

    let cancelled = false;
    if (activePage.kind === 'pdf-page') {
      const doc = documentsById.get(activePage.docId);
      if (doc) {
        setLoadingHiRes(true);
        setHighResUrl(null);
        renderHighResPdfPreview(
          doc.rawBytes,
          activePage.sourcePageIndex,
          activePage.rotation,
          doc.name,
        )
          .then((url) => {
            if (!cancelled) setHighResUrl(url);
          })
          .catch(() => {
            if (!cancelled) setHighResUrl(null);
          })
          .finally(() => {
            if (!cancelled) setLoadingHiRes(false);
          });
      }
    } else {
      setHighResUrl(activePage.previewUrl || activePage.thumbnailUrl);
      setLoadingHiRes(false);
    }

    return () => {
      cancelled = true;
    };
  }, [activePage, documentsById]);

  if (!activePage || pageIndex === null) {
    return <dialog ref={dialogRef} onClose={onClose} className="hidden" />;
  }

  const displaySrc = highResUrl || activePage.previewUrl || activePage.thumbnailUrl;
  const applyCssRotate = activePage.kind !== 'pdf-page' || !highResUrl;

  return (
    <dialog
      ref={dialogRef}
      data-testid="lightbox-modal"
      aria-labelledby="lightbox-title"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) {
          onClose();
        }
      }}
      className="m-auto h-[90vh] w-[94vw] max-w-5xl overflow-hidden rounded-3xl border border-slate-700/70 bg-slate-950 text-slate-100 shadow-2xl open:flex open:flex-col"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-5 py-3.5">
        <div className="min-w-0">
          <h1 id="lightbox-title" className="truncate text-sm font-semibold text-white">
            Page {pageIndex + 1} of {pages.length} — {activePage.docName}
          </h1>
          <p className="text-xs text-slate-400">
            {Math.round(activePage.width)} × {Math.round(activePage.height)}{' '}
            {activePage.kind === 'pdf-page' ? 'pt' : 'px'}
            {activePage.rotation !== 0 ? ` • Rotated ${activePage.rotation}°` : ''}
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
            aria-label="Zoom out"
            className="rounded-lg border border-slate-700 p-2 text-slate-200 hover:bg-slate-800"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setZoom(1)}
            className="rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800"
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))}
            aria-label="Zoom in"
            className="rounded-lg border border-slate-700 p-2 text-slate-200 hover:bg-slate-800"
          >
            <ZoomIn className="h-4 w-4" />
          </button>

          <div className="mx-1 h-5 w-px bg-slate-800" />

          <button
            type="button"
            onClick={() => onRotatePage(activePage.id, -90)}
            aria-label="Rotate counterclockwise"
            className="rounded-lg border border-slate-700 p-2 text-slate-200 hover:bg-slate-800"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => onRotatePage(activePage.id, 90)}
            aria-label="Rotate clockwise"
            className="rounded-lg border border-slate-700 p-2 text-slate-200 hover:bg-slate-800"
          >
            <RotateCw className="h-4 w-4" />
          </button>

          <div className="mx-1 h-5 w-px bg-slate-800" />

          <button
            type="button"
            data-testid="btn-close-lightbox"
            autoFocus
            onClick={onClose}
            aria-label="Close preview"
            className="rounded-lg bg-slate-800 p-2 text-slate-200 hover:bg-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Main Viewport */}
      <div className="relative flex flex-1 items-center justify-center overflow-auto bg-slate-900/70 p-6">
        {loadingHiRes ? (
          <div className="absolute top-4 right-4 inline-flex items-center gap-1.5 rounded-full bg-slate-800/90 px-3 py-1 text-xs text-indigo-300">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            <span>Rendering HD preview…</span>
          </div>
        ) : null}

        <img
          src={displaySrc}
          alt={`Preview of ${activePage.docName}`}
          style={{
            transform: `scale(${zoom}) ${applyCssRotate ? `rotate(${activePage.rotation}deg)` : ''}`,
          }}
          className="max-h-full max-w-full rounded bg-white object-contain shadow-2xl transition-transform duration-150"
        />
      </div>

      {/* Footer Prev / Next */}
      <div className="flex items-center justify-between border-t border-slate-800 px-5 py-3">
        <button
          type="button"
          disabled={pageIndex <= 0}
          onClick={() => onNavigate(pageIndex - 1)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-35"
        >
          <ChevronLeft className="h-4 w-4" />
          <span>Previous Page</span>
        </button>

        <span className="text-xs text-slate-400">Press Esc to close</span>

        <button
          type="button"
          disabled={pageIndex >= pages.length - 1}
          onClick={() => onNavigate(pageIndex + 1)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-35"
        >
          <span>Next Page</span>
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </dialog>
  );
}
