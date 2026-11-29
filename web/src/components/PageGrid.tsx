import { useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  GripVertical,
  RotateCcw,
  RotateCw,
  Trash2,
  ZoomIn,
} from 'lucide-react';
import type { StudioPageItem } from '../types/studio';

interface PageGridProps {
  pages: StudioPageItem[];
  onToggleSelect: (id: string) => void;
  onMovePage: (fromIndex: number, toIndex: number) => void;
  onRotatePage: (id: string, delta: 90 | -90) => void;
  onDuplicatePage: (id: string) => void;
  onDeletePage: (id: string) => void;
  onInspectPage: (index: number) => void;
}

export const INTERNAL_CARD_DRAG_MIME = 'application/x-studio-card-index';

export function PageGrid({
  pages,
  onToggleSelect,
  onMovePage,
  onRotatePage,
  onDuplicatePage,
  onDeletePage,
  onInspectPage,
}: PageGridProps) {
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dropTargetIndex, setDropTargetIndex] = useState<number | null>(null);

  return (
    <div
      data-testid="page-grid"
      className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4"
    >
      {pages.map((page, index) => {
        const isDragging = dragIndex === index;
        const isDropTarget = dropTargetIndex === index && dragIndex !== null && dragIndex !== index;
        const badgeLabel =
          page.kind === 'pdf-page'
            ? `PDF p.${page.sourcePageIndex + 1}`
            : page.kind === 'blank'
              ? 'BLANK'
              : page.formatLabel;

        return (
          <article
            key={page.id}
            data-testid="page-card"
            data-page-id={page.id}
            data-page-index={index}
            draggable
            onDragStart={(e) => {
              setDragIndex(index);
              e.dataTransfer.effectAllowed = 'move';
              e.dataTransfer.setData(INTERNAL_CARD_DRAG_MIME, String(index));
              e.dataTransfer.setData('text/plain', String(index));
            }}
            onDragOver={(e) => {
              if (
                e.dataTransfer.types.includes(INTERNAL_CARD_DRAG_MIME) ||
                dragIndex !== null
              ) {
                e.preventDefault();
                e.stopPropagation();
                e.dataTransfer.dropEffect = 'move';
                if (dropTargetIndex !== index) {
                  setDropTargetIndex(index);
                }
              }
            }}
            onDragLeave={() => {
              if (dropTargetIndex === index) {
                setDropTargetIndex(null);
              }
            }}
            onDrop={(e) => {
              const rawFrom =
                e.dataTransfer.getData(INTERNAL_CARD_DRAG_MIME) ||
                e.dataTransfer.getData('text/plain');
              const fromIdx = dragIndex ?? Number.parseInt(rawFrom, 10);
              if (!Number.isNaN(fromIdx) && fromIdx >= 0 && fromIdx !== index) {
                e.preventDefault();
                e.stopPropagation();
                onMovePage(fromIdx, index);
              }
              setDragIndex(null);
              setDropTargetIndex(null);
            }}
            onDragEnd={() => {
              setDragIndex(null);
              setDropTargetIndex(null);
            }}
            onKeyDown={(e) => {
              if (e.altKey && e.key === 'ArrowLeft' && index > 0) {
                e.preventDefault();
                onMovePage(index, index - 1);
              } else if (e.altKey && e.key === 'ArrowRight' && index < pages.length - 1) {
                e.preventDefault();
                onMovePage(index, index + 1);
              }
            }}
            tabIndex={0}
            aria-label={`Page ${index + 1}: ${page.docName} (${badgeLabel})`}
            className={`group relative flex flex-col overflow-hidden rounded-2xl border bg-white transition select-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:outline-none dark:bg-slate-900 ${
              isDropTarget
                ? 'border-indigo-500 ring-2 ring-indigo-500/60 dark:border-indigo-400'
                : page.selected
                  ? 'border-indigo-400/90 shadow-sm dark:border-indigo-500/70'
                  : 'border-slate-200 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700'
            } ${isDragging ? 'opacity-45 scale-[0.98]' : ''}`}
          >
            {/* Card Top Bar: Selection Checkbox + Order Number + Drag Handle */}
            <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2 dark:border-slate-800/80">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-testid="btn-toggle-select"
                  aria-pressed={page.selected}
                  aria-label={`Select page ${index + 1}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleSelect(page.id);
                  }}
                  className={`flex h-5 w-5 items-center justify-center rounded-md border transition ${
                    page.selected
                      ? 'border-indigo-600 bg-indigo-600 text-white'
                      : 'border-slate-300 bg-white text-transparent hover:border-indigo-400 dark:border-slate-600 dark:bg-slate-800'
                  }`}
                >
                  <Check className="h-3.5 w-3.5 stroke-[3]" />
                </button>
                <span
                  data-testid="page-order-badge"
                  className="rounded-md bg-slate-100 px-1.5 py-0.5 text-xs font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  #{index + 1}
                </span>
                {page.rotation !== 0 ? (
                  <span
                    data-testid="rotation-badge"
                    className="rounded-md bg-amber-100 px-1.5 py-0.5 text-[11px] font-bold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300"
                  >
                    {page.rotation}°
                  </span>
                ) : null}
              </div>

              <div className="flex items-center gap-0.5 text-slate-400">
                <button
                  type="button"
                  data-testid="btn-move-left"
                  disabled={index === 0}
                  aria-label={`Move page ${index + 1} earlier`}
                  title="Move earlier (Alt+←)"
                  onClick={(e) => {
                    e.stopPropagation();
                    onMovePage(index, index - 1);
                  }}
                  className="rounded p-1 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-25 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  data-testid="btn-move-right"
                  disabled={index === pages.length - 1}
                  aria-label={`Move page ${index + 1} later`}
                  title="Move later (Alt+→)"
                  onClick={(e) => {
                    e.stopPropagation();
                    onMovePage(index, index + 1);
                  }}
                  className="rounded p-1 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-25 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
                <span
                  title="Drag card to reorder"
                  className="cursor-grab p-1 text-slate-400 active:cursor-grabbing"
                >
                  <GripVertical className="h-4 w-4" />
                </span>
              </div>
            </div>

            {/* Thumbnail Preview Stage */}
            <div
              onClick={() => onToggleSelect(page.id)}
              onDoubleClick={() => onInspectPage(index)}
              className={`relative flex aspect-[3/4] cursor-pointer items-center justify-center overflow-hidden p-3 ${
                page.hasAlpha
                  ? 'bg-checkerboard'
                  : 'bg-slate-50/90 dark:bg-slate-950/60'
              }`}
            >
              <img
                src={page.thumbnailUrl}
                alt={`${page.docName} page ${index + 1}`}
                draggable={false}
                style={{ transform: `rotate(${page.rotation}deg)` }}
                className="max-h-full max-w-full rounded-sm object-contain shadow-sm transition-transform duration-200"
              />

              {/* Quick Action Bar */}
              <div className="absolute inset-x-2 bottom-2 flex items-center justify-center gap-1 rounded-xl border border-slate-200/90 bg-white/95 p-1 shadow-md backdrop-blur-xs transition sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100 dark:border-slate-700 dark:bg-slate-900/95">
                <button
                  type="button"
                  data-testid="btn-preview-page"
                  aria-label={`Preview page ${index + 1}`}
                  title="Zoom / Inspect page"
                  onClick={(e) => {
                    e.stopPropagation();
                    onInspectPage(index);
                  }}
                  className="rounded-lg p-1.5 text-slate-700 hover:bg-indigo-50 hover:text-indigo-600 dark:text-slate-200 dark:hover:bg-indigo-500/20 dark:hover:text-indigo-300"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  data-testid="btn-rotate-ccw"
                  aria-label={`Rotate page ${index + 1} counterclockwise`}
                  title="Rotate 90° CCW"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRotatePage(page.id, -90);
                  }}
                  className="rounded-lg p-1.5 text-slate-700 hover:bg-indigo-50 hover:text-indigo-600 dark:text-slate-200 dark:hover:bg-indigo-500/20 dark:hover:text-indigo-300"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  data-testid="btn-rotate-cw"
                  aria-label={`Rotate page ${index + 1} clockwise`}
                  title="Rotate 90° CW"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRotatePage(page.id, 90);
                  }}
                  className="rounded-lg p-1.5 text-slate-700 hover:bg-indigo-50 hover:text-indigo-600 dark:text-slate-200 dark:hover:bg-indigo-500/20 dark:hover:text-indigo-300"
                >
                  <RotateCw className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  data-testid="btn-duplicate-page"
                  aria-label={`Duplicate page ${index + 1}`}
                  title="Duplicate page"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDuplicatePage(page.id);
                  }}
                  className="rounded-lg p-1.5 text-slate-700 hover:bg-indigo-50 hover:text-indigo-600 dark:text-slate-200 dark:hover:bg-indigo-500/20 dark:hover:text-indigo-300"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  data-testid="btn-delete-page"
                  aria-label={`Delete page ${index + 1}`}
                  title="Remove page"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeletePage(page.id);
                  }}
                  className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Card Footer: Filename & Format Badge */}
            <div className="flex items-center justify-between gap-2 border-t border-slate-100 px-3 py-2.5 dark:border-slate-800/80">
              <p
                data-testid="page-card-title"
                title={page.docName}
                className="truncate text-xs font-medium text-slate-800 dark:text-slate-200"
              >
                {page.docName}
              </p>
              <span className="shrink-0 rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-slate-600 uppercase dark:bg-slate-800 dark:text-slate-300">
                {badgeLabel}
              </span>
            </div>
          </article>
        );
      })}
    </div>
  );
}
