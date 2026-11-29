import { Archive, Download, X } from 'lucide-react';
import { formatBytes, triggerBrowserDownload } from '../lib/download';
import type { RenderedImageOutput, SplitOutputFile } from '../types/studio';

interface RenderedImagesGalleryProps {
  images: RenderedImageOutput[];
  onDownloadAllZip: () => void;
  onClearGallery: () => void;
}

export function RenderedImagesGallery({
  images,
  onDownloadAllZip,
  onClearGallery,
}: RenderedImagesGalleryProps) {
  if (images.length === 0) return null;

  return (
    <section
      data-testid="rendered-images-gallery"
      className="mt-6 rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 sm:p-5 dark:border-emerald-500/30 dark:bg-emerald-950/20"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-200/70 pb-3.5 dark:border-emerald-800/50">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Rendered Output Gallery ({images.length}{' '}
            {images.length === 1 ? 'image' : 'images'})
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Download individual rasterized pages below or save all as a single ZIP archive.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            data-testid="btn-gallery-download-zip"
            onClick={onDownloadAllZip}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-500"
          >
            <Archive className="h-3.5 w-3.5" />
            <span>Download All as ZIP</span>
          </button>
          <button
            type="button"
            onClick={onClearGallery}
            aria-label="Clear rendered images"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200/60 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {images.map((img) => (
          <div
            key={img.id}
            data-testid="rendered-image-card"
            className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-2xs dark:border-slate-800 dark:bg-slate-900"
          >
            <img
              src={img.previewUrl}
              alt={img.filename}
              className="h-16 w-14 shrink-0 rounded border border-slate-100 object-contain dark:border-slate-800"
            />
            <div className="min-w-0 flex-1">
              <p
                title={img.filename}
                className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100"
              >
                {img.filename}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                {img.width} × {img.height} px • {img.dpi} DPI • {formatBytes(img.sizeBytes)}
              </p>
              <button
                type="button"
                data-testid="btn-download-single-image"
                onClick={() => triggerBrowserDownload(img.bytes, img.filename, img.mimeType)}
                className="mt-2 inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-500/15 dark:text-indigo-300 dark:hover:bg-indigo-500/25"
              >
                <Download className="h-3 w-3" />
                <span>Download {img.format.toUpperCase()}</span>
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

interface SplitOutputsPanelProps {
  outputs: SplitOutputFile[];
  onDownloadZip?: () => void;
  onClear: () => void;
}

export function SplitOutputsPanel({ outputs, onDownloadZip, onClear }: SplitOutputsPanelProps) {
  if (outputs.length === 0) return null;

  return (
    <section
      data-testid="split-outputs-panel"
      className="mt-6 rounded-2xl border border-indigo-200 bg-indigo-50/40 p-4 sm:p-5 dark:border-indigo-500/30 dark:bg-indigo-950/20"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-indigo-200/70 pb-3 dark:border-indigo-800/50">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Generated Split PDFs ({outputs.length} {outputs.length === 1 ? 'file' : 'files'})
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Click any chunk to download individually or download the full ZIP bundle.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {outputs.length > 1 && onDownloadZip ? (
            <button
              type="button"
              data-testid="btn-split-download-zip"
              onClick={onDownloadZip}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
            >
              <Archive className="h-3.5 w-3.5" />
              <span>Download ZIP</span>
            </button>
          ) : null}
          <button
            type="button"
            onClick={onClear}
            aria-label="Clear split outputs"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200/60 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {outputs.map((out) => (
          <div
            key={out.filename}
            className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="min-w-0">
              <p title={out.filename} className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                {out.filename}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {out.pageCount} {out.pageCount === 1 ? 'page' : 'pages'} •{' '}
                {formatBytes(out.bytes.byteLength)}
              </p>
            </div>
            <button
              type="button"
              data-testid="btn-download-split-chunk"
              onClick={() => triggerBrowserDownload(out.bytes, out.filename, 'application/pdf')}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-500/15 dark:text-indigo-300"
            >
              <Download className="h-3.5 w-3.5" />
              <span>PDF</span>
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}
