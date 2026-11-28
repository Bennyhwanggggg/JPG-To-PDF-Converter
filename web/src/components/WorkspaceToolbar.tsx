import {
  ArrowDownAZ,
  ArrowLeftRight,
  ArrowUpZA,
  CheckSquare,
  FilePlus,
  FolderKanban,
  LayoutGrid,
  RotateCcw,
  RotateCw,
  Square,
  Trash2,
} from 'lucide-react';
import type { OrganizeViewMode, ToolMode } from '../types/studio';

interface WorkspaceToolbarProps {
  activeTool: ToolMode;
  viewMode: OrganizeViewMode;
  onChangeViewMode: (mode: OrganizeViewMode) => void;
  docCount: number;
  pageCount: number;
  selectedCount: number;
  hasInterleavedNotice: boolean;
  onSelectAll: () => void;
  onSelectNone: () => void;
  onRotateBatch: (delta: 90 | -90) => void;
  onInsertBlank: () => void;
  onSort: (dir: 'asc' | 'desc' | 'reverse') => void;
  onDeleteSelected: () => void;
  onClearAll: () => void;
}

export function WorkspaceToolbar({
  activeTool,
  viewMode,
  onChangeViewMode,
  docCount,
  pageCount,
  selectedCount,
  hasInterleavedNotice,
  onSelectAll,
  onSelectNone,
  onRotateBatch,
  onInsertBlank,
  onSort,
  onDeleteSelected,
  onClearAll,
}: WorkspaceToolbarProps) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/90 bg-white p-2.5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        {/* Left: View Mode Toggle (Organize mode) + Stats */}
        <div className="flex flex-wrap items-center gap-2">
          {activeTool === 'organize' ? (
            <div
              role="group"
              aria-label="Workspace view mode"
              className="inline-flex rounded-xl bg-slate-100 p-0.5 dark:bg-slate-800"
            >
              <button
                type="button"
                data-testid="view-pages"
                onClick={() => onChangeViewMode('pages')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                  viewMode === 'pages'
                    ? 'bg-white text-indigo-600 shadow-xs dark:bg-slate-700 dark:text-indigo-300'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                <span>Page View ({pageCount})</span>
              </button>
              <button
                type="button"
                data-testid="view-documents"
                onClick={() => onChangeViewMode('documents')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                  viewMode === 'documents'
                    ? 'bg-white text-indigo-600 shadow-xs dark:bg-slate-700 dark:text-indigo-300'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <FolderKanban className="h-3.5 w-3.5" />
                <span>Document View ({docCount})</span>
              </button>
            </div>
          ) : (
            <span className="px-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
              {docCount} {docCount === 1 ? 'file' : 'files'} • {pageCount}{' '}
              {pageCount === 1 ? 'page' : 'pages'} • {selectedCount} selected
            </span>
          )}

          {viewMode === 'pages' ? (
            <div className="flex items-center gap-1 border-l border-slate-200 pl-2 dark:border-slate-800">
              <button
                type="button"
                data-testid="btn-select-all"
                onClick={onSelectAll}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <CheckSquare className="h-3.5 w-3.5" />
                <span>Select All</span>
              </button>
              <button
                type="button"
                data-testid="btn-select-none"
                onClick={onSelectNone}
                disabled={selectedCount === 0}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <Square className="h-3.5 w-3.5" />
                <span>None</span>
              </button>
            </div>
          ) : null}
        </div>

        {/* Right: Batch Manipulation Controls */}
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            data-testid="btn-batch-rotate-ccw"
            onClick={() => onRotateBatch(-90)}
            title={
              selectedCount > 0
                ? `Rotate ${selectedCount} selected page(s) 90° CCW`
                : 'Rotate all pages 90° CCW'
            }
            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">CCW</span>
          </button>

          <button
            type="button"
            data-testid="btn-batch-rotate-cw"
            onClick={() => onRotateBatch(90)}
            title={
              selectedCount > 0
                ? `Rotate ${selectedCount} selected page(s) 90° CW`
                : 'Rotate all pages 90° CW'
            }
            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <RotateCw className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">CW</span>
          </button>

          {(activeTool === 'organize' || activeTool === 'images-to-pdf') && viewMode === 'pages' ? (
            <button
              type="button"
              data-testid="btn-insert-blank"
              onClick={onInsertBlank}
              className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <FilePlus className="h-3.5 w-3.5" />
              <span>Blank Page</span>
            </button>
          ) : null}

          <div className="mx-0.5 h-4 w-px bg-slate-200 dark:bg-slate-800" />

          <button
            type="button"
            data-testid="btn-sort-asc"
            onClick={() => onSort('asc')}
            title="Sort A → Z"
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <ArrowDownAZ className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">A–Z</span>
          </button>

          <button
            type="button"
            data-testid="btn-sort-desc"
            onClick={() => onSort('desc')}
            title="Sort Z → A"
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <ArrowUpZA className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Z–A</span>
          </button>

          <button
            type="button"
            data-testid="btn-sort-reverse"
            onClick={() => onSort('reverse')}
            title="Reverse current order"
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Reverse</span>
          </button>

          <div className="mx-0.5 h-4 w-px bg-slate-200 dark:bg-slate-800" />

          {selectedCount > 0 && viewMode === 'pages' ? (
            <button
              type="button"
              data-testid="btn-delete-selected"
              onClick={onDeleteSelected}
              className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Delete ({selectedCount})</span>
            </button>
          ) : null}

          <button
            type="button"
            data-testid="btn-clear-all"
            onClick={onClearAll}
            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:text-slate-400 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
          >
            <span>Clear All</span>
          </button>
        </div>
      </div>

      {activeTool === 'organize' && viewMode === 'documents' && hasInterleavedNotice ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          Pages from multiple documents are currently interleaved in Page View. Reordering whole
          files here will regroup pages by document.
        </div>
      ) : null}
    </div>
  );
}
