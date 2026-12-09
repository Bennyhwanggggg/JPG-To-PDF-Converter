import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  Eye,
  FilePlus,
  GripHorizontal,
  Plus,
  RotateCw,
  Trash2,
} from 'lucide-react';
import {
  computeAutoScrollDelta,
  computeGridReorderIndex,
  formatReorderAnnouncement,
  type GridItemRect,
} from '../lib/touchReorder';
import type { WorkspacePage } from '../types/studio';

interface PointerDragState {
  pointerId: number;
  fromIndex: number;
  overIndex: number;
  clientX: number;
  clientY: number;
  moved: boolean;
}

interface PageGridProps {
  pages: readonly WorkspacePage[];
  selectedIds: ReadonlySet<string>;
  splitChunkLabels?: ReadonlyMap<number, { label: string; included: boolean; groupIndex: number }>;
  onToggleSelect: (id: string) => void;
  onReorder: (fromIndex: number, toIndex: number) => void;
  onRotatePage: (id: string, delta: 90 | -90) => void;
  onDuplicatePage: (id: string) => void;
  onInsertBlankAfter?: (index: number) => void;
  onDeletePage: (id: string) => void;
  onOpenPreview: (id: string) => void;
  onAddMoreFiles: () => void;
}

export const PageGrid: React.FC<PageGridProps> = ({
  pages,
  selectedIds,
  splitChunkLabels,
  onToggleSelect,
  onReorder,
  onRotatePage,
  onDuplicatePage,
  onInsertBlankAfter,
  onDeletePage,
  onOpenPreview,
  onAddMoreFiles,
}) => {
  const gridRef = useRef<HTMLDivElement | null>(null);
  const [pointerDrag, setPointerDrag] = useState<PointerDragState | null>(null);
  const [htmlDragFrom, setHtmlDragFrom] = useState<number | null>(null);
  const [htmlDragOver, setHtmlDragOver] = useState<number | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState('');

  const pointerDragRef = useRef<PointerDragState | null>(null);
  const pagesRef = useRef(pages);
  pagesRef.current = pages;
  const onReorderRef = useRef(onReorder);
  onReorderRef.current = onReorder;

  const measureGridRects = useCallback((): GridItemRect[] => {
    const container = gridRef.current;
    if (!container) return [];
    const nodes = container.querySelectorAll<HTMLElement>('[data-page-index]');
    const rects: GridItemRect[] = [];
    nodes.forEach((el) => {
      const idx = Number(el.dataset.pageIndex);
      if (Number.isFinite(idx)) {
        const r = el.getBoundingClientRect();
        rects.push({
          index: idx,
          left: r.left,
          top: r.top,
          width: r.width,
          height: r.height,
        });
      }
    });
    return rects;
  }, []);

  // Persistent window listeners backed by synchronous `pointerDragRef` so zero fast touch/pointer events are missed!
  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const current = pointerDragRef.current;
      if (!current || e.pointerId !== current.pointerId) return;
      if (e.cancelable) {
        e.preventDefault();
      }
      const rects = measureGridRects();
      const nextOver = computeGridReorderIndex(rects, e.clientX, e.clientY, current.fromIndex);
      const updated: PointerDragState = {
        ...current,
        clientX: e.clientX,
        clientY: e.clientY,
        overIndex: nextOver,
        moved: true,
      };
      pointerDragRef.current = updated;
      setPointerDrag(updated);
    };

    const finishDrag = (commit: boolean, pointerId?: number) => {
      const current = pointerDragRef.current;
      if (!current) return;
      if (pointerId !== undefined && pointerId !== current.pointerId) return;
      pointerDragRef.current = null;
      document.documentElement.classList.remove('is-pointer-dragging');
      setPointerDrag(null);
      if (commit && current.fromIndex !== current.overIndex) {
        const currentPages = pagesRef.current;
        const movedPage = currentPages[current.fromIndex];
        onReorderRef.current(current.fromIndex, current.overIndex);
        if (movedPage) {
          setLiveAnnouncement(
            formatReorderAnnouncement(
              movedPage.sourceName,
              current.fromIndex,
              current.overIndex,
              currentPages.length
            )
          );
        }
      }
    };

    const handlePointerUp = (e: PointerEvent) => finishDrag(true, e.pointerId);
    const handlePointerCancel = (e: PointerEvent) => finishDrag(false, e.pointerId);
    const handleWindowBlur = () => finishDrag(false);
    const handleVisibilityChange = () => {
      if (document.visibilityState !== 'visible') {
        finishDrag(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && pointerDragRef.current) {
        finishDrag(false);
      }
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: false });
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerCancel);
    window.addEventListener('blur', handleWindowBlur);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.documentElement.classList.remove('is-pointer-dragging');
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerCancel);
      window.removeEventListener('blur', handleWindowBlur);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [measureGridRects]);

  // rAF edge auto-scroll loop while a pointer drag is active
  useEffect(() => {
    if (!pointerDrag) {
      return;
    }
    let rafId = 0;
    const tickAutoScroll = () => {
      const current = pointerDragRef.current;
      if (!current) return;
      const topBoundary = 64;
      const bottomBoundary =
        window.innerWidth < 1024 ? window.innerHeight - 84 : window.innerHeight;
      const scrollDelta = computeAutoScrollDelta({
        clientY: current.clientY,
        topBoundary,
        bottomBoundary,
      });
      if (scrollDelta !== 0) {
        window.scrollBy({ top: scrollDelta, behavior: 'auto' });
        const rects = measureGridRects();
        const nextOver = computeGridReorderIndex(
          rects,
          current.clientX,
          current.clientY,
          current.fromIndex
        );
        if (nextOver !== current.overIndex) {
          const updated = { ...current, overIndex: nextOver };
          pointerDragRef.current = updated;
          setPointerDrag(updated);
        }
      }
      rafId = window.requestAnimationFrame(tickAutoScroll);
    };
    rafId = window.requestAnimationFrame(tickAutoScroll);
    return () => window.cancelAnimationFrame(rafId);
  }, [pointerDrag !== null, measureGridRects]);

  const startHandlePointerDrag = (
    e: React.PointerEvent<HTMLButtonElement>,
    index: number
  ) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore synthetic events without active pointer id
    }
    const initial: PointerDragState = {
      pointerId: e.pointerId,
      fromIndex: index,
      overIndex: index,
      clientX: e.clientX,
      clientY: e.clientY,
      moved: false,
    };
    pointerDragRef.current = initial;
    document.documentElement.classList.add('is-pointer-dragging');
    setPointerDrag(initial);
  };

  const draggedPage = pointerDrag ? pages[pointerDrag.fromIndex] : null;

  return (
    <div className="relative">
      <div role="status" aria-live="polite" className="sr-only">
        {liveAnnouncement}
      </div>

      <div
        ref={gridRef}
        data-testid="workspace-page-grid"
        className="grid grid-cols-1 gap-2.5 min-[380px]:grid-cols-2 sm:grid-cols-3 sm:gap-4 xl:grid-cols-3 2xl:grid-cols-4"
      >
        {pages.map((page, index) => {
          const isSelected = selectedIds.has(page.id);
          const isPointerSource = pointerDrag?.fromIndex === index;
          const isPointerTarget =
            pointerDrag !== null &&
            pointerDrag.overIndex === index &&
            pointerDrag.fromIndex !== index;
          const isHtmlTarget =
            htmlDragOver === index && htmlDragFrom !== null && htmlDragFrom !== index;
          const showTargetHighlight = isPointerTarget || isHtmlTarget;
          const quarterTurn = page.rotation === 90 || page.rotation === 270;

          return (
            <article
              key={page.id}
              data-testid={`page-card-${index}`}
              data-page-index={index}
              data-page-id={page.id}
              draggable={pointerDrag === null}
              onDragStart={(e) => {
                setHtmlDragFrom(index);
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', String(index));
              }}
              onDragOver={(e) => {
                e.preventDefault();
                if (htmlDragOver !== index) {
                  setHtmlDragOver(index);
                }
              }}
              onDrop={(e) => {
                e.preventDefault();
                const from = htmlDragFrom ?? Number(e.dataTransfer.getData('text/plain'));
                setHtmlDragFrom(null);
                setHtmlDragOver(null);
                if (Number.isFinite(from) && from !== index) {
                  onReorder(from, index);
                  setLiveAnnouncement(
                    formatReorderAnnouncement(page.sourceName, from, index, pages.length)
                  );
                }
              }}
              onDragEnd={() => {
                setHtmlDragFrom(null);
                setHtmlDragOver(null);
              }}
              className={`group relative flex min-w-0 flex-col rounded-2xl border bg-white p-2 shadow-2xs transition dark:bg-slate-900 sm:p-2.5 ${
                showTargetHighlight
                  ? 'border-blue-600 ring-2 ring-blue-600 dark:border-blue-400 dark:ring-blue-400'
                  : isSelected
                    ? 'border-blue-500 ring-2 ring-blue-500/30 dark:border-blue-400'
                    : 'border-slate-200/90 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700'
              } ${isPointerSource ? 'scale-[0.98] opacity-55' : ''}`}
            >
              {/* Drop Insertion Indicator Banner */}
              {showTargetHighlight && (
                <div
                  data-testid={`drop-indicator-${index}`}
                  className="pointer-events-none absolute -top-2.5 left-1/2 z-20 -translate-x-1/2 rounded-full bg-blue-600 px-2.5 py-0.5 text-[10px] font-bold whitespace-nowrap text-white shadow-md"
                >
                  Drop → #{index + 1}
                </div>
              )}

              {/* Card Header: Select Checkbox + Touch Drag Handle + Duplicate */}
              <div className="mb-1.5 flex items-center justify-between gap-1">
                <button
                  type="button"
                  data-testid={`page-select-${index}`}
                  onClick={() => onToggleSelect(page.id)}
                  aria-pressed={isSelected}
                  aria-label={`Select page ${index + 1} (${page.sourceName})`}
                  className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl transition hover:bg-slate-100 lg:min-h-[34px] lg:min-w-[34px] dark:hover:bg-slate-800"
                >
                  <span
                    className={`flex h-5 w-5 items-center justify-center rounded-md border text-white transition ${
                      isSelected
                        ? 'border-blue-600 bg-blue-600'
                        : 'border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-800'
                    }`}
                  >
                    {isSelected && <Check className="h-3.5 w-3.5 stroke-[3]" aria-hidden="true" />}
                  </span>
                </button>

                {/* Dedicated Touch Drag Handle (`touch-action: none` ONLY here so normal vertical scrolling works everywhere else!) */}
                <button
                  type="button"
                  data-testid={`page-drag-handle-${index}`}
                  onPointerDown={(e) => startHandlePointerDrag(e, index)}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowLeft' && index > 0) {
                      e.preventDefault();
                      onReorder(index, index - 1);
                      setLiveAnnouncement(
                        formatReorderAnnouncement(page.sourceName, index, index - 1, pages.length)
                      );
                    } else if (e.key === 'ArrowRight' && index < pages.length - 1) {
                      e.preventDefault();
                      onReorder(index, index + 1);
                      setLiveAnnouncement(
                        formatReorderAnnouncement(page.sourceName, index, index + 1, pages.length)
                      );
                    }
                  }}
                  aria-label={`Drag handle for page ${index + 1}: ${page.sourceName}. Use Left or Right arrow keys to reorder.`}
                  title="Drag to reorder page"
                  className="touch-drag-handle inline-flex min-h-11 min-w-11 flex-1 items-center justify-center gap-1 rounded-xl bg-slate-100/90 px-2 py-1 text-xs font-bold text-slate-700 transition hover:bg-slate-200/80 lg:min-h-[34px] dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <GripHorizontal className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                  <span>#{index + 1}</span>
                </button>

                <button
                  type="button"
                  data-testid={`page-duplicate-${index}`}
                  onClick={() => onDuplicatePage(page.id)}
                  aria-label={`Duplicate page ${index + 1}`}
                  title="Duplicate page"
                  className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 lg:min-h-[34px] lg:min-w-[34px] dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                >
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>

              {/* Thumbnail Preview Area (`touch-action: auto` so 1-finger vertical scroll glides naturally on iOS Safari!) */}
              <button
                type="button"
                data-testid={`page-preview-trigger-${index}`}
                onClick={() => onOpenPreview(page.id)}
                aria-label={`Preview page ${index + 1}: ${page.sourceName}`}
                className="relative flex aspect-[3/4] w-full items-center justify-center overflow-hidden rounded-xl border border-slate-100 bg-slate-100/80 p-2 dark:border-slate-800 dark:bg-slate-950/70"
              >
                <img
                  src={page.thumbnailUrl}
                  alt={page.sourceName}
                  loading="lazy"
                  draggable={false}
                  style={{
                    transform:
                      page.rotation !== 0
                        ? `rotate(${page.rotation}deg) scale(${quarterTurn ? 0.76 : 1})`
                        : undefined,
                  }}
                  className="max-h-full max-w-full rounded-sm bg-white object-contain shadow-xs transition-transform duration-200 select-none"
                />

                {/* Format + Rotation Badges */}
                <span className="pointer-events-none absolute bottom-1.5 left-1.5 rounded-md bg-slate-900/75 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-white backdrop-blur-xs">
                  {page.sourceFormat}
                </span>

                {splitChunkLabels?.get(index) ? (
                  <span
                    data-testid="split-chunk-badge"
                    className={`pointer-events-none absolute top-1.5 left-1.5 rounded-md px-1.5 py-0.5 text-[10px] font-extrabold shadow-xs ${
                      splitChunkLabels.get(index)!.included
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-800/80 text-slate-200'
                    }`}
                  >
                    {splitChunkLabels.get(index)!.label}
                  </span>
                ) : null}

                {page.rotation !== 0 && (
                  <span
                    data-testid={`page-rotation-badge-${index}`}
                    className="pointer-events-none absolute right-1.5 bottom-1.5 rounded-md bg-blue-600 px-1.5 py-0.5 text-[10px] font-bold text-white shadow-xs"
                  >
                    {page.rotation}°
                  </span>
                )}

                <span className="pointer-events-none absolute top-1.5 right-1.5 hidden rounded-lg bg-slate-900/70 p-1.5 text-white opacity-0 transition group-hover:opacity-100 sm:inline-flex">
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </button>

              {/* Filename + Dimensions */}
              <div className="mt-2 min-w-0 px-0.5">
                <p
                  data-testid={`page-name-${index}`}
                  title={page.sourceName}
                  className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100"
                >
                  {page.sourceName}
                </p>
                <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                  {quarterTurn ? `${page.height} × ${page.width}` : `${page.width} × ${page.height}`}
                </p>
              </div>

              {/* 1-Tap Accessible Card Controls (`>= 44x44px` touch targets across all < lg viewports!) */}
              <div
                className={`mt-2 grid gap-1 border-t border-slate-100 pt-2 dark:border-slate-800/90 ${
                  onInsertBlankAfter
                    ? 'grid-cols-5 min-[380px]:max-lg:grid-cols-3 lg:grid-cols-5'
                    : 'grid-cols-4 min-[380px]:max-lg:grid-cols-2 lg:grid-cols-4'
                }`}
              >
                <button
                  type="button"
                  data-testid={`page-move-left-${index}`}
                  disabled={index === 0}
                  onClick={() => {
                    onReorder(index, index - 1);
                    setLiveAnnouncement(
                      formatReorderAnnouncement(page.sourceName, index, index - 1, pages.length)
                    );
                  }}
                  aria-label={`Move page ${index + 1} earlier`}
                  className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl bg-slate-50 text-slate-600 transition hover:bg-slate-100 disabled:opacity-30 lg:h-9 lg:min-h-9 lg:min-w-0 dark:bg-slate-800/70 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  data-testid={`page-move-right-${index}`}
                  disabled={index === pages.length - 1}
                  onClick={() => {
                    onReorder(index, index + 1);
                    setLiveAnnouncement(
                      formatReorderAnnouncement(page.sourceName, index, index + 1, pages.length)
                    );
                  }}
                  aria-label={`Move page ${index + 1} later`}
                  className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl bg-slate-50 text-slate-600 transition hover:bg-slate-100 disabled:opacity-30 lg:h-9 lg:min-h-9 lg:min-w-0 dark:bg-slate-800/70 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  data-testid={`page-rotate-${index}`}
                  onClick={() => onRotatePage(page.id, 90)}
                  aria-label={`Rotate page ${index + 1} clockwise`}
                  className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl bg-slate-50 text-slate-600 transition hover:bg-blue-50 hover:text-blue-600 lg:h-9 lg:min-h-9 lg:min-w-0 dark:bg-slate-800/70 dark:text-slate-300 dark:hover:bg-blue-950/40 dark:hover:text-blue-400"
                >
                  <RotateCw className="h-4 w-4" aria-hidden="true" />
                </button>

                {onInsertBlankAfter ? (
                  <button
                    type="button"
                    data-testid="btn-insert-blank-after"
                    onClick={() => onInsertBlankAfter(index)}
                    aria-label={`Insert blank page after page ${index + 1}`}
                    title={`Insert blank page after page ${index + 1}`}
                    className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl bg-slate-50 text-slate-600 transition hover:bg-indigo-50 hover:text-indigo-600 lg:h-9 lg:min-h-9 lg:min-w-0 dark:bg-slate-800/70 dark:text-slate-300 dark:hover:bg-indigo-950/40 dark:hover:text-indigo-400"
                  >
                    <FilePlus className="h-4 w-4" aria-hidden="true" />
                  </button>
                ) : null}

                <button
                  type="button"
                  data-testid={`page-delete-${index}`}
                  onClick={() => onDeletePage(page.id)}
                  aria-label={`Delete page ${index + 1}`}
                  className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl bg-slate-50 text-rose-600 transition hover:bg-rose-50 lg:col-span-1 lg:h-9 lg:min-h-9 lg:min-w-0 dark:bg-slate-800/70 dark:text-rose-400 dark:hover:bg-rose-950/40 ${
                    onInsertBlankAfter ? 'min-[380px]:max-lg:col-span-2' : ''
                  }`}
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </article>
          );
        })}

        {/* Inline "+ Add Pages" Card */}
        <button
          type="button"
          data-testid="grid-add-files-card"
          onClick={onAddMoreFiles}
          className="flex min-h-[210px] flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300/90 bg-white/60 p-4 text-center text-slate-600 transition hover:border-blue-500 hover:bg-blue-50/40 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-900/40 dark:text-slate-300 dark:hover:border-blue-400 dark:hover:bg-blue-950/20"
        >
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-600/10 text-blue-600 dark:bg-blue-400/15 dark:text-blue-300">
            <Plus className="h-6 w-6" aria-hidden="true" />
          </span>
          <span className="text-sm font-semibold">Add More Files</span>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Photos, images, or PDFs
          </span>
        </button>
      </div>

      {/* Floating Lifted Badge During Touch/Pointer Drag */}
      {pointerDrag && pointerDrag.moved && draggedPage && (
        <div
          data-testid="pointer-drag-ghost"
          style={{
            left: `${pointerDrag.clientX}px`,
            top: `${pointerDrag.clientY}px`,
            transform: 'translate(-50%, -115%)',
          }}
          className="pointer-events-none fixed z-50 flex items-center gap-2 rounded-2xl border border-blue-500 bg-slate-900/92 px-3 py-2 text-xs font-semibold text-white shadow-2xl backdrop-blur-md"
        >
          <img
            src={draggedPage.thumbnailUrl}
            alt=""
            className="h-9 w-7 rounded-sm bg-white object-contain"
          />
          <span>
            Page #{pointerDrag.fromIndex + 1} → #{pointerDrag.overIndex + 1}
          </span>
        </div>
      )}
    </div>
  );
};
