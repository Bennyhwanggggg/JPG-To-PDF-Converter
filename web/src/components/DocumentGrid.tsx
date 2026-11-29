import { useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  FileText,
  GripVertical,
  Image as ImageIcon,
  RotateCw,
  Trash2,
} from 'lucide-react';
import { formatBytes } from '../lib/download';
import type { StudioDocument, StudioPageItem } from '../types/studio';
import { INTERNAL_CARD_DRAG_MIME } from './PageGrid';

interface DocumentGridProps {
  documents: StudioDocument[];
  pages: StudioPageItem[];
  onMoveDocument: (fromIndex: number, toIndex: number) => void;
  onRotateDocument: (docId: string) => void;
  onDeleteDocument: (docId: string) => void;
}

export function DocumentGrid({
  documents,
  pages,
  onMoveDocument,
  onRotateDocument,
  onDeleteDocument,
}: DocumentGridProps) {
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [dropIdx, setDropIdx] = useState<number | null>(null);

  return (
    <div
      data-testid="document-grid"
      className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3"
    >
      {documents.map((doc, index) => {
        const docPages = pages.filter((p) => p.docId === doc.id);
        const coverPage = docPages[0];
        const isDropTarget = dropIdx === index && dragIdx !== null && dragIdx !== index;

        return (
          <article
            key={doc.id}
            data-testid="document-card"
            data-doc-index={index}
            draggable
            onDragStart={(e) => {
              setDragIdx(index);
              e.dataTransfer.effectAllowed = 'move';
              e.dataTransfer.setData(INTERNAL_CARD_DRAG_MIME, String(index));
              e.dataTransfer.setData('text/plain', String(index));
            }}
            onDragOver={(e) => {
              if (e.dataTransfer.types.includes(INTERNAL_CARD_DRAG_MIME) || dragIdx !== null) {
                e.preventDefault();
                e.stopPropagation();
                if (dropIdx !== index) setDropIdx(index);
              }
            }}
            onDragLeave={() => {
              if (dropIdx === index) setDropIdx(null);
            }}
            onDrop={(e) => {
              const rawFrom =
                e.dataTransfer.getData(INTERNAL_CARD_DRAG_MIME) ||
                e.dataTransfer.getData('text/plain');
              const fromIdx = dragIdx ?? Number.parseInt(rawFrom, 10);
              if (!Number.isNaN(fromIdx) && fromIdx >= 0 && fromIdx !== index) {
                e.preventDefault();
                e.stopPropagation();
                onMoveDocument(fromIdx, index);
              }
              setDragIdx(null);
              setDropIdx(null);
            }}
            onDragEnd={() => {
              setDragIdx(null);
              setDropIdx(null);
            }}
            className={`flex items-center gap-4 rounded-2xl border bg-white p-4 shadow-xs transition select-none dark:bg-slate-900 ${
              isDropTarget
                ? 'border-indigo-500 ring-2 ring-indigo-500/50'
                : 'border-slate-200 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700'
            } ${dragIdx === index ? 'opacity-45' : ''}`}
          >
            {/* Cover Thumbnail */}
            <div className="relative flex h-24 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50 p-1.5 dark:border-slate-800 dark:bg-slate-950">
              {coverPage ? (
                <img
                  src={coverPage.thumbnailUrl}
                  alt={doc.name}
                  draggable={false}
                  style={{ transform: `rotate(${coverPage.rotation}deg)` }}
                  className="max-h-full max-w-full object-contain"
                />
              ) : doc.kind === 'pdf' ? (
                <FileText className="h-8 w-8 text-indigo-500" />
              ) : (
                <ImageIcon className="h-8 w-8 text-emerald-500" />
              )}
              <span className="absolute top-1 left-1 rounded bg-slate-900/80 px-1.5 py-0.5 text-[10px] font-bold text-white">
                #{index + 1}
              </span>
            </div>

            {/* Metadata & Controls */}
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <h3
                  data-testid="document-card-title"
                  title={doc.name}
                  className="truncate text-sm font-semibold text-slate-900 dark:text-white"
                >
                  {doc.name}
                </h3>
                <GripVertical className="h-4 w-4 shrink-0 cursor-grab text-slate-400" />
              </div>

              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span className="rounded bg-indigo-50 px-1.5 py-0.5 font-semibold text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                  {doc.formatLabel}
                </span>
                <span>
                  {docPages.length} {docPages.length === 1 ? 'page' : 'pages'}
                </span>
                <span>•</span>
                <span>{formatBytes(doc.sizeBytes)}</span>
              </div>

              <div className="mt-3 flex items-center gap-1">
                <button
                  type="button"
                  disabled={index === 0}
                  onClick={() => onMoveDocument(index, index - 1)}
                  aria-label={`Move ${doc.name} earlier`}
                  className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-30 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={index === documents.length - 1}
                  onClick={() => onMoveDocument(index, index + 1)}
                  aria-label={`Move ${doc.name} later`}
                  className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-30 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onRotateDocument(doc.id)}
                  aria-label={`Rotate all pages in ${doc.name}`}
                  title="Rotate all pages 90° CW"
                  className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <RotateCw className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteDocument(doc.id)}
                  aria-label={`Remove ${doc.name}`}
                  title="Remove document"
                  className="ml-auto rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50 dark:border-rose-900/50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}
