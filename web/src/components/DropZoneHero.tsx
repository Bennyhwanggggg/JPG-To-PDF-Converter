import {
  CheckCircle2,
  ClipboardPaste,
  FileUp,
  Lock,
  Sparkles,
  Zap,
} from 'lucide-react';
import type { ToolMode } from '../types/studio';

interface DropZoneHeroProps {
  activeTool: ToolMode;
  isDraggingFiles: boolean;
  isBusy: boolean;
  onOpenFilePicker: () => void;
  onLoadSamples: () => void;
}

const FORMAT_BADGES = [
  'PDF',
  'JPG / JPEG',
  'PNG',
  'WebP',
  'GIF',
  'BMP',
  'SVG',
  'AVIF',
  'TIFF',
  'ICO',
];

const HERO_COPY: Record<ToolMode, { headline: string; subtitle: string }> = {
  organize: {
    headline: 'Organize, Merge & Rearrange PDFs and Images Together',
    subtitle:
      'Drop any mix of multi-page PDFs and images into one unified canvas. Reorder individual pages across documents, rotate 90°, insert blank pages, and export a clean PDF.',
  },
  'images-to-pdf': {
    headline: 'Convert Multi-Format Images to Crisp, Print-Ready PDFs',
    subtitle:
      'Automatic EXIF orientation normalization, custom alpha-channel background fill, A4 / Letter / Legal / Fit-to-Image sizing, page numbers, and diagonal watermarks.',
  },
  'pdf-to-images': {
    headline: 'Render PDF Pages to High-DPI PNG, JPG, WebP, or BMP',
    subtitle:
      'Inspect live thumbnails, filter by page ranges (e.g. 1-3, 5), choose 72 / 150 / 300 DPI resolution, and download individual images or a bundled ZIP archive.',
  },
  split: {
    headline: 'Visually Split, Burst, or Extract Pages from Any PDF',
    subtitle:
      'Click thumbnails to extract selected pages into one PDF, split by custom page ranges (1-2, 3-5), split every N pages, or burst every page into a ZIP.',
  },
};

export function DropZoneHero({
  activeTool,
  isDraggingFiles,
  isBusy,
  onOpenFilePicker,
  onLoadSamples,
}: DropZoneHeroProps) {
  const copy = HERO_COPY[activeTool];

  return (
    <div className="mx-auto my-6 max-w-4xl px-4 sm:my-10">
      <div
        data-testid="empty-dropzone"
        className={`relative overflow-hidden rounded-3xl border-2 border-dashed p-8 text-center transition sm:p-12 ${
          isDraggingFiles
            ? 'border-indigo-500 bg-indigo-50/70 scale-[1.01] dark:border-indigo-400 dark:bg-indigo-950/40'
            : 'border-slate-300 bg-white shadow-sm hover:border-indigo-400 dark:border-slate-700 dark:bg-slate-900/90 dark:hover:border-indigo-500/70'
        }`}
      >
        <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-indigo-600/10 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400">
          <FileUp className="h-8 w-8" />
        </div>

        <h2 className="mx-auto max-w-2xl text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
          {copy.headline}
        </h2>
        <p className="mx-auto mt-3 max-w-2xl text-sm leading-relaxed text-slate-600 sm:text-base dark:text-slate-400">
          {copy.subtitle}
        </p>

        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            data-testid="hero-select-files"
            disabled={isBusy}
            onClick={onOpenFilePicker}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-6 py-3.5 text-sm font-semibold text-white shadow-md shadow-indigo-600/20 transition hover:bg-indigo-500 disabled:opacity-50"
          >
            <FileUp className="h-4 w-4" />
            <span>Choose PDFs or Images</span>
          </button>

          <button
            type="button"
            data-testid="hero-load-samples"
            disabled={isBusy}
            onClick={onLoadSamples}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-5 py-3.5 text-sm font-semibold text-slate-800 transition hover:border-indigo-300 hover:bg-indigo-50/60 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:border-indigo-500/50 dark:hover:bg-slate-800/80"
          >
            <Sparkles className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            <span>Load Sample Files (1-Click Demo)</span>
          </button>
        </div>

        <div className="mt-4 flex items-center justify-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
          <ClipboardPaste className="h-3.5 w-3.5" />
          <span>Drag &amp; drop files anywhere, or press Ctrl/Cmd + V to paste from clipboard</span>
        </div>

        <div className="mt-7 flex flex-wrap items-center justify-center gap-1.5">
          {FORMAT_BADGES.map((fmt) => (
            <span
              key={fmt}
              className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold tracking-wide text-slate-600 dark:border-slate-700/80 dark:bg-slate-800/70 dark:text-slate-300"
            >
              {fmt}
            </span>
          ))}
        </div>

        <div className="mt-8 grid gap-3 border-t border-slate-200/80 pt-6 text-left sm:grid-cols-3 dark:border-slate-800">
          <div className="flex items-start gap-2.5">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <div>
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Private by Architecture
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Zero backend servers. Safe for IDs, police checks &amp; contracts.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <Zap className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
            <div>
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                No Daily Caps or Watermarks
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Unlimited batch merges, splits, and 300 DPI exports locally.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
            <div>
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Vector-Fidelity PDF Engine
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Preserves crisp vector text when merging, rotating &amp; splitting PDFs.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
