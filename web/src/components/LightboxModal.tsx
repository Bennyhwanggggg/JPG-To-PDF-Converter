import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  RotateCw,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { renderPageHighResPreview } from '../lib/pdfEngine';
import type { SourceDocument, WorkspacePage } from '../types/studio';

interface LightboxModalProps {
  pages: readonly WorkspacePage[];
  documents: readonly SourceDocument[];
  activePageId: string | null;
  onSelectPageId: (id: string | null) => void;
  onRotatePage: (id: string, delta: 90 | -90) => void;
  onDeletePage: (id: string) => void;
}

export const LightboxModal: React.FC<LightboxModalProps> = ({
  pages,
  documents,
  activePageId,
  onSelectPageId,
  onRotatePage,
  onDeletePage,
}) => {
  const [zoomed, setZoomed] = useState(false);
  const [highResUrl, setHighResUrl] = useState<string | null>(null);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const activePointersRef = useRef<Set<number>>(new Set());

  const activeIndex = activePageId ? pages.findIndex((p) => p.id === activePageId) : -1;
  const page = activeIndex >= 0 ? pages[activeIndex] : null;

  useEffect(() => {
    setZoomed(false);
  }, [activePageId]);

  useEffect(() => {
    if (!page) {
      setHighResUrl(null);
      return;
    }

    let cancelled = false;
    let createdBlobUrl: string | null = null;
    const docMap = new Map(documents.map((d) => [d.id, d]));

    renderPageHighResPreview(page, docMap)
      .then((url) => {
        if (cancelled) {
          if (url.startsWith('blob:') && url !== page.thumbnailUrl) {
            URL.revokeObjectURL(url);
          }
          return;
        }
        if (url.startsWith('blob:') && url !== page.thumbnailUrl) {
          createdBlobUrl = url;
        }
        setHighResUrl(url);
      })
      .catch(() => {
        if (!cancelled) {
          setHighResUrl(page.thumbnailUrl);
        }
      });

    return () => {
      cancelled = true;
      if (createdBlobUrl) {
        try {
          URL.revokeObjectURL(createdBlobUrl);
        } catch {
          // ignore
        }
      }
    };
  }, [page, documents]);

  useEffect(() => {
    if (!page) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onSelectPageId(null);
      } else if (e.key === 'ArrowLeft' && activeIndex > 0) {
        onSelectPageId(pages[activeIndex - 1].id);
      } else if (e.key === 'ArrowRight' && activeIndex < pages.length - 1) {
        onSelectPageId(pages[activeIndex + 1].id);
      } else if (e.key === 'r' || e.key === 'R') {
        onRotatePage(page.id, 90);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [page, activeIndex, pages, onSelectPageId, onRotatePage]);

  if (!page) return null;

  const quarterTurn = page.rotation === 90 || page.rotation === 270;
  const displayWidth = quarterTurn ? page.height : page.width;
  const displayHeight = quarterTurn ? page.width : page.height;
  const displaySrc = highResUrl || page.thumbnailUrl;

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.add(e.pointerId);
    if (zoomed || activePointersRef.current.size > 1) {
      swipeStartRef.current = null;
      return;
    }
    swipeStartRef.current = { x: e.clientX, y: e.clientY };
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const wasMultiTouch = activePointersRef.current.size > 1;
    activePointersRef.current.delete(e.pointerId);
    if (zoomed || wasMultiTouch || !swipeStartRef.current) {
      swipeStartRef.current = null;
      return;
    }
    const dx = e.clientX - swipeStartRef.current.x;
    const dy = e.clientY - swipeStartRef.current.y;
    swipeStartRef.current = null;
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      if (dx < 0 && activeIndex < pages.length - 1) {
        onSelectPageId(pages[activeIndex + 1].id);
      } else if (dx > 0 && activeIndex > 0) {
        onSelectPageId(pages[activeIndex - 1].id);
      }
    }
  };

  return (
    <div
      data-testid="lightbox-modal"
      role="dialog"
      aria-modal="true"
      aria-label={`Preview page ${activeIndex + 1} of ${pages.length}`}
      className="fixed inset-0 z-50 flex h-dvh max-h-dvh flex-col overflow-hidden bg-slate-950/95 text-white backdrop-blur-md"
    >
      {/* Safe-Area Top Bar */}
      <div
        data-testid="lightbox-header"
        className="studio-lightbox-header flex shrink-0 items-center justify-between gap-2 border-b border-white/10 bg-slate-950/80"
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="shrink-0 rounded-lg bg-blue-600 px-2 py-0.5 text-xs font-bold text-white">
              Page {activeIndex + 1} / {pages.length}
            </span>
            <span className="truncate text-sm font-medium text-slate-100">
              {page.sourceName}
            </span>
          </div>
          <p className="mt-0.5 truncate text-[11px] text-slate-400">
            {displayWidth} × {displayHeight} · {page.sourceFormat.toUpperCase()}
            {page.rotation !== 0 ? ` · Rotated ${page.rotation}°` : ''}
          </p>
        </div>

        <button
          type="button"
          data-testid="lightbox-close"
          onClick={() => onSelectPageId(null)}
          aria-label="Close page preview"
          className="studio-lightbox-btn inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl bg-white/10 text-white transition hover:bg-white/20"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      {/* Landscape- & Portrait-Safe Preview Stage (`min-h-0 flex-1 overflow-hidden`) */}
      <div
        data-testid="lightbox-stage"
        onPointerDown={handleStagePointerDown}
        onPointerUp={handleStagePointerUp}
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            onSelectPageId(null);
          }
        }}
        className={`flex min-h-0 flex-1 items-center justify-center px-3 py-2 sm:p-5 ${
          zoomed ? 'overflow-auto' : 'overflow-hidden'
        }`}
      >
        <img
          data-testid="lightbox-image"
          src={displaySrc}
          alt={`Page ${activeIndex + 1}: ${page.sourceName}`}
          draggable={false}
          className={
            zoomed
              ? 'max-w-none w-[165%] sm:w-[140%] rounded-lg bg-white shadow-2xl select-none'
              : 'h-auto max-h-full w-auto max-w-full rounded-lg bg-white object-contain shadow-2xl select-none'
          }
        />
      </div>

      {/* Safe-Area Bottom Control Bar (`>= 44x44px` targets) */}
      <div
        data-testid="lightbox-footer"
        className="studio-lightbox-footer flex shrink-0 items-center justify-center gap-1.5 border-t border-white/10 bg-slate-950/85 sm:gap-2.5"
      >
        <button
          type="button"
          data-testid="lightbox-prev"
          disabled={activeIndex <= 0}
          onClick={() => activeIndex > 0 && onSelectPageId(pages[activeIndex - 1].id)}
          aria-label="Previous page"
          className="studio-lightbox-btn inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-white/10 px-2.5 text-sm font-medium text-white transition hover:bg-white/20 disabled:opacity-35"
        >
          <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          <span className="hidden sm:inline sm:ml-1">Prev</span>
        </button>

        <button
          type="button"
          data-testid="lightbox-rotate-ccw"
          onClick={() => onRotatePage(page.id, -90)}
          aria-label="Rotate 90 degrees counter-clockwise"
          className="studio-lightbox-btn inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-white/10 px-2.5 text-white transition hover:bg-white/20"
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          data-testid="lightbox-rotate-cw"
          onClick={() => onRotatePage(page.id, 90)}
          aria-label="Rotate 90 degrees clockwise"
          className="studio-lightbox-btn inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-white/10 px-2.5 text-white transition hover:bg-white/20"
        >
          <RotateCw className="h-4 w-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          data-testid="lightbox-zoom-toggle"
          onClick={() => setZoomed((z) => !z)}
          aria-label={zoomed ? 'Fit page to screen' : 'Zoom in'}
          className="studio-lightbox-btn inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-white/10 px-2.5 text-white transition hover:bg-white/20"
        >
          {zoomed ? (
            <ZoomOut className="h-4 w-4" aria-hidden="true" />
          ) : (
            <ZoomIn className="h-4 w-4" aria-hidden="true" />
          )}
        </button>

        <button
          type="button"
          data-testid="lightbox-delete"
          onClick={() => {
            const targetId = page.id;
            if (pages.length <= 1) {
              onSelectPageId(null);
            } else if (activeIndex < pages.length - 1) {
              onSelectPageId(pages[activeIndex + 1].id);
            } else {
              onSelectPageId(pages[activeIndex - 1].id);
            }
            onDeletePage(targetId);
          }}
          aria-label="Delete this page"
          className="studio-lightbox-btn inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-rose-500/20 px-2.5 text-rose-300 transition hover:bg-rose-500/35"
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          data-testid="lightbox-next"
          disabled={activeIndex >= pages.length - 1}
          onClick={() =>
            activeIndex < pages.length - 1 && onSelectPageId(pages[activeIndex + 1].id)
          }
          aria-label="Next page"
          className="studio-lightbox-btn inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-white/10 px-2.5 text-sm font-medium text-white transition hover:bg-white/20 disabled:opacity-35"
        >
          <span className="hidden sm:inline sm:mr-1">Next</span>
          <ChevronRight className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
};
