import {
  Archive,
  Download,
  FileOutput,
  ImageDown,
  Loader2,
  Scissors,
  Sparkles,
} from 'lucide-react';
import {
  buildBurstGroups,
  buildEveryNGroups,
  parseSelectionRange,
  parseSplitRangeGroups,
} from '../lib/pageRanges';
import type {
  DpiPreset,
  ImageExportFormat,
  ImageFitMode,
  MarginPreset,
  PageNumberFormat,
  PageNumberPosition,
  PageOrientation,
  PageSizePreset,
  PdfExportSettings,
  PdfToImagesSettings,
  SplitMode,
  SplitSettings,
  ToolMode,
} from '../types/studio';

interface SettingsSidebarProps {
  activeTool: ToolMode;
  totalPages: number;
  imagePageCount: number;
  selectedCount: number;
  imagesOnlyInImgMode: boolean;
  onToggleImagesOnlyInImgMode: (val: boolean) => void;
  pdfSettings: PdfExportSettings;
  onUpdatePdfSettings: (patch: Partial<PdfExportSettings>) => void;
  imgExportSettings: PdfToImagesSettings;
  onUpdateImgExportSettings: (patch: Partial<PdfToImagesSettings>) => void;
  onApplyImgRangeSelection: (rangeText: string) => void;
  splitSettings: SplitSettings;
  onUpdateSplitSettings: (patch: Partial<SplitSettings>) => void;
  isBusy: boolean;
  progressLabel: string | null;
  onExportPdf: () => void;
  onRenderImagesPreview: () => void;
  onExportImagesZip: () => void;
  onExportSplit: () => void;
}

const COLOR_SWATCHES = ['#ffffff', '#f8fafc', '#fef3c7', '#ecfeff', '#0f172a'];

export function SettingsSidebar({
  activeTool,
  totalPages,
  imagePageCount,
  selectedCount,
  imagesOnlyInImgMode,
  onToggleImagesOnlyInImgMode,
  pdfSettings,
  onUpdatePdfSettings,
  imgExportSettings,
  onUpdateImgExportSettings,
  onApplyImgRangeSelection,
  splitSettings,
  onUpdateSplitSettings,
  isBusy,
  progressLabel,
  onExportPdf,
  onRenderImagesPreview,
  onExportImagesZip,
  onExportSplit,
}: SettingsSidebarProps) {
  const imgRangeValidation =
    activeTool === 'pdf-to-images' && imgExportSettings.rangeInput.trim()
      ? parseSelectionRange(imgExportSettings.rangeInput, totalPages)
      : { indices: [], error: null };

  const splitRangeValidation =
    activeTool === 'split' && splitSettings.mode === 'custom-ranges'
      ? parseSplitRangeGroups(splitSettings.rangeInput, totalPages)
      : { groups: [], error: null };

  const estimatedSplitFiles = (() => {
    if (totalPages === 0) return 0;
    if (splitSettings.mode === 'extract-selected') return selectedCount > 0 ? 1 : 0;
    if (splitSettings.mode === 'custom-ranges') return splitRangeValidation.groups.length;
    if (splitSettings.mode === 'every-n')
      return buildEveryNGroups(totalPages, splitSettings.everyN).length;
    return buildBurstGroups(totalPages).length;
  })();

  return (
    <aside
      aria-label="Export settings"
      className="w-full shrink-0 lg:w-88 xl:w-96"
    >
      <div className="sticky top-20 space-y-5 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        {/* Mode Header */}
        <div className="border-b border-slate-100 pb-3.5 dark:border-slate-800">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            {activeTool === 'organize' && 'Merge & Organize PDF'}
            {activeTool === 'images-to-pdf' && 'Images to PDF Settings'}
            {activeTool === 'pdf-to-images' && 'PDF to Images Settings'}
            {activeTool === 'split' && 'Split & Extract Settings'}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {activeTool === 'organize' &&
              'Combine rearranged PDF pages, images, and blank sheets into one vector-clean PDF.'}
            {activeTool === 'images-to-pdf' &&
              'Control page geometry, margins, alpha background fill, JPEG compression, and stamping.'}
            {activeTool === 'pdf-to-images' &&
              'Rasterize selected pages via local PDF.js worker into PNG, JPG, WebP, or BMP.'}
            {activeTool === 'split' &&
              'Extract selected thumbnails or slice into custom ranges and ZIP archives.'}
          </p>
        </div>

        {/* ============================================================ */}
        {/* ORGANIZE & MERGE  +  IMAGES TO PDF CONTROLS                  */}
        {/* ============================================================ */}
        {(activeTool === 'organize' || activeTool === 'images-to-pdf') && (
          <div className="space-y-4">
            {activeTool === 'images-to-pdf' && totalPages > imagePageCount && imagePageCount > 0 ? (
              <label className="flex cursor-pointer items-center justify-between rounded-xl border border-indigo-200/80 bg-indigo-50/60 px-3 py-2.5 text-xs font-medium text-indigo-950 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-200">
                <span>Convert image items only ({imagePageCount})</span>
                <input
                  type="checkbox"
                  checked={imagesOnlyInImgMode}
                  onChange={(e) => onToggleImagesOnlyInImgMode(e.target.checked)}
                  className="h-4 w-4 rounded accent-indigo-600"
                />
              </label>
            ) : null}

            {/* Page Size & Orientation */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="select-page-size"
                  className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Page Size
                </label>
                <select
                  id="select-page-size"
                  data-testid="select-page-size"
                  value={pdfSettings.pageSize}
                  onChange={(e) =>
                    onUpdatePdfSettings({ pageSize: e.target.value as PageSizePreset })
                  }
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <option value="a4">A4 (210 × 297 mm)</option>
                  <option value="letter">US Letter</option>
                  <option value="legal">US Legal</option>
                  <option value="fit">Fit to Image</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="select-orientation"
                  className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Orientation
                </label>
                <select
                  id="select-orientation"
                  data-testid="select-orientation"
                  disabled={pdfSettings.pageSize === 'fit'}
                  value={pdfSettings.orientation}
                  onChange={(e) =>
                    onUpdatePdfSettings({ orientation: e.target.value as PageOrientation })
                  }
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-900 focus:border-indigo-500 focus:outline-none disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <option value="auto">Auto (Match Image)</option>
                  <option value="portrait">Portrait</option>
                  <option value="landscape">Landscape</option>
                </select>
              </div>
            </div>

            {/* Margins & Image Fit */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="select-margin"
                  className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Page Margins
                </label>
                <select
                  id="select-margin"
                  data-testid="select-margin"
                  value={pdfSettings.margin}
                  onChange={(e) =>
                    onUpdatePdfSettings({ margin: e.target.value as MarginPreset })
                  }
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <option value="none">None (0 pt)</option>
                  <option value="small">Small (20 pt)</option>
                  <option value="medium">Medium (36 pt)</option>
                  <option value="large">Large (56 pt)</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="select-image-fit"
                  className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Image Fit
                </label>
                <select
                  id="select-image-fit"
                  data-testid="select-image-fit"
                  disabled={pdfSettings.pageSize === 'fit'}
                  value={pdfSettings.imageFit}
                  onChange={(e) =>
                    onUpdatePdfSettings({ imageFit: e.target.value as ImageFitMode })
                  }
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-900 focus:border-indigo-500 focus:outline-none disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <option value="contain">Contain (No Crop)</option>
                  <option value="cover">Cover (Fill Box)</option>
                  <option value="stretch">Stretch</option>
                </select>
              </div>
            </div>

            {/* Alpha Background Color Picker */}
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label
                  htmlFor="input-bg-color"
                  className="text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Page &amp; Alpha Background
                </label>
                <span className="font-mono text-[11px] text-slate-500 uppercase dark:text-slate-400">
                  {pdfSettings.backgroundColor}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  id="input-bg-color"
                  data-testid="input-bg-color"
                  type="color"
                  value={pdfSettings.backgroundColor}
                  onChange={(e) => onUpdatePdfSettings({ backgroundColor: e.target.value })}
                  className="h-8 w-10 cursor-pointer rounded-lg border border-slate-300 bg-transparent p-0.5 dark:border-slate-700"
                />
                <div className="flex items-center gap-1.5">
                  {COLOR_SWATCHES.map((swatch) => (
                    <button
                      key={swatch}
                      type="button"
                      aria-label={`Set background color ${swatch}`}
                      onClick={() => onUpdatePdfSettings({ backgroundColor: swatch })}
                      style={{ backgroundColor: swatch }}
                      className={`h-6 w-6 rounded-full border transition ${
                        pdfSettings.backgroundColor.toLowerCase() === swatch
                          ? 'scale-110 border-indigo-600 ring-2 ring-indigo-500/40'
                          : 'border-slate-300 dark:border-slate-600'
                      }`}
                    />
                  ))}
                </div>
              </div>
            </div>

            {/* JPEG Compression Slider */}
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="slider-jpeg-quality"
                  className="text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  JPEG Quality / Compression
                </label>
                <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[11px] font-bold text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
                  {Math.round(pdfSettings.jpegQuality * 100)}%
                </span>
              </div>
              <input
                id="slider-jpeg-quality"
                data-testid="slider-jpeg-quality"
                type="range"
                min={0.2}
                max={1}
                step={0.02}
                value={pdfSettings.jpegQuality}
                onChange={(e) =>
                  onUpdatePdfSettings({
                    jpegQuality: Number.parseFloat(e.target.value),
                    compressImages: Number.parseFloat(e.target.value) < 0.98,
                  })
                }
                className="mt-2 w-full accent-indigo-600"
              />
              <label className="mt-1.5 flex cursor-pointer items-center gap-2 text-[11px] text-slate-600 dark:text-slate-400">
                <input
                  type="checkbox"
                  checked={pdfSettings.compressImages}
                  onChange={(e) => onUpdatePdfSettings({ compressImages: e.target.checked })}
                  className="rounded accent-indigo-600"
                />
                <span>Re-encode PNG/WebP/TIFF images as JPEG to shrink PDF size</span>
              </label>
            </div>

            {/* Page Numbers & Watermark */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="select-page-numbers"
                  className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Page Numbers
                </label>
                <select
                  id="select-page-numbers"
                  data-testid="select-page-numbers"
                  value={pdfSettings.pageNumberPosition}
                  onChange={(e) =>
                    onUpdatePdfSettings({
                      pageNumberPosition: e.target.value as PageNumberPosition,
                    })
                  }
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <option value="none">None</option>
                  <option value="bottom-center">Bottom Center</option>
                  <option value="bottom-right">Bottom Right</option>
                  <option value="top-right">Top Right</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="select-page-number-format"
                  className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Number Style
                </label>
                <select
                  id="select-page-number-format"
                  data-testid="select-page-number-format"
                  disabled={pdfSettings.pageNumberPosition === 'none'}
                  value={pdfSettings.pageNumberFormat}
                  onChange={(e) =>
                    onUpdatePdfSettings({
                      pageNumberFormat: e.target.value as PageNumberFormat,
                    })
                  }
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-900 focus:border-indigo-500 focus:outline-none disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <option value="n-of-total">1 / N</option>
                  <option value="page-n">Page 1</option>
                  <option value="n">1</option>
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="input-watermark"
                className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Diagonal Text Watermark (Optional)
              </label>
              <input
                id="input-watermark"
                data-testid="input-watermark"
                type="text"
                placeholder="e.g. CONFIDENTIAL or DRAFT"
                value={pdfSettings.watermarkText}
                onChange={(e) => onUpdatePdfSettings({ watermarkText: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            {/* Output Filename & PDF Metadata */}
            <div className="space-y-2.5 border-t border-slate-100 pt-3 dark:border-slate-800">
              <div>
                <label
                  htmlFor="input-output-filename"
                  className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Output Filename
                </label>
                <div className="flex items-center rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
                  <input
                    id="input-output-filename"
                    data-testid="input-output-filename"
                    type="text"
                    value={pdfSettings.outputFilename}
                    onChange={(e) => onUpdatePdfSettings({ outputFilename: e.target.value })}
                    className="min-w-0 flex-1 bg-transparent text-xs font-medium text-slate-900 focus:outline-none dark:text-slate-100"
                  />
                  <span className="text-xs font-semibold text-slate-400">.pdf</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label
                    htmlFor="input-pdf-title"
                    className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-400"
                  >
                    PDF Title
                  </label>
                  <input
                    id="input-pdf-title"
                    data-testid="input-pdf-title"
                    type="text"
                    placeholder="Optional title"
                    value={pdfSettings.title}
                    onChange={(e) => onUpdatePdfSettings({ title: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label
                    htmlFor="input-pdf-author"
                    className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-400"
                  >
                    PDF Author
                  </label>
                  <input
                    id="input-pdf-author"
                    data-testid="input-pdf-author"
                    type="text"
                    placeholder="Optional author"
                    value={pdfSettings.author}
                    onChange={(e) => onUpdatePdfSettings({ author: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
              </div>
            </div>

            <button
              type="button"
              data-testid={
                activeTool === 'organize' ? 'btn-export-merged-pdf' : 'btn-export-images-pdf'
              }
              disabled={isBusy || totalPages === 0}
              onClick={onExportPdf}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-3.5 text-sm font-bold text-white shadow-md shadow-indigo-600/20 transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isBusy ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{progressLabel || 'Building PDF…'}</span>
                </>
              ) : (
                <>
                  <FileOutput className="h-4 w-4" />
                  <span>
                    {activeTool === 'organize'
                      ? `Merge & Download PDF (${totalPages}p)`
                      : 'Convert Images to PDF'}
                  </span>
                </>
              )}
            </button>
          </div>
        )}

        {/* ============================================================ */}
        {/* PDF TO IMAGES CONTROLS                                       */}
        {/* ============================================================ */}
        {activeTool === 'pdf-to-images' && (
          <div className="space-y-4">
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label
                  htmlFor="input-pdf-to-img-range"
                  className="text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Page Selection / Ranges
                </label>
                <span className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
                  {selectedCount} of {totalPages} selected
                </span>
              </div>
              <div className="flex gap-2">
                <input
                  id="input-pdf-to-img-range"
                  data-testid="input-pdf-to-img-range"
                  type="text"
                  placeholder="e.g. 1-3, 5 (or click cards)"
                  value={imgExportSettings.rangeInput}
                  onChange={(e) => {
                    onUpdateImgExportSettings({ rangeInput: e.target.value });
                    onApplyImgRangeSelection(e.target.value);
                  }}
                  className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
              {imgRangeValidation.error ? (
                <p
                  data-testid="range-error"
                  className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400"
                >
                  {imgRangeValidation.error}
                </p>
              ) : (
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  Click thumbnails on the left or type ranges like 1-2, 4.
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="select-img-format"
                  className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Image Format
                </label>
                <select
                  id="select-img-format"
                  data-testid="select-img-format"
                  value={imgExportSettings.format}
                  onChange={(e) =>
                    onUpdateImgExportSettings({
                      format: e.target.value as ImageExportFormat,
                    })
                  }
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <option value="png">PNG (Lossless)</option>
                  <option value="jpeg">JPG (Compact)</option>
                  <option value="webp">WebP (Modern)</option>
                  <option value="bmp">BMP (24-bit Uncompressed)</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="select-dpi"
                  className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Resolution (DPI)
                </label>
                <select
                  id="select-dpi"
                  data-testid="select-dpi"
                  value={imgExportSettings.dpi}
                  onChange={(e) =>
                    onUpdateImgExportSettings({
                      dpi: Number.parseInt(e.target.value, 10) as DpiPreset,
                    })
                  }
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <option value={72}>72 DPI (Screen)</option>
                  <option value={150}>150 DPI (Standard)</option>
                  <option value={300}>300 DPI (Print HD)</option>
                </select>
              </div>
            </div>

            {(imgExportSettings.format === 'jpeg' || imgExportSettings.format === 'webp') && (
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="slider-img-quality"
                    className="text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Encoder Quality
                  </label>
                  <span className="text-xs font-bold text-indigo-600 dark:text-indigo-300">
                    {Math.round(imgExportSettings.quality * 100)}%
                  </span>
                </div>
                <input
                  id="slider-img-quality"
                  data-testid="slider-img-quality"
                  type="range"
                  min={0.2}
                  max={1}
                  step={0.02}
                  value={imgExportSettings.quality}
                  onChange={(e) =>
                    onUpdateImgExportSettings({ quality: Number.parseFloat(e.target.value) })
                  }
                  className="mt-2 w-full accent-indigo-600"
                />
              </div>
            )}

            <div>
              <label
                htmlFor="input-zip-filename"
                className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                ZIP Archive Name
              </label>
              <div className="flex items-center rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
                <input
                  id="input-zip-filename"
                  type="text"
                  value={imgExportSettings.zipFilename}
                  onChange={(e) => onUpdateImgExportSettings({ zipFilename: e.target.value })}
                  className="min-w-0 flex-1 bg-transparent text-xs font-medium text-slate-900 focus:outline-none dark:text-slate-100"
                />
                <span className="text-xs font-semibold text-slate-400">.zip</span>
              </div>
            </div>

            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                data-testid="btn-download-images-zip"
                disabled={isBusy || selectedCount === 0 || Boolean(imgRangeValidation.error)}
                onClick={onExportImagesZip}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-3.5 text-sm font-bold text-white shadow-md shadow-indigo-600/20 transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isBusy ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>{progressLabel || 'Rendering Images…'}</span>
                  </>
                ) : (
                  <>
                    <Archive className="h-4 w-4" />
                    <span>
                      Download All as ZIP ({selectedCount}{' '}
                      {imgExportSettings.format.toUpperCase()})
                    </span>
                  </>
                )}
              </button>

              <button
                type="button"
                data-testid="btn-render-images"
                disabled={isBusy || selectedCount === 0 || Boolean(imgRangeValidation.error)}
                onClick={onRenderImagesPreview}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-800 transition hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <ImageDown className="h-4 w-4" />
                <span>Render Individual Page Downloads</span>
              </button>
            </div>
          </div>
        )}

        {/* ============================================================ */}
        {/* SPLIT & EXTRACT PDF CONTROLS                                 */}
        {/* ============================================================ */}
        {activeTool === 'split' && (
          <div className="space-y-4">
            <div>
              <label
                htmlFor="select-split-mode"
                className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Split / Extract Mode
              </label>
              <select
                id="select-split-mode"
                data-testid="select-split-mode"
                value={splitSettings.mode}
                onChange={(e) =>
                  onUpdateSplitSettings({ mode: e.target.value as SplitMode })
                }
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="extract-selected">
                  Extract Selected Pages → Single PDF
                </option>
                <option value="custom-ranges">
                  Split by Custom Ranges (e.g. 1-2, 3-5)
                </option>
                <option value="every-n">Split Every N Pages</option>
                <option value="burst">Burst Every Page → Individual PDFs (ZIP)</option>
              </select>
            </div>

            {splitSettings.mode === 'extract-selected' && (
              <div className="rounded-xl border border-indigo-200/70 bg-indigo-50/50 p-3 text-xs text-indigo-950 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-200">
                <strong>{selectedCount}</strong> of <strong>{totalPages}</strong> page(s)
                currently selected. Click thumbnails in the grid to toggle pages before extracting.
              </div>
            )}

            {splitSettings.mode === 'custom-ranges' && (
              <div>
                <label
                  htmlFor="input-split-ranges"
                  className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Custom Page Ranges
                </label>
                <input
                  id="input-split-ranges"
                  data-testid="input-split-ranges"
                  type="text"
                  placeholder="1-2, 3-5"
                  value={splitSettings.rangeInput}
                  onChange={(e) => onUpdateSplitSettings({ rangeInput: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
                {splitRangeValidation.error ? (
                  <p
                    data-testid="split-range-error"
                    className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400"
                  >
                    {splitRangeValidation.error}
                  </p>
                ) : (
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    Each comma-separated range becomes its own PDF file.
                  </p>
                )}
              </div>
            )}

            {splitSettings.mode === 'every-n' && (
              <div>
                <label
                  htmlFor="input-split-every-n"
                  className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Pages per Split PDF (N)
                </label>
                <input
                  id="input-split-every-n"
                  data-testid="input-split-every-n"
                  type="number"
                  min={1}
                  max={Math.max(1, totalPages)}
                  value={splitSettings.everyN}
                  onChange={(e) =>
                    onUpdateSplitSettings({
                      everyN: Math.max(1, Number.parseInt(e.target.value || '1', 10)),
                    })
                  }
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
            )}

            {splitSettings.mode === 'burst' && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-300">
                Every page ({totalPages} total) will be exported as a standalone 1-page PDF bundled
                in a single ZIP archive.
              </div>
            )}

            <div>
              <label
                htmlFor="input-split-prefix"
                className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Output Filename Prefix
              </label>
              <input
                id="input-split-prefix"
                data-testid="input-split-prefix"
                type="text"
                value={splitSettings.outputPrefix}
                onChange={(e) => onUpdateSplitSettings({ outputPrefix: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <div className="flex items-center justify-between rounded-xl bg-slate-100/80 px-3 py-2 text-xs dark:bg-slate-800/70">
              <span className="text-slate-600 dark:text-slate-400">Output files to generate:</span>
              <span className="font-bold text-slate-900 dark:text-white">
                {estimatedSplitFiles} {estimatedSplitFiles === 1 ? 'PDF' : 'PDFs'}
                {estimatedSplitFiles > 1 ? ' (.zip)' : ''}
              </span>
            </div>

            <button
              type="button"
              data-testid="btn-export-split"
              disabled={
                isBusy ||
                totalPages === 0 ||
                estimatedSplitFiles === 0 ||
                Boolean(splitRangeValidation.error)
              }
              onClick={onExportSplit}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-3.5 text-sm font-bold text-white shadow-md shadow-indigo-600/20 transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isBusy ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{progressLabel || 'Splitting PDF…'}</span>
                </>
              ) : estimatedSplitFiles > 1 ? (
                <>
                  <Scissors className="h-4 w-4" />
                  <span>Split &amp; Download ZIP ({estimatedSplitFiles} PDFs)</span>
                </>
              ) : (
                <>
                  <Download className="h-4 w-4" />
                  <span>Extract Selected PDF</span>
                </>
              )}
            </button>
          </div>
        )}

        {/* Local Processing Footer Note */}
        <div className="flex items-center gap-2 border-t border-slate-100 pt-3 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
          <Sparkles className="h-3.5 w-3.5 shrink-0 text-indigo-500" />
          <span>Processed in-memory via WebAssembly &amp; HTML5 Canvas.</span>
        </div>
      </div>
    </aside>
  );
}
